package com.cookbook.app.auth

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

interface ByteStorage {
    fun read(): ByteArray?
    fun write(bytes: ByteArray)
    fun clear()
}

interface SessionCipher {
    fun encrypt(plaintext: ByteArray): ByteArray
    fun decrypt(ciphertext: ByteArray): ByteArray
}

class EncryptedSessionStore(
    private val storage: ByteStorage,
    private val cipher: SessionCipher,
    private val json: Json = Json { ignoreUnknownKeys = true },
) {
    fun save(session: AuthSession) {
        val plaintext = json.encodeToString(session).encodeToByteArray()
        val encrypted = cipher.encrypt(plaintext)
        storage.write(encrypted)
    }

    fun load(): AuthSession? {
        val raw = storage.read() ?: return null
        return try {
            val decrypted = cipher.decrypt(raw)
            json.decodeFromString<AuthSession>(decrypted.decodeToString())
        } catch (_: Throwable) {
            storage.clear()
            null
        }
    }

    fun clear() {
        storage.clear()
    }
}

class SharedPreferencesByteStorage(
    context: Context,
    prefsName: String = "cookbook_secure_session",
    private val key: String = "session_blob",
) : ByteStorage {
    private val prefs = context.getSharedPreferences(prefsName, Context.MODE_PRIVATE)

    override fun read(): ByteArray? {
        val encoded = prefs.getString(key, null) ?: return null
        return try {
            Base64.decode(encoded, Base64.NO_WRAP)
        } catch (_: IllegalArgumentException) {
            clear()
            null
        }
    }

    override fun write(bytes: ByteArray) {
        val encoded = Base64.encodeToString(bytes, Base64.NO_WRAP)
        prefs.edit().putString(key, encoded).apply()
    }

    override fun clear() {
        prefs.edit().remove(key).apply()
    }
}

class AndroidKeystoreCipher(
    private val keyAlias: String = "cookbook_supabase_session_key",
) : SessionCipher {

    override fun encrypt(plaintext: ByteArray): ByteArray {
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, getOrCreateSecretKey())
        val iv = cipher.iv
        val ciphertext = cipher.doFinal(plaintext)
        return ByteArray(1 + iv.size + ciphertext.size).apply {
            this[0] = iv.size.toByte()
            System.arraycopy(iv, 0, this, 1, iv.size)
            System.arraycopy(ciphertext, 0, this, 1 + iv.size, ciphertext.size)
        }
    }

    override fun decrypt(ciphertext: ByteArray): ByteArray {
        require(ciphertext.size > 2) { "Ciphertext payload is too short" }
        val ivSize = ciphertext[0].toInt() and 0xFF
        require(ciphertext.size > 1 + ivSize) { "Invalid IV length in payload" }
        val iv = ciphertext.copyOfRange(1, 1 + ivSize)
        val encrypted = ciphertext.copyOfRange(1 + ivSize, ciphertext.size)
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.DECRYPT_MODE, getOrCreateSecretKey(), GCMParameterSpec(GCM_TAG_LENGTH_BITS, iv))
        return cipher.doFinal(encrypted)
    }

    private fun getOrCreateSecretKey(): SecretKey {
        val keyStore = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
        val existing = (keyStore.getEntry(keyAlias, null) as? KeyStore.SecretKeyEntry)?.secretKey
        if (existing != null) return existing

        val keyGenerator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ANDROID_KEYSTORE)
        val spec = KeyGenParameterSpec.Builder(
            keyAlias,
            KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build()
        keyGenerator.init(spec)
        return keyGenerator.generateKey()
    }

    private companion object {
        const val ANDROID_KEYSTORE = "AndroidKeyStore"
        const val TRANSFORMATION = "AES/GCM/NoPadding"
        const val GCM_TAG_LENGTH_BITS = 128
    }
}
