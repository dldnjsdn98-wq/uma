package kr.gongbang.uma.device

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.provider.DocumentsContract
import android.provider.Settings
import android.view.View
import android.util.Base64
import androidx.activity.result.ActivityResult
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.core.view.WindowCompat
import androidx.lifecycle.Lifecycle
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import kr.gongbang.uma.R
import kr.gongbang.uma.overlay.OverlayController
import kr.gongbang.uma.quick.GameFront
import kr.gongbang.uma.quick.QuickStart

/**
 * 기기 정보·권한 상태·설정 화면 열기·파일 저장(시스템 문서 창)·알림(@uma/platform AndroidDeviceBridge).
 * 파일은 사용자가 고른 위치에만 쓴다(앱이 경로를 정하지 않음).
 */
@CapacitorPlugin(
    name = "UmaDevice",
    permissions = [Permission(alias = "notifications", strings = [Manifest.permission.POST_NOTIFICATIONS])],
)
class DevicePlugin : Plugin() {
    private fun notificationsOn(): Boolean {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            return false
        }
        return NotificationManagerCompat.from(context).areNotificationsEnabled()
    }

    /** 타일과 바로 가기로 앞에 왔다(T19b). 화면 공유 허락은 앞에 있을 때만 물을 수 있어 이때 알린다 */
    override fun handleOnResume() {
        if (QuickStart.waiting) notifyListeners("quickStart", JSObject())
    }

    /** 기다리던 '연결해 줘'를 가져간다(한 번만) */
    @PluginMethod
    fun takeQuickStart(call: PluginCall) {
        call.resolve(JSObject().put("connect", QuickStart.take()))
    }

    /** 게임을 연다. 게임을 찾지 못하면 앱을 뒤로 보내 바로 앞에 쓰던 앱이나 홈이 보인다(GameFront) */
    @PluginMethod
    fun leaveApp(call: PluginCall) {
        val a = activity
        a.runOnUiThread {
            val left = GameFront.go(
                front = a.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED),
                open = { GameFront.open({ GameFront.launchIntent(a) }, a::startActivity) },
                back = { a.moveTaskToBack(true) },
            )
            call.resolve(JSObject().put("left", left))
        }
    }

    private fun batteryUnrestricted(): Boolean =
        context.getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(context.packageName)

    @PluginMethod
    fun info(call: PluginCall) {
        val version = try {
            context.packageManager.getPackageInfo(context.packageName, 0).versionName ?: "0.0.0"
        } catch (e: PackageManager.NameNotFoundException) {
            "0.0.0"
        }
        call.resolve(JSObject().put("appVersion", version).put("os", "Android ${Build.VERSION.RELEASE}"))
    }

    @PluginMethod
    fun permissions(call: PluginCall) {
        call.resolve(
            JSObject()
                .put("notifications", notificationsOn())
                .put("overlay", OverlayController.permitted(context))
                .put("batteryUnrestricted", batteryUnrestricted())
                .put("manufacturer", Build.MANUFACTURER ?: "")
                .put("sdkInt", Build.VERSION.SDK_INT),
        )
    }

    @PluginMethod
    fun requestNotifications(call: PluginCall) {
        if (notificationsOn()) {
            call.resolve(JSObject().put("granted", true))
            return
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && getPermissionState("notifications") != PermissionState.DENIED) {
            requestPermissionForAlias("notifications", call, "onNotificationPermission")
            return
        }
        // 한 번 거절했거나 Android 12 이하: 알림 설정 화면으로
        val i = Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
        startActivityForResult(call, i, "onNotificationSettings")
    }

    @PermissionCallback
    private fun onNotificationPermission(call: PluginCall) {
        call.resolve(JSObject().put("granted", notificationsOn()))
    }

    @ActivityCallback
    private fun onNotificationSettings(call: PluginCall?, result: ActivityResult) {
        call?.resolve(JSObject().put("granted", notificationsOn()))
    }

    @PluginMethod
    fun requestBatteryUnrestricted(call: PluginCall) {
        if (batteryUnrestricted()) {
            call.resolve(JSObject().put("granted", true))
            return
        }
        val ask = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:${context.packageName}"))
        try {
            startActivityForResult(call, ask, "onBattery")
        } catch (e: ActivityNotFoundException) {
            // 요청 창이 없는 기기: 최적화 예외 목록 화면
            startActivityForResult(call, Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS), "onBattery")
        }
    }

    @ActivityCallback
    private fun onBattery(call: PluginCall?, result: ActivityResult) {
        call?.resolve(JSObject().put("granted", batteryUnrestricted()))
    }

    @PluginMethod
    fun openAppSettings(call: PluginCall) {
        val i = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${context.packageName}"))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(i)
        call.resolve()
    }

    /** 저장 위치 고르기(시스템 문서 창) */
    private fun createDocumentIntent(call: PluginCall): Intent = Intent(Intent.ACTION_CREATE_DOCUMENT)
        .addCategory(Intent.CATEGORY_OPENABLE)
        .setType(call.getString("mime") ?: "application/octet-stream")
        .putExtra(Intent.EXTRA_TITLE, call.getString("name") ?: "backup.zip")

    @PluginMethod
    fun saveFile(call: PluginCall) {
        if (call.getString("data") == null) {
            call.reject("data가 없어요")
            return
        }
        startActivityForResult(call, createDocumentIntent(call), "onSave")
    }

    @ActivityCallback
    private fun onSave(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        val uri = result.data?.data
        if (uri == null) {
            call.resolve(JSObject().put("saved", false))
            return
        }
        try {
            val bytes = Base64.decode(call.getString("data") ?: "", Base64.DEFAULT)
            context.contentResolver.openOutputStream(uri, "wt")?.use { it.write(bytes) }
                ?: throw IllegalStateException("no stream")
            call.resolve(JSObject().put("saved", true))
        } catch (e: Exception) {
            call.reject("저장하지 못했어요", e)
        }
    }

    private val saves = SaveSessions({ java.util.UUID.randomUUID().toString() })

    /**
     * 큰 파일 저장 1/3: 저장 위치 고르기(시스템 문서 창). 고르면 { token }, 취소면 {}(token 없음).
     * 이어서 writeChunk로 조각(base64, 몇백 KB)을 순서대로 보내고 endSave로 닫는다.
     */
    @PluginMethod
    fun beginSave(call: PluginCall) {
        startActivityForResult(call, createDocumentIntent(call), "onBeginSave")
    }

    @ActivityCallback
    private fun onBeginSave(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        val uri = result.data?.data
        if (uri == null) {
            call.resolve(JSObject()) // 취소: token 없음
            return
        }
        try {
            val out = context.contentResolver.openOutputStream(uri, "wt") ?: throw IllegalStateException("no stream")
            val (token, dropped) = saves.start(out.buffered(256 * 1024), uri.toString())
            dropped?.let { deleteDocument(it) }
            call.resolve(JSObject().put("token", token))
        } catch (e: Exception) {
            call.reject("저장하지 못했어요", e)
        }
    }

    /** 큰 파일 저장 2/3: 조각 하나(base64) */
    @PluginMethod
    fun writeChunk(call: PluginCall) {
        val token = call.getString("token")
        val data = call.getString("data")
        if (token == null || data == null) {
            call.reject("token·data가 없어요")
            return
        }
        try {
            if (!saves.write(token, Base64.decode(data, Base64.DEFAULT))) {
                call.reject("저장 세션이 없어요")
                return
            }
            call.resolve()
        } catch (e: Exception) {
            saves.finish(token, ok = false)?.let { deleteDocument(it.uri) }
            call.reject("저장하지 못했어요", e)
        }
    }

    /** 큰 파일 저장 3/3: 닫기. ok=false(중간 실패·취소)면 반쯤 쓴 파일을 지운다. 닫지 못하면 오류로 끝낸다(D414) */
    @PluginMethod
    fun endSave(call: PluginCall) {
        val token = call.getString("token")
        if (token == null) {
            call.reject("token이 없어요")
            return
        }
        when (saves.end(token, call.getBoolean("ok", true) == true, ::deleteDocument)) {
            SaveSessions.End.FAILED -> call.reject("저장하지 못했어요")
            SaveSessions.End.SAVED -> call.resolve(JSObject().put("saved", true))
            SaveSessions.End.CANCELED -> call.resolve(JSObject().put("saved", false))
        }
    }

    private fun deleteDocument(uri: String) {
        try {
            DocumentsContract.deleteDocument(context.contentResolver, Uri.parse(uri))
        } catch (e: Exception) {
            // 지울 수 없는 위치면(일부 문서 제공자) 남긴다 — 사용자가 고른 곳이라 앱이 더 할 수 있는 일은 없다
        }
    }

    /**
     * 상단바·하단 내비게이션 바 뒤 색과 아이콘 밝기를 앱 테마에 맞춘다(MainActivity가 WebView를 막대 밖으로 비운 자리).
     * color: "#RRGGBB", dark: 어두운 테마면 true(밝은 아이콘).
     */
    @PluginMethod
    fun setSystemBars(call: PluginCall) {
        val parsed = try {
            Color.parseColor(call.getString("color") ?: "")
        } catch (e: IllegalArgumentException) {
            call.reject("color는 #RRGGBB 형식이어야 해요")
            return
        }
        val dark = call.getBoolean("dark", false) == true
        val act = activity
        act.runOnUiThread {
            (bridge.webView.parent as? View)?.setBackgroundColor(parsed)
            act.window.decorView.setBackgroundColor(parsed)
            WindowCompat.getInsetsController(act.window, act.window.decorView).apply {
                isAppearanceLightStatusBars = !dark
                isAppearanceLightNavigationBars = !dark
            }
            call.resolve()
        }
    }

    @PluginMethod
    fun notify(call: PluginCall) {
        if (!notificationsOn()) {
            call.resolve(JSObject().put("shown", false))
            return
        }
        val nm = context.getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(
            NotificationChannel(CHANNEL_ID, context.getString(R.string.general_channel), NotificationManager.IMPORTANCE_DEFAULT),
        )
        val n = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_capture)
            .setContentTitle(call.getString("title") ?: "")
            .setContentText(call.getString("body"))
            .setAutoCancel(true)
            .build()
        try {
            NotificationManagerCompat.from(context).notify(nextId++, n)
            call.resolve(JSObject().put("shown", true))
        } catch (e: SecurityException) {
            call.resolve(JSObject().put("shown", false))
        }
    }

    /** 짧게 진동(버블 알림 방식 '진동', TRN-07). 진동기가 없으면 아무것도 하지 않는다 */
    @PluginMethod
    fun vibrate(call: PluginCall) {
        val ms = (call.getInt("ms") ?: 200).coerceIn(20, 1000).toLong()
        val vibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            context.getSystemService(VibratorManager::class.java)?.defaultVibrator
        } else {
            @Suppress("DEPRECATION")
            context.getSystemService(Vibrator::class.java)
        }
        if (vibrator?.hasVibrator() == true) {
            vibrator.vibrate(VibrationEffect.createOneShot(ms, VibrationEffect.DEFAULT_AMPLITUDE))
        }
        call.resolve()
    }

    companion object {
        private const val CHANNEL_ID = "general"
        private var nextId = 1000
    }
}
