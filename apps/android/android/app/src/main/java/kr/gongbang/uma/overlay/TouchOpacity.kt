package kr.gongbang.uma.overlay

import android.content.Context
import android.hardware.input.InputManager
import android.os.Build
import kotlin.math.floor
import kotlin.math.pow

/**
 * 터치를 아래 게임으로 보내는 창의 불투명도 한도. Android 12+는 다른 앱의 창이 이 한도(보통 0.8)보다 진하면 그 아래로 가는
 * 터치를 버린다. 한 앱의 창이 겹치면 1 − (1−a)(1−b)…로 합쳐서 본다.
 */
object TouchOpacity {
    private const val DEFAULT_LIMIT = 0.8f

    fun limit(ctx: Context): Float =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            ctx.getSystemService(InputManager::class.java).maximumObscuringOpacityForTouch.coerceIn(0f, DEFAULT_LIMIT)
        } else {
            DEFAULT_LIMIT
        }

    /** 겹칠 수 있는 창이 windows개일 때 창 하나에 줄 불투명도. 합쳐도 한도를 넘지 않게 0.01 단위로 내린다 */
    fun perWindow(limit: Float, windows: Int): Float {
        if (windows <= 1) return limit
        return (floor((1 - (1 - limit.toDouble()).pow(1.0 / windows)) * 100) / 100).toFloat()
    }
}
