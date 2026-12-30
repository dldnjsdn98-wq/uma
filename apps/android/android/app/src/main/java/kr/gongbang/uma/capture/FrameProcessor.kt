package kr.gongbang.uma.capture

import android.graphics.Bitmap
import android.media.Image
import android.os.SystemClock
import android.util.Base64
import java.io.ByteArrayOutputStream
import kr.gongbang.uma.overlay.OutlineOverlay
import kr.gongbang.uma.overlay.OverlayController

/**
 * 화면 그림 한 장 → 거르기(FrameGate) → 게임 영역 자르기 → 알림 겹침 대기(OverlayGuard) → 인코딩 → CaptureSession.mailbox.
 * 캡처 스레드에서만 쓴다. 그림은 메모리에만 있고 파일·네트워크로 내보내지 않는다.
 */
internal class FrameProcessor(private val screen: CaptureScreen, private val opts: CaptureOptions) {
    private val startedAt = SystemClock.elapsedRealtime()
    private val gate = FrameGate(opts.fps, opts.diffThreshold, opts.keepAliveMs)

    /** 행 여백까지 담는 재사용 비트맵 */
    private var padded: Bitmap? = null

    /** 공유 중인 앱이 화면에 보이는지(캡처 스레드). 가려진 동안 늦게 처리한 그림으로 테두리를 그릴 수 있다고 보지 않게 한다 */
    var contentVisible = true
    private var frameW = 0

    /** 게임 영역(상태 표시줄·내비게이션 바·레터박스를 뺀 곳). 몇 프레임 같아야 고정하고, 회전·크기 변화 때 다시 찾는다 */
    private val area = GameArea.Stabilizer()
    private val guard = OverlayGuard()
    private val filter = FrameFilter(gate, guard)

    /** 이번 공유에 우리 패널이 찍히는지 */
    private val vote = CapturedVote()

    /** 회전 뒤 그림이 옛 크기 자리에 남았는지(D109) */
    val fit = RotationFit()

    /** 넓은 화면에서 찾은 가운데 기둥(원본 프레임 좌표). 자르지 않고 파이프라인에 영역 후보로 보낸다 */
    private var pillarCandidate: GameArea.Rect? = null

    /** 프레임 크기가 바뀌었다: 영역을 처음부터 다시 찾는다 */
    fun reset() {
        padded = null
        area.reset()
        guard.reset()
        pillarCandidate = null
    }

    /**
     * 화면이 멈춰 새 그림이 없으면 다시 올린다(다수결 표). 비슷해서 걸렀던 더 새 그림이 있으면 그것을 보낸다:
     * 스크롤 끝의 작은 움직임이 걸러진 채 옛 자리가 계속 나가지 않게.
     */
    fun keepAlive(now: Long) {
        // 가려졌다 돌아온 뒤 새 그림이 없으면 화면 정보(view)도 비어 있다: 다시 처리해 채운다
        val idle = filter.idle(now, noView = CaptureSession.view == null)
        if (idle == FrameFilter.Idle.NONE) return
        val bmp = padded
        if (idle == FrameFilter.Idle.LOOK_AGAIN && bmp != null) {
            process(now, bmp, frameW)
            // 아직 알림이 겹쳤다고 보면 그동안은 마지막으로 보낸 그림을 다시 올린다
            if (!filter.holding) return
        }
        val front = if (filter.holding) null else CaptureSession.appFront.at(now)
        if (CaptureSession.mailbox.republish(now - startedAt, front) != null) {
            gate.markSent(now)
            CaptureSession.flow.onPublished()
            OutlineOverlay.frameSent()
            OverlayController.frameSent()
        }
    }

    /** 초당 장수 제한 때문에 다음 그림을 볼 때까지 기다릴 시간(ms). 0이면 바로 볼 수 있다 */
    fun waitMs(now: Long): Long = if (gate.tooSoon(now)) gate.waitMs(now) else 0

