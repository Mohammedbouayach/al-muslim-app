package expo.modules.tasbihoverlay

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.IBinder
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import kotlin.math.abs

class TasbihOverlayService : Service() {
  private lateinit var windowManager: WindowManager
  private var bubble: FrameLayout? = null
  private var bubbleParams: WindowManager.LayoutParams? = null
  private lateinit var countView: TextView
  private lateinit var dhikrView: TextView
  private lateinit var targetView: TextView

  private var count = 0
  private var target = 0
  private var haptics = true

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onCreate() {
    super.onCreate()
    startAsForeground()
    showBubble()
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    // A second start() refreshes dhikr/count/color from the app.
    if (bubble != null) {
      removeBubble()
      showBubble()
    }
    return START_STICKY
  }

  override fun onDestroy() {
    removeBubble()
    getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .edit().putBoolean(KEY_RUNNING, false).apply()
    super.onDestroy()
  }

  private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()

  private fun startAsForeground() {
    val channelId = "tasbih_overlay"
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val manager = getSystemService(NotificationManager::class.java)
      if (manager.getNotificationChannel(channelId) == null) {
        manager.createNotificationChannel(
          NotificationChannel(channelId, "المسبحة العائمة", NotificationManager.IMPORTANCE_LOW)
        )
      }
    }
    val launchIntent = packageManager.getLaunchIntentForPackage(packageName)
    val pendingIntent = PendingIntent.getActivity(
      this, 0, launchIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      Notification.Builder(this, channelId)
    } else {
      @Suppress("DEPRECATION") Notification.Builder(this)
    }
    val notification = builder
      .setContentTitle("المسبحة العائمة تعمل")
      .setContentText("اضغط على الدائرة للتسبيح، وزر × لإخفائها")
      .setSmallIcon(android.R.drawable.ic_dialog_info)
      .setContentIntent(pendingIntent)
      .setOngoing(true)
      .build()
    if (Build.VERSION.SDK_INT >= 34) {
      startForeground(4711, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
    } else {
      startForeground(4711, notification)
    }
  }

  private fun showBubble() {
    val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    count = prefs.getInt(KEY_COUNT, 0)
    target = prefs.getInt(KEY_TARGET, 0)
    haptics = prefs.getBoolean(KEY_HAPTICS, true)
    val dhikr = prefs.getString(KEY_DHIKR, "") ?: ""
    val colorHex = prefs.getString(KEY_COLOR, "#f59e0b") ?: "#f59e0b"
    val accent = try { Color.parseColor(colorHex) } catch (e: Exception) { Color.parseColor("#f59e0b") }

    windowManager = getSystemService(WINDOW_SERVICE) as WindowManager

    val layout = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER
      setPadding(dp(6), dp(6), dp(6), dp(6))
      background = GradientDrawable().apply {
        shape = GradientDrawable.OVAL
        setColor(Color.parseColor("#171310"))
        setStroke(dp(3), accent)
      }
      elevation = dp(8).toFloat()
    }

    dhikrView = TextView(this).apply {
      text = dhikr
      setTextColor(Color.parseColor("#fde68a"))
      textSize = 11f
      gravity = Gravity.CENTER
      maxLines = 1
    }
    countView = TextView(this).apply {
      text = count.toString()
      setTextColor(Color.WHITE)
      textSize = 30f
      gravity = Gravity.CENTER
      typeface = android.graphics.Typeface.DEFAULT_BOLD
      includeFontPadding = false
    }
    targetView = TextView(this).apply {
      text = if (target > 0) "/ $target" else ""
      setTextColor(Color.parseColor("#d6d3d1"))
      textSize = 10f
      gravity = Gravity.CENTER
      maxLines = 1
    }
    layout.addView(dhikrView)
    layout.addView(countView)
    layout.addView(targetView)

    // زر إخفاء صغير بجانب الفقاعة، دون دخول التطبيق
    val closeBtn = TextView(this).apply {
      text = "×"
      setTextColor(Color.WHITE)
      textSize = 17f
      gravity = Gravity.CENTER
      typeface = android.graphics.Typeface.DEFAULT_BOLD
      includeFontPadding = false
      background = GradientDrawable().apply {
        shape = GradientDrawable.OVAL
        setColor(Color.parseColor("#dc2626"))
        setStroke(dp(2), Color.WHITE)
      }
      elevation = dp(10).toFloat()
      setOnClickListener {
        vibrate(longArrayOf(0, 40))
        stopSelf()
      }
    }
    val root = FrameLayout(this)
    root.addView(
      layout,
      FrameLayout.LayoutParams(dp(104), dp(104), Gravity.CENTER)
    )
    root.addView(
      closeBtn,
      FrameLayout.LayoutParams(dp(30), dp(30), Gravity.TOP or Gravity.END)
    )

    val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
    } else {
      @Suppress("DEPRECATION") WindowManager.LayoutParams.TYPE_PHONE
    }
    val params = WindowManager.LayoutParams(
      dp(118), dp(118), type,
      WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
      PixelFormat.TRANSLUCENT
    ).apply {
      gravity = Gravity.TOP or Gravity.START
      x = bubbleParams?.x ?: dp(16)
      y = bubbleParams?.y ?: dp(180)
    }
    bubbleParams = params

    var downX = 0f
    var downY = 0f
    var startX = 0
    var startY = 0
    var moved = false
    var downTime = 0L

    layout.setOnTouchListener { _, event ->
      when (event.action) {
        MotionEvent.ACTION_DOWN -> {
          downX = event.rawX
          downY = event.rawY
          startX = params.x
          startY = params.y
          moved = false
          downTime = System.currentTimeMillis()
          true
        }
        MotionEvent.ACTION_MOVE -> {
          val dx = (event.rawX - downX).toInt()
          val dy = (event.rawY - downY).toInt()
          if (abs(dx) > dp(8) || abs(dy) > dp(8)) moved = true
          if (moved) {
            params.x = startX + dx
            params.y = startY + dy
            windowManager.updateViewLayout(root, params)
          }
          true
        }
        MotionEvent.ACTION_UP -> {
          val held = System.currentTimeMillis() - downTime
          if (!moved) {
            if (held >= 650) {
              vibrate(longArrayOf(0, 60, 60, 60))
              stopSelf()
            } else {
              increment()
            }
          }
          true
        }
        else -> false
      }
    }

    bubble = root
    windowManager.addView(root, params)
  }

  private fun increment() {
    count += 1
    countView.text = count.toString()
    getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .edit().putInt(KEY_COUNT, count).apply()
    if (target > 0 && count == target) {
      vibrate(longArrayOf(0, 70, 60, 70, 60, 120))
      targetView.text = "أتممت الهدف ✓"
    } else {
      vibrate(longArrayOf(0, 25))
    }
  }

  private fun vibrate(pattern: LongArray) {
    if (!haptics) return
    try {
      val vibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        (getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager).defaultVibrator
      } else {
        @Suppress("DEPRECATION")
        getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
      }
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        vibrator.vibrate(VibrationEffect.createWaveform(pattern, -1))
      } else {
        @Suppress("DEPRECATION")
        vibrator.vibrate(pattern, -1)
      }
    } catch (e: Exception) {
      // الاهتزاز اختياري
    }
  }

  private fun removeBubble() {
    bubble?.let {
      try { windowManager.removeView(it) } catch (e: Exception) { }
    }
    bubble = null
  }
}
