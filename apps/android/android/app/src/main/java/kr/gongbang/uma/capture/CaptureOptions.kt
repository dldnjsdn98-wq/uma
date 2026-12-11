package kr.gongbang.uma.capture

import android.content.Intent

/** JS start() 옵션(기본값은 @uma/platform ANDROID_CAPTURE_DEFAULTS와 같다) */
data class CaptureOptions(
    val maxWidth: Int = 720,
    val fps: Double = 2.0,
    val png: Boolean = false,
    val quality: Int = 90,
    val diffThreshold: Double = 1.5,
    val keepAliveMs: Long = 2000,
    /** 넓은 화면 가운데 9:16 기둥을 영역 후보로 보낼지(기본 꺼짐) */
    val areaCandidates: Boolean = false,
) {
    fun writeTo(i: Intent): Intent = i
        .putExtra(K_MAX_WIDTH, maxWidth)
        .putExtra(K_FPS, fps)
        .putExtra(K_PNG, png)
        .putExtra(K_QUALITY, quality)
        .putExtra(K_DIFF, diffThreshold)
        .putExtra(K_KEEP, keepAliveMs)
        .putExtra(K_CANDIDATES, areaCandidates)

    companion object {
        private const val K_MAX_WIDTH = "maxWidth"
        private const val K_FPS = "fps"
        private const val K_PNG = "png"
        private const val K_QUALITY = "quality"
        private const val K_DIFF = "diffThreshold"
        private const val K_KEEP = "keepAliveMs"
        private const val K_CANDIDATES = "areaCandidates"

        fun of(
            maxWidth: Int?,
            fps: Double?,
            format: String?,
            quality: Int?,
            diff: Double?,
            keep: Long?,
            candidates: Boolean? = null,
        ) =
            CaptureOptions(
                maxWidth = (maxWidth ?: 720).coerceIn(240, 1440),
                fps = (fps ?: 2.0).coerceIn(0.5, 3.0),
                png = format == "png",
                quality = (quality ?: 90).coerceIn(30, 100),
                diffThreshold = (diff ?: 1.5).coerceIn(0.0, 64.0),
                keepAliveMs = (keep ?: 2000L).coerceIn(500L, 60_000L),
                areaCandidates = candidates ?: false,
            )

        fun readFrom(i: Intent) = CaptureOptions(
            maxWidth = i.getIntExtra(K_MAX_WIDTH, 720),
            fps = i.getDoubleExtra(K_FPS, 2.0),
            png = i.getBooleanExtra(K_PNG, false),
            quality = i.getIntExtra(K_QUALITY, 90),
            diffThreshold = i.getDoubleExtra(K_DIFF, 1.5),
            keepAliveMs = i.getLongExtra(K_KEEP, 2000),
            areaCandidates = i.getBooleanExtra(K_CANDIDATES, false),
        )
    }
}
