import Foundation
import Darwin
import CryptoKit

struct ProtectionShieldPresentation: Codable, Equatable {
  let name: String?
  let activity: String?
  let generatedLine: String?
  let expired: Bool
  let resuming: Bool
  let seconds: Int
  let canContinue: Bool
  let allowanceApplied: Bool
  let used: Int
  let limit: Int
  let rewardPoints: Int
}

struct ProtectionExpiryPresentation: Codable, Equatable {
  let preparedAt: Date
  let apps: [Data: ProtectionShieldPresentation]

  func presentation(for app: Data, now: Date) -> ProtectionShieldPresentation? {
    guard (0..<30).contains(now.timeIntervalSince(preparedAt)) else { return nil }
    return apps[app]
  }
}

// Foundation-only: extension targets can compile this same source without Expo.
// Native selection bytes never cross the JavaScript bridge.
enum ProtectionStoreError: Error, Equatable {
  case unavailable, locked, corrupt, newerVersion, oversized, conflict, invalidRecord, staleLease
}

struct ProtectionOwner: Codable, Equatable {
  let namespace: String
  let userID: UUID
}
struct ProtectionSelection: Codable, Equatable {
  let revision: UInt64
  let encodedTokens: Data
}
struct ProtectionReason: Codable, Equatable {
  let id: String
  let policyRevision: String
  let selectionRevision: UInt64
  let scheduleName: String
}
struct ProtectionAllowance: Codable, Equatable {
  let reasonID: String
  let deadline: Date
  let day: String
  let timezone: String
}
struct ProtectionReceipt: Codable, Equatable {
  let requestID: UUID
  let revision: UInt64
  let cancelled: Bool
  var fingerprint: Data? = nil
}
struct ProtectionBusinessEvent: Codable, Equatable {
  let id: UUID
  let sequence: UInt64
  let reasonID: String
  let kind: String
  let occurredAt: Date
}
struct ProtectionPublicHoliday: Codable, Equatable {
  let name: String
  let startsAt: Date
  let endsAt: Date
}

struct ProtectionNudgeCopy: Codable, Equatable {
  let activity: String
  let tone: String
  let messages: [String]
  let expiresAt: Date
}

enum SessionNudgeKind: String, Codable, CaseIterable {
  case dino, goal, quest, undatedTask
}

struct ProtectionSessionNudgePlan: Codable, Equatable {
  let session: UUID
  var shownScheduledItems: [String]? = nil
}

struct ProtectionCalendarEvent: Codable, Equatable {
  let startsAt: Date
  let endsAt: Date?
  let title: String?
  var highPriority: Bool? = nil

  func isEligible(at now: Date) -> Bool {
    if let endsAt, endsAt <= now { return false }
    if startsAt <= now { return endsAt != nil }
    return startsAt.timeIntervalSince(now) <= 86400
  }

  static func nudgeTitle(_ text: String?) -> String? {
    guard let text else { return nil }
    let trimmed = text.components(separatedBy: .whitespacesAndNewlines.union(.controlCharacters))
      .filter { !$0.isEmpty }.joined(separator: " ")
    if trimmed.isEmpty { return nil }
    return trimmed.count <= 34 ? trimmed : String(trimmed.prefix(33)) + "…"
  }
}

struct ProtectionNudgeTask: Codable, Equatable {
  let title: String
  var dueDate: Date? = nil
  // Provider date-only values represent a local calendar day, not midnight UTC.
  var dueDay: String? = nil
  var highPriority: Bool? = nil

  func deadline(in calendar: Calendar) -> Date? {
    if let dueDate { return dueDate }
    guard let dueDay else { return nil }
    let parts = dueDay.split(separator: "-").compactMap { Int($0) }
    guard parts.count == 3,
      let date = calendar.date(from: DateComponents(year: parts[0], month: parts[1], day: parts[2])),
      calendar.dateComponents([.year, .month, .day], from: date) ==
        DateComponents(year: parts[0], month: parts[1], day: parts[2]) else { return nil }
    return calendar.dateInterval(of: .day, for: date)?.end.addingTimeInterval(-1)
  }

  func isEligible(at now: Date, calendar: Calendar) -> Bool {
    guard dueDate != nil || dueDay != nil else { return true }
    guard let deadline = deadline(in: calendar) else { return false }
    return deadline <= now || calendar.isDate(deadline, inSameDayAs: now)
  }

  static func isHighPriority(_ title: String?) -> Bool {
    title?.range(of: #"\b(?:assignments?|homework|coursework|exams?|quiz(?:zes)?|midterms?|test prep|study (?:group|session)|meetings?|interviews?|deadlines?|submit)\b"#,
      options: [.regularExpression, .caseInsensitive]) != nil
  }
}

private func sourceFingerprint<T: Encodable>(_ value: T) -> String? {
  let encoder = JSONEncoder()
  encoder.outputFormatting = .sortedKeys
  encoder.dateEncodingStrategy = .secondsSince1970
  guard let bytes = try? encoder.encode(value) else { return nil }
  return Data(SHA256.hash(data: bytes)).base64EncodedString()
}

struct DeferredNudge: Codable, Equatable {
  let encounter: UUID
  let title: String
  let start: Date
  let end: Date

  func eligible(_ now: Date) -> Bool {
    start.timeIntervalSince(now) <= 900 && now.timeIntervalSince(end) < 86400
  }
}

struct ProtectionNotificationSuggestion {
  var deferredID: UUID? = nil
  var sourceID: String? = nil
  let line: String
  let questTitle: String
  let banners: [String]
  let fallback: String

  // Never slice user text or display an already abbreviated provider title.
  func bannerText(avoiding recent: [String] = [], fits: (String) -> Bool) -> String {
    var repeatable: String?
    for candidate in banners {
      let text = candidate.split(whereSeparator: { $0.isWhitespace }).joined(separator: " ")
      if !text.isEmpty, text.count <= 64, !text.contains("…"), !text.contains("..."), fits(text) {
        if !recent.contains(text) { return text }
        if repeatable == nil { repeatable = text }
      }
    }
    return repeatable ?? fallback
  }
}

struct PendingNudgeQuest: Codable, Equatable {
  let encounterID: UUID
  let questID: UUID
  let title: String?
  var originalEncounter: UUID?
  var startedAt: Int64?

  init(owner: ProtectionOwner, day: String, encounterID: UUID, title: String? = nil) {
    self.encounterID = encounterID
    self.title = title
    // Match save_nudge_quest's URL-namespace UUID so the existing API can
    // open the same per-day quest even when rewards were already synced.
    let namespace = UUID(uuidString: "6ba7b811-9dad-11d1-80b4-00c04fd430c8")!.uuid
    let name = "hoosh/nudge-quest/v1/\(owner.userID.uuidString.lowercased())/\(day)"
    var bytes = Array(Insecure.SHA1.hash(data: withUnsafeBytes(of: namespace) {
      Data($0) + Data(name.utf8)
    }).prefix(16))
    bytes[6] = (bytes[6] & 0x0f) | 0x50
    bytes[8] = (bytes[8] & 0x3f) | 0x80
    questID = UUID(uuid: (bytes[0], bytes[1], bytes[2], bytes[3], bytes[4], bytes[5], bytes[6], bytes[7],
      bytes[8], bytes[9], bytes[10], bytes[11], bytes[12], bytes[13], bytes[14], bytes[15]))
  }
}

