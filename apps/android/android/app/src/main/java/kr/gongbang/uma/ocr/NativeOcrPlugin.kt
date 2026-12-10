package kr.gongbang.uma.ocr

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.util.Base64
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.TextRecognizer
import com.google.mlkit.vision.text.korean.KoreanTextRecognizerOptions

/**
 * ML Kit 한국어 텍스트 인식(기기 안, 모델은 APK에 포함되어 네트워크를 쓰지 않는다) → @uma/vision OcrEngine.
 * 입력: 인코딩된 그림(BMP·PNG·JPEG) base64, 선택 영역 rect. 결과 상자는 원본 좌표다.
 */
@CapacitorPlugin(name = "NativeOcr")
class NativeOcrPlugin : Plugin() {
    private var rec: TextRecognizer? = null

    private fun recognizer(): TextRecognizer =
        rec ?: TextRecognition.getClient(KoreanTextRecognizerOptions.Builder().build()).also { rec = it }

    @PluginMethod
    fun recognize(call: PluginCall) {
        val b64 = call.getString("data")
        if (b64.isNullOrEmpty()) {
            call.reject("data가 없어요")
            return
        }
        val bytes = try {
            Base64.decode(b64, Base64.DEFAULT)
        } catch (e: IllegalArgumentException) {
            call.reject("base64가 아니에요")
            return
        }
        val full = BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
        if (full == null) {
            call.reject("그림을 읽지 못했어요")
            return
        }
        val rect = call.getObject("rect")
        var ox = 0
        var oy = 0
        val bmp: Bitmap = if (rect != null) {
            val x = rect.optInt("x").coerceIn(0, full.width - 1)
            val y = rect.optInt("y").coerceIn(0, full.height - 1)
            val w = rect.optInt("width", full.width).coerceIn(1, full.width - x)
            val h = rect.optInt("height", full.height).coerceIn(1, full.height - y)
            ox = x
            oy = y
            Bitmap.createBitmap(full, x, y, w, h)
        } else {
            full
        }
        recognizer().process(InputImage.fromBitmap(bmp, 0))
            .addOnSuccessListener { text ->
                val lines = JSArray()
                for (block in text.textBlocks) for (line in block.lines) {
                    val box = line.boundingBox ?: continue
                    lines.put(
                        JSObject()
                            .put("text", line.text)
                            .put("confidence", line.confidence.toDouble())
                            .put(
                                "bbox",
                                JSObject()
                                    .put("x0", box.left + ox)
                                    .put("y0", box.top + oy)
                                    .put("x1", box.right + ox)
                                    .put("y1", box.bottom + oy),
                            ),
                    )
                }
                call.resolve(JSObject().put("lines", lines))
            }
            .addOnFailureListener { e -> call.reject("인식하지 못했어요", e) }
            .addOnCompleteListener {
                if (bmp !== full) bmp.recycle()
                full.recycle()
            }
    }

    override fun handleOnDestroy() {
        rec?.close()
        rec = null
    }
}
