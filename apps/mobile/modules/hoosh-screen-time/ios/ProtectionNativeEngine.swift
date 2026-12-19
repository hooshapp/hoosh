#if os(iOS)
import Foundation
import FamilyControls
import ManagedSettings
import UserNotifications
import UIKit
import CryptoKit
import EventKit

// The host and the usage monitor must use the same eligibility rules.
struct NudgeEventReader {
  let calendarStore = EKEventStore()

  func canReadEvents() -> Bool {
    let status = EKEventStore.authorizationStatus(for: .event)
    if #available(iOS 17.0, *) { return status == .fullAccess }
    return status == .authorized
  }

  func isAppleCalendar(_ calendar: EKCalendar) -> Bool {
    switch calendar.source.sourceType {
    case .local, .mobileMe: return true
    case .calDAV:
      let source = calendar.source.title.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
      return source == "icloud" || source.hasSuffix("@icloud.com") ||
        source.hasSuffix("@me.com") || source.hasSuffix("@mac.com")
    default: return false
    }
  }

  func timedCalendarEvents(in calendars: [EKCalendar]?) -> [EKEvent] {
    let now = Date()
    let window = calendarStore.predicateForEvents(withStart: now,
      end: now.addingTimeInterval(86400), calendars: calendars)
    return calendarStore.events(matching: window)
      .filter { !$0.isAllDay && $0.attendees?.contains(where: { $0.isCurrentUser && $0.participantStatus == .declined }) != true && $0.status != .canceled && $0.endDate > now }
      .sorted { $0.startDate < $1.startDate }
  }

  func cacheableEvents(_ events: [EKEvent]) -> [ProtectionCalendarEvent] {
    events.prefix(32).map {
      ProtectionCalendarEvent(startsAt: $0.startDate, endsAt: $0.endDate,
        title: ProtectionCalendarEvent.nudgeTitle($0.title),
        highPriority: ProtectionNudgeTask.isHighPriority($0.title))
    }
  }

  func canReadReminders() -> Bool {
    let status = EKEventStore.authorizationStatus(for: .reminder)
    if #available(iOS 17.0, *) { return status == .fullAccess }
    return status == .authorized
  }

  func fetchIncompleteReminders() async -> [ProtectionNudgeTask]? {
    let predicate = calendarStore.predicateForIncompleteReminders(
      withDueDateStarting: nil, ending: nil, calendars: nil)
    let now = Date()
    let calendar = Calendar.current
    return await withCheckedContinuation { continuation in
      calendarStore.fetchReminders(matching: predicate) { items in
        let reminders = items?.compactMap { reminder -> ProtectionNudgeTask? in
          guard !reminder.isCompleted,
            let title = ProtectionCalendarEvent.nudgeTitle(reminder.title) else { return nil }
          let due = reminder.dueDateComponents
          let dated = due.flatMap { components -> String? in
            guard components.hour == nil, let year = components.year,
              let month = components.month, let day = components.day else { return nil }
            return String(format: "%04d-%02d-%02d", year, month, day)
          }
          return ProtectionNudgeTask(title: title, dueDate: dated == nil ? due?.date : nil,
            dueDay: dated, highPriority: ProtectionNudgeTask.isHighPriority(reminder.title))
        }.filter { $0.isEligible(at: now, calendar: calendar) }.sorted {
          let first = $0.deadline(in: calendar) ?? .distantFuture
          let second = $1.deadline(in: calendar) ?? .distantFuture
          return ($0.highPriority == true ? 0 : 1, first, $0.title) <
            ($1.highPriority == true ? 0 : 1, second, $1.title)
        }
        continuation.resume(returning: reminders.map { tasks in
          let dated = tasks.filter { $0.dueDate != nil || $0.dueDay != nil }
          let undated = tasks.filter { $0.dueDate == nil && $0.dueDay == nil }
          return Array(dated.prefix(24)) + Array(undated.prefix(8))
        })
      }
    }
  }