struct NudgeSourceSnapshot {
  var connectionID: UUID?
  var calendarID: String?
  var reminders: [ProtectionNudgeTask] = []
  var apple: [ProtectionCalendarEvent] = []
  var synced: [ProtectionCalendarEvent] = []
}

struct ProtectionOwnerRecord: Codable, Equatable {
  mutating func replaceDeviceSources(_ fresh: NudgeSourceSnapshot, at now: Date) {
    // Direct OAuth lives in the host. Never reuse an unverified or old snapshot.
    if directGoogleRefreshedAt.map({ (0..<300).contains(now.timeIntervalSince($0)) }) != true {
      directGoogleCalendarEventAt = nil
      directGoogleCalendarEvents = []
      googleTasks = []
      googleTaskTitles = nil
      googleTasksRefreshedAt = nil
    }
    calendarEventAt = nil
    googleCalendarEventAt = nil
    appleCalendarEvents = calendarNudges == true ? fresh.apple : []
    syncedGoogleCalendarEvents = googleCalendarID != nil && googleCalendarID == fresh.calendarID ? fresh.synced : []
    appleReminders = appleRemindersEnabled == true && appleRemindersConnectionID == fresh.connectionID ? fresh.reminders : []
    appleRemindersRefreshedAt = now
  }

  let owner: ProtectionOwner
  var selection: ProtectionSelection?
  var reasons: [ProtectionReason] = []
  var allowances: [ProtectionAllowance] = []
  var receipts: [ProtectionReceipt] = []
  var events: [ProtectionBusinessEvent] = []
  var installation: ProtectionRuntimeRecord?
  var pendingInstallation: ProtectionPendingInstallation?
  var sessionLedger: ProtectionSessionLedger?
  var coverage: String = "unknown"
  var nudgeTone: String? = nil
  var nudgeTurn: Int?
  var recentNudgeLines: [String]?
  var recentBannerTexts: [String]?
  var dinoLowUntil: Date?
  var dinoWarningAt: Date?
  var calendarNudges: Bool?
  var calendarEventAt: Date?
  var googleCalendarID: String?
  var googleCalendarEventAt: Date?
  var directGoogleRefreshedAt: Date?
  var directGoogleCalendarEventAt: Date?
  var appleCalendarEvents: [ProtectionCalendarEvent]?
  var syncedGoogleCalendarEvents: [ProtectionCalendarEvent]?
  var directGoogleCalendarEvents: [ProtectionCalendarEvent]?
  var googleTaskTitles: [String]? // Titles from older builds are treated as undated.
  var googleTasks: [ProtectionNudgeTask]?
  var googleTasksRefreshedAt: Date?
  var appleRemindersEnabled: Bool?
  var appleReminders: [ProtectionNudgeTask]?
  var appleRemindersRefreshedAt: Date?
  var appleRemindersConnectionID: UUID?
  var shuffledNudges: [SessionNudgeKind]?
  var lastShuffledNudge: SessionNudgeKind?
  var lastBlackFridayNudge: Int?
  var publicHoliday: ProtectionPublicHoliday?
  var holidayNudgeMessages: [String]?
  var lastHolidayNudge: ProtectionPublicHoliday?
  var sessionNudgePlans: [ProtectionSessionNudgePlan]?
  var deferredNudges: [DeferredNudge]?
  var pendingNudgeQuest: PendingNudgeQuest?

  private struct UpcomingCalendarEvent {
    let provider: String
    let event: ProtectionCalendarEvent
  }

  private func dinoNeedsCare(at now: Date) -> Bool {
    (dinoLowUntil ?? .distantPast) > now || dinoWarningAt.map { $0 <= now } == true
  }
  func contextualLine(_ index: Int, turn: Int, isShield: Bool = false, now: Date = Date()) -> String {
    let goal = generatedLine(index) ?? goalLine(index)
    let quest = isShield
      ? "Try a quest in Hoosh. Schedule and complete it to earn 50 credits."
      : "Save a quest idea. Finish the quest for 50 credits."
    let low = dinoNeedsCare(at: now)
    let slot = max(0, turn)
    let cycleLength = low ? 6 : 8
    let events = upcomingCalendarEvents(at: now)
    let calendarTurn = slot / cycleLength
    let calendar = events.isEmpty ? goal : calendarNudge(
      events[calendarTurn % events.count], now: now, turn: calendarTurn / events.count)
    if low {
      let cycle = ["Dino needs care. Take a break to earn food credits.", goal,
        "Dino is low on energy. Pause to help.", quest,
        "Dino could use a meal. Step away for a bit.", calendar]
      return cycle[slot % cycle.count]
    }
    let cycle = [goal, quest, calendar, goal, goal, goal, quest, goal]
    return cycle[slot % cycle.count]
  }
  private func upcomingCalendarEvents(at now: Date, all: Bool = false) -> [UpcomingCalendarEvent] {
    func legacy(_ start: Date?) -> [ProtectionCalendarEvent] {
      start.map { [ProtectionCalendarEvent(startsAt: $0, endsAt: nil, title: nil)] } ?? []
    }
    let syncedGoogle = googleCalendarID == nil ? [] : syncedGoogleCalendarEvents ?? legacy(googleCalendarEventAt)
    let directGoogle = directGoogleCalendarEvents ?? legacy(directGoogleCalendarEventAt)
    let candidates: [(String, [ProtectionCalendarEvent])] = [
      ("Apple Calendar", calendarNudges == true ? appleCalendarEvents ?? legacy(calendarEventAt) : []),
      ("Google Calendar", directGoogle.isEmpty ? syncedGoogle : directGoogle),
    ]
    return candidates.flatMap { provider, events in
      let eligible = events.filter { $0.isEligible(at: now) }
      return (all ? eligible : Array(eligible.prefix(1))).map {
        UpcomingCalendarEvent(provider: provider, event: $0)
      }
    }
  }

  private func calendarLead(_ event: UpcomingCalendarEvent, now: Date) -> String {
    let name = event.event.title
    if event.event.startsAt <= now {
      return name.map { "\($0) is on now." } ?? "You have an event now."
    }
    let minutes = max(1, Int(ceil(event.event.startsAt.timeIntervalSince(now) / 60)))
    let hours = minutes / 60
    let rest = minutes % 60
    let time = hours == 0 ? "\(minutes)m" : rest == 0 ? "\(hours)h" : "\(hours)h \(rest)m"
    return name.map { "\($0) starts in \(time)." } ?? "\(event.provider) in \(time)."
  }

