package expo.modules.hooshusage

import android.content.Context
import java.security.MessageDigest

/** Owner-scoped, local copy preference; it never installs or resumes protection. */
class NudgeToneStore(context: Context) {
  private val prefs = context.getSharedPreferences("hoosh-nudge-tone-v1", Context.MODE_PRIVATE)
  private fun key(owner: String): String {
    InterventionValidation.owner(owner)
    return MessageDigest.getInstance("SHA-256").digest(owner.toByteArray()).joinToString("") { "%02x".format(it) }
  }
  fun set(owner: String, tone: String) {
    InterventionValidation.require(tone in nudgeTones)
    InterventionValidation.require(prefs.edit().putString(key(owner), tone).commit(), "ERR_INTERVENTION_STORAGE")
  }
  fun activityLabel(activity: String?) = activity?.takeIf { it.startsWith("custom:") }?.removePrefix("custom:")?.trim() ?: activity?.let(activities::get).orEmpty()
  fun tone(owner: String?): String = owner?.let { prefs.getString(key(it), "Supportive") } ?: "Supportive"
  fun googleCalendarEnabled(owner: String): Boolean = prefs.getBoolean("${key(owner)}.googleCalendarV2", false)
  fun setGoogleCalendar(owner: String, enabled: Boolean) {
    val entry = "${key(owner)}.googleCalendarV2"
    val edit = prefs.edit()
    if (enabled) edit.putBoolean(entry, true) else edit.remove(entry)
    InterventionValidation.require(edit.commit(), "ERR_INTERVENTION_STORAGE")
  }
  fun notificationsEnabled(owner: String): Boolean = prefs.getBoolean("${key(owner)}.notifications", false)
  fun setNotifications(owner: String, enabled: Boolean) {
    val entry = "${key(owner)}.notifications"
    val edit = prefs.edit()
    if (enabled) edit.putBoolean(entry, true) else edit.remove(entry)
    InterventionValidation.require(edit.commit(), "ERR_INTERVENTION_STORAGE")
  }
  fun erase(owner: String) {
    val ownerKey = key(owner)
    InterventionValidation.require(prefs.edit().remove(ownerKey).remove("$ownerKey.name")
      .remove("$ownerKey.activity").remove("$ownerKey.googleCalendar").remove("$ownerKey.googleCalendarV2").remove("$ownerKey.notifications")
      .commit(), "ERR_INTERVENTION_STORAGE")
  }
  fun line(owner: String?, goal: String, session: AppSession, kind: SessionNudgeKind): String {
    val tone = tone(owner)
    val choices = when (kind) {
      SessionNudgeKind.CALENDAR -> return "You have something coming up. Put your phone down to get ready."
      SessionNudgeKind.DINO -> listOf("Dino needs care. Take a break to earn food credits.",
        "Dino is low on energy. Pause to help.", "Dino could use a meal. Step away for a bit.")
      SessionNudgeKind.QUEST -> listOf("Save a quest idea. Finish the quest for 50 credits.",
        "Try a Hoosh quest. Earn 50 credits when you finish.", "Pick a quest for your next break.")
      SessionNudgeKind.GOAL -> when (tone) {
        "Direct" -> listOf("Pause now and make time for $goal.", "Pick one next step for $goal.", "Put the phone down and make time for $goal.")
        "Playful" -> listOf("Plot twist: it’s time for $goal.", "Give $goal the next spot in your lineup.", "Let the feed wait. Make time for $goal.")
        "Intense" -> listOf("Protect the time you chose for $goal.", "Take the first step toward $goal now.", "Put the phone down and follow through on $goal.")
        else -> listOf("Take a little time for $goal.", "Think of one small way to make time for $goal.", "Take a breath and give yourself a little time for $goal.")
      }
    }
    val variation = Math.floorMod((session.usageGroup ?: session.id).hashCode(), choices.size)
    return choices[(variation + session.nudgeQuarter) % choices.size]
  }
  private val activities = mapOf("reading" to "reading", "gym" to "the gym", "arts_and_crafts" to "arts and crafts",
    "walking" to "a walk", "music" to "music", "cooking" to "cooking")
}
