import ExpoModulesCore
import UIKit
import SwiftUI
import FamilyControls
import ManagedSettings
import DeviceActivity
import OSLog

struct UsageBaselineConfirmation {
  let totalMinutes: Int
  let days: Int
  let endsBefore: String
  let timezone: String
}

/// Report contents stay in Apple's extension. Only the user's explicit text entry returns to the host.
final class UsageBaselinePresenter: NSObject, UIAdaptivePresentationControllerDelegate {
  private var controller: UIViewController?
  private var finish: ((Result<UsageBaselineConfirmation, Error>) -> Void)?
  private var background: NSObjectProtocol?
  @MainActor func present(selection: FamilyActivitySelection, check: @escaping () -> Bool) async throws -> UsageBaselineConfirmation {
    guard finish == nil, UIApplication.shared.applicationState == .active,
      let presenter = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene }).flatMap(\.windows).first(where: \.isKeyWindow)?.rootViewController else { throw SelectionFailure.unavailable }
    var top = presenter
    while let shown = top.presentedViewController { top = shown }
    guard !top.isBeingDismissed, check() else { throw SelectionFailure.unavailable }
    return try await withCheckedThrowingContinuation { continuation in
      finish = { continuation.resume(with: $0) }
      let host = UIHostingController(rootView: UsageBaselineContent(selection: selection,
        cancel: { [weak self] in self?.complete(.failure(SelectionFailure.cancelled)) },
        confirm: { [weak self] result in
          guard check() else { self?.complete(.failure(SelectionFailure.unavailable)); return }
          self?.complete(.success(result))
        }))
      controller = host
      host.presentationController?.delegate = self
      background = NotificationCenter.default.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main) { [weak self] _ in
        Task { @MainActor in self?.cancel() }
      }
      top.present(host, animated: true)
      host.presentationController?.delegate = self
    }
  }
  @MainActor func cancel() { complete(.failure(SelectionFailure.cancelled)) }
  @MainActor func presentationControllerDidDismiss(_ presentationController: UIPresentationController) { cancel() }
  @MainActor private func complete(_ result: Result<UsageBaselineConfirmation, Error>) {
    guard let callback = finish else { return }
    finish = nil
    if let background { NotificationCenter.default.removeObserver(background) }
    background = nil
    let host = controller; controller = nil
    if host?.presentingViewController != nil { host?.dismiss(animated: true) { callback(result) } }
    else { callback(result) }
  }
}

private struct UsageBaselineContent: View {
  let selection: FamilyActivitySelection
  let cancel: () -> Void
  let confirm: (UsageBaselineConfirmation) -> Void
  private var end: Date { Calendar.current.startOfDay(for: Date()) }
  private var interval: DateInterval {
    DateInterval(start: Calendar.current.date(byAdding: .day, value: -1, to: end)!, end: end)
  }
  var body: some View {
    NavigationStack {
      ScrollView {
        VStack(alignment: .leading, spacing: 20) {
          Text("Yesterday").font(.custom("SpaceGrotesk-Bold", size: 28))
          DeviceActivityReport(.init("Total Activity"), filter: .init(segment: .daily(during: interval), users: .all,
            devices: .init([.iPhone]), applications: selection.applicationTokens))
            .frame(minHeight: 180)
          Text("Measured usage for your selected apps. No sample values are used.")
            .font(.custom("SpaceGrotesk-Regular", size: 14))
        }.padding(24)
      }
      .background(Color(red: 1, green: 0.945, blue: 0.867))
      .navigationTitle("Your usage").navigationBarTitleDisplayMode(.inline)
      .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done", action: cancel) } }
    }.preferredColorScheme(.light)
  }
}