  private func calendarNudge(_ event: UpcomingCalendarEvent, now: Date, turn: Int) -> String {
    let lead = calendarLead(event, now: now)
    let lines: [String]
    switch (event.event.startsAt <= now, nudgeTone) {
    case (true, "Direct"): lines = ["Pause and get to it.", "Give it your attention."]
    case (true, "Playful"): lines = ["The feed can wait.", "Let this have its moment."]
    case (true, "Intense"): lines = ["Pause and give it your focus.", "Put the phone down. Focus."]
    case (true, _): lines = ["Give it a moment of focus.", "You can pause here."]
    case (false, "Direct"): lines = ["Get what you need.", "Take a moment to prep."]
    case (false, "Playful"): lines = ["Give future you a head start.", "Take a tiny prep break."]
    case (false, "Intense"): lines = ["Protect your prep time.", "Pause and get ready."]
    default: lines = ["Take a moment to get ready.", "One small step can help."]
    }
    let fitting = lines.filter { lead.count + $0.count < 61 }
    return fitting.isEmpty ? lead : lead + " " + fitting[turn % fitting.count]
  }

  private func taskNudge(_ title: String, turn: Int, status: String) -> String {
    let lines: [String]
    switch nudgeTone {
    case "Direct": lines = ["Pick the first step.", "Pause and start here."]
    case "Playful": lines = ["Give this task a turn.", "One little box to tick."]
    case "Intense": lines = ["Pause and make progress.", "Give this your focus now."]
    default: lines = ["A small start counts.", "Make a little room for it."]
    }
    let lead = "\(title) \(status)."
    let fitting = lines.filter { lead.count + $0.count < 61 }
    return fitting.isEmpty ? lead : lead + " " + fitting[turn % fitting.count]
  }

  private func blackFridayYear(at now: Date, region: String?, timeZone: TimeZone) -> Int? {
    guard region == "US" else { return nil }
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = timeZone
    let day = calendar.dateComponents([.year, .month, .day, .weekday], from: now)
    // Black Friday follows the fourth Thursday of November.
    guard day.month == 11, day.weekday == 6, let date = day.day, (23...29).contains(date) else { return nil }
    return day.year
  }

  private struct ScheduledNudge {
    let key: String
    let highPriority: Bool
    let at: Date
    var event: UpcomingCalendarEvent? = nil
    var task: ProtectionNudgeTask? = nil
  }

  mutating func selectBanner(_ suggestion: ProtectionNotificationSuggestion, fits: (String) -> Bool) -> String {
    let recent = recentBannerTexts ?? []
    let text = suggestion.bannerText(avoiding: recent, fits: fits)
    recentBannerTexts = Array((recent + [text]).suffix(2))
    return text
  }

  // Older delivered nudges only supplied the prefilled quest title.
  func sourceMatches(_ id: String?, questTitle: String, now: Date) -> Bool {
    let tasks = nudgeTasks(at: now, calendar: .current)
    let events = upcomingCalendarEvents(at: now, all: true).map { $0.event }
    if let id {
      if (deferredNudges ?? []).contains(where: { $0.eligible(now) && sourceFingerprint($0) == id }) { return true }
      return tasks.contains { sourceFingerprint($0) == id } || events.contains { sourceFingerprint($0) == id }
    }
    if questTitle.hasPrefix("Work on “") { return tasks.contains { "Work on “\($0.title)”" == questTitle } }
    if questTitle.hasPrefix("Get ready for “") {
      return events.compactMap { $0.title }.contains { "Get ready for “\($0)”" == questTitle }
    }
    return true
  }

  private func nudgeTasks(at now: Date, calendar: Calendar) -> [ProtectionNudgeTask] {
    let google = googleTasksRefreshedAt.map { (0..<86400).contains(now.timeIntervalSince($0)) } == true
      ? (googleTasks ?? (googleTaskTitles ?? []).map { ProtectionNudgeTask(title: $0) }) : []
    let apple = appleRemindersEnabled == true &&
      appleRemindersRefreshedAt.map { (0..<86400).contains(now.timeIntervalSince($0)) } == true
      ? (appleReminders ?? []) : []
    return (apple + google).filter { $0.isEligible(at: now, calendar: calendar) }
  }

  private func scheduledNudges(at now: Date, calendar: Calendar, tasks: [ProtectionNudgeTask]) -> [ScheduledNudge] {
    let events = upcomingCalendarEvents(at: now, all: true)
      .filter { $0.event.startsAt <= now || calendar.isDate($0.event.startsAt, inSameDayAs: now) }
      .map { item in
        let event = item.event
        return ScheduledNudge(
          key: "event|\(event.title?.lowercased() ?? item.provider)|\(event.startsAt.timeIntervalSince1970)",
          highPriority: event.highPriority ?? ProtectionNudgeTask.isHighPriority(event.title),
          at: event.startsAt, event: item)
      }
    let dated = tasks.compactMap { task -> ScheduledNudge? in
      guard let deadline = task.deadline(in: calendar) else { return nil }
      return ScheduledNudge(key: "task|\(task.title.lowercased())|\(deadline.timeIntervalSince1970)",
        highPriority: task.highPriority ?? ProtectionNudgeTask.isHighPriority(task.title), at: deadline, task: task)
    }
    return (events + dated).sorted {
      ($0.highPriority ? 0 : 1, $0.at, $0.key) < ($1.highPriority ? 0 : 1, $1.at, $1.key)
    }
  }

  private mutating func drawShuffledNudge(hasUndatedTask: Bool, now: Date) -> SessionNudgeKind {
    let eligible = SessionNudgeKind.allCases.filter {
      ($0 != .dino || dinoNeedsCare(at: now)) && ($0 != .undatedTask || hasUndatedTask)
    }
    let remaining = (shuffledNudges ?? []).filter(eligible.contains)
    var bag = remaining.isEmpty ? eligible.shuffled() : remaining
    // With two eligible kinds, banning repeats would make every session alternate.
    if eligible.count > 2, bag.first == lastShuffledNudge,
       let other = bag.firstIndex(where: { $0 != lastShuffledNudge }) {
      bag.swapAt(0, other)
    }
    let kind = bag.removeFirst()
    shuffledNudges = bag
    lastShuffledNudge = kind
    return kind
  }

  mutating func nextNotificationLine(checkpoint: Int, session: UUID? = nil, now: Date = Date(),
                                     region: String? = Locale.current.region?.identifier,
                                     timeZone: TimeZone = .current) -> String {
    nextNotificationSuggestion(checkpoint: checkpoint, session: session, now: now, region: region, timeZone: timeZone).line
  }