  func refresh(_ record: ProtectionOwnerRecord) async -> NudgeSourceSnapshot {
    var result = NudgeSourceSnapshot()
    if record.appleRemindersEnabled == true && canReadReminders() {
      let items = await fetchIncompleteReminders()
      if canReadReminders() { result.reminders = items ?? [] }
    }
    if (record.calendarNudges == true || record.googleCalendarID != nil) && canReadEvents() {
      let calendars = calendarStore.calendars(for: .event)
      if record.calendarNudges == true {
        let apple = calendars.filter(isAppleCalendar)
        if !apple.isEmpty { result.apple = cacheableEvents(timedCalendarEvents(in: apple)) }
      }
      if let id = record.googleCalendarID, let source = calendarStore.calendar(withIdentifier: id)?.source {
        let synced = calendars.filter { $0.source.sourceIdentifier == source.sourceIdentifier && $0.type != .subscription }
        if !synced.isEmpty { result.synced = cacheableEvents(timedCalendarEvents(in: synced)) }
      }
    }
    return result
  }
}

// DeviceActivity callbacks are synchronous. Never wait under the shared store lock,
// and never delay session expiry for a provider read.
private final class CheckpointRead: @unchecked Sendable {
  private let finished = DispatchSemaphore(value: 0)
  private var result = NudgeSourceSnapshot()

  func read(_ record: ProtectionOwnerRecord) -> NudgeSourceSnapshot {
    guard record.appleRemindersEnabled == true || record.calendarNudges == true ||
      record.googleCalendarID != nil else { return NudgeSourceSnapshot() }
    let work = Task.detached(priority: .userInitiated) { [self] in
      result = await NudgeEventReader().refresh(record)
      finished.signal()
    }
    if finished.wait(timeout: .now() + .milliseconds(1500)) == .success { return result }
    work.cancel()
    return NudgeSourceSnapshot()
  }
}

/// Extension dispatch never trusts callback-supplied owner/reason identifiers.
/// Read the currently claimed generation and re-evaluate its persisted definitions.
enum ProtectionNativeEngine {
  static let nudgeCategory = "PRODUCTIVITY_NUDGE"
  static let legacyNudgeCategory = "hoosh.session.nudge"
  static let nudgeReward = 30

  static func monitor(_ name: String) {
    guard ProtectionActivationGate.enabled, name.hasPrefix("hoosh.shared.") else { return }
    do {
      let store = try SharedProtectionStore.appGroup()
      // startMonitoring may invoke the extension before the installer releases
      // the state lock. The installer applies the current shield itself.
      guard let snapshot = try store.presentationSnapshot(), let claimed = snapshot.installedOwner,
        snapshot.pendingClaim == nil,
        let installed = snapshot.owners.first(where: { $0.owner == claimed }),
        installed.pendingInstallation == nil, installed.installation?.enabled == true else { return }
      if name.contains(".usage.") {
        // Retiring the completed monitor can generate intervalDidEnd while the
        // next grant holds the store lock. Ignore closed monitors from the
        // committed snapshot before entering the locked reconciliation path.
        let clock = try ProtectionDeviceClock.sample()
        guard let ledger = installed.sessionLedger,
          ledger.sessions.contains(where: { session in
            session.usageBased && session.live(clock) &&
              name == ProtectionNativeDriver.usageMonitorName(owner: claimed, session: session) &&
              ledger.grants.contains { grant in
                grant.app == session.app && grant.boot == clock.boot &&
                  grant.wallEnd > clock.wall && grant.elapsedEnd > clock.elapsed
              }
          }) else { return }
      }
      let (owner, revision) = try current(store)
      if !name.contains(".usage.") {
        guard name.hasPrefix(ProtectionRuntimePlanner.prefix(owner) + "r\(revision).") else { return }
      } else if owner != claimed {
        return
      }
      try ProtectionRuntimeCoordinator(store: store).refresh(owner: owner, revision: revision,
        driver: ProtectionNativeDriver(owner: owner))
    } catch { /* No empty-state fallback, legacy mutation or fabricated success. */ }
  }

