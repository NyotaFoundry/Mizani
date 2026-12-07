package com.mizani.money.feature.export

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.Arrays
import kotlin.coroutines.coroutineContext

/** Uploads only end-to-end encrypted chunks to the fixed Mizani relay endpoint. */
internal class AnalysisTransferClient(
    private val connectTimeoutMillis: Int = 8_000,
    private val readTimeoutMillis: Int = 12_000,
) {
    suspend fun verifyPairing(payload: TransferQrPayload) = withContext(Dispatchers.IO) {
        verifySession(payload)
    }

    suspend fun send(payload: TransferQrPayload, csvBytes: ByteArray) = withContext(Dispatchers.IO) {
        var crypto: TransferCrypto? = null
        var completed = false
        var sessionVerified = false
        try {
            require(csvBytes.isNotEmpty() && csvBytes.size <= MAX_TRANSFER_BYTES) { "transfer_size" }
            val count = (csvBytes.size + PLAINTEXT_CHUNK_BYTES - 1) / PLAINTEXT_CHUNK_BYTES
            require(count in 1..MAX_CHUNKS) { "transfer_size" }
            verifySession(payload)
            sessionVerified = true
            val transferCrypto = TransferCrypto.create(payload)
            crypto = transferCrypto
            for (index in 0 until count) {
                coroutineContext.ensureActive()
                val start = index * PLAINTEXT_CHUNK_BYTES
                val end = minOf(start + PLAINTEXT_CHUNK_BYTES, csvBytes.size)
                val plaintextChunk = csvBytes.copyOfRange(start, end)
                val ciphertext = try {
                    transferCrypto.encryptChunk(plaintextChunk, payload.id, payload.expiresAt, index, count, csvBytes.size)
                } finally {
                    Arrays.fill(plaintextChunk, 0)
                }
                try {
                    postJson(JSONObject()
                        .put("action", "write")
                        .put("id", payload.id)
                        .put("index", index)
                        .put("totalBytes", csvBytes.size)
                        .put("chunkCount", count)
                        .put("phonePublicKey", TransferQrPayload.encodeBase64Url(crypto.phonePublicKey))
                        .put("ciphertext", TransferQrPayload.encodeBase64Url(ciphertext)))
                } finally {
                    Arrays.fill(ciphertext, 0)
                }
            }
            completed = true
        } finally {
            crypto?.close()
            Arrays.fill(csvBytes, 0)
            if (!completed && sessionVerified) {
                // A failed, explicitly confirmed transfer is not useful. Best effort: erase the
                // session immediately; server expiry remains the fallback if the network failed.
                runCatching { postJson(JSONObject().put("action", "consume").put("id", payload.id)) }
            }
        }
    }

    private suspend fun verifySession(payload: TransferQrPayload) {
        coroutineContext.ensureActive()
        val connection = openConnection("GET")
        try {
            connection.setRequestProperty("Authorization", "Bearer ${payload.id}")
            val responseBytes = readSuccessBody(connection, expectedStatuses = setOf(HttpURLConnection.HTTP_OK))
            try {
                val status = JSONObject(String(responseBytes, Charsets.UTF_8))
                val version = status.opt("version")
                val createdAt = status.opt("createdAt")
                val expiry = status.opt("expiresAt")
                val key = status.optString("webPublicKey", "")
                val received = status.optJSONArray("receivedChunks")
                val actualKeys = buildSet {
                    val iterator = status.keys()
                    while (iterator.hasNext()) add(iterator.next())
                }
                val expectedKeys = setOf(
                    "version", "totalBytes", "chunkCount", "createdAt", "expiresAt",
                    "phonePublicKey", "webPublicKey", "receivedChunks",
                )
                if (actualKeys != expectedKeys ||
                    version !is Number || version.toInt() != 1 || version.toString() != "1" ||
                    createdAt !is Number || createdAt.toLong() <= 0L ||
                    expiry !is Number || expiry.toString() != payload.expiresAt.toString() ||
                    expiry.toLong() <= createdAt.toLong() ||
                    payload.expiresAt <= System.currentTimeMillis() ||
                    key != TransferQrPayload.encodeBase64Url(payload.webPublicKey) ||
                    !status.isNull("totalBytes") || !status.isNull("chunkCount") ||
                    !status.isNull("phonePublicKey") || received == null || received.length() != 0
                ) {
                    throw IOException("transfer_unavailable")
                }
            } finally {
                Arrays.fill(responseBytes, 0)
            }
        } finally {
            connection.disconnect()
        }
    }

    private fun postJson(body: JSONObject) {
        val connection = openConnection("POST")
        try {
            connection.doOutput = true
            connection.setRequestProperty("Content-Type", "application/json; charset=utf-8")
            val bytes = body.toString().toByteArray(Charsets.UTF_8)
            connection.setFixedLengthStreamingMode(bytes.size)
            connection.outputStream.use { it.write(bytes) }
            val responseBytes = readSuccessBody(
                connection,
                expectedStatuses = setOf(HttpURLConnection.HTTP_OK, HttpURLConnection.HTTP_CREATED),
            )
            try {
                val response = JSONObject(String(responseBytes, Charsets.UTF_8))
                if (response.optBoolean("accepted") != true && response.optBoolean("consumed") != true) {
                    throw IOException("transfer_unavailable")
                }
            } finally {
                Arrays.fill(responseBytes, 0)
            }
        } catch (_: IOException) {
            throw IOException("transfer_unavailable")
        } catch (_: Exception) {
            throw IOException("transfer_unavailable")
        } finally {
            connection.disconnect()
        }
    }

    private fun openConnection(method: String): HttpURLConnection {
        val url = URL(TransferQrPayload.API_ENDPOINT)
        require(url.protocol == "https" && url.host == "mizani-six.vercel.app" && url.port == -1) {
            "transfer_endpoint_invalid"
        }
        val connection = (url.openConnection() as? javax.net.ssl.HttpsURLConnection)
            ?: throw IOException("transfer_unavailable")
        connection.instanceFollowRedirects = false
        connection.connectTimeout = connectTimeoutMillis
        connection.readTimeout = readTimeoutMillis
        connection.useCaches = false
        connection.requestMethod = method
        connection.setRequestProperty("Origin", TransferQrPayload.SITE_ORIGIN)
        connection.setRequestProperty("Accept", "application/json")
        return connection
    }

    private fun readSuccessBody(connection: HttpURLConnection, expectedStatuses: Set<Int>): ByteArray {
        if (connection.responseCode !in expectedStatuses) throw IOException("transfer_unavailable")
        return connection.inputStream.use { input ->
            ByteArrayOutputStream().use { output ->
                val buffer = ByteArray(1024)
                try {
                    while (true) {
                        val read = input.read(buffer)
                        if (read < 0) break
                        if (output.size() + read > MAX_RESPONSE_BYTES) throw IOException("transfer_unavailable")
                        output.write(buffer, 0, read)
                    }
                    output.toByteArray()
                } finally {
                    Arrays.fill(buffer, 0)
                }
            }
        }
    }

    private companion object {
        const val PLAINTEXT_CHUNK_BYTES = 200 * 1024
        const val MAX_TRANSFER_BYTES = 10 * 1024 * 1024
        const val MAX_CHUNKS = 64
        const val MAX_RESPONSE_BYTES = 4096
    }
}