    /** 그림 한 장을 본다. [waitMs]가 0일 때 부른다 */
    fun offer(img: Image) {
        val now = SystemClock.elapsedRealtime()
        process(now, copyPixels(img), img.width)
    }

    /** ms 동안 비슷한 프레임도 보낸다. 그동안은 [repeatLast]를 부를 것 */
    fun passSimilar(now: Long, ms: Long) = gate.passSimilar(now, ms)

    /**
     * passSimilar 중 새 그림이 없을 때: 마지막으로 본 그림을 다시 처리한다. 화면이 완전히 멈추면 안드로이드가
     * 새 그림을 보내지 않으므로, 거르기만 멈춰서는 아무것도 나가지 않는다. 끝났으면 false.
     */
    fun repeatLast(now: Long): Boolean {
        if (!gate.passing(now)) return false
        val bmp = padded
        if (bmp != null && !gate.tooSoon(now)) process(now, bmp, frameW)
        return true
    }

    /** bmp = 행 여백까지 담은 그림, w = 여백을 뺀 폭 */
    private fun process(now: Long, bmp: Bitmap, w: Int) {
        val h = bmp.height
        // 움직이는 버블과 닫기 자리, 테마를 바꾸기 전 색의 패널이 찍혔을 수 있다. 앱 하나만 공유하면(우리 창이 안 찍힘) 그대로 본다
        if (now < OverlayController.hold.until && CaptureSession.overlayCaptured != false) {
            gate.skip(now)
            return
        }
        val sig = signature(bmp, w)
        CaptureSession.count(FrameGate.isBlack(sig), w, h)
        val stale = fit.seen(isStale(now, bmp, w, h))
        if (!filter.look(now, sig, sensitive = OutlineOverlay.drawn != null)) return
        eraseOutlines(bmp, w)
        val frame = if (bmp.width == w) bmp else Bitmap.createBitmap(bmp, 0, 0, w, h)
        // 어긋난 그림으로 영역을 고정하면 다시 회전할 때까지 잘못 자른다
        val game = if (stale) null else gameArea(frame, w, h)
        val crop = game?.takeIf { it.w != w || it.h != h }
        val sent = if (crop != null) Bitmap.createBitmap(frame, crop.x, crop.y, crop.w, crop.h) else frame
        val shot = if (filter.settle(now, overlayGrid(sent))) encode(frame, sent, crop) else null
        // 올리기 전에 큰 그림부터 놓는다
        if (sent !== frame) sent.recycle()
        if (frame !== bmp) frame.recycle()
        if (shot == null) {
            // 위쪽에 알림·상태 표시줄이 겹쳤다: 이 프레임은 보류하고 다음 프레임을 기다린다(멈춘 화면이면 keepAlive가 다시 본다)
            CaptureSession.held()
            return
        }
        CaptureSession.area = game
        val (sw, sh) = screen.size()
        CaptureSession.updateView(if (contentVisible && !stale) CaptureView(sw, sh, w, h, crop) else null)
        publish(now, shot, crop, w, h)
        OutlineOverlay.frameSent()
        OverlayController.frameSent()
    }

    private fun isStale(now: Long, bmp: Bitmap, w: Int, h: Int): Boolean {
        val (fw, fh) = fit.watching(now) ?: return false
        val sw = (w / 4).coerceAtLeast(8)
        val sh = (h * sw / w).coerceAtLeast(8)
        val r = RotationFit.staleRect(screen.size(), fw * sw / w to fh * sw / w, sw, sh) ?: return false
        val frame = if (bmp.width == w) bmp else Bitmap.createBitmap(bmp, 0, 0, w, h)
        val px = scaledPixels(frame, sw, sh)
        if (frame !== bmp) frame.recycle()
        return RotationFit.isStale(px, sw, sh, r)
    }