  mutating func nextNotificationSuggestion(checkpoint: Int, session: UUID? = nil, now: Date = Date(),
                                            region: String? = Locale.current.region?.identifier,
                                            timeZone: TimeZone = .current) -> ProtectionNotificationSuggestion {
    let turn = max(0, nudgeTurn ?? 0) % 24
    let recent = Array((recentNudgeLines ?? []).suffix(4))
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = timeZone
    let tasks = nudgeTasks(at: now, calendar: calendar)
    let undated = tasks.filter { $0.dueDate == nil && $0.dueDay == nil }
    var plans = sessionNudgePlans ?? []
    var plan = plans.first { $0.session == session } ??
      ProtectionSessionNudgePlan(session: session ?? UUID())
    let scheduled = scheduledNudges(at: now, calendar: calendar, tasks: tasks)
    let first = scheduled.lazy.map { item in
      // Store a stable fingerprint so a refreshed snapshot won't repeat an item.
      let key = Data(SHA256.hash(data: Data(item.key.utf8))).base64EncodedString()
      return (item, key)
    }.first { !(plan.shownScheduledItems ?? []).contains($0.1) }
    if let session, let first {
      plan.shownScheduledItems = Array(((plan.shownScheduledItems ?? []) + [first.1]).suffix(8))
      plans.removeAll { $0.session == session }
      sessionNudgePlans = Array((plans + [plan]).suffix(32))
    }

    // Dated priority stays intact. Offer a saved quest before generic prompts.
    let deferred = first == nil ? (deferredNudges ?? []).filter { item in
      item.eligible(now) && !(plan.shownScheduledItems ?? []).contains(item.encounter.uuidString)
    }.min { lhs, rhs in
      (lhs.end <= now ? 1 : 0, lhs.start) < (rhs.end <= now ? 1 : 0, rhs.start)
    } : nil
    if let item = deferred, let session {
      plan.shownScheduledItems = Array(((plan.shownScheduledItems ?? []) + [item.encounter.uuidString]).suffix(8))
      plans.removeAll { $0.session == session }
      sessionNudgePlans = Array((plans + [plan]).suffix(32))
    }
    let kind = first == nil && deferred == nil ? drawShuffledNudge(hasUndatedTask: !undated.isEmpty, now: now) : nil
    let goal = goalLabel ?? "your goal"
    let calendarEvent = first?.0.event
    let scheduledTask = first?.0.task
    var choices: [String]
    var sourceID: String?
    var questTitle = quickQuestTitle
    var banners: [String] = []
    var fallback = "Take a screen break."
    if let item = deferred {
      sourceID = sourceFingerprint(item)
      questTitle = item.title
      let prompt = now < item.start ? "starts soon" : (now < item.end ? "is on now" : "is still open")
      choices = ["“\(item.title)” \(prompt). Ready to get started?"]
      fallback = "Your saved quest \(prompt). Ready to start?"
      banners = choices + ["Ready for “\(item.title)”?", fallback]
    } else if let event = calendarEvent {
      sourceID = sourceFingerprint(event.event)
      let lead = calendarLead(event, now: now)
      let anonymous = ProtectionCalendarEvent(startsAt: event.event.startsAt, endsAt: event.event.endsAt, title: nil)
      fallback = calendarLead(.init(provider: "Event", event: anonymous), now: now)
      let prompt = event.event.startsAt <= now ? "Give it your focus." : "Get ready now."
      banners = [lead + " " + prompt, lead + " Pause now?", fallback + " " + prompt, lead]
      if let title = event.event.title { questTitle = "Get ready for “\(title)”" }
      choices = [calendarNudge(event, now: now, turn: turn), calendarNudge(event, now: now, turn: turn + 1)]
    } else if let task = scheduledTask {
      sourceID = sourceFingerprint(task)
      questTitle = "Work on “\(task.title)”"
      let today = calendar.isDate(task.deadline(in: calendar) ?? now, inSameDayAs: now)
      let label = today ? "Due today" : "Still open"
      banners = ["\(label) · \(task.title). Take the first step now.",
                 today ? "Due today. Ready to start “\(task.title)”?" : "Can you finish “\(task.title)” now?",
                 today ? "A task is due today. Start it before you scroll." : "Got an open task? Start it while it’s on your mind."]
      fallback = today ? "You have a task due today." : "Check your open task."
      let status = today ? "is scheduled for today" : "is still open"
      choices = [taskNudge(task.title, turn: turn, status: status), taskNudge(task.title, turn: turn + 1, status: status)]
    } else {
      switch kind {
      case .undatedTask:
        let task = undated[turn % undated.count]
        sourceID = sourceFingerprint(task)
        questTitle = "Work on “\(task.title)”"
        banners = ["Still on your list · \(task.title). Tackle it now?",
                   "Time for a break? Try “\(task.title)” now.",
                   "Can you finish “\(task.title)” now?", "Pick one thing on your list to finish now."]
        fallback = "Check your open task."
        choices = [taskNudge(task.title, turn: turn, status: "is still open"),
                   taskNudge(task.title, turn: turn + 1, status: "is still open")]
      case .dino:
        banners = ["Dino’s hungry. Pause to earn credits for food.",
                   "Dino needs food. Pause to earn credits."]
        fallback = "Dino needs a meal."
        questTitle = "Take a break away from your phone"
        choices = ["Dino needs care. Take a break to earn food credits.",
                   "Dino is low on energy. Pause to help.",
                   "Dino could use a meal. Step away for a bit."]
      case .quest:
        fallback = "Try a quick quest."
        choices = ["Try a quest on this break.",
                   "Make time for a quick quest.",
                   "Take a moment for an activity you chose."]
      case .goal, nil:
        let index = (max(0, checkpoint) + turn / 3) % 3
        choices = [generatedLine(index)].compactMap { $0 }
          + (0..<3).map { goalLine((index + $0) % 3) }
          + ["Make a little room for \(goal). What could you do first?"]
      }
    }

    if kind == .goal || calendarEvent != nil {
      if let holiday = publicHoliday, holiday.startsAt <= now, now < holiday.endsAt,
         lastHolidayNudge != holiday, calendarEvent == nil {
        let messages = holidayNudgeMessages ?? []
        choices.insert(messages.isEmpty ? "\(holiday.name): take a short break away from your phone."
          : messages[turn % messages.count], at: 0)
        banners = [choices[0], "Take a holiday break. Call someone you miss."]
        lastHolidayNudge = holiday
      } else if let year = blackFridayYear(at: now, region: region, timeZone: timeZone), lastBlackFridayNudge != year {
        if let calendarEvent {
          let lead = calendarLead(calendarEvent, now: now)
          let seasonal = lead + " Enjoy Black Friday."
          if seasonal.count <= 61 { choices.insert(seasonal, at: 0) }
        } else {
          banners = ["Take a Black Friday walk with someone you love."]
          choices.insert("Black Friday idea: swap a scroll for a walk with someone you love.", at: 0)
        }
        lastBlackFridayNudge = year
      }
    }
    let available = choices.filter { !recent.contains($0) }
    // Avoid repeating copy without substituting a different kind of nudge.
    let line = available.first ?? choices[turn % choices.count]
    if banners.isEmpty {
      let prompts = activityPrompts
      if kind == .goal, line.count >= 35, let last = line.last, ".!?".contains(last) {
        banners.append(line)
      }
      banners += kind == .quest ? [prompts.quest, prompts.goal] : [prompts.goal, prompts.quest]
      if shieldActivity == "gym" {
        banners += ["Set your phone down and lace up for the gym.",
                    "What’s your first exercise? Try a warm-up set.",
                    "Take five minutes to warm up for the gym.",
                    "Put on your gym shoes and start moving."]
      }
      banners.append(prompts.compact)
      fallback = prompts.short
    }
    nudgeTurn = (turn + 1) % 24
    recentNudgeLines = Array((recent + [line]).suffix(4))
    // The same bounded title can also prefill the normal quest editor.
    let title = questTitle.unicodeScalars.filter { !CharacterSet.controlCharacters.contains($0) }
    return .init(deferredID: deferred?.encounter, sourceID: sourceID, line: line, questTitle: String(String.UnicodeScalarView(title.prefix(120))),
      banners: banners, fallback: fallback)
  }