  static func usage(_ name: String, event: String) {
    guard ProtectionActivationGate.enabled, event.hasPrefix("usage."),
      let seconds = Int(event.dropFirst(6)), seconds > 0,
      let label = name.components(separatedBy: ".usage.").last?.split(separator: ".").first.map(String.init),
      let group = UUID(uuidString: label) else { return }
    do {
      let store = try SharedProtectionStore.appGroup()
      let (owner, revision) = try current(store)
      var checkedSources: NudgeSourceSnapshot?
      if let record = try store.read()?.owners.first(where: { $0.owner == owner }),
         let session = record.sessionLedger?.sessions.first(where: { $0.usageGroup == group }),
         seconds < session.seconds, session.nudgeSeconds.contains(seconds) {
        checkedSources = CheckpointRead().read(record)
        checkedSources?.connectionID = record.appleRemindersConnectionID
        checkedSources?.calendarID = record.googleCalendarID
      }
      let clock = try ProtectionDeviceClock.sample()
      var reachedEnd = false
      var reminderRemaining: Int?
      var reminder: ProtectionNotificationSuggestion?
      var banner: String?
      _ = try store.updateLatest { next in
        guard next.installedOwner == owner, next.pendingClaim == nil,
          let index = next.owners.firstIndex(where: { $0.owner == owner }),
          next.owners[index].pendingInstallation == nil,
          let runtime = next.owners[index].installation, runtime.enabled, runtime.revision == revision,
          var ledger = next.owners[index].sessionLedger,
          let session = ledger.sessions.first(where: { $0.usageBased && $0.usageGroup == group }),
          name == ProtectionNativeDriver.usageMonitorName(owner: owner, session: session),
          seconds > (session.usageOffsetSeconds ?? 0), seconds <= session.seconds else { return }
        let hasActiveGrant = ledger.grants.contains { grant in
          grant.revision == revision && grant.boot == clock.boot &&
            grant.wallEnd > clock.wall && grant.elapsedEnd > clock.elapsed &&
            ledger.sessions.contains { $0.app == grant.app && $0.usageGroup == group }
        }
        guard hasActiveGrant, try ledger.recordUsage(group: group, seconds: seconds, clock: clock) else { return }
        reachedEnd = seconds == session.seconds
        if session.nudgeSeconds.contains(seconds) {
          reminderRemaining = session.seconds - seconds
          let checkpoint = session.nudgeSeconds.firstIndex(of: seconds) ?? 0
          let now = Date(timeIntervalSince1970: Double(clock.wall) / 1000)
          next.owners[index].replaceDeviceSources(checkedSources ?? NudgeSourceSnapshot(), at: now)
          reminder = next.owners[index].nextNotificationSuggestion(checkpoint: checkpoint, session: group,
            now: Date(timeIntervalSince1970: Double(clock.wall) / 1000))
          if let reminder { banner = next.owners[index].selectBanner(reminder, fits: fitsBanner) }
        }
        next.owners[index].sessionLedger = ledger
      }
      if reachedEnd {
        // Prepare presentation after committing the usage checkpoint, before
        // the foreground app receives the re-applied restriction.
        let applied = try store.withSnapshot { latest -> Bool in
          guard let latest, latest.installedOwner == owner, latest.pendingClaim == nil,
            let record = latest.owners.first(where: { $0.owner == owner }),
            record.pendingInstallation == nil, let runtime = record.installation,
            let ledger = record.sessionLedger,
            runtime.enabled, runtime.revision == revision else { return false }
          let clock = try ProtectionDeviceClock.sample()
          let blocked = try ProtectionNativeDriver.blocked(runtime, ledger: ledger, clock: clock)
          guard !blocked.isEmpty else { return false }
          let now = Date(timeIntervalSince1970: Double(clock.wall) / 1000)
          let completed = ledger.sessions.filter {
            $0.usageBased && $0.usageGroup == group && $0.usageConsumedSeconds == $0.seconds
          }.compactMap { try? JSONDecoder().decode(ApplicationToken.self, from: $0.app) }
            .filter { blocked.contains($0) }
          // A newer grant may have replaced the finished session meanwhile.
          guard !completed.isEmpty else { return false }
          var cards: [Data: ProtectionShieldPresentation] = [:]
          for app in completed {
            guard let card = try? presentation(app, record: record, runtime: runtime, now: clock.wall),
              card.expired, let key = try? presentationKey(app) else { continue }
            cards[key] = card
          }
          // A presentation I/O error must never prevent the block.
          let snapshotWritten: Bool
          do {
            try store.saveExpiryPresentation(.init(preparedAt: now, apps: cards))
            snapshotWritten = true
          } catch {
            store.clearExpiryPresentation()
            snapshotWritten = false
          }
          #if HOOSH_PHYSICAL_NUDGE_QA
          let started = Date().timeIntervalSince1970
          #endif
          try ProtectionOSAdapter.reapplyExpiredSessionShield(blocked)
          #if HOOSH_PHYSICAL_NUDGE_QA
          let qa = UserDefaults(suiteName: SharedProtectionStore.group)
          qa?.set(started, forKey: "hoosh.qa.expiryShieldStartedAt")
          qa?.set(Date().timeIntervalSince1970, forKey: "hoosh.qa.expiryShieldSubmittedAt")
          qa?.set(seconds, forKey: "hoosh.qa.expiryDurationSeconds")
          qa?.set(snapshotWritten ? cards.count : 0, forKey: "hoosh.qa.expiryPreparedAppCount")
          #endif
          return true
        }
        // Match the Swift per-app implementation's order. A stopped monitor
        // may call back, so retire it after the shield write and outside the lock.
        if applied { try? ProtectionOSAdapter.retire([name]) }
      }
      if let remaining = reminderRemaining, remaining > 0, let reminder, let banner {
        removeOutdatedNudges(owner)
        let content = nudgeContent(owner: owner, revision: revision, group: group,
          checkpoint: seconds, remaining: remaining, suggestion: reminder, banner: banner)
        UNUserNotificationCenter.current().add(UNNotificationRequest(
          identifier: "hoosh.shared.nudge." + ProtectionRuntimePlanner.prefix(owner) + group.uuidString + ".\(seconds)",
          content: content, trigger: nil))
      }
    } catch { /* Keep the persisted checkpoint; retry never consumes another session. */ }
  }

