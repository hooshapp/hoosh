import Foundation
@main struct RewardJournalChecks {
  static func main() throws {
    let owner = ProtectionOwner(namespace: "fixture", userID: UUID(uuidString: "00000000-0000-4000-8000-000000000001")!)
    let other = ProtectionOwner(namespace: "fixture", userID: UUID())
    let root = FileManager.default.temporaryDirectory.appendingPathComponent("hoosh-rewards-\(UUID())")
    defer { try? FileManager.default.removeItem(at: root) }
    let store = SharedProtectionStore(directory: root)
    try store.update(expectedRevision: nil) { state in
      state.owners = [.init(owner: owner), .init(owner: other)]
    }
    guard try store.rewardsRead(owner: owner) == nil else { fatalError("unclaimed empty store became evidence") }
    try store.updateLatest { $0.installedOwner = owner }
    guard try store.rewardsRead(owner: owner) == nil else { fatalError("missing became evidence") }
    var journal = ProtectionRewardJournal(timezone: "UTC")
    let at: Int64 = 1795262400000
    func grant(_ i: Int) -> ProtectionGrantResult {
      .init(session: .init(id: UUID(), app: Data([1]), wallEnd: at + 300000,
        elapsedEnd: 300000, boot: "fixture", seconds: 300), startedNewSession: true, sessionIndex: i, exhausted: i > 2)
    }
    var daily = ProtectionRewardJournal(timezone: "America/New_York")
    let initialGrant = grant(1)
    let clock = ProtectionClock(wall: at, elapsed: 1, boot: "fixture")
    try daily.append(grant: initialGrant, revision: 1, clock: clock, timezone: daily.timezone, openMinutes: 5)
    let resume = ProtectionGrantResult(session: initialGrant.session, startedNewSession: false, sessionIndex: nil, exhausted: nil)
    try daily.append(grant: resume, revision: 1, clock: clock, timezone: daily.timezone, openMinutes: 5)
    guard daily.events.count == 1 else { fatalError("resume charged twice") }
    _ = try daily.batch()
    try daily.ack(installation: daily.installationID, sequence: 1)
    daily = try JSONDecoder().decode(ProtectionRewardJournal.self, from: JSONEncoder().encode(daily))
    daily.closeCompletedDay(at: at + 1000)
    guard daily.events.isEmpty else { fatalError("today counted early") }
    daily.closeCompletedDay(at: at + 86400000)
    daily.closeCompletedDay(at: at + 86401000)
    guard let batch = try daily.batch()["events"] as? [[String: Any]], batch.count == 1,
      batch[0]["kind"] as? String == "day_closed", batch[0]["covered"] as? Bool == true,
      batch[0]["exhausted"] as? Bool == false,
      batch[0]["day"] as? String == ProtectionRewardJournal.day(at, timezone: daily.timezone)
      else { fatalError("missing or duplicate day after restart") }
    daily.observeProtection(at: at + 86402000, revision: 1, exhausted: true)
    daily.observeProtection(at: at + 86403000, revision: 1)
    daily.closeCompletedDay(at: at + 172800000)
    guard daily.events.last?.exhausted == true else { fatalError("lost exhaustion") }
    daily.observeProtection(at: at + 172801000, revision: 1)
    daily.closeCompletedDay(at: at + 5 * 86400000)
    guard daily.events.count == 2 else { fatalError("invented missing days") }
    for i in 1...260 {
      try journal.append(grant: grant(i), revision: 1,
        clock: .init(wall: at + Int64(i), elapsed: Int64(i), boot: "fixture"), timezone: "UTC")
    }
    guard journal.events.count == 256, journal.discarded == 4, journal.events.first?.sequence == 5 else { fatalError("overflow not bounded") }
    let first = try journal.batch(), second = try journal.batch()
    guard NSDictionary(dictionary: first).isEqual(to: second), journal.issued == 36 else { fatalError("retry IDs changed") }
    let wire = try JSONSerialization.data(withJSONObject: first)
    let text = String(decoding: wire, as: UTF8.self)
    guard !text.contains("fixture"), !text.contains("revision"), !text.contains("app"), !text.contains("quit"), !text.contains("day_closed") else { fatalError("unapproved evidence escaped") }
    do { try journal.ack(installation: UUID(), sequence: 36); fatalError("foreign stream ack") } catch ProtectionStoreError.conflict {}
    do { try journal.ack(installation: journal.installationID, sequence: 37); fatalError("unissued ack") } catch ProtectionStoreError.conflict {}
    try store.update(expectedRevision: store.read()?.revision) { $0.owners[0].rewardJournal = journal }
    guard try store.rewardsRead(owner: other) == nil else { fatalError("B could read A’s rewards") }
    do { try store.rewardsAck(owner: other, installation: journal.installationID, sequence: 36); fatalError("B drained A") }
    catch ProtectionStoreError.staleLease {}
    try store.updateLatest { $0.installedOwner = other }
    // Restart keeps offered prefix and IDs; failed upload leaves the same batch.
    let reopened = SharedProtectionStore(directory: root)
    guard NSDictionary(dictionary: try reopened.rewardsRead(owner: owner)!).isEqual(to: first) else { fatalError("restart changed batch") }
    try reopened.rewardsAck(owner: owner, installation: journal.installationID, sequence: 36)
    try reopened.rewardsAck(owner: owner, installation: journal.installationID, sequence: 36)
    guard try reopened.read()!.owners[0].rewardJournal!.events.first?.sequence == 37 else { fatalError("ack removed future data") }
    let before = try reopened.read()!
    let failing = SharedProtectionStore(directory: root, beforeRename: { throw ProtectionStoreError.unavailable })
    do { _ = try failing.rewardsRead(owner: owner); fatalError("failed drain acknowledged") } catch ProtectionStoreError.unavailable {}
    guard try reopened.read() == before else { fatalError("failed write changed durable data") }
    var rollback = journal
    try rollback.append(grant: grant(261), revision: 1, clock: .init(wall: at - 1, elapsed: 1000, boot: "fixture"), timezone: "UTC")
    try rollback.append(grant: grant(262), revision: 1, clock: .init(wall: at + 1000, elapsed: 1000, boot: "fixture"), timezone: "Europe/London")
    guard rollback.discarded == 6, rollback.events == journal.events else { fatalError("clock/zone invented dated evidence") }
    var choices = ProtectionRewardJournal(timezone: "UTC")
    let encounter = UUID()
    try choices.appendQuit(encounter: encounter, context: "initial", revision: 1,
      clock: .init(wall: at, elapsed: 1, boot: "fixture"))
    try choices.appendQuit(encounter: encounter, context: "initial", revision: 1,
      clock: .init(wall: at + 61000, elapsed: 61001, boot: "fixture"))
    guard choices.events.count == 1 else { fatalError("duplicate Quit rewarded twice") }
    let choiceBatch = try choices.batch()
    guard let choiceEvents = choiceBatch["events"] as? [[String: Any]], choiceEvents[0]["kind"] as? String == "quit",
      choiceEvents[0]["context"] as? String == "initial", choiceEvents[0]["exhausted"] is NSNull else { fatalError("invalid Quit wire evidence") }
    try choices.ack(installation: choices.installationID, sequence: 1)
    try choices.appendQuit(encounter: encounter, context: "initial", revision: 1,
      clock: .init(wall: at + 120000, elapsed: 120001, boot: "fixture"))
    guard choices.events.isEmpty else { fatalError("ack/restart lost Quit deduplication") }
    try choices.appendQuit(encounter: UUID(), context: "mid_session", revision: 1,
      clock: .init(wall: at + 30000, elapsed: 30001, boot: "fixture"))
    guard choices.events.count == 1, try choices.batch()["acknowledged"] as? UInt64 == 1 else {
      fatalError("Distinct quit was suppressed or acknowledged cursor was lost")
    }
    var malformed = journal; malformed.issued = malformed.nextSequence
    do { try malformed.validated(); fatalError("invalid cursor accepted") } catch ProtectionStoreError.invalidRecord {}

    var nudge = ProtectionRewardJournal(timezone: "UTC")
    let declined = UUID()
    try nudge.appendChoice(encounter: declined, context: nil, revision: 1, clock: clock)
    try nudge.appendChoice(encounter: declined, context: nil, revision: 1, clock: clock)
    guard nudge.events.count == 1, nudge.events.first?.evidence == "nudge_skipped",
      nudge.lastQuitAt == nil else { fatalError("decline repeated or became a quit") }
    let accepted = UUID()
    try nudge.appendChoice(encounter: accepted, context: "notification_accept", revision: 1, clock: clock)
    var pending = PendingNudgeQuest(owner: owner, day: "2026-12-08", encounterID: accepted,
      title: "Make a rough sketch of something nearby")
    pending.startedAt = at
    guard pending.questID.uuidString.lowercased() == "3e827bd6-2faa-588d-8318-4bbe4d56e0e0" else {
      fatalError("pending quest ID does not match the API")
    }
    try reopened.updateLatest { state in
      state.owners[0].rewardJournal = nudge
      state.owners[0].pendingNudgeQuest = pending
    }
    _ = try store.rewardsRead(owner: owner)
    try store.rewardsAck(owner: owner, installation: nudge.installationID, sequence: 2)
    guard try store.rewardsRead(owner: owner) == nil else { fatalError("acknowledged queue was not empty") }
    guard try store.read()?.owners.first?.pendingNudgeQuest == pending else {
      fatalError("reward ACK lost the pending quest before it could open")
    }
    print("PASS: owner-isolated durable evidence, stable retry/restart, bounded drain/ack, clock/zone gaps, nudge choice deduplication and quest handoff.")
  }
}
