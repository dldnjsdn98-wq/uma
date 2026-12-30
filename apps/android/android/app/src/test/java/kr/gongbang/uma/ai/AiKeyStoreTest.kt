package kr.gongbang.uma.ai

import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class AiKeyStoreTest {
    @get:Rule
    val dir = TemporaryFolder()

    private val key = "sk-test-0123456789"
    private val file by lazy { File(dir.root, "ai-keys.json") }

    /** 뒤집어서 "암호화"하는 가짜. 이름을 함께 묶는다 */
    private open class Reversed : KeyCipher {
        override fun encrypt(name: String, text: String) = "$name:$text".reversed().toByteArray()
        override fun decrypt(name: String, data: ByteArray): String {
            val all = String(data).reversed()
            check(all.startsWith("$name:"))
            return all.removePrefix("$name:")
        }
    }

    @Test
    fun keepsOnlyEncryptedAndClearsOne() {
        val keys = AiKeyStore(file, Reversed())
        assertNull(keys.get("claude"))
        assertNull(keys.set("claude", "  $key\n"))
        assertNull(keys.set("gemini", "gemini-key-123"))
        assertFalse(file.readText().contains(key))
        assertEquals(key, keys.get("claude"))
        keys.clear("claude")
        assertNull(keys.get("claude"))
        assertEquals("gemini-key-123", keys.get("gemini"))
        assertFalse(file.readText().contains("claude"))
        assertEquals(listOf("ai-keys.json"), dir.root.list()!!.toList())
    }

    @Test
    fun rejectsBadFormatAndUnsafeStorage() {
        val keys = AiKeyStore(file, Reversed())
        for (bad in listOf("", "   ", "short", "sk-한글이 든 키값", "two words here", "line\nbreak-key", "a".repeat(513))) {
            assertEquals("bad-format", keys.set("claude", bad))
        }
        val broken = object : Reversed() {
            override fun encrypt(name: String, text: String): ByteArray = error("x")
        }
        assertEquals("no-secure-storage", AiKeyStore(file, broken).set("claude", key))
        assertFalse(file.exists())
    }

    @Test
    fun unreadableKeyIsNoKey() {
        val keys = AiKeyStore(file, Reversed())
        keys.set("claude", key)
        val lost = object : Reversed() {
            override fun decrypt(name: String, data: ByteArray): String = error("lost")
        }
        assertNull(AiKeyStore(file, lost).get("claude"))
        file.writeText("{oops")
        assertNull(keys.get("claude"))
        assertNull(keys.set("claude", key))
        assertEquals(key, keys.get("claude"))
    }
}