  // Measure actual word wrapping. Font leading can make two lines taller than
  // twice lineHeight, so comparing those heights rejected full two-line messages.
  static func fitsBanner(_ text: String) -> Bool {
    let font = UIFont.preferredFont(forTextStyle: .subheadline)
    let width: CGFloat = 253
    var row = ""
    var lines = 1
    for word in text.split(separator: " ") {
      let candidate = row.isEmpty ? String(word) : row + " " + word
      if (candidate as NSString).size(withAttributes: [.font: font]).width <= width {
        row = candidate
      } else {
        lines += 1
        guard lines <= 2, (String(word) as NSString).size(withAttributes: [.font: font]).width <= width else { return false }
        row = String(word)
      }
    }
    return !row.isEmpty
  }

  private static func nudgeContent(owner: ProtectionOwner, revision: Int, group: UUID,
    checkpoint: Int, remaining: Int, suggestion: ProtectionNotificationSuggestion, banner: String) -> UNNotificationContent {
    let content = UNMutableNotificationContent()
    let minutes = max(1, (remaining + 59) / 60)
    content.title = "Tap to pause · +\(nudgeReward) credits"
    content.subtitle = "\(minutes) min left · Hold for details"
    content.body = banner
    content.categoryIdentifier = nudgeCategory
    content.userInfo = ["ownerTag": ProtectionRuntimePlanner.prefix(owner), "revision": revision,
      "group": group.uuidString, "checkpoint": checkpoint, "remainingSeconds": remaining,
      "recommendation": suggestion.line, "questTitle": suggestion.questTitle,
      "rewardPoints": nudgeReward, "tapToPause": true]
    if let id = suggestion.deferredID { content.userInfo["deferredID"] = id.uuidString }
    if let id = suggestion.sourceID { content.userInfo["sourceID"] = id }
    content.sound = .default
    return content
  }

