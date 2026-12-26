package kr.gongbang.uma.ai

import java.io.File
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import java.util.Base64
import org.json.JSONObject

/** 기기의 암호화. 실제 구현은 KeystoreCipher, 시험에서는 가짜를 쓴다. 실패는 예외로 알린다 */
interface KeyCipher {
    fun encrypt(name: String, text: String): ByteArray
    fun decrypt(name: String, data: ByteArray): String
}

/** 제공자마다 암호화한 키 하나. 원문은 파일에 쓰지 않고, 화면으로 돌려주는 길도 두지 않는다. */
class AiKeyStore(private val file: File, private val cipher: KeyCipher) {
    private fun read(): JSONObject = try {
        JSONObject(file.readText())
    } catch (e: Exception) {
        JSONObject() // 없거나 깨진 파일
    }

    /** 도중에 꺼져도 반쪽 파일이 남지 않게 옆에 쓰고 바꾼다 */
    private fun write(all: JSONObject) {
        val tmp = File(file.parentFile, "${file.name}.tmp")
        tmp.writeText(all.toString())
        Files.move(tmp.toPath(), file.toPath(), StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE)
    }

    /** 풀지 못하는 키는 없는 것으로 본다(다시 넣게 한다) */
    @Synchronized
    fun get(provider: String): String? = try {
        (read().opt(provider) as? String)?.let { cipher.decrypt(provider, Base64.getDecoder().decode(it)) }
    } catch (e: Exception) {
        null
    }

    /** @return 실패한 이유(ai.ts의 AiKeyResult), 저장했으면 null */
    @Synchronized
    fun set(provider: String, key: String): String? {
        val k = key.trim()
        if (!FORMAT.matches(k)) return "bad-format"
        return try {
            write(read().put(provider, Base64.getEncoder().encodeToString(cipher.encrypt(provider, k))))
            null
        } catch (e: Exception) {
            "no-secure-storage"
        }
    }

    @Synchronized
    fun clear(provider: String) {
        val all = read()
        if (all.remove(provider) != null) write(all)
    }

    private companion object {
        /** 머리글에 넣을 수 있는 글자만 */
        val FORMAT = Regex("[\\x21-\\x7e]{8,512}")
    }
}
