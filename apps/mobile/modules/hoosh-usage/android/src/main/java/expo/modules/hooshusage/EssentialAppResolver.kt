package expo.modules.hooshusage

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.telecom.InCallService
import android.telecom.TelecomManager

/** Narrow package visibility only. Never launch a dialer, inspect calls or request call permissions. */
@Suppress("DEPRECATION")
internal fun Context.essentialAppPolicy() = EssentialAppPolicy(packageName) {
  val pm = packageManager
  val packages = mutableSetOf<String>()
  fun handlers(intent: Intent) {
    pm.queryIntentActivities(intent, 0).mapNotNullTo(packages) { it.activityInfo?.packageName }
    pm.resolveActivity(intent, 0)?.activityInfo?.packageName?.let(packages::add)
  }
  handlers(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME))
  handlers(Intent(Settings.ACTION_SETTINGS))
  handlers(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
  handlers(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName")))
  handlers(Intent(Intent.ACTION_DELETE, Uri.parse("package:$packageName")))
  handlers(Intent(Intent.ACTION_DIAL))
  handlers(Intent(Intent.ACTION_DIAL, Uri.parse("tel:")))
  handlers(Intent("android.intent.action.DIAL_EMERGENCY"))
  pm.queryIntentServices(Intent(InCallService.SERVICE_INTERFACE), 0)
    .mapNotNullTo(packages) { it.serviceInfo?.packageName }
  getSystemService(TelecomManager::class.java)?.let { telecom ->
    telecom.defaultDialerPackage?.let(packages::add)
    if (Build.VERSION.SDK_INT >= 29) telecom.systemDialerPackage?.let(packages::add)
  }
  packages
}