  static func pauseForHostReturn() {
    guard ProtectionActivationGate.enabled else { return }
    do {
      let store = try SharedProtectionStore.appGroup()
      let (owner, revision) = try current(store)
      guard let before = try store.read(),
        let record = before.owners.first(where: { $0.owner == owner }),
        record.installation?.enabled == true else { return }
      if record.sessionLedger?.grants.isEmpty == false {
      _ = try store.update(expectedRevision: before.revision) { next in
        guard next.installedOwner == owner, next.pendingClaim == nil,
          let i = next.owners.firstIndex(where: { $0.owner == owner }),
          next.owners[i].pendingInstallation == nil, next.owners[i].installation?.revision == revision,
          var ledger = next.owners[i].sessionLedger else { return }
        for item in ledger.sessions { ledger.pause(app: item.app) }
        next.owners[i].sessionLedger = ledger
      }
      }
      // Reconcile an already enabled installation even with no live grant.
      // This restores entry shields and lost monitors; stopped plans remain stopped.
      try ProtectionRuntimeCoordinator(store: store).refresh(owner: owner, revision: revision, driver: ProtectionNativeDriver(owner: owner))
    } catch { /* No unconfirmed permission, counter reset or free allowance. */ }
  }

  static func respondToNotification(_ info: [AnyHashable: Any], accept: Bool) -> Bool {
    guard ProtectionActivationGate.enabled,
      let tag = info["ownerTag"] as? String, let rawGroup = info["group"] as? String,
      let group = UUID(uuidString: rawGroup), let checkpoint = info["checkpoint"] as? Int else { return false }
    do {
      let store = try SharedProtectionStore.appGroup()
      let (owner, revision) = try current(store)
      guard tag == ProtectionRuntimePlanner.prefix(owner),
        (info["revision"] as? Int ?? revision) == revision else { return false }
      var recorded = false
      try store.updateLatest { next in
        guard next.installedOwner == owner, next.pendingClaim == nil,
          let index = next.owners.firstIndex(where: { $0.owner == owner }),
          next.owners[index].pendingInstallation == nil,
          let runtime = next.owners[index].installation, runtime.enabled, runtime.revision == revision,
          var ledger = next.owners[index].sessionLedger else { return }

        let clock = try ProtectionDeviceClock.sample()
        let encounter = encounterID("\(group.uuidString):notification:\(checkpoint)")
        var journal = next.owners[index].rewardJournal ?? ProtectionRewardJournal(timezone: runtime.policy.timezoneId)
        guard !(journal.quitEncounters ?? []).contains(encounter), clock.wall >= journal.lastTimestamp else { return }
        if accept {
          guard try ledger.acceptNudge(group: group, checkpoint: checkpoint,
            recommendation: info["recommendation"] as? String, clock: clock) else { return }
          let day = ProtectionRewardJournal.day(clock.wall, timezone: journal.timezone)
          let title = (info["questTitle"] as? String).flatMap {
            !$0.isEmpty && $0.unicodeScalars.count <= 120 ? $0 : nil
          }
          var pending = PendingNudgeQuest(owner: owner, day: day, encounterID: encounter, title: title)
          if let raw = info["deferredID"] as? String {
            guard let id = UUID(uuidString: raw),
              let saved = next.owners[index].deferredNudges?.first(where: { $0.encounter == id }),
              saved.title == title, saved.eligible(Date()) else { return }
            pending.originalEncounter = id
          }
          next.owners[index].pendingNudgeQuest = pending
        } else {
          guard ledger.sessions.contains(where: {
            $0.usageGroup == group && $0.live(clock) && $0.nudgeSeconds.contains(checkpoint)
          }) else { return }
        }
        try journal.appendChoice(encounter: encounter, context: accept ? "notification_accept" : nil,
          revision: revision, clock: clock)
        next.owners[index].rewardJournal = journal
        next.owners[index].sessionLedger = ledger
        recorded = true
      }
      if recorded && accept {
        try? ProtectionRuntimeCoordinator(store: store).refresh(owner: owner, revision: revision, driver: ProtectionNativeDriver(owner: owner))
      }
      return recorded
    } catch { return false }
  }