    /** 그림을 비트맵으로 복사한다. 폭은 행 여백을 포함한다(그림 폭보다 넓을 수 있음) */
    private fun copyPixels(img: Image): Bitmap {
        val plane = img.planes[0]
        val rowPx = plane.rowStride / plane.pixelStride
        val h = img.height
        var bmp = padded
        if (bmp == null || bmp.width != rowPx || bmp.height != h) {
            bmp = Bitmap.createBitmap(rowPx, h, Bitmap.Config.ARGB_8888)
            padded = bmp
        }
        frameW = img.width
        plane.buffer.rewind()
        bmp.copyPixelsFromBuffer(plane.buffer)
        return bmp
    }

    /** 변화·검은 화면 판단용 서명(16×16, 행 여백은 뺀다) */
    private fun signature(bmp: Bitmap, w: Int): IntArray {
        val size = FrameGate.SIG
        val small = Bitmap.createScaledBitmap(bmp, size * bmp.width / w, size, true)
        val px = IntArray(size * size)
        small.getPixels(px, 0, size, 0, 0, size, size)
        small.recycle()
        return FrameGate.signature(px, size, size)
    }

    /** 전체 화면 공유에 찍힌 우리 테두리(TRN-12)를 메워, 인식기가 테두리 없는 그림을 보게 한다 */
    private fun eraseOutlines(bmp: Bitmap, w: Int) {
        val d = OutlineOverlay.drawn ?: return
        val px = object : OutlineEraser.Pixels {
            override val width = w
            override val height = bmp.height

            override fun read(x: Int, y: Int, w: Int, h: Int) = IntArray(w * h).also { bmp.getPixels(it, 0, w, x, y, w, h) }

            override fun write(px: IntArray, x: Int, y: Int, w: Int, h: Int) = bmp.setPixels(px, 0, w, x, y, w, h)
        }
        OutlineEraser.erase(px, d.shapes, d.alpha, d.screenW, d.screenH)
    }

    /** 보낼 그림 한 장(인코딩한 바이트와 크기, 그 안의 우리 오버레이 자리) */
    private class Shot(val width: Int, val height: Int, val bytes: ByteArray, val occlusions: List<GameArea.Rect>)

    /** frame = 원본 프레임, sent = 보낼 그림(crop이면 게임 영역만) */
    private fun encode(frame: Bitmap, sent: Bitmap, crop: GameArea.Rect?): Shot {
        val occluded = occlusions(frame, crop, sent.width, sent.height)
        val out = ByteArrayOutputStream(64 * 1024)
        sent.compress(if (opts.png) Bitmap.CompressFormat.PNG else Bitmap.CompressFormat.JPEG, opts.quality, out)
        return Shot(sent.width, sent.height, out.toByteArray(), occluded)
    }

    /** w·h = 원본 프레임 크기 */
    private fun publish(now: Long, shot: Shot, crop: GameArea.Rect?, w: Int, h: Int) {
        CaptureSession.flow.onPublished()
        CaptureSession.mailbox.publish(
            now - startedAt,
            shot.width,
            shot.height,
            if (opts.png) "image/png" else "image/jpeg",
            Base64.encodeToString(shot.bytes, Base64.NO_WRAP),
            crop,
            w,
            h,
            CaptureSession.areaNote,
            listOfNotNull(
                pillarCandidate?.let { GameArea.toSent(it, crop, shot.width, shot.height) },
                GameArea.safeArea(screen.barHints(w, h).top, crop, shot.width, shot.height),
            ),
            CaptureSession.stats.held,
            shot.occlusions,
            CaptureSession.appFront.at(now),
        )
    }

    /**
     * 게임 영역 찾기(고정되기 전까지만): 폭 1/4로 줄인 그림에서 가장자리 띠를 걷고, 같은 값이 이어지면 고정한다.
     * 시스템 막대 두께는 힌트로 쓴다(상태 표시줄·노치·내비게이션 바, 프레임 크기로 환산).
     */
    private fun gameArea(frame: Bitmap, w: Int, h: Int): GameArea.Rect? {
        area.fixed?.let { return it }
        val sw = (w / 4).coerceAtLeast(8)
        val sh = (h * sw / w).coerceAtLeast(8)
        val found = GameArea.explain(scaledPixels(frame, sw, sh), sw, sh, screen.barHints(sw, sh), findPillar = opts.areaCandidates)
        val fixed = area.offer(GameArea.scale(found.rect, sw, sh, w, h))
        pillarCandidate = found.pillar?.let { GameArea.scale(GameArea.Rect(it.x, found.rect.y, it.w, found.rect.h), sw, sh, w, h) }
        // 고정되기 전까지는 마지막 판단의 이유를, 고정되면 고정 순간의 이유를 남긴다(진단용)
        CaptureSession.areaNote = GameArea.note(found, w.toDouble() / sw)
        return fixed
    }

