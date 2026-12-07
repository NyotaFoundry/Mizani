package com.mizani.money.feature.export

import java.math.BigInteger
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.SecureRandom
import java.security.interfaces.ECPublicKey
import java.security.spec.ECGenParameterSpec
import java.util.Arrays
import javax.crypto.Cipher
import javax.crypto.KeyAgreement
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/** Ephemeral P-256 ECDH and AES-GCM state for exactly one QR-paired transfer. */
internal class TransferCrypto private constructor(
    private val ephemeralKeyPair: KeyPair,
    private val sessionIdBytes: ByteArray,
) : AutoCloseable {
    private var aesKey: ByteArray? = null

    val phonePublicKey: ByteArray = (ephemeralKeyPair.public as ECPublicKey).toUncompressedPoint()

    fun encryptChunk(plain: ByteArray, id: String, expiresAt: Long, index: Int, count: Int, totalBytes: Int): ByteArray {
        check(aesKey != null) { "transfer_crypto_closed" }
        require(index >= 0 && count > 0 && index < count && totalBytes > 0) { "invalid_chunk" }
        val nonce = ByteArray(NONCE_BYTES).also(secureRandom::nextBytes)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, SecretKeySpec(aesKey, "AES"), GCMParameterSpec(TAG_BITS, nonce))
        cipher.updateAAD(aad(id, expiresAt, index, count, totalBytes))
        val encrypted = cipher.doFinal(plain)
        return ByteArray(nonce.size + encrypted.size).also { output ->
            System.arraycopy(nonce, 0, output, 0, nonce.size)
            System.arraycopy(encrypted, 0, output, nonce.size, encrypted.size)
            Arrays.fill(nonce, 0)
            Arrays.fill(encrypted, 0)
        }
    }

    override fun close() {
        aesKey?.let { Arrays.fill(it, 0) }
        aesKey = null
        Arrays.fill(sessionIdBytes, 0)
    }

    companion object {
        private const val NONCE_BYTES = 12
        private const val TAG_BITS = 128
        private const val KEY_BYTES = 32
        private const val HKDF_INFO = "mizani-relay-v1"
        private val secureRandom = SecureRandom()

        fun create(payload: TransferQrPayload): TransferCrypto {
            val keyPair = KeyPairGenerator.getInstance("EC").apply {
                initialize(ECGenParameterSpec("secp256r1"), secureRandom)
            }.generateKeyPair()
            val secret = try {
                KeyAgreement.getInstance("ECDH").run {
                    init(keyPair.private)
                    doPhase(TransferQrPayload.decodeP256PublicKey(payload.webPublicKey), true)
                    generateSecret()
                }
            } catch (_: Exception) {
                throw IllegalArgumentException("invalid_qr")
            }
            val salt = TransferQrPayload.decodeBase64Url(payload.id, expectedBytes = 32)
            return try {
                TransferCrypto(keyPair, salt).also { crypto ->
                    crypto.aesKey = hkdfSha256(secret, salt, HKDF_INFO.toByteArray(Charsets.UTF_8))
                }
            } finally {
                Arrays.fill(secret, 0)
            }
        }

        private fun hkdfSha256(ikm: ByteArray, salt: ByteArray, info: ByteArray): ByteArray {
            val extract = Mac.getInstance("HmacSHA256").apply {
                init(SecretKeySpec(salt, "HmacSHA256"))
            }.doFinal(ikm)
            try {
                return Mac.getInstance("HmacSHA256").run {
                    init(SecretKeySpec(extract, "HmacSHA256"))
                    update(info)
                    doFinal(byteArrayOf(1)).copyOf(KEY_BYTES)
                }
            } finally {
                Arrays.fill(extract, 0)
            }
        }

        private fun aad(id: String, expiresAt: Long, index: Int, count: Int, totalBytes: Int): ByteArray =
            "mizani-transfer-v1\n$id\n$expiresAt\n$index\n$count\n$totalBytes".toByteArray(Charsets.UTF_8)

        private fun ECPublicKey.toUncompressedPoint(): ByteArray {
            val coordinateSize = 32
            val x = fixedCoordinate(w.affineX, coordinateSize)
            val y = fixedCoordinate(w.affineY, coordinateSize)
            return ByteArray(1 + coordinateSize * 2).also { output ->
                output[0] = 0x04
                System.arraycopy(x, 0, output, 1, coordinateSize)
                System.arraycopy(y, 0, output, 1 + coordinateSize, coordinateSize)
                Arrays.fill(x, 0)
                Arrays.fill(y, 0)
            }
        }

        private fun fixedCoordinate(value: BigInteger, size: Int): ByteArray {
            val raw = value.toByteArray().let { if (it.size == size + 1 && it[0] == 0.toByte()) it.copyOfRange(1, it.size) else it }
            require(raw.size <= size) { "invalid_ec_key" }
            return ByteArray(size).also { System.arraycopy(raw, 0, it, size - raw.size, raw.size) }
        }
    }
}
