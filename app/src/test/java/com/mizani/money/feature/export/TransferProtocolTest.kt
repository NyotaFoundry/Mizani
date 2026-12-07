package com.mizani.money.feature.export

import org.json.JSONObject
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertThrows
import org.junit.Test
import java.math.BigInteger
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.SecureRandom
import java.security.interfaces.ECPublicKey
import java.security.spec.ECGenParameterSpec
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.KeyAgreement
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

class TransferProtocolTest {
    @Test
    fun `accepts exact live QR payload and validates P-256 point`() {
        val now = 1_800_000_000_000L
        val browserKey = keyPair()
        val payload = TransferQrPayload.parse(qr(browserKey, expiry = now + TTL, now = now), now)

        assertEquals("https://mizani-six.vercel.app", TransferQrPayload.SITE_ORIGIN)
        assertEquals(now + TTL, payload.expiresAt)
        assertEquals(65, payload.webPublicKey.size)
        assertEquals(0x04.toByte(), payload.webPublicKey[0])
    }

    @Test
    fun `rejects unknown QR fields altered origin and expiry outside the session window`() {
        val now = 1_800_000_000_000L
        val browserKey = keyPair()
        val valid = JSONObject(qr(browserKey, expiry = now + TTL, now = now))
        val extraField = JSONObject(valid.toString()).put("redirect", "https://attacker.invalid")
        assertThrows(IllegalArgumentException::class.java) { TransferQrPayload.parse(extraField.toString(), now) }

        val wrongOrigin = JSONObject(valid.toString()).put("origin", "https://mizani-six.vercel.app.attacker.invalid")
        assertThrows(IllegalArgumentException::class.java) { TransferQrPayload.parse(wrongOrigin.toString(), now) }

        val tooFar = JSONObject(valid.toString()).put("expiresAt", now + TTL + 1)
        assertThrows(IllegalArgumentException::class.java) { TransferQrPayload.parse(tooFar.toString(), now) }

        val expired = JSONObject(valid.toString()).put("expiresAt", now)
        assertThrows(IllegalArgumentException::class.java) { TransferQrPayload.parse(expired.toString(), now) }
    }

    @Test
    fun `rejects malformed id point version and URL shaped QR`() {
        val now = 1_800_000_000_000L
        val browserKey = keyPair()
        val valid = JSONObject(qr(browserKey, expiry = now + TTL, now = now))

        val badId = JSONObject(valid.toString()).put("id", "short")
        assertThrows(IllegalArgumentException::class.java) { TransferQrPayload.parse(badId.toString(), now) }

        val offCurve = ByteArray(65).also { it[0] = 0x04 }
        val badPoint = JSONObject(valid.toString()).put("webPublicKey", b64(offCurve))
        assertThrows(IllegalArgumentException::class.java) { TransferQrPayload.parse(badPoint.toString(), now) }

        val badVersion = JSONObject(valid.toString()).put("v", 1.5)
        assertThrows(IllegalArgumentException::class.java) { TransferQrPayload.parse(badVersion.toString(), now) }

        assertThrows(Exception::class.java) {
            TransferQrPayload.parse("https://mizani-six.vercel.app/?id=${b64(ByteArray(32))}", now)
        }
    }

