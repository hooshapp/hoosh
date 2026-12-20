package expo.modules.hooshusage

/** A missing snapshot is never permission to cover a window. Also applies to pre-upgrade plans. */
class EssentialAppPolicy(self: String, private val resolve: () -> Set<String>) {
  private val builtIns = setOf(
    self, "android", "com.android.systemui", "com.android.settings", "com.android.phone",
    "com.android.server.telecom", "com.android.dialer", "com.google.android.dialer",
    "com.android.incallui", "com.android.emergency", "com.google.android.apps.safetyhub",
    "com.android.permissioncontroller", "com.google.android.permissioncontroller",
    "com.android.packageinstaller", "com.google.android.packageinstaller",
  )

  fun exclusions(): Set<String> = builtIns + resolve()

  // Worker only. Re-resolve on every foreground transition, including returning from Settings.
  private var generation = -1L
  private var expires = 0L
  private var excluded: Set<String>? = null
  fun foreground(app: String?, token: Long, elapsed: Long): String? {
    if (app.isNullOrBlank() || app in builtIns) return null
    if (generation != token || elapsed >= expires) {
      excluded = try { exclusions() } catch (_: Exception) { null }
      generation = token
      expires = elapsed + if (excluded == null) 1000L else 15000L
    }
    return app.takeIf { excluded?.contains(it) == false }
  }
}
