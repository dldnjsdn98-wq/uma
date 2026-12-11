package kr.gongbang.uma.capture

import java.awt.RenderingHints
import java.awt.image.BufferedImage
import java.io.File
import javax.imageio.ImageIO
import org.junit.Assert.assertEquals
import org.junit.Assume.assumeTrue
import org.junit.Test

/**
 * 실기기(갤럭시 폴드) 프레임으로 게임 영역 찾기 확인: fixtures/capture/fold(상태 표시줄 없는 전체 화면 게임).
 * 서비스와 같은 순서로 줄인다(캡처 크기 → 폭 1/4). 시스템 막대 힌트는 실기기 값(상태 표시줄 약 4%)을 준다.
 * 접은 화면·펼친 화면 모두 자르지 않아야 한다(위 헤더 띠를 상태 표시줄로 오인하지 않기, 펼친 화면 배경 아트는 게임).
 */
class GameAreaFixtureTest {
    private val dir = generateSequence(File("").absoluteFile) { it.parentFile }
        .map { File(it, "fixtures/capture/fold") }
        .firstOrNull { it.isDirectory }

    private fun scaled(src: BufferedImage, w: Int, h: Int): BufferedImage {
        val out = BufferedImage(w, h, BufferedImage.TYPE_INT_RGB)
        val g = out.createGraphics()
        g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR)
        g.drawImage(src, 0, 0, w, h, null)
        g.dispose()
        return out
    }

    @Test
    // 폴드 실기기 프레임은 자르지 않는다(람다가 있어 클래스 파일 이름에 한글이 들어가지 않게 영문 이름)
    fun foldDeviceFramesAreNotCropped() {
        assumeTrue("fixtures/capture/fold 없음", dir != null)
        val files = dir!!.listFiles { f -> f.name.endsWith(".jpg") }!!.sortedBy { it.name }
        assumeTrue(files.isNotEmpty())
        val wrong = files.mapNotNull { f ->
            val img = ImageIO.read(f)
            val (cw, ch) = FrameGate.scaledSize(img.width, img.height, 720)
            val sw = (cw / 4).coerceAtLeast(8)
            val sh = (ch * sw / cw).coerceAtLeast(8)
            val small = scaled(img, sw, sh)
            val px = small.getRGB(0, 0, sw, sh, null, 0, sw)
            // 상태 표시줄 약 110px@2520·컷아웃 없음, 내비게이션 바(제스처) 약 48px
            val k = sw.toDouble() / img.width
            val hints = GameArea.Hints(top = (110 * k * img.width / 1080).toInt(), bottom = (48 * k * img.width / 1080).toInt())
            val e = GameArea.explain(px, sw, sh, hints)
            if (e.rect != GameArea.Rect(0, 0, sw, sh)) "${f.name}: ${e.rect} ${GameArea.note(e, cw.toDouble() / sw)}" else null
        }
        assertEquals(emptyList<String>(), wrong)
    }
}