  // Keep the user's activity in the shorter versions, even with large type.
  private var activityPrompts: (goal: String, quest: String, compact: String, short: String) {
    switch shieldActivity {
    case "gym":
      return ("Ready to work out? Put your shoes on now.",
              "Put your phone down and start your warm-up.",
              "Lace up for your warm-up.", "Start your warm-up.")
    case "reading":
      return ("How does the chapter end? Pick up your book.",
              "Put your phone down and finish that chapter.",
              "Trade a scroll for a chapter.", "Pick up your book.")
    case "walking":
      return ("Need a change of scene? Take a short walk.",
              "Leave the feed here. Walk around the block.",
              "Step outside for a short walk.", "Take a short walk.")
    case "arts_and_crafts":
      return ("What catches your eye? Sketch it on paper.",
              "Put the phone down. Draw what’s in front of you.",
              "Grab a pencil and sketch.", "Start a sketch.")
    case "music":
      return ("Which part trips you up? Play it slowly.",
              "Pause the feed. Practice one part of a song.",
              "Play a tricky part slowly.", "Practice a song.")
    case "cooking":
      return ("What’s for dinner? Pick a recipe to try.",
              "Put your phone down. Get the ingredients out.",
              "Pick a recipe and get set.", "Pick a recipe.")
    default:
      if let goal = goalLabel {
        return ("You chose \(goal). What can you start now?",
                "Pause the scroll. Make time for \(goal).",
                "Make time for \(goal).", "Start your goal.")
      }
      return ("What did you want to do before you opened this app?",
              "Put your phone down. Try a quick quest.",
              "Take a break for a quest.", "Try a quick quest.")
    }
  }

  var quickQuestTitle: String {
    switch shieldActivity {
    case "reading": return "Read the book you’ve been meaning to finish"
    case "gym": return "Start a short warm-up"
    case "walking": return "Take a short walk"
    case "arts_and_crafts": return "Make a rough sketch of something nearby"
    case "music": return "Practice one part of a song"
    case "cooking": return "Get one ingredient ready"
    default: return goalLabel.map { "Take one step toward \($0)" } ?? "Take a break away from your phone"
    }
  }
  var goalLabel: String? {
    guard let activity = shieldActivity else { return nil }
    if activity.hasPrefix("custom:") { return String(activity.dropFirst("custom:".count)) }
    return ["reading": "reading", "gym": "working out", "walking": "a walk",
      "arts_and_crafts": "arts and crafts", "music": "music", "cooking": "cooking"][activity]
  }
  func goalLine(_ index: Int) -> String {
    let goal = goalLabel ?? "something you want to do"
    let lines: [String]
    switch nudgeTone {
    case "Direct":
      lines = ["Pick one next step for \(goal).", "Put the phone down and make time for \(goal).", "Start \(goal) now. One small step is enough."]
    case "Playful":
      lines = ["Give \(goal) the next spot in your lineup.", "Plot twist: \(goal) gets a turn.", "Let the feed wait. Go make time for \(goal)."]
    case "Intense":
      lines = ["Protect the time you set aside for \(goal).", "Choose \(goal). Put the phone down and follow through.", "Take the first step toward \(goal) now."]
    default:
      lines = ["Think of one small way to make time for \(goal).", "Take a breath and give yourself a little time for \(goal).", "Ready for \(goal)? A small start is enough."]
    }
    return lines[min(max(index, 0), lines.count - 1)]
  }
  var generatedNudges: ProtectionNudgeCopy?
  func generatedLine(_ index: Int) -> String? {
    guard let pack = generatedNudges, pack.activity == shieldActivity,
      pack.tone == (nudgeTone ?? "Supportive"), pack.expiresAt > Date(),
      pack.messages.indices.contains(index) else { return nil }
    return pack.messages[index]
  }
  var shieldName: String? = nil
  var shieldActivity: String? = nil
  var rewardJournal: ProtectionRewardJournal?
}
struct ProtectionClaim: Codable, Equatable {
  let id: UUID
  let previousOwner: ProtectionOwner?
  let nextOwner: ProtectionOwner
  // A pending claim does not authorize a new installation. C04 must verify Stop.
  var phase: String = "awaiting_stop"
}
struct ProtectionState: Codable, Equatable {
  var version: Int = 4
  var revision: UInt64 = 0
  var legacyStopped: Bool?
  var installedOwner: ProtectionOwner?
  var pendingClaim: ProtectionClaim?
  var owners: [ProtectionOwnerRecord] = []

  var permitsLegacyCallbacks: Bool { pendingClaim == nil && legacyStopped != true && installedOwner == nil }

  func validated() throws {
    guard (1...4).contains(version) else { throw version > 4 ? ProtectionStoreError.newerVersion : .corrupt }
    guard owners.count <= 16, Set(owners.map { "\($0.owner.namespace):\($0.owner.userID)" }).count == owners.count,
          installedOwner == nil || owners.contains(where: { $0.owner == installedOwner }),
          pendingClaim == nil || (pendingClaim?.previousOwner == installedOwner && pendingClaim?.phase == "awaiting_stop") else { throw ProtectionStoreError.invalidRecord }
    for record in owners {
      guard record.nudgeTone == nil || ["Supportive", "Direct", "Playful", "Intense"].contains(record.nudgeTone!) else { throw ProtectionStoreError.invalidRecord }
      if version < 4 && record.rewardJournal != nil { throw ProtectionStoreError.invalidRecord }
      try record.rewardJournal?.validated()
      if version == 1 && (record.installation != nil || record.pendingInstallation != nil || record.sessionLedger != nil || record.receipts.contains(where: { $0.fingerprint != nil })) {
        throw ProtectionStoreError.invalidRecord
      }
      if version < 3 && (record.installation?.weeklyEnabled != nil || record.pendingInstallation?.target.weeklyEnabled != nil || record.installation?.quests.contains(where: { $0.requestID != nil }) == true) {
        throw ProtectionStoreError.invalidRecord
      }
      if let installed = record.installation { try installed.validated() }
      if let pending = record.pendingInstallation {
        try pending.target.validated()
        guard pending.fingerprint.count == 32, !record.receipts.contains(where: { $0.requestID == pending.requestID }),
              pending.target.revision == (record.installation?.revision ?? 0) + 1 else { throw ProtectionStoreError.invalidRecord }
      }
      guard record.receipts.allSatisfy({ $0.fingerprint == nil || $0.fingerprint?.count == 32 }) else { throw ProtectionStoreError.invalidRecord }
      guard !record.owner.namespace.isEmpty, record.owner.namespace.utf8.count <= 256,
            record.reasons.count <= 256, record.allowances.count <= 256,
            record.receipts.count <= 512, record.events.count <= 2048,
            record.selection?.encodedTokens.count ?? 0 <= 262144,
            record.selection == nil || (record.selection!.revision > 0 && record.selection!.revision <= 2147483647),
            ["unknown", "partial", "observed", "unavailable"].contains(record.coverage),
            Set(record.reasons.map(\.id)).count == record.reasons.count,
            Set(record.receipts.map(\.requestID)).count == record.receipts.count,
            Set(record.events.map(\.id)).count == record.events.count else { throw ProtectionStoreError.invalidRecord }
      for reason in record.reasons {
        guard !reason.id.isEmpty, reason.id.utf8.count <= 256, reason.policyRevision.utf8.count <= 256,
              !reason.scheduleName.isEmpty, reason.scheduleName.utf8.count <= 256,
              reason.selectionRevision > 0, reason.selectionRevision <= (record.selection?.revision ?? 0) else { throw ProtectionStoreError.invalidRecord }
      }
      for allowance in record.allowances {
        guard record.reasons.contains(where: { $0.id == allowance.reasonID }),
              allowance.day.count == 10, TimeZone(identifier: allowance.timezone) != nil,
              allowance.deadline.timeIntervalSince1970.isFinite else { throw ProtectionStoreError.invalidRecord }
      }
      var last: UInt64 = 0
      for event in record.events {
        guard event.sequence > last, !event.kind.isEmpty, event.kind.utf8.count <= 128,
              event.reasonID.utf8.count <= 256, event.occurredAt.timeIntervalSince1970.isFinite else { throw ProtectionStoreError.invalidRecord }
        last = event.sequence
      }
    }
  }
}

