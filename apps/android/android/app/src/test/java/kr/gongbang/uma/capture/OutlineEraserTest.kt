package kr.gongbang.uma.capture

import java.awt.AlphaComposite
import java.awt.Color
import java.awt.RenderingHints
import java.awt.image.BufferedImage
import java.io.File
import javax.imageio.ImageIO
import kotlin.math.abs
import kr.gongbang.uma.capture.OverlayOcclusion.Box
import kr.gongbang.uma.overlay.OutlineShape
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** 실제 폰 화면(fixtures/capture/fold)에 테두리를 그려 축소한 뒤 지워 본다 */
class OutlineEraserTest {
    private class Img(val b: BufferedImage) : OutlineEraser.Pixels {
        override val width get() = b.width
        override val height get() = b.height
        override fun read(x: Int, y: Int, w: Int, h: Int): IntArray = b.getRGB(x, y, w, h, null, 0, w)
        override fun write(px: IntArray, x: Int, y: Int, w: Int, h: Int) = b.setRGB(x, y, w, h, px, 0, w)
        fun all() = read(0, 0, width, height)
    }

    private val alpha = 0.8f
    private val red = 0xFFC0342B.toInt()
    private val blue = 0xFF1F63B5.toInt()

    private fun fixture(): BufferedImage {
        val dir = generateSequence(File("").absoluteFile) { it.parentFile }.map { File(it, "fixtures/capture/fold") }.first { it.isDirectory }
        return ImageIO.read(File(dir, "fold_training_16.jpg"))
    }

