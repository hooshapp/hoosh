package expo.modules.hooshusage

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.os.SystemClock
import android.provider.CalendarContract.Attendees
import android.provider.CalendarContract.Calendars
import android.provider.CalendarContract.Events
import android.provider.CalendarContract.Instances
import android.util.Log
import java.util.concurrent.Executors

/** Reads visible synced Google calendars. Event titles and timing stay in memory on this device. */
internal class GoogleCalendarNudges(private val context: Context, private val leases: InterventionLeases,
  private val direct: DirectGoogleConnections) {
  private data class Scope(val owner: String, val bridge: String)
  private data class Read(val scope: Scope, val elapsed: Long)
  private data class Snapshot(val read: Read, val events: List<CalendarNudgeEvent>)
  private data class Occurrence(val start: Long, val end: Long, val title: String)

  private val store = NudgeToneStore(context)
  private val worker = Executors.newSingleThreadExecutor()
  private val lock = Any()
  private var pending: Read? = null
  private var snapshot: Snapshot? = null

  fun settings(owner: String, token: String, enabled: Boolean?): String {
    leases.check(owner, token)
    if (enabled == false) {
      updatePreference(owner, token, false)
      clear(owner)
      return "off"
    }
    if (enabled == null && !store.googleCalendarEnabled(owner)) return "off"
    if (!hasPermission()) return "permission"
    val calendars = calendarIds() ?: return "unavailable"
    if (calendars.isEmpty()) return "sync_required"
    if (enabled == true) updatePreference(owner, token, true)
    event(owner, System.currentTimeMillis())
    return "connected"
  }

  private fun updatePreference(owner: String, token: String, enabled: Boolean) = synchronized(leases) {
    leases.check(owner, token)
    store.setGoogleCalendar(owner, enabled)
  }

  fun clear(owner: String) = synchronized(lock) {
    if (pending?.scope?.owner == owner) pending = null
    if (snapshot?.read?.scope?.owner == owner) snapshot = null
  }

  fun clearBridge(bridge: String) = synchronized(lock) {
    if (pending?.scope?.bridge == bridge) pending = null
    if (snapshot?.read?.scope?.bridge == bridge) snapshot = null
  }

  fun event(owner: String, now: Long): CalendarNudgeEvent? {
    val directEvents = direct.context(owner).events
    return (syncedEvents(owner) + directEvents).filter { it.title.isNotEmpty() }.calendarNudgeAt(now)
      ?.let { it.copy(title = boundedTitle(it.title, 60)) }
  }

  fun task(owner: String, session: AppSession): String? {
    val tasks = direct.context(owner).tasks
    return tasks.takeIf { it.isNotEmpty() }?.let {
      boundedTitle(it[Math.floorMod((session.usageGroup ?: session.id).hashCode(), it.size)], 60)
    }
  }

  private fun syncedEvents(owner: String): List<CalendarNudgeEvent> {
    val scope = leases.shieldBridge(owner)?.let { Scope(owner, it) }
    if (scope == null || !hasPermission() || !store.googleCalendarEnabled(owner)) {
      clear(owner)
      return emptyList()
    }
    val elapsed = SystemClock.elapsedRealtime()
    val events = synchronized(lock) {
      val cached = snapshot?.takeIf { it.read.scope == scope && elapsed - it.read.elapsed < 60_000 }
      if (cached == null && pending == null) {
        val read = Read(scope, elapsed)
        pending = read
        worker.execute { refresh(read) }
      }
      cached?.events.orEmpty()
    }
    return events
  }

  private fun refresh(read: Read) {
    val (owner, bridge) = read.scope
    val events = runCatching {
      if (leases.shieldBridge(owner) == bridge && hasPermission() && store.googleCalendarEnabled(owner)) {
        events(System.currentTimeMillis())
      } else emptyList()
    }.getOrDefault(emptyList())
    synchronized(lock) {
      if (pending === read) {
        snapshot = Snapshot(read, events)
        pending = null
      }
    }
  }

  private fun hasPermission() = context.checkSelfPermission(Manifest.permission.READ_CALENDAR) == PackageManager.PERMISSION_GRANTED

  private fun calendarIds(): Set<Long>? = try {
    context.contentResolver.query(
      Calendars.CONTENT_URI, arrayOf(Calendars._ID),
      "${Calendars.ACCOUNT_TYPE} = ? AND ${Calendars.VISIBLE} = 1 AND ${Calendars.SYNC_EVENTS} = 1",
      arrayOf("com.google"), null,
    )?.use { rows -> buildSet { while (rows.moveToNext()) add(rows.getLong(0)) } }
  } catch (_: RuntimeException) {
    null
  }

  fun questPlanningContext(owner: String, token: String): Map<String, Any> {
    leases.check(owner, token)
    val now = System.currentTimeMillis()
    val through = now + 3 * 60 * 60_000L
    val synced = if (hasPermission() && store.googleCalendarEnabled(owner)) readOccurrences(now, through) else null
    leases.check(owner, token)
    val google = direct.context(owner)
    val local = synced?.takeIf { hasPermission() && store.googleCalendarEnabled(owner) }
    val occurrences = (local.orEmpty() + google.events.filter { it.startsAt < through && it.endsAt > now }
      .map { Occurrence(it.startsAt, it.endsAt, it.title) }).distinct()
    val checkedThrough = if (local != null) minOf(through, google.checkedThrough ?: through)
      else google.checkedThrough?.let { minOf(through, it) }
    val next = occurrences.filter { it.start > now && it.title.isNotEmpty() }.minByOrNull { it.start }
    return buildMap {
      put("windows", occurrences.map { listOf(it.start, it.end) })
      put("calendarChecked", checkedThrough != null && checkedThrough > now)
      checkedThrough?.takeIf { it > now }?.let { put("checkedThrough", it) }
      next?.let { put("event", mapOf("startsAt" to it.start, "title" to boundedTitle(it.title, 100))) }
      google.tasks.firstOrNull()?.let { put("task", it) }
    }
  }

  private fun events(now: Long): List<CalendarNudgeEvent> =
    readOccurrences(now, now + CALENDAR_LOOKAHEAD_MS).orEmpty().asSequence()
      .filter { it.title.isNotEmpty() }.take(64)
      .map { CalendarNudgeEvent(it.start, it.end, boundedTitle(it.title, 60)) }.toList()

  private fun boundedTitle(title: String, limit: Int): String =
    title.substring(0, title.offsetByCodePoints(0, minOf(title.codePointCount(0, title.length), limit)))

  private fun readOccurrences(now: Long, through: Long): List<Occurrence>? {
    val calendars = calendarIds().orEmpty()
    if (calendars.isEmpty()) return null
    return try {
      Instances.query(
        context.contentResolver,
        arrayOf(Instances.BEGIN, Instances.END, Instances.CALENDAR_ID, Instances.ALL_DAY, Instances.STATUS, Instances.SELF_ATTENDEE_STATUS, Instances.TITLE),
        now, through,
      )?.use { rows ->
        buildList {
          while (rows.moveToNext()) {
            val start = rows.getLong(0)
            val end = rows.getLong(1)
            if (end <= now || start >= end || rows.getLong(2) !in calendars || rows.getInt(3) != 0 ||
              rows.getInt(4) == Events.STATUS_CANCELED || rows.getInt(5) == Attendees.ATTENDEE_STATUS_DECLINED) continue
            if (size == 512) return null
            val title = rows.getString(6)?.replace(Regex("[\\s\\p{Cc}\\p{Cf}]+"), " ")?.trim().orEmpty()
            add(Occurrence(start, end, title))
          }
        }
      }
    } catch (error: RuntimeException) {
      Log.w("HooshCalendar", "Calendar instances unavailable (${error.javaClass.simpleName})")
      null
    }
  }
}
