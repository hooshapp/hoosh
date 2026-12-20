package expo.modules.hooshusage

import android.net.Uri
import android.os.SystemClock
import java.io.IOException
import java.net.URL
import java.time.Instant
import java.time.LocalDate
import javax.net.ssl.HttpsURLConnection
import org.json.JSONObject

internal enum class GoogleSource(val scope: String) {
  CALENDAR("https://www.googleapis.com/auth/calendar.events.readonly"),
  TASKS("https://www.googleapis.com/auth/tasks.readonly");
}

internal data class DirectGoogleData(
  val events: List<CalendarNudgeEvent> = emptyList(),
  val dated: Map<String, Long> = emptyMap(),
  val tasks: List<String> = emptyList(),
  val checkedThrough: Long? = null,
)

/** The native client reads only the fields needed for local nudges and quest planning. */
internal class GoogleProviderReader(private val accessToken: String) {
  private val deadline = SystemClock.elapsedRealtime() + 15_000L

  fun read(source: GoogleSource): DirectGoogleData = when (source) {
    GoogleSource.CALENDAR -> calendar()
    GoogleSource.TASKS -> tasks()
  }

  private fun calendar(): DirectGoogleData {
    val now = Instant.now()
    val through = now.plusSeconds(24 * 60 * 60)
    val events = mutableListOf<CalendarNudgeEvent>()
    for (item in items("https://www.googleapis.com/calendar/v3/calendars/primary/events", mapOf(
      "timeMin" to now.toString(),
      "timeMax" to through.toString(),
      "singleEvents" to "true",
      "orderBy" to "startTime",
      "maxResults" to "100",
      "fields" to "items(summary,status,start(dateTime),end(dateTime),attendees(self,responseStatus)),nextPageToken",
    ))) {
      if (item.optString("status") == "cancelled") continue
      val attendees = item.optJSONArray("attendees")
      if ((0 until (attendees?.length() ?: 0)).any { index ->
        val attendee = attendees?.optJSONObject(index)
        attendee?.optBoolean("self") == true && attendee.optString("responseStatus") == "declined"
      }) continue
      val start = timestamp(item.optJSONObject("start")?.optString("dateTime")) ?: continue
      val end = timestamp(item.optJSONObject("end")?.optString("dateTime")) ?: continue
      if (start < end && end > now.toEpochMilli() && start < through.toEpochMilli()) {
        if (events.size == 512) throw IOException("Calendar result exceeds its bounds")
        events += CalendarNudgeEvent(start, end, title(item.opt("summary")))
      }
    }
    return DirectGoogleData(events = events, checkedThrough = through.toEpochMilli())
  }

  private fun tasks(): DirectGoogleData {
    val base = "https://tasks.googleapis.com/tasks/v1"
    val today = LocalDate.now()
    val dated = linkedMapOf<String, Long>()
    val undated = linkedSetOf<String>()
    for (list in items("$base/users/@me/lists", mapOf("maxResults" to "100", "fields" to "items(id),nextPageToken"))) {
      val id = list.optString("id").takeIf { it.isNotBlank() } ?: continue
      for (task in items("$base/lists/${Uri.encode(id)}/tasks", mapOf(
        "showCompleted" to "false", "showDeleted" to "false", "showHidden" to "false",
        "maxResults" to "100", "fields" to "items(title,status,due),nextPageToken",
      ))) {
        if (task.optString("status") != "needsAction") continue
        val name = title(task.opt("title")).takeIf { it.isNotEmpty() } ?: continue
        val due = task.optString("due")
        if (due.isEmpty()) {
          if (undated.size < 8) undated += name
        } else {
          val day = runCatching { LocalDate.parse(due.take(10)) }.getOrNull() ?: continue
          if (day <= today) {
            val end = day.plusDays(1).atStartOfDay(java.time.ZoneId.systemDefault()).toInstant().toEpochMilli() - 1
            dated[name] = minOf(dated[name] ?: end, end)
          }
        }
      }
    }
    return DirectGoogleData(dated = dated.entries.sortedWith(compareBy({ priorityRank(it.key) }, { it.value }))
      .take(8).associate { it.key to it.value }, tasks = (undated - dated.keys).take(8))
  }

  private fun items(url: String, params: Map<String, String>) = sequence {
    val seen = mutableSetOf<String>()
    var page = ""
    do {
      val uri = Uri.parse(url).buildUpon()
      params.forEach { (key, value) -> uri.appendQueryParameter(key, value) }
      if (page.isNotEmpty()) uri.appendQueryParameter("pageToken", page)
      val body = request(uri.build().toString())
      val values = body.optJSONArray("items")
      for (index in 0 until (values?.length() ?: 0)) values?.optJSONObject(index)?.let { yield(it) }
      page = body.optString("nextPageToken")
      if (page.isNotEmpty() && (!seen.add(page) || seen.size == 16)) throw IOException("Incomplete Google result")
    } while (page.isNotEmpty())
  }

  private fun request(url: String): JSONObject {
    val budget = (deadline - SystemClock.elapsedRealtime()).coerceAtMost(8_000).toInt()
    if (budget <= 0) throw IOException("Google request expired")
    val connection = URL(url).openConnection() as HttpsURLConnection
    return try {
      connection.instanceFollowRedirects = false
      connection.connectTimeout = budget
      connection.readTimeout = budget
      connection.setRequestProperty("Authorization", "Bearer $accessToken")
      val status = connection.responseCode
      if (status == 401) throw GoogleTokenExpired()
      if (status !in 200..299) throw IOException("Google request failed")
      connection.inputStream.bufferedReader().use { reader ->
        val body = StringBuilder()
        val buffer = CharArray(4096)
        while (true) {
          val amount = reader.read(buffer)
          if (amount < 0) break
          if (body.length + amount > 1_000_000 || SystemClock.elapsedRealtime() > deadline) throw IOException("Google result exceeds its bounds")
          body.append(buffer, 0, amount)
        }
        JSONObject(body.toString())
      }
    } finally {
      connection.disconnect()
    }
  }

  private fun timestamp(value: String?) = value?.let { runCatching { Instant.parse(it).toEpochMilli() }.getOrNull() }
  private fun title(value: Any?): String {
    val clean = (value as? String)?.replace(Regex("[\\s\\p{Cc}\\p{Cf}]+"), " ")?.trim().orEmpty()
    return clean.substring(0, clean.offsetByCodePoints(0, minOf(100, clean.codePointCount(0, clean.length))))
  }
}

internal class GoogleTokenExpired : IOException()