/// Hosts a privacy-preserving report without returning any values to React Native.
final class UsageComparisonHost: ExpoView {
  private static let timing = Logger(subsystem: "com.AnishaDasgupta.DisconnectApp", category: "HistoryReport")
  static let selectionChanged = Notification.Name("hoosh.usageReportSelectionChanged")
  var ownerKey = ""
  var createdMs: Double = 0
  var compact = true
  var page = "summary"
  var days = 7
  private var hosted: UIHostingController<AnyView>?
  private var stamp: String?
  private var recentOnly = false

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    NotificationCenter.default.addObserver(self, selector: #selector(reload),
      name: UIApplication.didBecomeActiveNotification, object: nil)
    NotificationCenter.default.addObserver(self, selector: #selector(reload),
      name: UIApplication.significantTimeChangeNotification, object: nil)
    NotificationCenter.default.addObserver(self, selector: #selector(reload),
      name: Self.selectionChanged, object: nil)
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    reload()
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    if hosted == nil, window != nil { reload() }
    hosted?.view.frame = bounds
  }

  @objc func reload() {
    guard window != nil else { detach(); return }
    guard !ownerKey.isEmpty, bounds.width > 0, bounds.height > 0 else { return }
    var responder: UIResponder? = self
    while let item = responder, !(item is UIViewController) { responder = item.next }
    guard let parent = responder as? UIViewController else { return }
    let parts = ownerKey.split(separator: ":", maxSplits: 1)
    let calendar = Calendar.current
    let today = calendar.startOfDay(for: Date())
    let span = !compact && days == 28 ? 28 : 7
    let authorized = AuthorizationCenter.shared.authorizationStatus == .approved
    let message = compact ? "No measured data yet" : "Screen Time access is needed to show this report."
    var content = AnyView(Text(message).font(.subheadline)
      .foregroundStyle(Color(red: 0.23, green: 0.15, blue: 0))
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
      .padding(.vertical, 8))
    var identity = "unavailable:\(ownerKey):\(compact):\(authorized)"
    // Use complete local days. Never include pre-signup hours in a daily bucket.
    let created = Date(timeIntervalSince1970: createdMs / 1000)
    let firstDay = calendar.date(byAdding: .day, value: 1, to: calendar.startOfDay(for: created)) ?? today
    let available = createdMs > 0 ? max(0, calendar.dateComponents([.day], from: firstDay, to: today).day ?? 0) : 0
    let comparing = available >= 2 * span
    let recent = (recentOnly || !comparing) && !compact && page == "summary" && span == 7
    if parts.count == 2, let id = UUID(uuidString: String(parts[1])), authorized,
      let start = calendar.date(byAdding: .day, value: recent ? -span : -2 * span, to: today) {
      let state = try? SharedProtectionStore.appGroup().presentationSnapshot()
      let saved = state?.pendingClaim == nil
        ? state?.owners.first(where: { $0.owner.namespace == String(parts[0]) && $0.owner.userID == id })?.selection
        : nil
      let tokens = saved.flatMap { try? JSONDecoder().decode(FamilyActivitySelection.self, from: $0.encodedTokens) }?.applicationTokens ?? []
      if tokens.isEmpty {
        content = AnyView(Text("Choose distracting apps in Settings to see their Screen Time.")
          .font(.subheadline).foregroundStyle(Color(red: 0.23, green: 0.15, blue: 0)))
      } else if createdMs <= 0 || start < firstDay {
        identity = "waiting:\(ownerKey):\(page):\(compact):\(span):\(available):\(today)"
        content = AnyView(VStack(alignment: .leading, spacing: 12) {
          if !compact && page == "reclaimed" {
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 10), count: 5), spacing: 10) {
              ForEach(0..<10) { _ in
                Circle().fill(Color(red: 0.23, green: 0.15, blue: 0).opacity(0.12)).aspectRatio(1, contentMode: .fit)
              }
            }.accessibilityHidden(true)
          }
          Text(compact ? "No comparison yet" : recent
            ? "Your first weekly report will appear after 7 full days with Hoosh."
            : "Hoosh needs two full \(span)-day periods after signup to compare your screen time.")
            .font(.subheadline).foregroundStyle(Color(red: 0.23, green: 0.15, blue: 0))
        }.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading))
      } else {
        let interval = DateInterval(start: start, end: today)
        let reportPage = recent ? "recent" : page
        let context = DeviceActivityReport.Context(compact ? "Hoosh Usage Compact" : "Hoosh History \(reportPage) \(span)")
        let report = SettledUsageReport(context: context, interval: interval, firstDay: firstDay, selection: tokens)
        content = compact ? AnyView(report) : AnyView(VStack(alignment: .leading, spacing: 4) {
          HStack {
            Text("Your selected apps")
            if comparing && span == 7 && (recent || reportPage == "summary") {
              Spacer()
              Button(recent ? "Compare weeks" : "Last 7 days only") { [weak self] in self?.restart(recent: !recent) }
                .foregroundStyle(Color(red: 0.0, green: 0.42, blue: 0.32))
                .padding(.vertical, 6)
            }
          }
            .font(.caption)
            .foregroundStyle(Color(red: 0.23, green: 0.15, blue: 0).opacity(0.75))
          RetriableUsageReport(report: report, isReduction: reportPage == "reclaimed", offerWeek: !recent && reportPage == "summary" && span == 7) { [weak self] in
            self?.restart(recent: recent)
          }
        }.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading))
        identity = "\(ownerKey):\(saved?.revision ?? 0):\(tokens.isEmpty):\(today):\(compact):\(span):\(page)"
      }
    }
    guard stamp != identity else { return }
    if !compact && authorized {
      Self.timing.notice("Attaching Screen Time report page=\(self.page, privacy: .public) days=\(span, privacy: .public)")
    }
    detach()
    let host = UIHostingController(rootView: content)
    host.view.backgroundColor = .clear
    host.view.frame = bounds
    parent.addChild(host)
    addSubview(host.view)
    host.didMove(toParent: parent)
    hosted = host
    stamp = identity
  }

  private func restart(recent: Bool) {
    DispatchQueue.main.async { [weak self] in
      guard let self, self.window != nil else { return }
      self.recentOnly = recent
      self.detach()
      self.reload()
    }
  }

  private func detach() {
    hosted?.willMove(toParent: nil)
    hosted?.view.removeFromSuperview()
    hosted?.removeFromParent()
    hosted = nil
    stamp = nil
  }
}

