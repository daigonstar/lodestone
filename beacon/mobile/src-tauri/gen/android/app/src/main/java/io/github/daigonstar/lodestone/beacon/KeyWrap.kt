package io.github.daigonstar.lodestone.beacon

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Encrypts small secrets (the identity file) with an AES key that lives in the Android Keystore and never leaves the
 * phone's secure hardware. Called from Rust (src/android.rs). Not run on a phone yet.
 *
 * Every failure returns null, never throws: the Rust side then keeps using the readable file, so an identity can't be
 * lost because of a problem here.
 */
object KeyWrap {
    private const val ALIAS = "lodestone_beacon_identity"
    private const val PROVIDER = "AndroidKeyStore"

    private fun key(): SecretKey {
        val store = KeyStore.getInstance(PROVIDER).apply { load(null) }
        (store.getKey(ALIAS, null) as? SecretKey)?.let { return it }
        val gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, PROVIDER)
        gen.init(
            KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build()
        )
        return gen.generateKey()
    }

    /** 12-byte nonce, then the AES-GCM ciphertext. */
    @JvmStatic
    fun wrap(plain: ByteArray): ByteArray? = try {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, key())
        cipher.iv + cipher.doFinal(plain)
    } catch (e: Exception) {
        null
    }

    @JvmStatic
    fun unwrap(sealed: ByteArray): ByteArray? = try {
        if (sealed.size < 13) {
            null
        } else {
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, sealed.copyOfRange(0, 12)))
            cipher.doFinal(sealed, 12, sealed.size - 12)
        }
    } catch (e: Exception) {
        null
    }
}