  private static func encounterID(_ key: String) -> UUID {
    let digest = Array(SHA256.hash(data: Data(key.utf8)).prefix(16))
    return UUID(uuid: (digest[0], digest[1], digest[2], digest[3], digest[4], digest[5], digest[6], digest[7],
      digest[8], digest[9], digest[10], digest[11], digest[12], digest[13], digest[14], digest[15]))
  }

  static func quit(_ app: ApplicationToken) {
    guard ProtectionActivationGate.enabled else { return }
    do {
      let store = try SharedProtectionStore.appGroup()
      let (owner, revision) = try current(store)
      let clock = try ProtectionDeviceClock.sample()
      let snapshot = try store.read()
      _ = try store.update(expectedRevision: snapshot?.revision) { state in
        guard state.installedOwner == owner, state.pendingClaim == nil,
          let index = state.owners.firstIndex(where: { $0.owner == owner }),
          state.owners[index].pendingInstallation == nil,
          let runtime = state.owners[index].installation, runtime.enabled, runtime.revision == revision else { throw ProtectionStoreError.staleLease }
        var record = state.owners[index]
        let key = try ProtectionNativeDriver.key(app, ledger: record.sessionLedger)
        guard try runtime.activeSnapshots.contains(where: {
          guard $0.active(at: clock.wall) else { return false }
          return try ProtectionNativeDriver.apps($0.selection).contains(app)
        }) else { return }
        let currentStart = runtime.activeSnapshots.filter { $0.active(at: clock.wall) }.map(\.startsAt).min() ?? clock.wall
        let session = record.sessionLedger?.sessions.first(where: { $0.app == key && $0.wallEnd > currentStart })
        let context = session.map { $0.remaining(clock) > 0 && $0.wallEnd > clock.wall ? "mid_session" : "expired" } ?? "initial"
        var journal = record.rewardJournal ?? ProtectionRewardJournal(timezone: runtime.policy.timezoneId)
        // The same session can be presented repeatedly by iOS.
        if session?.endedByNudgeAt == nil,
          journal.lastQuitAt.map({ clock.wall - $0 >= 1000 }) ?? true {
          let encounter = session.map { encounterID("\($0.usageGroup):shield:\(context)") } ?? UUID()
          try journal.appendQuit(encounter: encounter, context: context, revision: revision, clock: clock)
        }
        record.rewardJournal = journal
        // Preserve unused progress and daily count; remove this app's live grants.
        record.sessionLedger?.pause(app: key)
        state.owners[index] = record
      }
      try ProtectionRuntimeCoordinator(store: store).refresh(owner: owner, revision: revision, driver: ProtectionNativeDriver(owner: owner))
    } catch { /* Never invent credit confirmation when persistence fails. */ }
  }

  static func allow(_ app: ApplicationToken) -> Bool {
    guard #available(iOS 17.4, *), ProtectionActivationGate.enabled else { return false }
    var stage = "storage"
    do {
      let store = try SharedProtectionStore.appGroup()
      stage = "owner_read"
      let (owner, revision) = try current(store)
      stage = "clock"
      let clock = try ProtectionDeviceClock.sample()
      stage = "grant"
      let driver = ProtectionNativeDriver(owner: owner)
      try ProtectionRuntimeCoordinator(store: store).allow(owner: owner, revision: revision,
        driver: driver, clock: clock, usageBased: true, applyGrant: { runtime, ledger in
          stage = "unlock"
          try driver.applyAllowance(for: app, runtime: runtime, ledger: ledger)
        }) { runtime, ledger in
          let key = try ProtectionNativeDriver.key(app, ledger: ledger)
          let reasons = try runtime.activeSnapshots.filter {
            try ProtectionNativeDriver.apps($0.selection).contains(app)
          }.map { ProtectionSessionReason(id: $0.reasonID, startsAt: $0.startsAt, endsAt: $0.endsAt) }
          return (key, reasons)
        }
      #if HOOSH_PHYSICAL_NUDGE_QA
      UserDefaults(suiteName: SharedProtectionStore.group)?.removeObject(forKey: "hoosh.qa.allowanceFailure")
      #endif
      return true
    } catch {
      #if HOOSH_PHYSICAL_NUDGE_QA
      let failure: String
      if let value = error as? ProtectionTransactionError { failure = String(describing: value) }
      else if let value = error as? ProtectionStoreError { failure = String(describing: value) }
      else if let value = error as? SessionFailure { failure = String(describing: value) }
      else { let value = error as NSError; failure = "\(value.domain):\(value.code)" }
      UserDefaults(suiteName: SharedProtectionStore.group)?.set(stage + ":" + failure, forKey: "hoosh.qa.allowanceFailure")
      #endif
      return false
    }
  }