// Allow the outgoing tab's remote scene to disconnect before binding a new one.
// Update the filter in place after the service attaches. The extra leading
// day is outside both comparison windows and never appears in the totals.
private struct SettledUsageReport: View {
  let context: DeviceActivityReport.Context
  let interval: DateInterval
  let firstDay: Date
  let selection: Set<ApplicationToken>
  @State private var attached = false
  @State private var settled = false

  var body: some View {
    let start = settled ? interval.start :
      (Calendar.current.date(byAdding: .day, value: -1, to: interval.start) ?? interval.start)
    let window = DateInterval(start: max(firstDay, start), end: interval.end)
    ZStack {
      Color.clear
      if attached {
        DeviceActivityReport(context, filter: .init(segment: .daily(during: window), applications: selection))
          .frame(maxWidth: .infinity, maxHeight: .infinity)
      }
    }
    .task {
      do {
        try await Task.sleep(for: .milliseconds(400))
        attached = true
        try await Task.sleep(for: .milliseconds(850))
        settled = true
      } catch { return }
    }
  }
}

/// The report extension covers this placeholder when it draws its opaque result.
/// Retry rebuilds the host and rechecks authorization and selection.
private struct RetriableUsageReport: View {
  let report: SettledUsageReport
  let isReduction: Bool
  let offerWeek: Bool
  let onRetry: () -> Void
  @State private var slow = false
  private let ink = Color(red: 0.23, green: 0.15, blue: 0)

  var body: some View {
    ZStack(alignment: .topLeading) {
      VStack(alignment: .leading, spacing: 12) {
        if isReduction {
          VStack(spacing: 14) {
            Text(" ").font(.caption) // Reserve the date range above the chart.
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 10), count: 5), spacing: 10) {
              ForEach(0..<10) { _ in
                Circle().fill(ink.opacity(0.12)).aspectRatio(1, contentMode: .fit)
              }
            }
          }.accessibilityHidden(true)
        } else {
          Text(slow ? (offerWeek ? "Still comparing both weeks…" : "Waiting for Screen Time…") : "Loading Screen Time…")
        }
        if slow {
          if offerWeek {
            Text("Try Last 7 days only above to load a smaller report.").font(.caption)
          } else {
            Button("Retry Screen Time") {
              slow = false
              onRetry()
            }
            .buttonStyle(.bordered)
          }
        }
      }
      .font(.subheadline)
      .foregroundStyle(ink)
      .padding(.vertical, 8)
      // The report is read-only. While the remote content is blank, taps
      // can reach the retry action underneath it.
      report.allowsHitTesting(false)
    }
    .task {
      do {
        try await Task.sleep(for: .seconds(5))
        slow = true
      } catch {
        // A retry or departure cancels this attempt's waiting message.
      }
    }
  }
}
