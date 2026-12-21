import Foundation
import Darwin

@main struct StoreChecks {
  static func main() throws {
    let args = CommandLine.arguments
    if args.count > 2 {
      let root = URL(fileURLWithPath: args[2])
      if args[1] == "crash" {
        let store = SharedProtectionStore(directory: root, beforeRename: { _exit(73) })
        let old = try store.read()!
        try store.update(expectedRevision: old.revision) { $0.owners[0].coverage = "observed" }
        fatalError("did not crash")
      }
      if args[1] == "legacy" {
        let store = SharedProtectionStore(directory: root)
        let allowed = try store.withSnapshot { $0?.permitsLegacyCallbacks ?? true }
        _exit(allowed ? 12 : 0)
      }
      if args[1] == "increment" {
        let store = SharedProtectionStore(directory: root)
        for _ in 0..<40 {
          while true {
            let old = try store.read()!
            do {
              try store.update(expectedRevision: old.revision) { _ in }
              break
            } catch ProtectionStoreError.conflict { continue }
          }
        }
        return
      }
    }
    let root = FileManager.default.temporaryDirectory.appendingPathComponent("hoosh-store-checks-\(UUID())")
    defer { try? FileManager.default.removeItem(at: root) }
    let store = SharedProtectionStore(directory: root)
    let a = ProtectionOwner(namespace: "project-a", userID: UUID())
    let b = ProtectionOwner(namespace: "project-a", userID: UUID())
    var context = ProtectionOwnerRecord(owner: a)
    context.shieldActivity = "reading"
    let localLines = (0..<3).map { context.contextualLine($0, turn: 0) }
    expect(Set(localLines).count == 3 && localLines.allSatisfy { $0.contains("reading") },
      "local checkpoints vary and remember the goal")
    context.generatedNudges = .init(activity: "reading", tone: "Supportive",
      messages: ["Put your book nearby.", "Open the book.", "Read a page."],
      expiresAt: Date().addingTimeInterval(3600))
    expect(context.contextualLine(0, turn: 0) == "Put your book nearby.", "AI copy is automatic")
    expect(context.contextualLine(0, turn: 1).contains("50 credits"), "quest copy is automatic")
    expect(context.contextualLine(0, turn: 2) == "Put your book nearby.", "disconnected Calendar uses goal copy")
    expect(context.contextualLine(0, turn: 4) == "Put your book nearby.", "healthy Dino slots use the selected goal")
    context.dinoLowUntil = Date().addingTimeInterval(3600)
    let lowCycle = (0..<6).map { context.contextualLine(0, turn: $0) }
    expect(lowCycle.enumerated().allSatisfy { $0.element.contains("Dino") == ($0.offset % 2 == 0) },
      "low health gets every other turn")
    context.dinoLowUntil = nil
    context.dinoWarningAt = Date().addingTimeInterval(-1)
    expect(context.contextualLine(0, turn: 0).contains("Dino"), "scheduled health decay still prioritizes Dino")
    context.dinoWarningAt = Date().addingTimeInterval(3600)
    context.googleCalendarID = "synced-calendar"
    context.googleCalendarEventAt = Date().addingTimeInterval(300)
    expect(context.contextualLine(0, turn: 2).contains("Google Calendar"), "Google Calendar works with Apple Calendar off")
    context.calendarNudges = true
    context.calendarEventAt = Date().addingTimeInterval(120)
    expect(context.contextualLine(0, turn: 2).contains("Apple Calendar"), "Apple Calendar gets its own turn")
    expect(context.contextualLine(0, turn: 10).contains("Google Calendar"), "Google Calendar gets the next turn")
    context.calendarNudges = false
    let testNow = ISO8601DateFormatter().date(from: "2026-11-27T16:00:00Z")!
    let eastern = TimeZone(identifier: "America/New_York")!
    var calendarContext = ProtectionOwnerRecord(owner: a)
    calendarContext.googleCalendarID = "synced-calendar"
    calendarContext.googleCalendarEventAt = testNow.addingTimeInterval(3 * 3600)
    let holiday = calendarContext.nextNotificationLine(checkpoint: 0, now: testNow, region: "US", timeZone: eastern)
    expect(holiday.contains("Google Calendar in 3h") && holiday.contains("Black Friday"),
      "Black Friday and a real Google event several hours away can appear together")
    func nudgeKinds(_ lines: [String]) -> [String] {
      lines.map { line in
        if line.contains("Calendar") { return "calendar" }
        if line.contains("Dino") { return "dino" }
        if line.contains("quest") || line.contains("activity you chose") { return "quest" }
        return "goal"
      }
    }
    var priority = ProtectionOwnerRecord(owner: a)
    priority.calendarNudges = true
    let begins = testNow.addingTimeInterval(960)
    let ends = begins.addingTimeInterval(3600)
    priority.appleCalendarEvents = [
      .init(startsAt: testNow.addingTimeInterval(60), endsAt: ends, title: "Pick up groceries"),
      .init(startsAt: begins, endsAt: ends, title: "Exam prep"),
      .init(startsAt: testNow.addingTimeInterval(18 * 3600), endsAt: testNow.addingTimeInterval(19 * 3600), title: "Tomorrow exam"),
    ]
    priority.directGoogleCalendarEvents = [
      .init(startsAt: begins, endsAt: ends, title: "Exam prep"),
      .init(startsAt: begins.addingTimeInterval(120), endsAt: ends, title: "Team meeting"),
    ]
    priority.googleTasks = [.init(title: "Submit essay", dueDay: "2026-11-27"), .init(title: "Call the library")]
    priority.googleTasksRefreshedAt = testNow
    priority.appleRemindersEnabled = true
    priority.appleRemindersRefreshedAt = testNow
    priority.appleReminders = [
      .init(title: "Submit lab", dueDate: testNow.addingTimeInterval(300)),
      .init(title: "Tomorrow assignment", dueDay: "2026-11-28"),
    ]
    let session = UUID()
    var postponed = ProtectionOwnerRecord(owner: a)
    let scheduledID = UUID()
    postponed.deferredNudges = [.init(encounter: scheduledID, title: "Sketch",
      start: testNow.addingTimeInterval(900), end: testNow.addingTimeInterval(1200))]
    func deferred(_ offset: Double, _ group: UUID) -> UUID? {
      postponed.nextNotificationSuggestion(checkpoint: 0, session: group,
        now: testNow.addingTimeInterval(offset), region: nil, timeZone: eastern).deferredID
    }
    expect(deferred(-1, session) == nil, "no early quest")
    expect(deferred(0, session) == scheduledID, "15 minute lead")
    expect(deferred(30, session) == nil, "return to shuffle")
    expect(deferred(1300, UUID()) == scheduledID, "missed quest")
    expect(deferred(87600, UUID()) == nil, "expire missed quest")
    postponed.deferredNudges = []
    expect(deferred(1400, UUID()) == nil, "completed quest removed")
    func ranked(_ point: Int, _ now: Date = testNow, group: UUID = session) -> String {
      priority.nextNotificationLine(checkpoint: point, session: group, now: now, region: nil, timeZone: eastern)
    }
    expect(ranked(0).contains("Submit lab"), "the earliest high-priority dated item wins across sources")
    priority = try JSONDecoder().decode(ProtectionOwnerRecord.self, from: JSONEncoder().encode(priority))
    expect(ranked(1, begins).contains("Exam prep is on now."), "work and school outrank an earlier chore")
    expect(ranked(2, begins).contains("Team meeting"), "rank more than one event across both providers, deduplicating copies")
    expect(ranked(3, begins).contains("Submit essay"), "Google date-only tasks participate before chores")
    expect(ranked(4, begins).contains("Pick up groceries"), "ordinary timed blocks go before shuffled categories")
    expect(!ranked(5, ends).contains("Tomorrow"), "future dates do not displace today's nudges")
    priority.googleTasks = []
    priority.appleReminders = []
    expect(!ranked(0, ends, group: UUID()).contains("is on now"), "events are eligible only through the end of their block")
    priority.appleCalendarEvents = nil
    priority.directGoogleCalendarEvents = nil
    priority.googleTasks = [.init(title: "Return library book", dueDay: "2026-11-27")]
    let shortlyAfterMidnightUTC = ISO8601DateFormatter().date(from: "2026-11-28T02:00:00Z")!
    expect(ranked(0, shortlyAfterMidnightUTC, group: UUID()).contains("Return library book"),
      "Google dates are compared in the user's day even after UTC midnight")
    priority.googleTasks = []
    expect(!ranked(0, shortlyAfterMidnightUTC, group: UUID()).contains("Return library book"),
      "completed tasks drop out when the provider refresh replaces the snapshot")

    var shuffled = ProtectionOwnerRecord(owner: a)
    shuffled.googleTaskTitles = ["Call the library"]
    shuffled.googleTasksRefreshedAt = testNow
    shuffled.dinoWarningAt = testNow
    let shuffledKinds = Set((0..<4).map { checkpoint -> String in
      let line = shuffled.nextNotificationLine(checkpoint: checkpoint, session: session, now: testNow, region: nil, timeZone: eastern)
      return line.contains("Call the library") ? "task" : nudgeKinds([line])[0]
    })
    expect(shuffledKinds == Set(["goal", "quest", "dino", "task"]),
      "every available category appears in a shuffle pass, including legacy undated task titles")
    shuffled.shuffledNudges = [.dino, .quest]
    shuffled.dinoWarningAt = testNow.addingTimeInterval(86400)
    expect(nudgeKinds([shuffled.nextNotificationLine(checkpoint: 4, now: testNow, region: nil)]) == ["quest"],
      "feeding Dino above the threshold removes it from a persisted shuffle")
    shuffled.appleRemindersEnabled = false
    shuffled.appleReminders = [.init(title: "Submit disabled assignment", dueDay: "2026-11-27")]
    expect(!shuffled.nextNotificationLine(checkpoint: 5, now: testNow, region: nil).contains("disabled assignment"),
      "a disconnected provider cannot supply a scheduled nudge")
    var holidayContext = ProtectionOwnerRecord(owner: a)
    let newYear = ProtectionPublicHoliday(name: "New Year's Day", startsAt: testNow.addingTimeInterval(-3600),
      endsAt: testNow.addingTimeInterval(3600))
    holidayContext.publicHoliday = newYear
    holidayContext.shuffledNudges = [.goal]
    holidayContext.holidayNudgeMessages = ["New Year's Day: send a warm note to a friend."]
    expect(holidayContext.nextNotificationLine(checkpoint: 0, now: testNow, region: nil)
      .contains("send a warm note"), "use prepared AI copy for a calendar holiday")
    holidayContext.nudgeTurn = 0
    holidayContext.shuffledNudges = [.goal]
    expect(!holidayContext.nextNotificationLine(checkpoint: 0, now: testNow, region: nil)
      .contains(newYear.name), "holiday copy does not repeat on every checkpoint")
    holidayContext.lastHolidayNudge = nil
    holidayContext.holidayNudgeMessages = nil
    holidayContext.nudgeTurn = 0
    holidayContext.shuffledNudges = [.goal]
    expect(holidayContext.nextNotificationLine(checkpoint: 0, now: testNow, region: nil)
      .contains(newYear.name), "offline holiday copy preserves the holiday name")
    context.googleCalendarID = nil
    expect(context.contextualLine(0, turn: 2) == "Put your book nearby.", "Google disconnect removes it from rotation")
    var delivered: [String] = []
    for checkpoint in 0..<30 {
      // Round-trip between notifications to simulate the extension restarting.
      context = try JSONDecoder().decode(ProtectionOwnerRecord.self, from: JSONEncoder().encode(context))
      let line = context.nextNotificationLine(checkpoint: checkpoint % 3, region: nil)
      expect(delivered.last != line, "avoid immediate repetition while keeping the category")
      delivered.append(line)
    }
    expect(delivered.contains("Put your book nearby.") && delivered.contains { nudgeKinds([$0]) == ["quest"] },
      "rotation retains AI and quest copy")
    var compact = ProtectionOwnerRecord(owner: a)
    compact.shieldActivity = "gym"
    compact.shuffledNudges = [.quest, .dino]
    compact.dinoWarningAt = testNow
    let gym = compact.nextNotificationSuggestion(checkpoint: 0, now: testNow, region: nil)
    expect(gym.bannerText { _ in true } == "Put your phone down and start your warm-up." && !gym.line.isEmpty,
      "show one action and retain the recommendation for expansion")
    expect(gym.bannerText { _ in false } == "Start your warm-up.", "narrow layout preserves the activity")
    expect(gym.bannerText { $0.count < 30 } == "Lace up for your warm-up.",
      "use a shorter action when the full prompt wraps")
    let firstGym = compact.selectBanner(gym) { _ in true }
    var restored = try JSONDecoder().decode(ProtectionOwnerRecord.self, from: JSONEncoder().encode(compact))
    let secondGym = restored.selectBanner(gym) { _ in true }
    expect(firstGym != secondGym && secondGym.count > 34, "rotate displayed banners across callbacks")
    restored.appleRemindersEnabled = true
    restored.appleRemindersConnectionID = UUID()
    restored.appleReminders = [.init(title: "Email epic")]
    restored.appleRemindersRefreshedAt = testNow
    restored.calendarNudges = true
    restored.appleCalendarEvents = [.init(startsAt: begins, endsAt: ends, title: "Deleted")]
    restored.directGoogleRefreshedAt = testNow.addingTimeInterval(-301)
    restored.googleTasks = [.init(title: "Expired")]
    restored.directGoogleCalendarEvents = restored.appleCalendarEvents
    restored.replaceDeviceSources(.init(connectionID: restored.appleRemindersConnectionID), at: testNow)
    expect(restored.appleReminders == [] && restored.appleCalendarEvents == [] &&
      restored.googleTasks == [] && restored.directGoogleCalendarEvents == [], "empty and expired sources remove stale items")
    restored.replaceDeviceSources(.init(connectionID: restored.appleRemindersConnectionID,
      reminders: [.init(title: "Updated")]), at: testNow)
    expect(restored.appleReminders?.first?.title == "Updated", "read newly edited reminders")
    expect(!restored.sourceMatches(nil, questTitle: "Work on “Email epic”", now: testNow) &&
      restored.sourceMatches(nil, questTitle: "Work on “Updated”", now: testNow) &&
      restored.sourceMatches(nil, questTitle: gym.questTitle, now: testNow), "remove only obsolete legacy notifications")
    let dino = compact.nextNotificationSuggestion(checkpoint: 1, now: testNow, region: nil)
    expect(dino.bannerText { _ in true }.contains("Dino"), "Dino needs no extra quest preamble")
    compact.calendarNudges = true
    compact.appleCalendarEvents = [.init(startsAt: begins, endsAt: ends, title: "Give cat the pill")]
    let timed = compact.nextNotificationSuggestion(checkpoint: 2, now: testNow, region: nil, timeZone: eastern)
    expect(timed.bannerText { _ in true } == "Give cat the pill starts in 16m. Get ready now.", "preserve title and time")
    compact.appleCalendarEvents = [.init(startsAt: begins, endsAt: ends, title: "Weekly planning…")]
    let longEvent = compact.nextNotificationSuggestion(checkpoint: 3, now: testNow, region: nil, timeZone: eastern)
    expect(timed.sourceID != nil && !compact.sourceMatches(timed.sourceID, questTitle: timed.questTitle, now: testNow) &&
      compact.sourceMatches(longEvent.sourceID, questTitle: longEvent.questTitle, now: testNow), "edited events retire old banners")
    expect(longEvent.bannerText { _ in true } == "Event in 16m. Get ready now.", "replace partial titles without losing timing")
    compact.appleCalendarEvents = []
    compact.googleTasks = [.init(title: String(repeating: "W", count: 80), dueDate: begins)]
    compact.googleTasksRefreshedAt = testNow
    let longTask = compact.nextNotificationSuggestion(checkpoint: 4, now: testNow, region: nil, timeZone: eastern)
    expect(longTask.bannerText { _ in true } == "A task is due today. Start it before you scroll.", "long task retains due status")
    var readingQuest = ProtectionOwnerRecord(owner: a)
    readingQuest.shieldActivity = "reading"
    expect(readingQuest.nextNotificationSuggestion(checkpoint: 0, now: testNow, region: nil).questTitle ==
      "Read the book you’ve been meaning to finish", "reading goal produces a concrete banner activity")
    context.nudgeTone = "Direct"
    expect(context.contextualLine(0, turn: 0) == "Pick one next step for reading.", "tone changes immediately without a new pack")
    context.shieldActivity = "custom:sketching"
    expect(context.contextualLine(0, turn: 0) == "Pick one next step for sketching.", "custom goals remain local and personalized")
    try expect(try store.read() == nil, "missing must stay missing")
    let first = try store.update(expectedRevision: nil) { state in
      state.owners = [ProtectionOwnerRecord(owner: a)]
      state.installedOwner = a
    }
    expect(first.revision == 1, "first atomic revision")
    // Shield reads must finish even while a writer owns the transaction lock.
    let preparedAt = Date()
    let target = Data("target-token".utf8)
    let expiredCard = ProtectionShieldPresentation(name: nil, activity: "reading",
      generatedLine: nil, expired: true, resuming: false, seconds: 300, canContinue: false,
      allowanceApplied: false, used: 3, limit: 3, rewardPoints: 20)
    try store.saveExpiryPresentation(.init(preparedAt: preparedAt, apps: [target: expiredCard]))
    expect(store.expiryPresentation(for: target, now: preparedAt.addingTimeInterval(1)) == expiredCard,
      "expiry presentation reads independently of the owner ledger and preserves the cap")
    expect(store.expiryPresentation(for: Data("different-token".utf8), now: preparedAt) == nil,
      "expiry presentation belongs to the exact shielded app")
    expect(store.expiryPresentation(for: target, now: preparedAt.addingTimeInterval(30)) == nil,
      "expiry handoff never serves stale presentation")
    store.clearExpiryPresentation()
    expect(store.expiryPresentation(for: target, now: preparedAt) == nil,
      "an allowance or plan change can invalidate the old view")
    let rendering = SharedProtectionStore(directory: root, beforeRename: {
      try expect(try store.presentationSnapshot() == first, "rendering sees the last committed state without waiting on writer lock")
      throw ProtectionStoreError.unavailable
    })
    try fails(.unavailable) { try rendering.update(expectedRevision: 1) { $0.owners[0].coverage = "observed" } }
    try expect(try store.presentationSnapshot() == first, "rendering cannot commit an interrupted write")
    try fails(.conflict) { try store.update(expectedRevision: nil) { _ in } }
    let leases = ProtectionOwnerLeases()
    let tokenA = leases.begin(a)
    try leases.require(a, token: tokenA)
    let otherProject = ProtectionOwner(namespace: "project-b", userID: a.userID)
    try fails(.staleLease) { try leases.require(otherProject, token: tokenA) }
    try expect(try store.read() == first, "login cannot claim installation")
    let tokenB = leases.begin(b)
    try fails(.staleLease) { try leases.require(a, token: tokenA) }
    leases.end(tokenA)
    try leases.require(b, token: tokenB)
    leases.destroy()
    try fails(.staleLease) { try leases.require(b, token: tokenB) }
    try expect(try store.read() == first, "destroy/signout retains disk owner and records")
    let fault = SharedProtectionStore(directory: root, beforeRename: { throw ProtectionStoreError.unavailable })
    try fails(.unavailable) { try fault.update(expectedRevision: 1) { $0.owners[0].coverage = "observed" } }
    try expect(try store.read() == first, "failed pre-rename write preserves old state")
    let child = process("crash", root)
    try child.run(); child.waitUntilExit()
    expect(child.terminationStatus == 73, "interrupted write exits at boundary")
    try expect(try store.read() == first, "process death preserves old state")
    let leftovers = try FileManager.default.contentsOfDirectory(atPath: root.path)
    expect(!leftovers.contains(where: { $0.hasPrefix("pending-") }), "abandoned temporary files cleaned under lock")
    let writers = (0..<4).map { _ in process("increment", root) }
    for writer in writers { try writer.run() }
    for writer in writers { writer.waitUntilExit(); expect(writer.terminationStatus == 0, "writer exits successfully") }
    try expect(try store.read()?.revision == 161, "four processes lose no successful writes")
    let path = root.appendingPathComponent("state-v1.json")
    let valid = try Data(contentsOf: path)
    try Data("{\"version\":5}".utf8).write(to: path)
    try fails(.newerVersion) { try store.read() }
    try fails(.newerVersion) { try store.update(expectedRevision: nil) { _ in } }
    try Data("broken".utf8).write(to: path)
    try fails(.corrupt) { try store.read() }
    try fails(.corrupt) { try store.update(expectedRevision: nil) { _ in } }
    try expect(try Data(contentsOf: path) == Data("broken".utf8), "corruption never overwritten")
    try Data(repeating: 0, count: SharedProtectionStore.maximumBytes + 1).write(to: path)
    try fails(.oversized) { try store.read() }
    try valid.write(to: path)
    let current = try store.read()!
    try fails(.invalidRecord) {
      try store.update(expectedRevision: current.revision) { $0.owners.append($0.owners[0]) }
    }
    try expect(try store.read() == current, "invalid edit preserves state")
    let installation = ProtectionInstallation(store: store, leases: leases)
    let ownerToken = leases.begin(b)
    let review = try installation.read(owner: b, token: ownerToken, legacyPresent: { false })
    expect(review["status"] == "other_owner", "other account gets neutral status")
    expect(!review.values.contains(a.userID.uuidString), "no previous-owner identity in bridge status")
    var stopped = false
    do {
      try installation.claim(owner: b, token: ownerToken, revision: review["revision"]!, confirmed: false) { stopped = true }
      fatalError("unconfirmed claim succeeded")
    } catch InstallationError.confirmationRequired {}
    expect(!stopped, "cancel never stops protection")
    do {
      try installation.claim(owner: b, token: ownerToken, revision: "missing", confirmed: true) { stopped = true }
      fatalError("stale revision succeeded")
    } catch InstallationError.changed {}
    try fails(.unavailable) {
      try installation.claim(owner: b, token: ownerToken, revision: review["revision"]!, confirmed: true) {
        throw ProtectionStoreError.unavailable
      }
    }
    let interrupted = try store.read()!
    expect(interrupted.installedOwner == a && interrupted.pendingClaim?.nextOwner == b, "failed stop retains attribution and pending claim")
    let pendingReview = try installation.read(owner: b, token: ownerToken, legacyPresent: { true })
    expect(pendingReview["status"] == "claim_pending", "interrupted claim has explicit retry state")
    let lateCallback = process("legacy", root)
    try installation.claim(owner: b, token: ownerToken, revision: pendingReview["revision"]!, confirmed: true) {
      stopped = true
      try lateCallback.run()
    }
    lateCallback.waitUntilExit()
    expect(lateCallback.terminationStatus == 0, "extension callback after Stop cannot restore previous shields")
    let claimed = try store.read()!
    expect(stopped && claimed.installedOwner == b && claimed.pendingClaim == nil, "only verified Stop completes claim")
    expect(claimed.owners.contains(where: { $0.owner == a }), "prior owner data retained")
    expect(claimed.legacyStopped == true && !claimed.permitsLegacyCallbacks, "legacy tombstone fences future callbacks")
    let oldFixture = root.appendingPathComponent("old-store")
    try FileManager.default.createDirectory(at: oldFixture, withIntermediateDirectories: true)
    try Data("{\"version\":1,\"revision\":1,\"owners\":[]}".utf8).write(to: oldFixture.appendingPathComponent("state-v1.json"))
    let upgraded = try SharedProtectionStore(directory: oldFixture).read()!
    expect(upgraded.revision == 1 && upgraded.legacyStopped == nil && upgraded.permitsLegacyCallbacks,
           "previous v1 fixture reads without inventing migration acknowledgment")
    let own = try installation.read(owner: b, token: ownerToken, legacyPresent: { true })
    expect(own["status"] == "owned", "retained legacy files do not trigger repeated migration")
    let selections = SelectionTransactions(store: store, leases: leases, empty: Set<String>()) { $0.count }
    let initialDraft = try selections.begin(owner: b, token: ownerToken)
    let draftID = UUID(uuidString: initialDraft["draftId"] as! String)!
    let changed = try selections.replace(owner: b, token: ownerToken, id: draftID, version: 0, value: ["native-token-a"])
    expect(changed["dirty"] as? Bool == true, "picker updates only draft")
    let beforeSave = try selections.read(owner: b, token: ownerToken, authorized: true)
    expect(beforeSave["selectedAppCount"] as? Int == 0, "Done is not Save")
    let saved = try selections.commit(owner: b, token: ownerToken, id: draftID, version: 1)
    expect(saved["baseRevision"] as? UInt64 == 1 && saved["dirty"] as? Bool == false, "save/readback acknowledges revision")
    let duplicate = try selections.commit(owner: b, token: ownerToken, id: draftID, version: 1)
    expect(duplicate["baseRevision"] as? UInt64 == 1, "same draft save retry does not advance revision")
    let equalCount = try selections.replace(owner: b, token: ownerToken, id: draftID, version: 1, value: ["native-token-b"])
    expect(equalCount["dirty"] as? Bool == true && equalCount["selectedAppCount"] as? Int == 1,
           "same count different tokens remains dirty")
    try selections.release(owner: b, token: ownerToken, id: draftID)
    let cancelRead = try selections.read(owner: b, token: ownerToken, authorized: true)
    expect(cancelRead["revision"] as? UInt64 == 1, "release/cancel preserves saved selection")
    let next = try selections.begin(owner: b, token: ownerToken)
    let nextID = UUID(uuidString: next["draftId"] as! String)!
    _ = try selections.begin(owner: b, token: ownerToken)
    do {
      _ = try selections.snapshot(owner: b, token: ownerToken, id: nextID, version: 0)
      fatalError("competing editor retained old handle")
    } catch SelectionFailure.expired {}
    let revoked = try selections.read(owner: b, token: ownerToken, authorized: false)
    expect(revoked["needsReselection"] as? Bool == true, "revocation preserves saved bytes but marks review required")
    let stale = try selections.begin(owner: b, token: ownerToken)
    let staleID = UUID(uuidString: stale["draftId"] as! String)!
    let stored = try store.read()!
    try store.update(expectedRevision: stored.revision) { state in
      let index = state.owners.firstIndex(where: { $0.owner == b })!
      state.owners[index].selection = ProtectionSelection(revision: 2, encodedTokens: try JSONEncoder().encode(Set(["native-token-c"])))
    }
    do {
      _ = try selections.commit(owner: b, token: ownerToken, id: staleID, version: 0)
      fatalError("stale editor overwrote external selection")
    } catch SelectionFailure.conflict {}
    var clock = Date()
    let expiring = SelectionTransactions(store: store, leases: leases, empty: Set<String>(), now: { clock }) { $0.count }
    let expiringDraft = try expiring.begin(owner: b, token: ownerToken)
    let expiringID = UUID(uuidString: expiringDraft["draftId"] as! String)!
    clock = clock.addingTimeInterval(901)
    do {
      _ = try expiring.snapshot(owner: b, token: ownerToken, id: expiringID, version: 0)
      fatalError("expired draft remained usable")
    } catch SelectionFailure.expired {}
    print("PASS: selection draft/Save separation, idempotent readback, token equality, cancel, competing editors, revoked-access summary and stale-revision refusal")
    leases.end(ownerToken)
    try fails(.staleLease) {
      try installation.claim(owner: b, token: ownerToken, revision: own["revision"]!, confirmed: true) { fatalError("stale session stopped settings") }
    }
    let deleteA = leases.begin(a)
    try installation.erase(owner: a, token: deleteA) { fatalError("other owner stopped") }
    let remaining = try store.read()!
    expect(remaining.installedOwner == b && remaining.owners.map(\.owner) == [b], "preserve installed owner")
    try fails(.staleLease) {
      try installation.erase(owner: b, token: ownerToken) { fatalError("stale lease stopped owner") }
    }
    let deleteB = leases.begin(b)
    try fails(.unavailable) {
      try installation.erase(owner: b, token: deleteB) { throw ProtectionStoreError.unavailable }
    }
    let interruptedErase = try store.read()!
    try expect(interruptedErase.owners == remaining.owners && interruptedErase.installedOwner == b &&
      interruptedErase.pendingClaim?.nextOwner == b, "failed stop retains data and fences callbacks")
    var stopCount = 0
    for _ in 0..<2 { try installation.erase(owner: b, token: deleteB) {
      let duringStop = try store.read()
      try expect(duringStop?.pendingClaim?.previousOwner == b, "extension can read fence during stop")
      stopCount += 1
    } }
    let cleared = try store.read()!
    expect(stopCount == 1 && cleared.installedOwner == nil && cleared.owners.isEmpty &&
           !cleared.permitsLegacyCallbacks, "deletion stops once and erases only owned state")
    print("PASS: scoped owner deletion and interrupted cleanup recovery")
    print("PASS: confirmed claim, cancel, stale revision, failed-stop recovery, previous-owner retention, legacy tombstone, expired-session rejection")
    print("PASS: missing/readback, CAS, A/B leases, retention, failed/crashed writes, 4-process contention, newer/corrupt/oversize rejection, invalid edits")
  }
  static func process(_ mode: String, _ directory: URL) -> Process {
    let process = Process()
    process.executableURL = URL(fileURLWithPath: CommandLine.arguments[0])
    process.arguments = [mode, directory.path]
    return process
  }
  static func expect(_ condition: @autoclosure () throws -> Bool, _ message: String) rethrows {
    if try !condition() { fatalError(message) }
  }
  static func fails<T>(_ expected: ProtectionStoreError, _ action: () throws -> T) throws {
    do { _ = try action(); fatalError("expected \(expected)") }
    catch let actual as ProtectionStoreError { expect(actual == expected, "expected \(expected), got \(actual)") }
  }
}
