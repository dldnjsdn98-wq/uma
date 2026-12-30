package kr.gongbang.uma.overlay

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ColorFilter
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.PixelFormat
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.drawable.Drawable
import androidx.core.content.ContextCompat
import kotlin.math.min
import kr.gongbang.uma.R

/**
 * 게임 위에 뜨는 유리판(docs/05 5.1의 glass-solid): 거의 불투명한 면, 왼쪽 위와 오른쪽 아래에만 빛이 맺히는 테두리, 짧은 그림자.
 * 뒤 흐림은 없다. 그림자는 창 밖에 그릴 수 없어 판을 [margin]만큼 안으로 들인다: 창 크기가 곧 화면을 가리는 자리다.
 */
internal class GlassPlate(colors: Context, private val screen: OverlayScreen) : Drawable() {
    private val radius = colors.resources.getDimension(R.dimen.look_glass_radius)
    private val light = ContextCompat.getColor(colors, R.color.look_glass_line)
    private val fill = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = ContextCompat.getColor(colors, R.color.look_glass)
        setShadowLayer(screen.dp(2).toFloat(), 0f, screen.dp(1).toFloat(), SHADOW)
    }
    private val line = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = screen.dp(3) / 2f
    }
    private val plate = RectF()

    override fun onBoundsChange(b: Rect) {
        margin(screen).let { plate.set(b.left + it.left, b.top + it.top, b.right - it.right, b.bottom - it.bottom) }
        val clear = light and 0xFFFFFF
        line.shader = LinearGradient(
            plate.left,
            plate.top,
            plate.right,
            plate.bottom,
            intArrayOf(light, clear, clear, light),
            floatArrayOf(0f, 0.35f, 0.65f, 1f),
            Shader.TileMode.CLAMP,
        )
    }

    override fun draw(c: Canvas) {
        val r = min(radius, min(plate.width(), plate.height()) / 2)
        c.drawRoundRect(plate, r, r, fill)
        val half = line.strokeWidth / 2
        c.drawRoundRect(plate.left + half, plate.top + half, plate.right - half, plate.bottom - half, r - half, r - half, line)
    }

    override fun setAlpha(alpha: Int) = Unit

    override fun setColorFilter(filter: ColorFilter?) = Unit

    @Deprecated("Deprecated in Java")
    override fun getOpacity() = PixelFormat.TRANSLUCENT

    companion object {
        private val SHADOW = Color.argb(77, 17, 24, 20)

        /** 그림자가 드는 자리 */
        fun margin(screen: OverlayScreen) = RectF(
            screen.dp(3).toFloat(),
            screen.dp(1).toFloat(),
            screen.dp(3).toFloat(),
            screen.dp(3).toFloat(),
        )
    }
}
