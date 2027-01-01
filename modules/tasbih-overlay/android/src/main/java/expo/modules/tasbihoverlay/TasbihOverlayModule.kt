package expo.modules.tasbihoverlay

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

const val PREFS_NAME = "tasbih_overlay"
const val KEY_COUNT = "count"
const val KEY_BASELINE = "baseline"
const val KEY_DHIKR = "dhikr"
const val KEY_TARGET = "target"
const val KEY_COLOR = "color"
const val KEY_HAPTICS = "haptics"
const val KEY_RUNNING = "running"

class TasbihOverlayModule : Module() {
  private val context: Context
    get() = requireNotNull(appContext.reactContext)

  override fun definition() = ModuleDefinition {
    Name("TasbihOverlay")

    Function("hasPermission") {
      Settings.canDrawOverlays(context)
    }

    Function("requestPermission") {
      val intent = Intent(
        Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
        Uri.parse("package:${context.packageName}")
      ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      context.startActivity(intent)
    }

    Function("start") { dhikr: String, count: Int, target: Int, colorHex: String, haptics: Boolean ->
      val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      prefs.edit()
        .putString(KEY_DHIKR, dhikr)
        .putInt(KEY_COUNT, count)
        .putInt(KEY_BASELINE, count)
        .putInt(KEY_TARGET, target)
        .putString(KEY_COLOR, colorHex)
        .putBoolean(KEY_HAPTICS, haptics)
        .putBoolean(KEY_RUNNING, true)
        .apply()
      val intent = Intent(context, TasbihOverlayService::class.java)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        context.startForegroundService(intent)
      } else {
        context.startService(intent)
      }
    }

    // تحديث حي من التطبيق: يعكس الذكر والعدد والهدف واللون على الفقاعة
    // مباشرة دون إعادة تشغيل الخدمة من الصفر.
    Function("update") { dhikr: String, count: Int, target: Int, colorHex: String, haptics: Boolean ->
      val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      if (prefs.getBoolean(KEY_RUNNING, false)) {
        prefs.edit()
          .putString(KEY_DHIKR, dhikr)
          .putInt(KEY_COUNT, count)
          .putInt(KEY_BASELINE, count)
          .putInt(KEY_TARGET, target)
          .putString(KEY_COLOR, colorHex)
          .putBoolean(KEY_HAPTICS, haptics)
          .apply()
        context.startService(Intent(context, TasbihOverlayService::class.java))
      }
    }

    Function("stop") {
      context.stopService(Intent(context, TasbihOverlayService::class.java))
      context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        .edit().putBoolean(KEY_RUNNING, false).apply()
    }

    Function("isRunning") {
      context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        .getBoolean(KEY_RUNNING, false)
    }

    Function("getState") {
      val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      mapOf(
        "count" to prefs.getInt(KEY_COUNT, 0),
        "baseline" to prefs.getInt(KEY_BASELINE, 0),
        "dhikr" to (prefs.getString(KEY_DHIKR, "") ?: ""),
        "running" to prefs.getBoolean(KEY_RUNNING, false)
      )
    }

    Function("markSynced") { count: Int ->
      context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        .edit().putInt(KEY_BASELINE, count).apply()
    }
  }
}
