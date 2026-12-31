package ca.weered.callkeeper

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat

/**
 * There while a call is on. Android silences the microphone, and soon the whole
 * app, once the screen is off or another app is in front, unless the app says
 * out loud that it's still at work: this is that notice, with a way to leave.
 */
class CallService : Service() {
  private var awake: PowerManager.WakeLock? = null

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == LEAVE) {
      CallKeeperModule.leave()
      // The page ends this once it has hung up. If it can't, this does.
      Handler(Looper.getMainLooper()).postDelayed({ stopSelf() }, 4000)
      return START_NOT_STICKY
    }
    // The microphone only once the person has allowed it: Android refuses the
    // whole notice otherwise. Someone listening is still in the call.
    var kind = ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
    val mic = ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO)
    if (mic == PackageManager.PERMISSION_GRANTED && Build.VERSION.SDK_INT >= Build.VERSION_CODES.R)
      kind = kind or ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
    try {
      ServiceCompat.startForeground(this, NOTICE, notice(), kind)
    } catch (e: Exception) {
      stopSelf()
      return START_NOT_STICKY
    }
    if (awake == null)
      awake = (getSystemService(POWER_SERVICE) as PowerManager)
        .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "weered:call")
        .apply { acquire(12 * 60 * 60 * 1000L) }
    return START_NOT_STICKY
  }

  override fun onDestroy() {
    awake?.let { if (it.isHeld) it.release() }
    awake = null
    super.onDestroy()
  }

  private fun notice(): android.app.Notification {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O)
      (getSystemService(NOTIFICATION_SERVICE) as NotificationManager).createNotificationChannel(
        NotificationChannel(CHANNEL, "Calls you're in", NotificationManager.IMPORTANCE_LOW),
      )
    val still = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
    val back = packageManager.getLaunchIntentForPackage(packageName)
    val leave = Intent(this, CallService::class.java).setAction(LEAVE)
    return NotificationCompat.Builder(this, CHANNEL)
      .setSmallIcon(R.drawable.call_keeper_mic)
      .setColor(0xFF5800E5.toInt())
      .setContentTitle("You're in a call on Weered")
      .setContentText("Tap to go back to it.")
      .setCategory(NotificationCompat.CATEGORY_CALL)
      .setOngoing(true)
      .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
      .setContentIntent(back?.let { PendingIntent.getActivity(this, 0, it, still) })
      .addAction(0, "Leave", PendingIntent.getService(this, 1, leave, still))
      .build()
  }

  companion object {
    private const val LEAVE = "ca.weered.callkeeper.LEAVE"
    private const val CHANNEL = "call"
    private const val NOTICE = 4101
  }
}
