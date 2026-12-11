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
import android.provider.Settings
import android.view.View
import android.util.Base64
import androidx.activity.result.ActivityResult
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.core.view.WindowCompat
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

    @PluginMethod
    fun saveFile(call: PluginCall) {
        val name = call.getString("name") ?: "backup.zip"
        val mime = call.getString("mime") ?: "application/octet-stream"
        if (call.getString("data") == null) {
            call.reject("data가 없어요")
            return
        }
        val i = Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType(mime)
            .putExtra(Intent.EXTRA_TITLE, name)
        startActivityForResult(call, i, "onSave")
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