    private fun scaled(src: BufferedImage, w: Int, h: Int) = BufferedImage(w, h, BufferedImage.TYPE_INT_ARGB).also {
        val g = it.createGraphics()
        g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR)
        g.drawImage(src, 0, 0, w, h, null)
        g.dispose()
    }

    private fun draw(screen: BufferedImage, shapes: List<OutlineShape>, alpha: Float = this.alpha) {
        val g = screen.createGraphics()
        g.composite = AlphaComposite.getInstance(AlphaComposite.SRC_OVER, alpha)
        for (s in shapes) {
            g.color = Color(s.color)
            // 겹치는 자리를 두 번 섞지 않게(앱은 창 하나에 그린 뒤 한 번에 섞는다)
            val area = java.awt.geom.Area()
            for (b in s.lines + s.tag) area.add(java.awt.geom.Area(java.awt.Rectangle(b.x, b.y, b.w, b.h)))
            g.fill(area)
        }
        g.dispose()
    }

    // 목록 줄처럼 바탕이 고른 자리(대화 상자 안)
    private val shapes = listOf(
        OutlineShape.of(Box(160, 2420, 1080, 80), red, "필수", 6, 90, 42),
        OutlineShape.of(Box(160, 2560, 1080, 80), blue, "목표", 6, 90, 42),
    )

    @Test
    fun `찍힌 테두리를 메우고 줄 안쪽은 한 픽셀도 바꾸지 않는다`() {
        val src = fixture()
        val clean = scaled(src, 1440, src.height * 1440 / src.width)
        val screen = scaled(src, clean.width, clean.height)
        draw(screen, shapes)
        val w = 720
        val h = clean.height / 2
        val before = Img(scaled(clean, w, h))
        val shot = Img(scaled(screen, w, h))
        val marked = shot.all()
        assertEquals(2, OutlineEraser.erase(shot, shapes, alpha, clean.width, clean.height))
        for (s in shapes) {
            // 표시 칸 왼쪽(스킬 이름)과 오른쪽(필요 Pt)의 줄 안쪽. 번짐 여유 4px
            val y0 = s.target.y / 2 + 4
            val h0 = s.target.h / 2 - 8
            val left = s.target.x / 2 + 4
            val right = (s.tag.x + s.tag.w) / 2 + 4
            for ((x, w0) in listOf(left to s.tag.x / 2 - 4 - left, right to (s.target.x + s.target.w) / 2 - 4 - right)) {
                assertArrayEquals(before.read(x, y0, w0, h0), shot.read(x, y0, w0, h0))
            }
            // 선 자리에 선 색이 남지 않는다
            val y = s.top.y / 2 + 1
            for (c in shot.read(200, y, 380, 1)) assertTrue(abs((c shr 16 and 0xff) - (s.color shr 16 and 0xff)) + abs((c and 0xff) - (s.color and 0xff)) > 60)
        }
        fun diff(a: IntArray, b: IntArray) = a.indices.sumOf { i -> abs((a[i] shr 8 and 0xff) - (b[i] shr 8 and 0xff)).toLong() }
        val clean0 = before.all()
        assertTrue(diff(shot.all(), clean0) * 4 < diff(marked, clean0))
    }

    @Test
    fun `테두리가 찍히지 않은 프레임은 건드리지 않는다(단일 앱 공유, 그리기 전 프레임)`() {
        val src = fixture()
        val shot = Img(scaled(src, 720, src.height * 720 / src.width))
        val before = shot.all()
        assertEquals(0, OutlineEraser.erase(shot, shapes, alpha, 1440, shot.height * 2))
        assertArrayEquals(before, shot.all())
    }

    @Test
    fun `화면 끝에 붙은 줄도 넘치지 않고 메운다`() {
        val img = Img(BufferedImage(200, 200, BufferedImage.TYPE_INT_ARGB).also { b -> for (y in 0 until 200) for (x in 0 until 200) b.setRGB(x, y, 0xFFEEEEEE.toInt()) })
        val edge = listOf(OutlineShape.of(Box(0, 0, 200, 60), red, "필수", 4, 40, 16))
        draw(img.b, edge)
        assertEquals(1, OutlineEraser.erase(img, edge, alpha, 200, 200))
        assertTrue(img.all().all { it == 0xFFEEEEEE.toInt() })
    }

    @Test
    fun `클릭 통과 패널과 나눠 더 옅은 테두리(0점55)도 찍힌 것만 메운다`() {
        val src = fixture()
        val clean = scaled(src, 1440, src.height * 1440 / src.width)
        val plain = Img(scaled(clean, 720, clean.height / 2))
        assertEquals(0, OutlineEraser.erase(plain, shapes, 0.55f, clean.width, clean.height))
        draw(clean, shapes, 0.55f)
        assertEquals(2, OutlineEraser.erase(Img(scaled(clean, 720, clean.height / 2)), shapes, 0.55f, clean.width, clean.height))
    }

    @Test
    fun `바탕이 회색이어도 찍히지 않은 테두리로 잘못 보지 않는다`() {
        for (a in listOf(0.8f, 0.55f)) {
            val img = Img(BufferedImage(1440, 3360, BufferedImage.TYPE_INT_ARGB).also { b -> for (y in 0 until b.height) for (x in 0 until b.width) b.setRGB(x, y, 0xFF787878.toInt()) })
            assertEquals(0, OutlineEraser.erase(img, shapes, a, 1440, 3360))
        }
    }

    /** T26: 표시 칸이 선의 어느 쪽에 닿든, 걸치든, 떨어져 있든 보라색이 남지 않는다 */
    @Test
    fun `추천 테두리와 표시 자리를 바탕색으로 메운다`() {
        val purple = 0xFF7B3FB2.toInt()
        val clean = BufferedImage(1080, 1080, BufferedImage.TYPE_INT_ARGB)
        for (y in 0 until 1080) for (x in 0 until 1080) clean.setRGB(x, y, Color(90 + x / 12, 160 - y / 12, 100 + (x + y) / 40).rgb)
        val target = Box(400, 400, 260, 240)
        val rooms = mapOf(
            "위" to Box(450, 340, 120, 54),
            "위에 걸침" to Box(450, 376, 120, 42),
            "안쪽 위" to Box(450, 400, 120, 42),
            "안쪽 아래" to Box(450, 598, 120, 42),
            "아래" to Box(450, 646, 120, 42),
            "왼쪽" to Box(274, 480, 120, 42),
            "오른쪽" to Box(666, 480, 120, 42),
            "떨어짐" to Box(800, 700, 120, 42),
            "모서리" to Box(380, 352, 120, 42),
        )
        for ((name, room) in rooms) for (a in listOf(0.8f, 0.55f)) {
            val shape = listOf(OutlineShape.of(target, purple, "추천", 6, 90, 42, room))
            val screen = scaled(clean, 1080, 1080)
            draw(screen, shape, a)
            val want = Img(scaled(clean, 720, 720)).all()
            val shot = Img(scaled(screen, 720, 720))
            assertEquals(name, 1, OutlineEraser.erase(shot, shape, a, 1080, 1080))
            val got = shot.all()
            val worst = got.indices.maxOf { k -> (0..16 step 8).maxOf { c -> kotlin.math.abs((got[k] shr c and 0xff) - (want[k] shr c and 0xff)) } }
            assertTrue("$name $a: $worst", worst <= 6)
        }
    }
}
