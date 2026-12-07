package com.mizani.money.feature.export

import org.json.JSONObject
import java.security.AlgorithmParameters
import java.security.KeyFactory
import java.security.spec.ECGenParameterSpec
import java.security.spec.ECParameterSpec
import java.security.spec.ECPoint
import java.security.spec.ECFieldFp
import java.security.spec.ECPublicKeySpec
import java.util.Base64

/** Values supplied by a locally displayed website QR code. This is a capability, not a URL. */
data class TransferQrPayload(
    val id: String,
    val webPublicKey: ByteArray,
    val expiresAt: Long,
) {
    companion object {
        const val SITE_ORIGIN = "https://mizani-six.vercel.app"
        const val API_ENDPOINT = "$SITE_ORIGIN/api/transfers"
        const val SESSION_TTL_MILLIS = 10 * 60 * 1000L
        private const val MAX_QR_BYTES = 1024
        private val ID_PATTERN = Regex("^[A-Za-z0-9_-]{43}$")
        private val BASE64URL_PATTERN = Regex("^[A-Za-z0-9_-]+$")

        /** Parses structured JSON only; QR content is never interpreted as a navigation target. */
        fun parse(raw: String, nowMillis: Long = System.currentTimeMillis()): TransferQrPayload {
            require(raw.toByteArray(Charsets.UTF_8).size <= MAX_QR_BYTES) { "invalid_qr" }
            val json = JSONObject(raw)
            val expectedKeys = setOf("type", "v", "origin", "id", "webPublicKey", "expiresAt")
            val actualKeys = buildSet {
                val iterator = json.keys()
                while (iterator.hasNext()) add(iterator.next())
            }
            require(actualKeys == expectedKeys) { "invalid_qr" }
            require(json.optString("type") == "mizani-transfer") { "invalid_qr" }
            val versionValue = json.opt("v")
            require(versionValue is Number && versionValue.toString() == "1") { "invalid_qr" }
            require(json.optString("origin") == SITE_ORIGIN) { "origin_not_allowed" }

            val id = json.optString("id")
            require(ID_PATTERN.matches(id)) { "invalid_qr" }
            val idBytes = decodeBase64Url(id, expectedBytes = 32)
            try {
                require(encodeBase64Url(idBytes) == id) { "invalid_qr" }
            } finally {
                idBytes.fill(0)
            }

            val expiryValue = json.opt("expiresAt")
            require(expiryValue is Number) { "invalid_qr" }
            val expiryText = expiryValue.toString()
            require(Regex("^(0|[1-9][0-9]*)$").matches(expiryText)) { "invalid_qr" }
            val expiresAt = expiryText.toLongOrNull() ?: throw IllegalArgumentException("invalid_qr")
            require(expiresAt > nowMillis && expiresAt <= nowMillis + SESSION_TTL_MILLIS) { "expired_qr" }

            val encodedPublicKey = json.optString("webPublicKey")
            require(BASE64URL_PATTERN.matches(encodedPublicKey)) { "invalid_qr" }
            val publicKey = decodeBase64Url(encodedPublicKey, expectedBytes = 65)
            require(publicKey[0] == 0x04.toByte()) { "invalid_qr" }
            // Constructing the key validates that the point is a valid P-256 point.
            decodeP256PublicKey(publicKey)
            return TransferQrPayload(id = id, webPublicKey = publicKey, expiresAt = expiresAt)
        }

        internal fun decodeP256PublicKey(rawPoint: ByteArray) = try {
            require(rawPoint.size == 65 && rawPoint[0] == 0x04.toByte())
            val parameters = AlgorithmParameters.getInstance("EC").apply {
                init(ECGenParameterSpec("secp256r1"))
            }.getParameterSpec(ECParameterSpec::class.java)
            val x = java.math.BigInteger(1, rawPoint.copyOfRange(1, 33))
            val y = java.math.BigInteger(1, rawPoint.copyOfRange(33, 65))
            val field = parameters.curve.field as? ECFieldFp ?: throw IllegalArgumentException("invalid_qr")
            val prime = field.p
            require(x < prime && y < prime) { "invalid_qr" }
            val left = y.multiply(y).mod(prime)
            val right = x.multiply(x).multiply(x)
                .add(parameters.curve.a.multiply(x))
                .add(parameters.curve.b)
                .mod(prime)
            require(left == right) { "invalid_qr" }
            KeyFactory.getInstance("EC").generatePublic(
                ECPublicKeySpec(ECPoint(x, y), parameters),
            )
        } catch (_: Exception) {
            throw IllegalArgumentException("invalid_qr")
        }

        internal fun decodeBase64Url(value: String, expectedBytes: Int): ByteArray {
            require(BASE64URL_PATTERN.matches(value)) { "invalid_qr" }
            val bytes = Base64.getUrlDecoder().decode(value)
            require(bytes.size == expectedBytes && encodeBase64Url(bytes) == value) { "invalid_qr" }
            return bytes
        }

        internal fun encodeBase64Url(bytes: ByteArray): String =
            Base64.getUrlEncoder().withoutPadding().encodeToString(bytes)
    }
}