/// One lock file + atomic renamed state file. Never remove/replace the lock inode.
/// Missing is nil; unreadable/corrupt/newer records throw and are never reset.
final class SharedProtectionStore {
  static let group = "group.com.AnishaDasgupta.DisconnectApp"
  static let maximumBytes = 2 * 1024 * 1024
  private let directory: URL
  private let beforeRename: (() throws -> Void)?
  init(directory: URL, beforeRename: (() throws -> Void)? = nil) {
    self.directory = directory
    self.beforeRename = beforeRename
  }
  #if os(iOS)
  static func appGroup() throws -> SharedProtectionStore {
    guard let root = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group) else {
      throw ProtectionStoreError.unavailable
    }
    return SharedProtectionStore(directory: root.appendingPathComponent("SharedProductProtection", isDirectory: true))
  }
  #endif
  func read() throws -> ProtectionState? { try locked { try readLocked() } }
  /// Rendering only: writers atomically rename a complete state file. Avoid
  /// filesystem mutations and waiting on another process's transaction lock.
  /// Never use this snapshot to authorize or commit an action.
  func presentationSnapshot() throws -> ProtectionState? {
    // Committed state was validated before its atomic rename. Rechecking the
    // entire rewards journal and schedule history can miss the shield UI deadline.
    try readLocked(validate: false)
  }
  private var expiryPresentationURL: URL { directory.appendingPathComponent("expiry-presentation.json") }

  // Written while the caller holds the state lock, before sending the shield
  // setting to iOS. The render path only reads this small, atomic file.
  func saveExpiryPresentation(_ snapshot: ProtectionExpiryPresentation) throws {
    let data = try JSONEncoder().encode(snapshot)
    guard data.count <= 128 * 1024 else { throw ProtectionStoreError.oversized }
    #if os(iOS)
    try data.write(to: expiryPresentationURL, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    #else
    try data.write(to: expiryPresentationURL, options: .atomic)
    #endif
  }

  func expiryPresentation(for app: Data, now: Date) -> ProtectionShieldPresentation? {
    guard let data = try? Data(contentsOf: expiryPresentationURL), data.count <= 128 * 1024,
      let snapshot = try? JSONDecoder().decode(ProtectionExpiryPresentation.self, from: data) else { return nil }
    return snapshot.presentation(for: app, now: now)
  }

  func clearExpiryPresentation() {
    try? FileManager.default.removeItem(at: expiryPresentationURL)
  }

  func withSnapshot<T>(_ action: (ProtectionState?) throws -> T) throws -> T {
    try locked { try action(try readLocked()) }
  }
  @discardableResult
  func update(expectedRevision: UInt64?, _ edit: (inout ProtectionState) throws -> Void) throws -> ProtectionState {
    try mutate(checkRevision: { $0?.revision == expectedRevision }, edit)
  }

  // The caller validates its owner and operation inside the same file lock.
  @discardableResult
  func updateLatest(_ edit: (inout ProtectionState) throws -> Void) throws -> ProtectionState {
    try mutate(checkRevision: { $0 != nil }, edit)
  }

  private func mutate(checkRevision: (ProtectionState?) -> Bool,
                      _ edit: (inout ProtectionState) throws -> Void) throws -> ProtectionState {
    try locked {
      let previous = try readLocked()
      guard checkRevision(previous) else { throw ProtectionStoreError.conflict }
      var next = previous ?? ProtectionState()
      try edit(&next)
      guard next.version == (previous?.version ?? 4), next.revision == (previous?.revision ?? 0),
            next.revision < UInt64.max else { throw ProtectionStoreError.invalidRecord }
      next.revision += 1
      next.version = 4 // Upgrade only as part of an atomic successful write.
      try next.validated()
      let encoder = JSONEncoder()
      encoder.outputFormatting = [.sortedKeys]
      let data = try encoder.encode(next)
      guard data.count <= Self.maximumBytes else { throw ProtectionStoreError.oversized }
      let temporary = directory.appendingPathComponent("pending-\(UUID().uuidString)")
      defer { try? FileManager.default.removeItem(at: temporary) }
      try data.write(to: temporary, options: .withoutOverwriting)
      try protect(temporary)
      let fd = open(temporary.path, O_RDONLY)
      guard fd >= 0 else { throw ioError() }
      defer { close(fd) }
      guard fsync(fd) == 0 else { throw ioError() }
      try beforeRename?()
      guard rename(temporary.path, stateURL.path) == 0 else { throw ioError() }
      // Persist directory metadata as well as contents. A failure requires readback;
      // callers must not retry with a new request ID and assume the write was absent.
      let parent = open(directory.path, O_RDONLY)
      guard parent >= 0 else { throw ioError() }
      defer { close(parent) }
      guard fsync(parent) == 0 else { throw ioError() }
      guard try readLocked() == next else { throw ProtectionStoreError.corrupt }
      return next
    }
  }
  // Keep one path across schemas: an older reader must see a newer header,
  // not a missing file that could be mistaken for an empty installation.
  private var stateURL: URL { directory.appendingPathComponent("state-v1.json") }
  private func readLocked(validate: Bool = true) throws -> ProtectionState? {
    do {
      let attributes = try FileManager.default.attributesOfItem(atPath: stateURL.path)
      guard let size = attributes[.size] as? NSNumber, size.intValue <= Self.maximumBytes else { throw ProtectionStoreError.oversized }
      let data = try Data(contentsOf: stateURL)
      guard data.count <= Self.maximumBytes else { throw ProtectionStoreError.oversized }
      struct Header: Decodable { let version: Int }
      guard let header = try? JSONDecoder().decode(Header.self, from: data) else { throw ProtectionStoreError.corrupt }
      guard (1...4).contains(header.version) else { throw header.version > 4 ? ProtectionStoreError.newerVersion : .corrupt }
      guard let state = try? JSONDecoder().decode(ProtectionState.self, from: data) else { throw ProtectionStoreError.corrupt }
      if validate { try state.validated() }
      return state
    } catch let error as ProtectionStoreError { throw error }
    catch {
      let ns = error as NSError
      if ns.domain == NSCocoaErrorDomain && [NSFileNoSuchFileError, NSFileReadNoSuchFileError].contains(ns.code) { return nil }
      if ns.domain == NSCocoaErrorDomain && ns.code == NSFileReadNoPermissionError { throw ProtectionStoreError.locked }
      throw ProtectionStoreError.unavailable
    }
  }
  private func locked<T>(_ action: () throws -> T) throws -> T {
    do {
      try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
      try protect(directory)
    } catch {
      let ns = error as NSError
      if ns.domain == NSCocoaErrorDomain && [NSFileReadNoPermissionError, NSFileWriteNoPermissionError].contains(ns.code) {
        throw ProtectionStoreError.locked
      }
      throw ProtectionStoreError.unavailable
    }
    let fd = open(directory.appendingPathComponent("state.lock").path, O_CREAT | O_RDWR, S_IRUSR | S_IWUSR)
    guard fd >= 0 else { throw ioError() }
    defer { close(fd) }
    try protect(directory.appendingPathComponent("state.lock"))
    guard flock(fd, LOCK_EX) == 0 else { throw ioError() }
    defer { _ = flock(fd, LOCK_UN) }
    // A killed writer can leave a temporary file, never a partial committed file.
    // Under the same lock, no live writer can own one of these leftovers.
    for url in try FileManager.default.contentsOfDirectory(at: directory, includingPropertiesForKeys: nil) {
      let name = url.lastPathComponent
      if name.hasPrefix("pending-"), UUID(uuidString: String(name.dropFirst(8))) != nil {
        try FileManager.default.removeItem(at: url)
      }
    }
    return try action()
  }
  private func protect(_ url: URL) throws {
    #if os(iOS)
    try FileManager.default.setAttributes([.protectionKey: FileProtectionType.completeUntilFirstUserAuthentication], ofItemAtPath: url.path)
    #endif
  }
  private func ioError() -> ProtectionStoreError {
    errno == EACCES || errno == EPERM ? .locked : .unavailable
  }
}

