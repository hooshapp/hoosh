package expo.modules.hooshusage

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build

internal class NudgeNotification(private val context: Context) {
  private val manager = context.getSystemService(NotificationManager::class.java)

  fun available(): Boolean = manager.areNotificationsEnabled() &&
    (Build.VERSION.SDK_INT < 26 || manager.getNotificationChannel(CHANNEL)?.importance != NotificationManager.IMPORTANCE_NONE)

  private fun compact(text: String, fallback: String): String {
    val paint = android.graphics.Paint().apply {
      textSize = android.util.TypedValue.applyDimension(android.util.TypedValue.COMPLEX_UNIT_SP, 15f, context.resources.displayMetrics)
    }
    val width = (context.resources.configuration.screenWidthDp.coerceAtMost(420) - 124) * context.resources.displayMetrics.density
    return text.takeIf { it.length <= 64 && "…" !in it && "..." !in it && paint.measureText(it) <= width } ?: fallback
  }

  fun show(encounter: String, text: String, timeout: Long, remaining: String, fallback: String): Boolean {
    return try {
      if (Build.VERSION.SDK_INT >= 26) {
        manager.createNotificationChannel(NotificationChannel(CHANNEL, "Hoosh session nudges", NotificationManager.IMPORTANCE_LOW))
      }
      if (!available()) return false
      val builder = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(context, CHANNEL) else {
        @Suppress("DEPRECATION")
        Notification.Builder(context).setPriority(Notification.PRIORITY_LOW)
      }
      context.packageManager.getLaunchIntentForPackage(context.packageName)?.let { launch ->
        builder.setContentIntent(PendingIntent.getActivity(context, 0, launch, PendingIntent.FLAG_IMMUTABLE))
      }
      builder.setSmallIcon(R.drawable.hoosh_nudge_status)
        .setContentTitle("$remaining left · Pause for +30 credits")
        .setContentText(compact(text, fallback))
        .setStyle(Notification.BigTextStyle().bigText(text))
        .setVisibility(Notification.VISIBILITY_SECRET)
        .setShowWhen(false)
        .setAutoCancel(true)
        .setOnlyAlertOnce(true)
        .addAction(Notification.Action.Builder(null, "Skip", action(encounter, true, 1)).build())
        .addAction(Notification.Action.Builder(null, "Pause +30", action(encounter, false, 2)).build())
      if (Build.VERSION.SDK_INT >= 26) builder.setTimeoutAfter(timeout)
      manager.notify(ID, builder.build())
      true
    } catch (_: RuntimeException) { false }
  }

  fun clear() = manager.cancel(ID)

  private fun action(encounter: String, skip: Boolean, code: Int): PendingIntent {
    val intent = Intent(context, NudgeNotificationReceiver::class.java)
      .setIdentifierIfSupported(encounter)
      .putExtra("encounter", encounter).putExtra("skip", skip)
    return PendingIntent.getBroadcast(context, code, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_CANCEL_CURRENT)
  }

  private fun Intent.setIdentifierIfSupported(value: String): Intent =
    if (Build.VERSION.SDK_INT >= 29) setIdentifier(value) else this

  private companion object {
    const val CHANNEL = "hoosh-session-nudges"
    const val ID = 0x484E
  }
}

/** Actions are valid only for the still-visible service encounter. */
class NudgeNotificationReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val encounter = intent.getStringExtra("encounter") ?: return
    InterventionRuntime.get(context).service?.notificationAction(encounter, intent.getBooleanExtra("skip", true))
  }
}