    @Test
    fun `phone ciphertext decrypts with browser ECDH HKDF and exact associated data`() {
        val now = 1_800_000_000_000L
        val browserKey = keyPair()
        val idBytes = ByteArray(32).also(SecureRandom()::nextBytes)
        val id = b64(idBytes)
        val payload = TransferQrPayload.parse(qr(browserKey, id = id, expiry = now + TTL, now = now), now)
        val crypto = TransferCrypto.create(payload)
        val plaintext = "date,type,amount,currency,fee,category\n2026-12-07,EXPENSE,12.50,USD,0.00,Food\n"
            .toByteArray(Charsets.UTF_8)
        val index = 0
        val count = 1
        val encrypted = crypto.encryptChunk(plaintext, id, payload.expiresAt, index, count, plaintext.size)
        val phonePublic = TransferQrPayload.decodeP256PublicKey(crypto.phonePublicKey)
        val sharedSecret = KeyAgreement.getInstance("ECDH").run {
            init(browserKey.private)
            doPhase(phonePublic, true)
            generateSecret()
        }
        val aesKey = hkdf(sharedSecret, idBytes, "mizani-relay-v1".toByteArray(Charsets.UTF_8))
        val nonce = encrypted.copyOfRange(0, 12)
        val cipherBytes = encrypted.copyOfRange(12, encrypted.size)
        val decipher = Cipher.getInstance("AES/GCM/NoPadding")
        decipher.init(Cipher.DECRYPT_MODE, SecretKeySpec(aesKey, "AES"), GCMParameterSpec(128, nonce))
        decipher.updateAAD(aad(id, payload.expiresAt, index, count, plaintext.size))

        assertArrayEquals(plaintext, decipher.doFinal(cipherBytes))
        assertThrows(javax.crypto.AEADBadTagException::class.java) {
            val tampered = Cipher.getInstance("AES/GCM/NoPadding")
            tampered.init(Cipher.DECRYPT_MODE, SecretKeySpec(aesKey, "AES"), GCMParameterSpec(128, nonce))
            tampered.updateAAD(aad(id, payload.expiresAt, 1, count, plaintext.size))
            tampered.doFinal(cipherBytes)
        }

        val retry = crypto.encryptChunk(plaintext, id, payload.expiresAt, index, count, plaintext.size)
        assertNotEquals(b64(encrypted), b64(retry))
        crypto.close()
    }

    private fun qr(
        browserKey: KeyPair,
        id: String = b64(ByteArray(32).also(SecureRandom()::nextBytes)),
        expiry: Long,
        now: Long,
    ): String = JSONObject()
        .put("type", "mizani-transfer")
        .put("v", 1)
        .put("origin", TransferQrPayload.SITE_ORIGIN)
        .put("id", id)
        .put("webPublicKey", b64((browserKey.public as ECPublicKey).toPoint()))
        .put("expiresAt", expiry)
        .toString()

    private fun keyPair(): KeyPair = KeyPairGenerator.getInstance("EC").apply {
        initialize(ECGenParameterSpec("secp256r1"), SecureRandom())
    }.generateKeyPair()

    private fun ECPublicKey.toPoint(): ByteArray {
        val output = ByteArray(65)
        output[0] = 0x04
        writeCoordinate(w.affineX, output, 1)
        writeCoordinate(w.affineY, output, 33)
        return output
    }

    private fun writeCoordinate(value: BigInteger, output: ByteArray, offset: Int) {
        val raw = value.toByteArray().let {
            if (it.size == 33 && it[0] == 0.toByte()) it.copyOfRange(1, it.size) else it
        }
        System.arraycopy(raw, 0, output, offset + 32 - raw.size, raw.size)
    }

    private fun hkdf(secret: ByteArray, salt: ByteArray, info: ByteArray): ByteArray {
        val prk = Mac.getInstance("HmacSHA256").run {
            init(SecretKeySpec(salt, "HmacSHA256"))
            doFinal(secret)
        }
        return Mac.getInstance("HmacSHA256").run {
            init(SecretKeySpec(prk, "HmacSHA256"))
            update(info)
            doFinal(byteArrayOf(1))
        }
    }

    private fun aad(id: String, expiresAt: Long, index: Int, count: Int, totalBytes: Int) =
        "mizani-transfer-v1\n$id\n$expiresAt\n$index\n$count\n$totalBytes".toByteArray(Charsets.UTF_8)

    private fun b64(bytes: ByteArray): String = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes)

    private companion object {
        const val TTL = 10 * 60 * 1000L
    }
}