/// Bridge-lifetime authority, deliberately never serialized. Login does not claim
/// installed state. Out-of-order cleanup cannot invalidate a replacement lease.
final class ProtectionOwnerLeases {
  private let lock = NSLock()
  private var active: (owner: ProtectionOwner, token: UUID)?
  func begin(_ owner: ProtectionOwner) -> UUID {
    lock.lock(); defer { lock.unlock() }
    let token = UUID()
    active = (owner, token)
    return token
  }
  func withLease<T>(_ owner: ProtectionOwner, token: UUID, _ action: () throws -> T) throws -> T {
    lock.lock(); defer { lock.unlock() }
    guard active?.owner == owner, active?.token == token else { throw ProtectionStoreError.staleLease }
    return try action()
  }
  func require(_ owner: ProtectionOwner, token: UUID) throws {
    lock.lock(); defer { lock.unlock() }
    guard active?.owner == owner, active?.token == token else { throw ProtectionStoreError.staleLease }
  }
  func end(_ token: UUID) {
    lock.lock(); defer { lock.unlock() }
    if active?.token == token { active = nil }
  }
  func destroy() {
    lock.lock(); defer { lock.unlock() }
    active = nil
  }
}

#if os(iOS)
/// Called while the store lock is held, including delayed extension callbacks.
/// Unreadable/newer state fails closed: preserve restrictions, do not use pilot data.
enum SharedProtectionExtensionFence {
  static func withLegacyAccess(_ action: () -> Void) -> Bool {
    do {
      let store = try SharedProtectionStore.appGroup()
      return try store.withSnapshot { state in
        guard state?.permitsLegacyCallbacks ?? true else { return false }
        action()
        return true
      }
    } catch { return false }
  }
}
#endif

/// Content-free, owner-local evidence. A consumed allowance is not a confirmed
/// quit, complete day, Screen Time measurement or proof the SDK installed it.
struct ProtectionRewardEvidence: Codable, Equatable {
  let id: UUID
  let sequence: UInt64
  let occurredAt: Int64
  let day: String
  let exhausted: Bool
  let revision: Int
  let evidence: String
  var encounterID: UUID? = nil
  var context: String? = nil
  var sessionMinutes: Int? = nil
}
struct ProtectionRewardJournal: Codable, Equatable {
  static let maximum: UInt64 = 9007199254740991
  let installationID: UUID
  let timezone: String
  var nextSequence: UInt64 = 1
  var acknowledged: UInt64 = 0
  var issued: UInt64 = 0
  var discarded: UInt64 = 0
  var lastTimestamp: Int64 = 0
  var events: [ProtectionRewardEvidence] = []
  var quitEncounters: [UUID]? = nil
  var lastQuitAt: Int64? = nil
  // Survives acknowledgement of the individual actions.
  var protectedAt: Int64?
  var protectedRevision: Int?
  var protectedExhausted: Bool?
  var protectedDiscarded: UInt64?

  init(timezone: String) { self.installationID = UUID(); self.timezone = timezone }
  func validated() throws {
    guard TimeZone(identifier: timezone) != nil, timezone.utf8.count <= 128,
      nextSequence > 0, nextSequence <= Self.maximum,
      acknowledged <= issued, issued < nextSequence, discarded <= Self.maximum,
      lastTimestamp >= 0, lastTimestamp <= 4102444800000,
      events.count <= 256, Set(events.map(\.id)).count == events.count,
      (quitEncounters?.count ?? 0) <= 512 else { throw ProtectionStoreError.invalidRecord }
    var last = acknowledged, timestamp: Int64 = 0
    for event in events {
      guard event.sequence > last, event.sequence < nextSequence, event.occurredAt >= timestamp,
        event.occurredAt <= lastTimestamp, event.occurredAt >= 0,
        event.day == Self.day(event.occurredAt, timezone: timezone, previous: event.evidence == "day_closed"),
        (1...2147483647).contains(event.revision), ["allowance_consumed", "quit_selected", "nudge_skipped", "app_open", "day_closed"].contains(event.evidence),
        event.sessionMinutes.map({ ["allowance_consumed", "app_open"].contains(event.evidence) && (1...1440).contains($0) }) ?? true,
        event.evidence != "app_open" || event.sessionMinutes != nil,
        event.evidence != "nudge_skipped" || (event.encounterID != nil && event.context == nil),
        event.evidence != "quit_selected" || (event.encounterID != nil && ["initial", "mid_session", "expired", "notification_accept"].contains(event.context ?? "")) else { throw ProtectionStoreError.invalidRecord }
      last = event.sequence; timestamp = event.occurredAt
    }
  }
  static func day(_ at: Int64, timezone: String, previous: Bool = false) -> String {
    let formatter = DateFormatter(); formatter.calendar = Calendar(identifier: .gregorian)
    formatter.locale = Locale(identifier: "en_US_POSIX"); formatter.timeZone = TimeZone(identifier: timezone)
    formatter.dateFormat = "yyyy-MM-dd"
    let date = Date(timeIntervalSince1970: Double(at) / 1000)
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = formatter.timeZone
    return formatter.string(from: previous ? calendar.date(byAdding: .day, value: -1, to: date) ?? date : date)
  }

