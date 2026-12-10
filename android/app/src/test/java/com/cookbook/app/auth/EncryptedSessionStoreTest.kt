package com.cookbook.app.auth

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Test

class EncryptedSessionStoreTest {

    @Test
    fun roundTripsSessionThroughCipherAndStorage() {
        val rawStorage = InMemoryByteStorage()
        val cipher = XorTestCipher(key = 0x5A)
        val store = EncryptedSessionStore(rawStorage, cipher)
        val session = AuthSession(
            accessToken = "access-123",
            refreshToken = "refresh-456",
            expiresAtEpochSeconds = 1_900_000_000L,
            userId = "user-1",
            email = "chef@cookbook.app",
            displayName = "Chef Mae",
            username = "chefmae",
            avatarUrl = "https://cookbook.app/avatar.png",
        )

        store.save(session)

        // Stored bytes must be encrypted, not plaintext JSON
        val storedBytes = rawStorage.read()!!
        val storedText = storedBytes.decodeToString()
        assertNotEquals(true, storedText.contains("access-123"))

        val loaded = store.load()
        assertEquals(session, loaded)
    }

    @Test
    fun returnsNullAndClearsCorruptPayload() {
        val rawStorage = InMemoryByteStorage()
        rawStorage.write("corrupt-non-encrypted-garbage".encodeToByteArray())
        val store = EncryptedSessionStore(rawStorage, FailingDecryptCipher())

        val loaded = store.load()

        assertNull(loaded)
        assertNull(rawStorage.read())
    }

    @Test
    fun clearRemovesPersistedSession() {
        val rawStorage = InMemoryByteStorage()
        val store = EncryptedSessionStore(rawStorage, XorTestCipher(key = 0x33))
        store.save(
            AuthSession(
                accessToken = "a",
                refreshToken = "r",
                expiresAtEpochSeconds = 100L,
                userId = "u1",
            ),
        )

        store.clear()

        assertNull(store.load())
        assertNull(rawStorage.read())
    }

    private class InMemoryByteStorage : ByteStorage {
        private var data: ByteArray? = null
        override fun read(): ByteArray? = data
        override fun write(bytes: ByteArray) {
            data = bytes.copyOf()
        }
        override fun clear() {
            data = null
        }
    }

    private class XorTestCipher(private val key: Int) : SessionCipher {
        override fun encrypt(plaintext: ByteArray): ByteArray =
            ByteArray(plaintext.size) { i -> (plaintext[i].toInt() xor key).toByte() }

        override fun decrypt(ciphertext: ByteArray): ByteArray =
            ByteArray(ciphertext.size) { i -> (ciphertext[i].toInt() xor key).toByte() }
    }

    private class FailingDecryptCipher : SessionCipher {
        override fun encrypt(plaintext: ByteArray): ByteArray = plaintext
        override fun decrypt(ciphertext: ByteArray): ByteArray {
            throw IllegalStateException("AEADBadTagException")
        }
    }
}