  /// Read-only presentation. No events, grants, rewards or counters on rendering.
  static func remainingSeconds(_ app: ApplicationToken) -> Int? {
    guard ProtectionActivationGate.enabled, AuthorizationCenter.shared.authorizationStatus == .approved else { return nil }
    do {
      let store = try SharedProtectionStore.appGroup()
      return try store.withSnapshot { state in
        guard let state, let owner = state.installedOwner, state.pendingClaim == nil,
          let record = state.owners.first(where: { $0.owner == owner }), record.pendingInstallation == nil,
          let saved = record.installation, saved.enabled else { return nil }
        let clock = try ProtectionDeviceClock.sample()
        let runtime = try ProtectionRuntimePlanner.resolve(saved, owner: owner, now: clock.wall).runtime
        let ledger = try record.sessionLedger ?? ProtectionSessionLedger(policy: runtime.policy)
        let key = try ProtectionNativeDriver.key(app, ledger: ledger)
        let reasons = try runtime.activeSnapshots.filter { try ProtectionNativeDriver.apps($0.selection).contains(app) }
        guard let earliest = reasons.map(\.endsAt).min() else { return nil }
        let live = ledger.sessions.first(where: { $0.app == key && $0.live(clock) })
        let milliseconds = min(earliest - clock.wall,
          live.map { Int64($0.remaining(clock)) * 1000 } ?? Int64(runtime.policy.sessionSeconds) * 1000)
        guard milliseconds > 0 else { return nil }
        return Int((milliseconds + 999) / 1000)
      }
    } catch { return nil }
  }

  private static func presentationKey(_ app: ApplicationToken) throws -> Data {
    let encoder = JSONEncoder()
    encoder.outputFormatting = [.sortedKeys]
    return try encoder.encode(app)
  }

  static func presentation(_ app: ApplicationToken) -> ProtectionShieldPresentation? {
    guard ProtectionActivationGate.enabled else { return nil }
    do {
      let store = try SharedProtectionStore.appGroup()
      let now = Date()
      if let prepared = store.expiryPresentation(for: try presentationKey(app), now: now) {
        return prepared
      }
      guard let state = try store.presentationSnapshot(), let owner = state.installedOwner,
        state.pendingClaim == nil,
        let record = state.owners.first(where: { $0.owner == owner }),
        let runtime = record.installation, runtime.enabled else { return nil }
      return try presentation(app, record: record, runtime: runtime,
        now: Int64(now.timeIntervalSince1970 * 1000))
    } catch { return nil }
  }