  mutating func closeCompletedDay(at now: Int64) {
    guard let at = protectedAt, let revision = protectedRevision, now >= lastTimestamp,
      now > at, Self.day(at, timezone: timezone) != Self.day(now, timezone: timezone) else { return }
    let day = Self.day(at, timezone: timezone)
    protectedAt = nil
    guard day == Self.day(now, timezone: timezone, previous: true),
      protectedDiscarded == discarded, events.count < 256, nextSequence < Self.maximum else { return }
    events.append(.init(id: UUID(), sequence: nextSequence, occurredAt: now, day: day,
      exhausted: protectedExhausted == true, revision: revision, evidence: "day_closed"))
    lastTimestamp = now
    nextSequence += 1
  }

  mutating func observeProtection(at now: Int64, revision: Int, exhausted: Bool = false) {
    guard now >= lastTimestamp, now >= (protectedAt ?? 0) else { return }
    closeCompletedDay(at: now)
    if protectedAt == nil {
      protectedDiscarded = discarded
      protectedExhausted = false
    }
    protectedAt = now
    protectedRevision = revision
    if exhausted { protectedExhausted = true }

  }
  mutating func append(grant: ProtectionGrantResult, revision: Int, clock: ProtectionClock, timezone: String, openMinutes: Int? = nil) throws {
    guard grant.startedNewSession else { return }
    try clock.validate()
    guard nextSequence < Self.maximum, discarded < Self.maximum else { throw ProtectionStoreError.oversized }
    if clock.wall >= lastTimestamp && timezone == self.timezone {
      observeProtection(at: clock.wall, revision: revision, exhausted: grant.exhausted == true)
    }
    guard nextSequence < Self.maximum else { throw ProtectionStoreError.oversized }
    let sequence = nextSequence; nextSequence += 1
    // Clock rollback or a changed policy zone is an explicit evidence gap, never
    // a shifted date, new installation identity or fabricated healthy day.
    guard clock.wall >= lastTimestamp, timezone == self.timezone else { discarded += 1; return }
    if events.count == 256 { events.removeFirst(); discarded += 1 }
    events.append(.init(id: grant.session.id, sequence: sequence, occurredAt: clock.wall,
      day: Self.day(clock.wall, timezone: timezone), exhausted: grant.exhausted ?? false,
      revision: revision, evidence: "allowance_consumed",
      sessionMinutes: openMinutes ?? (grant.session.seconds + 59) / 60))
    lastTimestamp = clock.wall
    try validated()
  }
  /// Reward evidence is the explicit Quit action, not an inferred app-exit callback.
  mutating func appendQuit(encounter: UUID, context: String, revision: Int, clock: ProtectionClock) throws {
    guard ["initial", "mid_session", "expired", "notification_accept"].contains(context) else { return }
    try appendChoice(encounter: encounter, context: context, revision: revision, clock: clock)
  }
  mutating func appendChoice(encounter: UUID, context: String?, revision: Int, clock: ProtectionClock) throws {
    try clock.validate()
    guard !(quitEncounters ?? []).contains(encounter),
      clock.wall >= lastTimestamp else { return }
    observeProtection(at: clock.wall, revision: revision)
    guard nextSequence < Self.maximum else { throw ProtectionStoreError.oversized }
    if events.count == 256 { events.removeFirst(); discarded += 1 }
    events.append(.init(id: UUID(), sequence: nextSequence, occurredAt: clock.wall,
      day: Self.day(clock.wall, timezone: timezone), exhausted: false, revision: revision,
      evidence: context == nil ? "nudge_skipped" : "quit_selected", encounterID: encounter, context: context))
    nextSequence += 1; lastTimestamp = clock.wall
    if context != nil { lastQuitAt = clock.wall }
    quitEncounters = Array(((quitEncounters ?? []) + [encounter]).suffix(512))
    try validated()
  }
  mutating func batch() throws -> [String: Any] {
    try validated()
    let prefix = Array(events.prefix(32))
    if let last = prefix.last { issued = max(issued, last.sequence) }
    let formatter = ISO8601DateFormatter(); formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    return ["installation_id": installationID.uuidString.lowercased(), "timezone_id": timezone,
      "discarded": discarded, "acknowledged": acknowledged, "events": prefix.map { event -> [String: Any] in
        var signal: [String: Any] = ["event_id": event.id.uuidString.lowercased(), "sequence": event.sequence,
         "occurred_at": formatter.string(from: Date(timeIntervalSince1970: Double(event.occurredAt) / 1000)),
         "kind": event.evidence == "quit_selected" ? "quit" : event.evidence == "nudge_skipped" ? "nudge_skipped" : event.evidence == "day_closed" ? "day_closed" : event.evidence == "app_open" ? "app_open" : "allowance", "day": event.day,
         "encounter_id": event.encounterID.map { $0.uuidString.lowercased() as Any } ?? NSNull(),
         "context": event.context.map { $0 as Any } ?? NSNull(),
         "exhausted": ["allowance_consumed", "day_closed"].contains(event.evidence) ? event.exhausted as Any : NSNull(), "covered": event.evidence == "day_closed" ? true as Any : NSNull()]
        if let minutes = event.sessionMinutes { signal["session_minutes"] = minutes }
        return signal
      }]
  }
  mutating func ack(installation: UUID, sequence: UInt64) throws {
    guard installation == installationID, sequence > 0, sequence <= issued else { throw ProtectionStoreError.conflict }
    if sequence <= acknowledged { return }
    // Only acknowledge a prefix actually offered to the host, never future data.
    guard events.contains(where: { $0.sequence == sequence }) else { throw ProtectionStoreError.conflict }
    events.removeAll { $0.sequence <= sequence }; acknowledged = sequence
    try validated()
  }
}

extension SharedProtectionStore {
  func rewardsRead(owner: ProtectionOwner, now: Int64? = nil) throws -> [String: Any]? {
    // Committed snapshots are atomic. Take the write lock only to issue a batch.
    guard let snapshot = try readLocked() else { return nil }
    // The caller holds the verified account lease. Pending reward evidence
    // belongs to its saved owner even when another account controls protection.
    guard let journal = snapshot.owners.first(where: { $0.owner == owner })?.rewardJournal else { return nil }
    if journal.events.isEmpty {
      guard let now, let at = journal.protectedAt, now > at,
        ProtectionRewardJournal.day(at, timezone: journal.timezone) != ProtectionRewardJournal.day(now, timezone: journal.timezone)
        else { return nil }
    }
    var result: [String: Any]?
    try updateLatest { state in
      guard let i = state.owners.firstIndex(where: { $0.owner == owner }) else { return }
      guard var journal = state.owners[i].rewardJournal else { return }
      if let now { journal.closeCompletedDay(at: now) }
      guard !journal.events.isEmpty else { state.owners[i].rewardJournal = journal; return }
      result = try journal.batch(); state.owners[i].rewardJournal = journal
    }
    return result
  }
  func rewardsAck(owner: ProtectionOwner, installation: UUID, sequence: UInt64) throws {
    try updateLatest { state in
      guard let i = state.owners.firstIndex(where: { $0.owner == owner }),
        var journal = state.owners[i].rewardJournal else { throw ProtectionStoreError.staleLease }
      try journal.ack(installation: installation, sequence: sequence)
      state.owners[i].rewardJournal = journal
    }
  }
}
