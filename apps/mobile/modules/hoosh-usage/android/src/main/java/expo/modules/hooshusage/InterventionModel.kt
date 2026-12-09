package expo.modules.hooshusage

/** Finite windows plus an optional explicitly applied weekly plan; quest/reward policies are separate. All identities remain native. */
data class InterventionWindow(val reasonId: String, val startsAt: Long, val endsAt: Long, val apps: Set<String> = emptySet())
data class AppAllowance(val app: String, val reasonId: String, val revision: Int, val wallEnd: Long, val elapsedEnd: Long, val boot: Int)
data class SessionPolicy(val timezoneId: String, val sessionsPerDay: Int, val sessionSeconds: Int, val sharedBudget: Boolean = false)
data class AppSession(val app: String, val wallEnd: Long, val elapsedEnd: Long, val boot: Int, val seconds: Int, val id: String = java.util.UUID.randomUUID().toString(), val nudged: Boolean = false, val remainingMs: Long? = null, val runningSince: Long? = null, val usageGroup: String? = null, val nudgeQuarter: Int = 0)

enum class SessionNudgeKind { GOAL, QUEST, DINO, CALENDAR }

fun AppSession.nudgeKind(dinoNeedsCare: Boolean, hasCalendarEvent: Boolean = false): SessionNudgeKind =
  if (hasCalendarEvent) when (nudgeQuarter) {
    0 -> SessionNudgeKind.CALENDAR
    1 -> if (dinoNeedsCare) SessionNudgeKind.DINO else SessionNudgeKind.GOAL
    else -> if (dinoNeedsCare) SessionNudgeKind.GOAL else SessionNudgeKind.QUEST
  } else when (nudgeQuarter) {
    0 -> if (dinoNeedsCare) SessionNudgeKind.DINO else SessionNudgeKind.GOAL
    1 -> if (dinoNeedsCare) SessionNudgeKind.GOAL else SessionNudgeKind.QUEST
    else -> if (dinoNeedsCare) SessionNudgeKind.QUEST else SessionNudgeKind.GOAL
  }

internal const val CALENDAR_LOOKAHEAD_MS = 30 * 60_000L
data class CalendarNudgeEvent(val startsAt: Long, val endsAt: Long, val title: String) {
  fun line(now: Long): String = if (startsAt <= now) "Make time for $title, happening now." else "Coming up: $title. Put your phone down to get ready."
}

fun List<CalendarNudgeEvent>.calendarNudgeAt(now: Long): CalendarNudgeEvent? = asSequence()
  .filter { it.startsAt < it.endsAt && it.endsAt > now && it.startsAt <= now + CALENDAR_LOOKAHEAD_MS }
  .minByOrNull { it.startsAt }
data class DailySessions(val app: String, val day: String, val count: Int)
data class InterventionEvent(val id: String, val at: Long, val kind: String, val reasonId: String?, val revision: Int, val sessionIndex: Int? = null, val exhausted: Boolean? = null)
data class QuestReceipt(val revision: Int, val requestId: String, val enabled: Boolean)
data class InterventionPlan(val owner: String, val revision: Int, val selectionRevision: Int, val apps: Set<String>, val windows: List<InterventionWindow>, val policy: SessionPolicy, val weekly: WeeklyInstallation? = null, val quests: List<QuestInstallation> = emptyList(), val questReceipts: Map<String, QuestReceipt> = emptyMap(), val cancelledQuestReasons: Set<String> = emptySet())
data class InterventionRecord(val plan: InterventionPlan, val allowances: List<AppAllowance> = emptyList(), val events: List<InterventionEvent> = emptyList(), val sessions: List<AppSession> = emptyList(), val daily: List<DailySessions> = emptyList(), val discardedEventCount: Int = 0, val rewards: RewardState = RewardState())
class InterventionFailure(val code: String) : RuntimeException(code)
interface InterventionPersistence {
  fun read(): InterventionRecord?
  /** Account reads must not mistake archived history for a brand-new installation. */
  fun readForOwner(owner: String): InterventionRecord? = read()
  fun write(value: InterventionRecord)
  fun erase()
}
object InterventionValidation {
  fun require(value: Boolean, code: String = "ERR_INTERVENTION_INVALID") { if (!value) throw InterventionFailure(code) }
  fun owner(value: String) {
    try { SelectionDrafts.validateOwner(value) } catch (_: Exception) { throw InterventionFailure("ERR_INTERVENTION_OWNER") }
  }
  fun policy(value: SessionPolicy) {
    require(value.timezoneId in java.util.TimeZone.getAvailableIDs().toSet())
    require(value.sessionsPerDay in 1..1000 && value.sessionSeconds in 1..86400)
  }
  fun questPolicy(fields: Map<*, *>): SessionPolicy {
    require(fields.keys - "budgetScope" == setOf("timezoneId", "sessionsPerDay", "sessionSeconds"))
    val scope = fields["budgetScope"]
    require(scope == null || scope == "all_selected_apps")
    val timezone = fields["timezoneId"] as? String ?: throw InterventionFailure("ERR_INTERVENTION_INVALID")
    fun integer(key: String, max: Int): Int {
      val number = (fields[key] as? Number)?.toDouble() ?: throw InterventionFailure("ERR_INTERVENTION_INVALID")
      require(number in 1.0..max.toDouble() && number == number.toInt().toDouble())
      return number.toInt()
    }
    return SessionPolicy(timezone, integer("sessionsPerDay", 1000), integer("sessionSeconds", 86400), scope == "all_selected_apps").also(::policy)
  }
  fun windows(values: List<InterventionWindow>, limit: Int = 32) {
    require(values.size <= limit && values.map { it.reasonId }.toSet().size == values.size)
    values.forEach {
      require(it.reasonId.matches(Regex("[a-z0-9_-]{1,64}")))
      require(it.startsAt >= 0 && it.endsAt > it.startsAt && it.endsAt <= 8640000000000000L)
      require(it.endsAt - it.startsAt <= 7 * 86400000L)
    }
  }
}