  private static func presentation(_ app: ApplicationToken, record: ProtectionOwnerRecord,
                                   runtime: ProtectionRuntimeRecord, now: Int64) throws -> ProtectionShieldPresentation? {
    let reasons = try runtime.activeSnapshots.filter {
      guard $0.startsAt <= now && now < $0.endsAt else { return false }
      return try ProtectionNativeDriver.apps($0.selection).contains(app)
    }
    guard !reasons.isEmpty else { return nil }
    let key = try ProtectionNativeDriver.key(app, ledger: record.sessionLedger)
    let ledger = record.sessionLedger
    let currentStart = reasons.map(\.startsAt).min() ?? now
    let prior = ledger?.sessions.first(where: { $0.app == key && $0.wallEnd > currentStart })
    let expired = prior.map {
      $0.endedByNudgeAt != nil || $0.wallEnd <= now || ($0.usageConsumedSeconds ?? 0) >= $0.seconds
    } ?? false
    let remaining = prior.flatMap { $0.usageBased && !expired ? max(0, $0.seconds - ($0.usageConsumedSeconds ?? 0)) : nil }
    let used = try ledger?.usedSessions(app: key, wall: now) ?? 0
    let canResume = remaining.map { $0 > 0 } == true
    let granted = canResume && reasons.allSatisfy { reason in
      ledger?.grants.contains {
        $0.app == key && $0.revision == runtime.revision && $0.reasonID == reason.reasonID && $0.wallEnd > now
      } == true
    }
    let allowanceApplied = granted && !ProtectionOSAdapter.isBlocked(app)
    let quitClaimed = prior.map { session in
      let context = expired ? "expired" : "mid_session"
      return session.endedByNudgeAt != nil ||
        record.rewardJournal?.quitEncounters?.contains(encounterID("\(session.usageGroup):shield:\(context)")) == true
    } ?? false
    return ProtectionShieldPresentation(name: record.shieldName, activity: record.goalLabel,
      generatedLine: record.contextualLine(expired ? 2 : (canResume ? 1 : 0), turn: used + (canResume ? 1 : 0), isShield: true), expired: expired, resuming: canResume,
      seconds: remaining ?? runtime.policy.sessionSeconds,
      canContinue: canResume || used < runtime.policy.sessionsPerDay,
      allowanceApplied: allowanceApplied, used: min(max(0, used - (canResume ? 1 : 0)), runtime.policy.sessionsPerDay), limit: runtime.policy.sessionsPerDay, rewardPoints: quitClaimed ? 0 : (prior == nil ? 5 : 20))
  }
  /// Clear requests left by builds that scheduled distraction nudges against wall time.
  /// Current nudges are delivered directly from measured usage checkpoints.
  static func removeOutdatedNudges(_ owner: ProtectionOwner) {
    let center = UNUserNotificationCenter.current()
    center.getDeliveredNotifications { delivered in
      guard let state = try? SharedProtectionStore.appGroup().read(),
        let record = state.owners.first(where: { $0.owner == owner }) else { return }
      let tag = ProtectionRuntimePlanner.prefix(owner)
      let now = Date()
      let ids = delivered.compactMap { notification -> String? in
        let request = notification.request
        let info = request.content.userInfo
        guard request.identifier.hasPrefix("hoosh.shared.nudge."),
          info["ownerTag"] as? String == tag, let title = info["questTitle"] as? String,
          !record.sourceMatches(info["sourceID"] as? String, questTitle: title, now: now)
          else { return nil }
        return request.identifier
      }
      if !ids.isEmpty { center.removeDeliveredNotifications(withIdentifiers: ids) }
    }
  }

  static func clearTimedNudges() {
    let center = UNUserNotificationCenter.current()
    center.removePendingNotificationRequests(withIdentifiers: ["hoosh.dino.health"])
    center.getPendingNotificationRequests { pending in
      let ids = pending.filter {
        $0.trigger is UNTimeIntervalNotificationTrigger &&
          ($0.identifier.hasPrefix("hoosh.shared.nudge.") ||
           $0.identifier.hasPrefix("disconnect.breakReminder."))
      }.map(\.identifier)
      center.removePendingNotificationRequests(withIdentifiers: ids)
    }
  }

  private static func current(_ store: SharedProtectionStore) throws -> (ProtectionOwner, Int) {
    guard let state = try store.read(), let owner = state.installedOwner, state.pendingClaim == nil,
      let record = state.owners.first(where: { $0.owner == owner }), record.pendingInstallation == nil,
      let runtime = record.installation, runtime.enabled else { throw ProtectionStoreError.staleLease }
    return (owner, runtime.revision)
  }
}
#endif
