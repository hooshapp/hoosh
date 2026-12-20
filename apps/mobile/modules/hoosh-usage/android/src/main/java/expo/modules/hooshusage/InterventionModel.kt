package expo.modules.hooshusage

/** Finite windows plus an optional explicitly applied weekly plan; quest/reward policies are separate. All identities remain native. */
data class InterventionWindow(val reasonId: String, val startsAt: Long, val endsAt: Long, val apps: Set<String> = emptySet())
data class AppAllowance(val app: String, val reasonId: String, val revision: Int, val wallEnd: Long, val elapsedEnd: Long, val boot: Int)
data class SessionPolicy(val timezoneId: String, val sessionsPerDay: Int, val sessionSeconds: Int, val sharedBudget: Boolean = false)
data class AppSession(val app: String, val wallEnd: Long, val elapsedEnd: Long, val boot: Int, val seconds: Int, val id: String = java.util.UUID.randomUUID().toString(), val nudged: Boolean = false, val remainingMs: Long? = null, val runningSince: Long? = null, val usageGroup: String? = null, val nudgeQuarter: Int = 0)

enum class SessionNudgeKind { GOAL, QUEST, DINO, CALENDAR }

// nudgeQuarter is the persisted checkpoint count, including for older installations.
fun AppSession.reachedCheckpoints(left: Long): Int {
  val used = seconds * 1000L - left
  // Preserve sub-two-minute Android sessions that use fractional checkpoints.
  if (seconds < 120) return (used / (seconds * 250L)).toInt().coerceIn(0, 3)
  val count = minOf(8, 2 + seconds / 300, seconds / 60 - 1)
  val divisor = (count + 1) * 60
  return (1..count).count { slot -> used >= ((seconds * slot + divisor / 2) / divisor) * 60000L }
}

fun AppSession.nudgeKind(dinoNeedsCare: Boolean, priorityCount: Int = 0, hasTask: Boolean = false): SessionNudgeKind {
  val slot = nudgeQuarter - priorityCount
  if (slot < 0) return SessionNudgeKind.CALENDAR
  // Keep each checkpoint stable across a Feed or health refresh. Only the Dino slot changes.
  val pool = mutableListOf(SessionNudgeKind.GOAL, SessionNudgeKind.QUEST, SessionNudgeKind.DINO)
  if (hasTask) pool.add(SessionNudgeKind.CALENDAR)
  val random = kotlin.random.Random((usageGroup ?: id).hashCode())
  var previous: SessionNudgeKind? = null
  repeat(1 + slot / pool.size) {
    pool.shuffle(random)
    if (pool.size > 2 && pool.first() == previous) java.util.Collections.swap(pool, 0, 1)
    previous = pool.last()
  }
  val kind = pool[slot % pool.size]
  return if (kind == SessionNudgeKind.DINO && !dinoNeedsCare) SessionNudgeKind.GOAL else kind
}

private val highPriority = Regex("""\b(assignments?|homework|coursework|exams?|quiz(?:zes)?|midterms?|test prep|study (?:group|session)|meetings?|interviews?|deadlines?|submit)\b""", RegexOption.IGNORE_CASE)
fun priorityRank(title: String) = if (highPriority.containsMatchIn(title)) 0 else 1

internal const val CALENDAR_LOOKAHEAD_MS = 24 * 60 * 60_000L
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

data class NudgeItem(val title: String, val line: String, val at: Long = Long.MAX_VALUE) {
  fun key() = java.util.UUID.nameUUIDFromBytes("$at|${title.lowercase()}".toByteArray())
}
data class NudgeCandidates(val priority: List<NudgeItem>, val tasks: List<String>) {
  fun item(session: AppSession): NudgeItem? {
    if (tasks.isEmpty()) return null
    val index = Math.floorMod((session.usageGroup ?: session.id).hashCode() + session.nudgeQuarter, tasks.size)
    val title = tasks[index]
    return NudgeItem(title, "Still on your list: $title. Ready to start?")
  }

  companion object {
    fun from(now: Long, events: List<CalendarNudgeEvent>, dated: Map<String, Long>, tasks: List<String>): NudgeCandidates {
      val tomorrow = java.time.Instant.ofEpochMilli(now).atZone(java.time.ZoneId.systemDefault())
        .toLocalDate().plusDays(1).atStartOfDay(java.time.ZoneId.systemDefault()).toInstant().toEpochMilli()
      val blocks = events.filter { it.title.isNotBlank() && it.startsAt < it.endsAt && it.endsAt > now &&
        it.startsAt < tomorrow }
        .map { NudgeItem(it.title, it.line(now), it.startsAt) }
      val due = dated.filterValues { it < tomorrow }.map { (title, deadline) ->
        val lead = if (deadline < now) "Still open" else "Due today"
        NudgeItem(title, "$lead: $title. Ready to start?", deadline)
      }
      val ranked = (blocks + due).distinctBy { it.key() }.sortedWith(compareBy({ priorityRank(it.title) }, { it.at }))
      return NudgeCandidates(ranked, tasks.filter { task -> ranked.none { it.title.equals(task, true) } })
    }
  }
}

// Keep only fingerprints in the service so a refresh or an event ending cannot skip the next event.
class ScheduledNudgeHistory {
  private val recent = linkedMapOf<String, MutableMap<Int, java.util.UUID>>()
  fun scheduledCount(session: AppSession) = recent[session.usageGroup ?: session.id]?.size ?: 0

  fun choose(session: AppSession, candidates: NudgeCandidates): NudgeItem? {
    val seen = recent.getOrPut(session.usageGroup ?: session.id) { mutableMapOf() }
    if (recent.size > 32) recent.remove(recent.keys.first())
    val slot = session.nudgeQuarter
    return candidates.priority.firstOrNull { item ->
      val key = item.key()
      seen[slot]?.let { it == key } ?: (key !in seen.values)
    }?.also { seen[slot] = it.key() }
  }
}
