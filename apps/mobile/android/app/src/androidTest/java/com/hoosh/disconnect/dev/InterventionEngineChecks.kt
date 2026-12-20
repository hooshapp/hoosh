package com.hoosh.disconnect.dev

import expo.modules.hooshusage.*

/** Native pure-controller and actual AtomicFile evidence; no user account or installed-app mutation. */
internal object InterventionEngineChecks {
  private const val A = "qa-development:00000000-0000-4000-8000-000000000021"
  private const val B = "qa-development:00000000-0000-4000-8000-000000000022"
  private const val APP = "synthetic.alpha"
  private const val OTHER = "synthetic.beta"
  var lastCase = 0
    private set
  private class Memory : InterventionPersistence {
    var value: InterventionRecord? = null
    var fail = false
    override fun read() = value
    override fun write(value: InterventionRecord) { if (fail) throw InterventionFailure("ERR_INTERVENTION_STORAGE"); this.value = value }
    override fun erase() { if (fail) throw InterventionFailure("ERR_INTERVENTION_STORAGE"); value = null }
  }
  private fun failure(code: String, action: () -> Unit) {
    try { action(); error("Expected failure") } catch (e: InterventionFailure) { check(e.code == code) }
  }
  private fun fixture(windows: List<InterventionWindow> = listOf(InterventionWindow("one", 1000, 900000)), policy: SessionPolicy = SessionPolicy("UTC", 2, 10)): Pair<Memory, InterventionEngine> {
    val disk = Memory(); val engine = InterventionEngine(disk)
    engine.install(A, 0, 1, SavedSelection(1, setOf(APP, OTHER)), windows, policy, 1000)
    return disk to engine
  }
  fun run(): Int {
    var count = 0; lastCase = 0
    fun case(action: () -> Unit) { lastCase = count + 1; action(); count++ }
    case {
      var roles = setOf("vendor.home", "vendor.calls", "vendor.settings", "vendor.emergency")
      val safety = EssentialAppPolicy("hoosh") { roles }
      val (_, e) = fixture()
      for (essential in roles + setOf("hoosh", "android", "com.android.settings", "com.android.systemui", "com.android.phone")) {
        check(essential in safety.exclusions() && safety.foreground(essential, 1, 100) == null)
      }
      check(safety.foreground(APP, 1, 100) == APP && e.needed(e.read(A)!!, APP, 2000, 1000, 1).isNotEmpty())
      roles = roles + APP
      check(safety.foreground(APP, 2, 101) == null) // Old rule, newly selected dialer.
      roles = roles + OTHER
      check(safety.foreground(OTHER, 2, 16000) == null)
      check(EssentialAppPolicy("hoosh") { error("unavailable") }.foreground(APP, 1, 100) == null)
    }
    case {
      val (disk, e) = fixture(listOf(InterventionWindow("one", 1000, 172800000)), SessionPolicy("UTC", 1, 900, sharedBudget = true))
      val started = e.allow(A, 1, APP, 2000, 1000, 1, activeUse = true)
      val batch = RewardSignals.wireEvents(started.rewards)
      check(batch.single()["session_minutes"] == 15 && batch.single()["exhausted"] == false)
      val legacy = started.rewards.copy(events = started.rewards.events.map { it.copy(sessionMinutes = null) })
      check("session_minutes" !in RewardSignals.wireEvents(legacy).single())
      for (i in 1..180) e.activeForeground(APP, 2000L + i * 1000, 1000L + i * 1000, 1)
      check(e.nudge(e.read(A)!!, APP, 182000, 181000, 1) != null)
      e.dismissNudge(A, 1, APP, 182000, java.util.UUID.randomUUID().toString())
      e.activeForeground(null, 183000, 182000, 1)
      val resumed = e.allow(A, 1, OTHER, 184000, 183000, 1, activeUse = true)
      check(resumed.rewards.events.map { it.kind } == listOf("allowance", "nudge_skipped") && !resumed.rewards.exhausted)
      val restarted = InterventionEngine(disk)
      failure("ERR_INTERVENTION_EXHAUSTED") { restarted.allow(A, 1, APP, 905000, 904000, 2) }
      val pending = restarted.read(A)!!.rewards
      val replay = RewardSignals.wireEvents(pending)
      check(replay.take(1) == batch && "session_minutes" !in replay.last())
      restarted.acknowledgeRewards(A, pending.installation, pending.events.last().sequence)
      check(restarted.read(A)!!.rewards.events.isEmpty())
    }
    case {
      val legacy = mapOf("timezoneId" to "UTC", "sessionsPerDay" to 2.0, "sessionSeconds" to 60.0)
      check(InterventionValidation.questPolicy(legacy) == SessionPolicy("UTC", 2, 60))
      check(InterventionValidation.questPolicy(legacy + ("budgetScope" to "all_selected_apps")) == SessionPolicy("UTC", 2, 60, sharedBudget = true))
      failure("ERR_INTERVENTION_INVALID") { InterventionValidation.questPolicy(legacy + ("budgetScope" to "global")) }
      failure("ERR_INTERVENTION_INVALID") { InterventionValidation.questPolicy(legacy + ("sessionSeconds" to 60.5)) }
      failure("ERR_INTERVENTION_INVALID") { InterventionValidation.questPolicy(legacy + ("unexpected" to true)) }
    }
    case { val (_, e) = fixture(); check(e.read(A)!!.plan.revision == 1 && e.read(A)!!.plan.apps.size == 2) }
    case { val (_, e) = fixture(); failure("ERR_INTERVENTION_CONFLICT") { e.install(A, 0, 2, SavedSelection(1, setOf(APP)), emptyList(), SessionPolicy("UTC", 2, 10), 1000) }; check(e.read(A)!!.plan.revision == 1) }
    case { val (_, e) = fixture(); failure("ERR_INTERVENTION_OWNER") { e.read(B) }; failure("ERR_INTERVENTION_OWNER") { e.erase(B) }; check(e.read(A) != null) }
    case { failure("ERR_INTERVENTION_OWNER") { InterventionEngine(Memory()).read("anonymous") } }
    case { val (d, e) = fixture(); d.fail = true; failure("ERR_INTERVENTION_STORAGE") { e.cancel(A, 1, null, 1000) }; check(d.value!!.plan.windows.size == 1) }
    case { val (_, e) = fixture(); val r = e.read(A)!!; check(e.needed(r, APP, 999, 1, 1).isEmpty()); check(e.needed(r, APP, 1000, 1, 1).size == 1); check(e.needed(r, APP, 900000, 1, 1).isEmpty()) }
    case { val (_, e) = fixture(); check(e.needed(e.read(A)!!, "synthetic.other", 2000, 100, 1).isEmpty()) }
    case { val (_, e) = fixture(); val r = e.allow(A, 1, APP, 2000, 1000, 1); check(e.needed(r, APP, 3000, 2000, 1).isEmpty()); check(r.daily.single().count == 1) }
    case { val (_, e) = fixture(); val r = e.allow(A, 1, APP, 2000, 1000, 1); check(e.needed(r, APP, 12000, 11000, 1).size == 1) }
    case { val (_, e) = fixture(); val r = e.allow(A, 1, APP, 2000, 1000, 1); check(e.needed(r, OTHER, 3000, 2000, 1).size == 1) }
    case { val (_, e) = fixture(); e.allow(A, 1, APP, 2000, 1000, 1); val r = e.allow(A, 1, OTHER, 3000, 2000, 1); check(r.sessions.size == 2 && r.daily.all { it.count == 1 }); check(r.sessions.first { it.app == APP }.wallEnd == 12000L) }
    case { val (_, e) = fixture(); e.allow(A, 1, APP, 2000, 1000, 1); val r = e.allow(A, 1, APP, 12000, 11000, 1); check(r.daily.single().count == 2); check(r.events.last().exhausted == false) }
    case { val (_, e) = fixture(); e.allow(A, 1, APP, 2000, 1000, 1); e.allow(A, 1, APP, 12000, 11000, 1); failure("ERR_INTERVENTION_EXHAUSTED") { e.allow(A, 1, APP, 22000, 21000, 1) }; check(e.read(A)!!.daily.single().count == 2) }
    case { val (_, e) = fixture(); val r = e.allow(A, 1, APP, 2000, 1000, 1); check(e.needed(r, APP, 3000, 2000, 2).size == 1) }
    case { val (_, e) = fixture(); val r = e.allow(A, 1, APP, 2000, 1000, 1); check(e.needed(r, APP, 1500, 2000, 1).size == 1) }
    case { val (_, e) = fixture(); val r = e.allow(A, 1, APP, 2000, 1000, 1); check(e.needed(r, APP, 3000, 11000, 1).size == 1) }
    case {
      val (_, e) = fixture(listOf(InterventionWindow("one", 1000, 900000), InterventionWindow("two", 1000, 900000)))
      val r = e.allow(A, 1, APP, 2000, 1000, 1); check(r.allowances.size == 2 && r.daily.single().count == 1 && r.events.count { it.kind == "override_selected" } == 1)
    }
    case {
      val (_, e) = fixture(listOf(InterventionWindow("one", 1000, 900000), InterventionWindow("two", 4000, 900000)))
      e.allow(A, 1, APP, 2000, 1000, 1); check(e.needed(e.read(A)!!, APP, 4000, 3000, 1).single().reasonId == "two")
      val r = e.allow(A, 1, APP, 4000, 3000, 1); check(r.daily.single().count == 1 && r.sessions.single().wallEnd == 12000L && r.events.last().sessionIndex == null)
    }
    case {
      val (_, e) = fixture(listOf(InterventionWindow("one", 1000, 900000), InterventionWindow("two", 1000, 900000)))
      e.allow(A, 1, APP, 2000, 1000, 1); val r = e.cancel(A, 1, "one", 3000)
      check(r.plan.windows.single().reasonId == "two" && e.needed(r, APP, 4000, 3000, 1).isEmpty())
    }
    case { val (_, e) = fixture(); val r = e.cancel(A, 1, null, 2000); check(r.plan.revision == 2 && r.plan.windows.isEmpty()) }
    case { val (_, e) = fixture(); failure("ERR_INTERVENTION_CONFLICT") { e.allow(A, 2, APP, 2000, 1000, 1) } }
    case {
      val (_, e) = fixture(listOf(InterventionWindow("one", 1000, 900000), InterventionWindow("future", 5000, 900000)))
      val r = e.install(A, 1, 2, SavedSelection(2, setOf(OTHER)), listOf(InterventionWindow("one", 1000, 900000), InterventionWindow("future", 5000, 900000)), SessionPolicy("UTC", 2, 10), 2000)
      check(APP in r.plan.windows.first().apps && APP !in r.plan.windows.last().apps)
    }
    case {
      val (_, e) = fixture(); e.allow(A, 1, APP, 2000, 1000, 1)
      val r = e.install(A, 1, 2, SavedSelection(1, setOf(APP)), listOf(InterventionWindow("one", 1000, 900000)), SessionPolicy("UTC", 4, 5), 3000)
      check(r.sessions.single().wallEnd == 12000L && r.daily.single().count == 1 && e.needed(r, APP, 4000, 3000, 1).isEmpty())
    }
    case {
      val (_, e) = fixture(); failure("ERR_INTERVENTION_TIMEZONE_MIGRATION") { e.install(A, 1, 2, SavedSelection(1, setOf(APP)), emptyList(), SessionPolicy("America/New_York", 2, 10), 2000) }
    }
    case {
      val (_, e) = fixture(listOf(InterventionWindow("day", 0, 172800000)), SessionPolicy("UTC", 1, 10))
      e.allow(A, 1, APP, 86395000, 1000, 1)
      check(e.needed(e.read(A)!!, APP, 86401000, 7000, 1).isEmpty())
      val r = e.allow(A, 1, APP, 86405000, 11000, 1); check(r.daily.single().day == "1970-01-02" && r.daily.single().count == 1 && r.events.last().exhausted == false)
    }
    case {
      val (_, e) = fixture(listOf(InterventionWindow("day", 0, 172800000)), SessionPolicy("UTC", 1, 1))
      e.allow(A, 1, APP, 86401000, 1000, 1)
      failure("ERR_INTERVENTION_EXHAUSTED") { e.allow(A, 1, APP, 86399000, 3000, 1) }
      val r = e.read(A)!!
      check(r.daily.single().day == "1970-01-02" && r.daily.single().count == 1)
    }
    case {
      val (_, e) = fixture(listOf(InterventionWindow("day", 0, 172800000)), SessionPolicy("America/New_York", 1, 1))
      val r = e.allow(A, 1, APP, 1000, 1000, 1); check(r.daily.single().day == "1969-12-31")
    }
    case {
      val (_, e) = fixture(); val before = e.read(A)!!.events; check(e.read(A)!!.events == before)
      e.acknowledge(A, before.map { it.id }); check(e.read(A)!!.events.isEmpty()); e.acknowledge(A, before.map { it.id }); check(e.read(A)!!.events.isEmpty())
    }
    case {
      val (d, e) = fixture(); repeat(255) { e.action(A, 1, "shield_presented", 2000) }
      check(d.value!!.events.size == 256); val old = d.value
      val allowed = e.allow(A, 1, APP, 2000, 1000, 1)
      check(allowed.events.size == 256 && allowed.discardedEventCount == 1 && allowed.sessions.isNotEmpty())
      check(old!!.discardedEventCount == 0 && e.needed(allowed, APP, 2001, 1001, 1).isEmpty())
    }
    case { val (_, e) = fixture(); e.erase(A); check(e.read(A) == null); e.erase(A); check(e.read(B) == null) }
    case { failure("ERR_INTERVENTION_INVALID") { InterventionValidation.windows(listOf(InterventionWindow("one", 2, 1))) }; failure("ERR_INTERVENTION_INVALID") { InterventionValidation.policy(SessionPolicy("Missing/Zone", 1, 1)) } }
    case { failure("ERR_INTERVENTION_INVALID") { InterventionValidation.windows(listOf(InterventionWindow("one", 1, 2), InterventionWindow("one", 1, 2))) } }
    for ((first, second) in listOf("2026-03-08T06:59:59Z" to "2026-03-08T07:00:01Z", "2026-11-01T05:30:00Z" to "2026-11-01T06:30:00Z")) case {
      val format = java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", java.util.Locale.US).apply { timeZone = java.util.TimeZone.getTimeZone("UTC") }
      val start = format.parse(first)!!.time; val end = format.parse(second)!!.time
      val (_, e) = fixture(listOf(InterventionWindow("dst", start - 1000, end + 10000)), SessionPolicy("America/New_York", 2, 1))
      e.allow(A, 1, APP, start, 1000, 1); val r = e.allow(A, 1, APP, end, 1000 + end - start, 1)
      check(r.daily.single().count == 2 && r.events.last().exhausted == false)
    }
    case { val (d, e) = fixture(); e.allow(A, 1, APP, 2000, 1000, 1); check(InterventionEngine(d).read(A) == e.read(A)) }
    case {
      val leases = InterventionLeases(); val bridge = leases.bridge(); val a = leases.open(bridge, A); val b = leases.open(bridge, B)
      leases.end(A, false); failure("ERR_INTERVENTION_LEASE_EXPIRED") { leases.check(A, a) }; leases.check(B, b)
    }
    case {
      val leases = InterventionLeases(); val bridge = leases.bridge(); val old = leases.open(bridge, A)
      leases.end(A, true); failure("ERR_INTERVENTION_LEASE_EXPIRED") { leases.open(bridge, A) }
      failure("ERR_INTERVENTION_CLEANUP_PENDING") { leases.end(A, false) }; leases.erased(A)
      val next = leases.open(bridge, A); leases.check(A, next); failure("ERR_INTERVENTION_LEASE_EXPIRED") { leases.check(A, old) }
    }
    case {
      val leases = InterventionLeases(); val one = leases.bridge(); val two = leases.bridge()
      val old = leases.open(one, A); val next = leases.open(two, A); leases.close(one)
      failure("ERR_INTERVENTION_LEASE_EXPIRED") { leases.check(A, old) }; leases.check(A, next)
      failure("ERR_INTERVENTION_LEASE_EXPIRED") { leases.open(one, A) }
    }
    case {
      val leases = InterventionLeases(); val bridge = leases.bridge(); val token = leases.open(bridge, A)
      leases.release(B, token); leases.check(A, token); leases.release(A, token); leases.release(A, token)
      failure("ERR_INTERVENTION_LEASE_EXPIRED") { leases.check(A, token) }
    }
    case {
      val leases = InterventionLeases(); val bridge = leases.bridge(); repeat(8) { leases.open(bridge, A) }
      failure("ERR_INTERVENTION_BUSY") { leases.open(bridge, B) }; leases.close(bridge)
      val replacement = leases.bridge(); leases.open(replacement, B)
    }
    case {
      val snapshot = InterventionProtectionSnapshot.read(null, true, true, false, 1000)
      val status = snapshot["status"] as Map<*, *>
      check(status["state"] == "inactive" && status["installedRevision"] == null)
      check((status["installedReasonIds"] as List<*>).isEmpty())
    }
    case {
      val (disk, _) = fixture()
      for ((now, state) in listOf(999L to "inactive", 1000L to "active", 900000L to "inactive")) {
        val snapshot = InterventionProtectionSnapshot.read(disk.value, true, true, false, now)
        val status = snapshot["status"] as Map<*, *>
        check(status["state"] == state && status["installedRevision"] == 1)
        check(status["installedReasonIds"] == listOf("one"))
        check(!snapshot.toString().contains(APP))
      }
    }
    case {
      val (disk, _) = fixture()
      for ((consent, auth) in listOf(false to "not_requested", true to "denied")) {
        val snapshot = InterventionProtectionSnapshot.read(disk.value, false, consent, false, 1000)
        val status = snapshot["status"] as Map<*, *>
        check(snapshot["authorization"] == auth && status["authorization"] == auth)
        check(status["state"] == "needs_permission" && status["installedRevision"] == 1)
      }
    }
    case {
      val (disk, _) = fixture()
      val snapshot = InterventionProtectionSnapshot.read(disk.value, true, true, true, 1000)
      check((snapshot["status"] as Map<*, *>)["state"] == "failed")
      val caps = snapshot["capabilities"] as Map<*, *>
      check(caps["mode"] == "overlay" && caps["supportsUsageThreshold"] == false)
      check(caps["selectionUI"] == "unavailable" && caps["supportsAdvanceWarning"] == false)
    }
    case {
      val (d, e) = fixture(policy = SessionPolicy("UTC", 1, 10, true))
      val first = e.allow(A, 1, APP, 2000, 1000, 1)
      val switched = e.allow(A, 1, OTHER, 5000, 4000, 1)
      check(switched.sessions.first { it.app == OTHER }.elapsedEnd == first.sessions.single().elapsedEnd)
      check(switched.daily.first { it.app == "__hoosh_shared_budget_v1__" }.count == 1)
      val restored = InterventionEngine(d)
      failure("ERR_INTERVENTION_EXHAUSTED") { restored.allow(A, 1, OTHER, 12000, 11000, 1) }
      check(restored.read(A)!!.daily.first { it.app == "__hoosh_shared_budget_v1__" }.count == 1)
    }
    case {
      val (_, e) = fixture(policy = SessionPolicy("UTC", 1, 10))
      e.allow(A, 1, APP, 2000, 1000, 1)
      e.install(A, 1, 2, SavedSelection(1, setOf(APP, OTHER)), listOf(InterventionWindow("one",1000,900000)), SessionPolicy("UTC",1,10,true), 13000)
      failure("ERR_INTERVENTION_EXHAUSTED") { e.allow(A, 2, OTHER, 13000, 12000, 1) }
    }
    case {
      val (_, e) = fixture(policy = SessionPolicy("UTC", 2, 60))
      val first = e.allow(A, 1, APP, 2000, 1000, 1, activeUse = true)
      e.activeForeground(APP, 3000, 2000, 1)
      e.activeForeground(null, 4000, 3000, 1)
      val paused = e.read(A)!!
      check(paused.sessions.single().remainingMs == 58000L && paused.allowances.isEmpty())
      e.activeForeground(null, 120000, 119000, 1)
      check(e.read(A)!!.sessions.single().remainingMs == 58000L)
      val resumed = e.allow(A, 1, APP, 120000, 119000, 1, activeUse = true)
      check(resumed.sessions.single().id == first.sessions.single().id && resumed.daily.single().count == 1)
      check(resumed.sessions.single().remainingMs == 58000L)
    }
    case {
      val (_, e) = fixture(policy = SessionPolicy("UTC", 2, 60))
      e.allow(A, 1, APP, 2000, 1000, 1, activeUse = true)
      for (i in 1..15) e.activeForeground(APP, 2000L + i * 1000, 1000L + i * 1000, 1)
      check(e.nudge(e.read(A)!!, APP, 17000, 16000, 1) != null)
      e.dismissNudge(A, 1, APP)
      check(e.nudge(e.read(A)!!, APP, 17000, 16000, 1) == null)
      for (i in 16..30) e.activeForeground(APP, 2000L + i * 1000, 1000L + i * 1000, 1)
      check(e.nudge(e.read(A)!!, APP, 32000, 31000, 1) != null)
      e.activeForeground(null, 32000, 31000, 1)
      check(e.nudge(e.read(A)!!, APP, 42000, 41000, 1) == null)
      e.quit(A, 1, APP, java.util.UUID.randomUUID().toString(), "notification_accept", 42000)
      val resumed = e.allow(A, 1, APP, 42000, 41000, 1, activeUse = true)
      check(resumed.sessions.single().remainingMs == 30000L && resumed.sessions.single().nudgeQuarter == 2)
      check(e.nudge(resumed, APP, 42000, 41000, 1) == null)
      for (i in 1..15) e.activeForeground(APP, 42000L + i * 1000, 41000L + i * 1000, 1)
      check(e.nudge(e.read(A)!!, APP, 57000, 56000, 1) != null)
    }
    case {
      val (_, e) = fixture(policy = SessionPolicy("UTC", 2, 60, sharedBudget = true))
      e.allow(A, 1, APP, 2000, 1000, 1, activeUse = true)
      for (i in 1..15) e.activeForeground(APP, 2000L + i * 1000, 1000L + i * 1000, 1)
      val presented = e.nudge(e.read(A)!!, APP, 17000, 16000, 1)!!
      e.activeForeground(OTHER, 17000, 16000, 1, presented)
      e.activeForeground(OTHER, 18000, 17000, 1, presented)
      val resumed = e.allow(A, 1, OTHER, 18000, 17000, 1, activeUse = true)
      check(resumed.daily.first { it.app == APP }.count == 1)
      check(resumed.rewards.events.map { it.kind } == listOf("allowance"))
      check(resumed.sessions.all { it.nudgeQuarter == 1 && it.usageGroup == presented.usageGroup })
      check(e.nudge(resumed, OTHER, 18000, 17000, 1) == null)
      for (i in 1..15) e.activeForeground(OTHER, 18000L + i * 1000, 17000L + i * 1000, 1)
      check(e.nudge(e.read(A)!!, OTHER, 33000, 32000, 1)?.nudgeQuarter == 1)
    }
    case {
      val leases = InterventionLeases()
      val bridge = leases.bridge()
      val session = AppSession(APP, 90000, 60000, 1, 60)
      fun order(owner: String, now: Long) = (0..2).map {
        session.copy(nudgeQuarter = it).nudgeKind(leases.dinoNeedsCare(owner, now))
      }.toSet()
      for (tasks in listOf(false, true)) {
        for (quarter in 0..7) {
          val checkpoint = session.copy(nudgeQuarter = quarter)
          val low = checkpoint.nudgeKind(true, hasTask = tasks)
          val healthy = checkpoint.nudgeKind(false, hasTask = tasks)
          check(healthy == if (low == SessionNudgeKind.DINO) SessionNudgeKind.GOAL else low)
        }
      }
      val goalOrder = setOf(SessionNudgeKind.GOAL, SessionNudgeKind.QUEST)
      val dinoOrder = setOf(SessionNudgeKind.DINO, SessionNudgeKind.GOAL, SessionNudgeKind.QUEST)
      check(order(A, 2000) == goalOrder)
      leases.setDinoHealth(bridge, A, 3000, false)
      check(order(A, 2999) == goalOrder && order(A, 3000) == dinoOrder)
      check(order(B, 3000) == goalOrder)
      leases.setDinoHealth(bridge, A, 3000, true)
      check(order(A, 2000) == dinoOrder)
      leases.setDinoHealth(bridge, A, 4000, false)
      check(order(A, 3000) == goalOrder)
      leases.end(A, false)
      check(order(A, 4000) == goalOrder)
      leases.setDinoHealth(bridge, B, 4000, true)
      leases.close(bridge)
      check(order(B, 4000) == goalOrder)
    }
    case {
      val (_, e) = fixture(policy = SessionPolicy("UTC", 2, 60))
      e.allow(A, 1, APP, 2000, 1000, 1, activeUse = true)
      e.activeForeground(APP, 3000, 2000, 1)
      e.activeForeground(APP, 120000, 119000, 1)
      check(e.read(A)!!.sessions.single().remainingMs == 59000L)
      check(e.read(A)!!.allowances.isEmpty())
    }
    case {
      val leases = InterventionLeases()
      val bridge = leases.bridge()
      leases.setShieldCopy(bridge, A, " QA name\n ", "reading")
      check(leases.shieldCopy(A) == InterventionLeases.ShieldCopy("QA name", "reading"))
      check(leases.shieldCopy(B) == null)
      leases.end(A, false)
      check(leases.shieldCopy(A) == null)
      leases.setShieldCopy(bridge, B, "Second QA", "walking")
      leases.end(A, false)
      check(leases.shieldCopy(B)?.activity == "walking")
      leases.close(bridge)
      check(leases.shieldCopy(B) == null)
      failure("ERR_INTERVENTION_LEASE_EXPIRED") { leases.setShieldCopy(bridge, B, "Stale", "reading") }
    }
    case {
      val leases = InterventionLeases()
      val bridge = leases.bridge()
      val token = leases.open(bridge, A)
      val secondBridge = leases.bridge()
      val session = AppSession(APP, 90000, 60000, 1, 60)
      val lines = listOf("Put your book nearby.", "Turn to the next page.", "Read the first line.")
      val now = 2000L
      fun goalLine(owner: String, tone: String, checkpoint: AppSession, kind: SessionNudgeKind, at: Long) =
        leases.generatedGoalLine(owner, tone, checkpoint, kind, at)
      fun write(messages: List<String>, fetchedAt: Long = now) =
        leases.cacheGeneratedNudges(bridge, A, token, "reading", "Direct", messages, fetchedAt, now)
      leases.setShieldCopy(bridge, A, "", "reading")
      failure("ERR_INTERVENTION_LEASE_EXPIRED") {
        leases.cacheGeneratedNudges(secondBridge, A, token, "reading", "Direct", lines, now, now)
      }
      failure("ERR_INTERVENTION_INVALID") { write(listOf("First", "first", "Third")) }
      failure("ERR_INTERVENTION_INVALID") { write(listOf("First", "A\nline", "Third")) }
      failure("ERR_INTERVENTION_INVALID") { write(listOf("First", "Second\n", "Third")) }
      failure("ERR_INTERVENTION_INVALID") { write(listOf("First", "x".repeat(73), "Third")) }
      failure("ERR_INTERVENTION_INVALID") { write(lines, now + 1) }
      write(lines)
      write(listOf("Older quarter", "Older halfway", "Older three quarters"), now - 1)
      check(goalLine(A, "Direct", session, SessionNudgeKind.GOAL, now) == lines[0])
      check(goalLine(A, "Direct", session, SessionNudgeKind.QUEST, now) == null)
      check(goalLine(A, "Direct", session.copy(nudgeQuarter = 1), SessionNudgeKind.QUEST, now) == null)
      check(goalLine(A, "Direct", session.copy(nudgeQuarter = 1), SessionNudgeKind.GOAL, now) == lines[1])
      check(goalLine(A, "Direct", session.copy(nudgeQuarter = 2), SessionNudgeKind.GOAL, now) == lines[2])
      check(goalLine(A, "Direct", session.copy(nudgeQuarter = 7), SessionNudgeKind.GOAL, now) == lines[0])
      val anotherSession = session.copy(id = "another-session")
      val laterSession = session.copy(id = "later-session")
      check(goalLine(A, "Direct", anotherSession, SessionNudgeKind.GOAL, now) == lines[1])
      check(goalLine(A, "Direct", laterSession, SessionNudgeKind.GOAL, now) == lines[2])
      check(goalLine(A, "Direct", anotherSession, SessionNudgeKind.GOAL, now) == lines[1])
      check(goalLine(A, "Playful", session, SessionNudgeKind.GOAL, now) == null)
      check(leases.generatedGoalLine(A, "Direct", session, SessionNudgeKind.CALENDAR, now) == null)
      val playful = listOf("Give the book a turn.", "Find your place.", "The next line is yours.")
      leases.cacheGeneratedNudges(bridge, A, token, "reading", "Playful", playful, now + 1, now + 1)
      check(goalLine(A, "Playful", session, SessionNudgeKind.GOAL, now + 1) == playful[0])
      check(goalLine(A, "Direct", session, SessionNudgeKind.GOAL, now + 1) == lines[0])
      check(goalLine(B, "Direct", session, SessionNudgeKind.GOAL, now) == null)
      check(goalLine(A, "Direct", session, SessionNudgeKind.GOAL, now + 24 * 60 * 60 * 1000L) == null)
      leases.setShieldCopy(bridge, A, "", "walking")
      check(goalLine(A, "Direct", session, SessionNudgeKind.GOAL, now) == null)
      leases.end(A, false)
      failure("ERR_INTERVENTION_LEASE_EXPIRED") { write(lines) }
      leases.setShieldCopy(bridge, A, "", "reading")
      check(goalLine(A, "Direct", session, SessionNudgeKind.GOAL, now) == null)
      val next = leases.open(bridge, A)
      leases.cacheGeneratedNudges(bridge, A, next, "reading", "Direct", lines, now, now)
      leases.close(bridge)
      leases.setShieldCopy(secondBridge, A, "", "reading")
      check(goalLine(A, "Direct", session, SessionNudgeKind.GOAL, now) == null)
    }
    case {
      val leases = InterventionLeases()
      val bridge = leases.bridge()
      leases.setShieldCopy(bridge, A, "", "reading")
      leases.offerQuest(A, "one", "Read a chapter")
      check(leases.pendingQuest(B) == null && leases.pendingQuest(A)?.get("title") == "Read a chapter")
      check(leases.startQuest(A, "one") == leases.startQuest(A, "one"))
      leases.ackQuest(A, "stale")
      check(leases.pendingQuest(A) != null)
      leases.end(A, false)
      check(leases.pendingQuest(A) == null)
    }
    case {
      val (_, engine) = fixture(listOf(InterventionWindow("one", 1000, 3600000)), SessionPolicy("UTC", 2, 1800))
      engine.allow(A, 1, APP, 2000, 1000, 1, activeUse = true)
      val checkpoints = mutableListOf<Int>()
      for (i in 1..1800) {
        val wall = 2000L + i * 1000
        val elapsed = wall - 1000
        val current = engine.activeForeground(APP, wall, elapsed, 1)!!
        if (engine.nudge(current, APP, wall, elapsed, 1) != null) {
          checkpoints.add(i)
          engine.dismissNudge(A, 1, APP)
        }
      }
      check(checkpoints == listOf(3, 7, 10, 13, 17, 20, 23, 27).map { it * 60 })
      val expired = engine.read(A)!!
      check(expired.sessions.single().remainingMs == 0L && expired.sessions.single().nudgeQuarter == 8)
      check(engine.needed(expired, APP, 1802000, 1801000, 1).isNotEmpty())
    }
    case {
      val event = CalendarNudgeEvent(2_000_000, 3_000_000, "Calendar QA")
      val upcoming = CalendarNudgeEvent(3_500_000, 4_000_000, "Later QA")
      val events = listOf(upcoming, event)
      check(events.calendarNudgeAt(event.startsAt - 86400001) == null)
      check(events.calendarNudgeAt(200_000) == event)
      check(event.line(event.startsAt - 1).startsWith("Coming up: Calendar QA"))
      check(events.calendarNudgeAt(event.startsAt) == event)
      check(event.line(event.startsAt).contains("happening now"))
      check(events.calendarNudgeAt(event.endsAt - 1) == event)
      check(events.calendarNudgeAt(event.endsAt) == upcoming)
      check(events.calendarNudgeAt(upcoming.endsAt) == null)
      val session = AppSession(APP, 90_000, 60_000, 1, 60)
      for ((minutes, count) in listOf(5 to 3, 10 to 4, 15 to 5, 20 to 6, 25 to 7, 30 to 8, 60 to 8)) {
        val timed = session.copy(seconds = minutes * 60)
        check(timed.reachedCheckpoints(1) == count)
        check(timed.reachedCheckpoints(minutes * 60000L) == 0)
      }
      val picks = NudgeCandidates.from(event.startsAt, events, mapOf("Exam prep" to 5000000L, "Laundry" to 6000000L), listOf("Buy milk"))
      check(picks.priority.map { it.title } == listOf("Exam prep", "Calendar QA", "Later QA", "Laundry"))
      val history = ScheduledNudgeHistory()
      check(history.choose(session, picks)?.title == "Exam prep")
      check(history.choose(session, picks)?.title == "Exam prep")
      val later = picks.copy(priority = picks.priority.drop(1))
      check(history.choose(session.copy(nudgeQuarter = 1), later)?.title == "Calendar QA")
      val kinds = (0..7).map { session.copy(nudgeQuarter = it).nudgeKind(true, picks.priority.size, true) }
      check(kinds.take(4).all { it == SessionNudgeKind.CALENDAR })
      check(kinds.drop(4).toSet() == SessionNudgeKind.values().toSet())
    }
    return count
  }
}
