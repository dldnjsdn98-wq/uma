package kr.gongbang.uma.ai

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import java.security.InvalidKeyException
import java.security.KeyStore
import java.security.UnrecoverableKeyException
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Android Keystore의 AES-GCM. 열쇠는 Keystore 밖으로 나오지 않으므로 파일만 옮겨서는 풀 수 없다.
 * 제공자 이름을 함께 묶어(AAD) 한 제공자의 키가 다른 자리에서 풀리지 않게 한다. 결과: IV 12바이트 + 암호문
 */
class KeystoreCipher : KeyCipher {
    override fun encrypt(name: String, text: String): ByteArray = try {
        encryptWith(secret() ?: create(), name, text)
    } catch (e: InvalidKeyException) {
        encryptWith(create(), name, text)
    } catch (e: UnrecoverableKeyException) {
        // 기기가 열쇠를 잃었다. 그 열쇠로 감싼 것은 이미 풀 수 없으므로 새로 만든다
        encryptWith(create(), name, text)
    }

    override fun decrypt(name: String, data: ByteArray): String {
        val c = Cipher.getInstance(ALGORITHM)
        c.init(Cipher.DECRYPT_MODE, checkNotNull(secret()), GCMParameterSpec(128, data, 0, IV_BYTES))
        c.updateAAD(name.toByteArray())
        return String(c.doFinal(data, IV_BYTES, data.size - IV_BYTES), Charsets.UTF_8)
    }

    private fun encryptWith(key: SecretKey, name: String, text: String): ByteArray {
        val c = Cipher.getInstance(ALGORITHM)
        c.init(Cipher.ENCRYPT_MODE, key) // IV는 Keystore가 매번 새로 만든다
        check(c.iv.size == IV_BYTES)
        c.updateAAD(name.toByteArray())
        return c.iv + c.doFinal(text.toByteArray())
    }

    private fun secret(): SecretKey? =
        KeyStore.getInstance(STORE).apply { load(null) }.getKey(ALIAS, null) as SecretKey?

    private fun create(): SecretKey {
        val spec = KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build()
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, STORE).apply { init(spec) }.generateKey()
    }

    private companion object {
        const val STORE = "AndroidKeyStore"
        const val ALIAS = "uma-ai-keys"
        const val ALGORITHM = "AES/GCM/NoPadding"
        const val IV_BYTES = 12
    }
}