    /** 알림 겹침 판단용 밝기 격자(게임 영역을 16×40으로) */
    private fun overlayGrid(b: Bitmap): IntArray = OverlayGuard.grid(scaledPixels(b, OverlayGuard.COLS, OverlayGuard.ROWS))

    private fun scaledPixels(b: Bitmap, w: Int, h: Int): IntArray {
        val small = Bitmap.createScaledBitmap(b, w, h, true)
        val px = IntArray(w * h)
        small.getPixels(px, 0, w, 0, 0, w, h)
        if (small !== b) small.recycle()
        return px
    }

    /**
     * 이 프레임에 찍힌 우리 오버레이(버블·패널) 사각형(보낸 프레임 좌표). 전체 화면 공유만 오버레이를 찍으므로,
     * 패널이 열려 있을 때 그 위 여백 띠가 프레임에서 패널 바탕색인지로 "찍힘"을 정해 두고(세션 동안),
     * 찍힐 때만 보낸다(단일 앱 공유에서 게임을 괜히 가리지 않게). 파이프라인(T04)이 그 안 탐침을 뺀다.
     */
    private fun occlusions(frame: Bitmap, crop: GameArea.Rect?, outW: Int, outH: Int): List<GameArea.Rect> {
        val o = OverlayController.occluders
        if (o.bubble == null && o.panel == null) return emptyList()
        val w = frame.width
        val h = frame.height
        val (sw, sh) = screen.size()
        o.panel?.takeUnless { OverlayOcclusion.probeCovered(it, o.panelMarginPx, o.bubble) }?.let { p ->
            OverlayOcclusion.probeStrip(p, o.panelMarginPx, sw, sh, w, h)?.let { s ->
                fun read(x: Int, y: Int, rw: Int, rh: Int) = IntArray(rw * rh).also { frame.getPixels(it, 0, rw, x, y, rw, rh) }
                // 패널 바로 바깥(축소로 번진 폭을 건너뛴 자리)
                val box = OverlayOcclusion.toFrame(p, sw, sh, w, h, null, w, h)
                val aboveY = (box?.y ?: 0) - EDGE_GAP
                val sideX = (box?.x ?: 0) - EDGE_GAP
                OverlayOcclusion.captured(
                    strip = read(s.x, s.y, s.w, s.h),
                    w = s.w,
                    above = if (aboveY >= 0) read(s.x, aboveY, s.w, 1) else null,
                    side = if (sideX >= 0) read(sideX, s.y, 1, s.h) else null,
                    color = o.panelColor,
                    alpha = o.panelAlpha,
                ).let { CaptureSession.overlayCaptured = vote.offer(it) }
            }
        }
        // 한 줄은 읽는 자리를 피해 두므로, 찍히는지 아직 모를 때도 넘긴다(패널을 펴 보기 전에는 알 수 없다)
        val seen = when (CaptureSession.overlayCaptured) {
            true -> listOfNotNull(o.bubble, o.panel) + OverlayController.lineOccluded(SystemClock.elapsedRealtime())
            null -> OverlayController.lineOccluded(SystemClock.elapsedRealtime())
            false -> emptyList()
        }
        return seen.mapNotNull { OverlayOcclusion.toFrame(it, sw, sh, w, h, crop, outW, outH) }
    }

    private companion object {
        /** 패널 가장자리에서 이만큼 떨어진 픽셀을 바깥으로 본다(프레임 px) */
        const val EDGE_GAP = 3
    }
}
