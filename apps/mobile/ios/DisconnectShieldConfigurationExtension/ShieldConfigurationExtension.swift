import Foundation
import FamilyControls
import ManagedSettings
import ManagedSettingsUI
import os
import UIKit

final class ShieldConfigurationExtension: ShieldConfigurationDataSource {
    private let logger = Logger(subsystem: "com.AnishaDasgupta.DisconnectApp", category: "ShieldConfiguration")
    private lazy var checkpointBadge: UIImage? = {
        guard let dino = UIImage(named: "HooshCheckpoint") else { return nil }
        let size = CGSize(width: 135, height: 35)
        return UIGraphicsImageRenderer(size: size).image { _ in
            let pill = UIBezierPath(roundedRect: CGRect(origin: .zero, size: size).insetBy(dx: 1, dy: 1),
                                    cornerRadius: 14)
            UIColor(red: 1, green: 250.0 / 255, blue: 242.0 / 255, alpha: 1).setFill()
            UIColor(red: 232.0 / 255, green: 213.0 / 255, blue: 176.0 / 255, alpha: 1).setStroke()
            pill.fill(); pill.lineWidth = 1.5; pill.stroke()
            dino.draw(in: CGRect(x: 15, y: 6, width: 27, height: 23))
            ("check-point" as NSString).draw(at: CGPoint(x: 50, y: 10), withAttributes: [
                .foregroundColor: UIColor(red: 0, green: 153.0 / 255, blue: 102.0 / 255, alpha: 1),
                .font: UIFont.systemFont(ofSize: 12, weight: .semibold)
            ])
        }
    }()

    override func configuration(shielding application: Application) -> ShieldConfiguration {
        #if HOOSH_PHYSICAL_NUDGE_QA
        let requested = Date().timeIntervalSince1970
        #endif
        let result = appConfiguration(application)
        #if HOOSH_PHYSICAL_NUDGE_QA
        let returned = Date().timeIntervalSince1970
        let expired = result.expired
        let fallback = result.fallback
        DispatchQueue.global(qos: .utility).async {
            Self.recordShieldDiagnostic("requested", seconds: requested)
            Self.recordShieldDiagnostic("returned", seconds: returned)
            if expired { Self.recordShieldDiagnostic("expired", seconds: returned) }
            if fallback { Self.recordShieldDiagnostic("fallback", seconds: returned) }
        }
        #endif
        return result.configuration
    }

    #if HOOSH_PHYSICAL_NUDGE_QA
    private static func recordShieldDiagnostic(_ stage: String, seconds: TimeInterval) {
        guard let group = FileManager.default.containerURL(
            forSecurityApplicationGroupIdentifier: SharedProtectionStore.group) else { return }
        try? Data(String(seconds).utf8).write(to: group.appendingPathComponent("hoosh-shield-\(stage).qa"), options: .atomic)
    }
    #endif

    private func appConfiguration(_ application: Application) -> (configuration: ShieldConfiguration, expired: Bool, fallback: Bool) {
        if let token = application.token, let presentation = ProtectionNativeEngine.presentation(token) {
            logger.notice("Hoosh shield configured. Session ended: \(presentation.expired, privacy: .public)")
            if presentation.expired {
                DispatchQueue.global(qos: .utility).async { ProtectionNativeEngine.suppressExpiryNotice() }
            }
            let ink = UIColor(red: 0.24, green: 0.157, blue: 0, alpha: 1)
            let green = UIColor(red: 0.20, green: 0.776, blue: 0.35, alpha: 1)
            let minutes = max(1, Int(ceil(Double(presentation.seconds) / 60)))
            if presentation.allowanceApplied {
                return (ShieldConfiguration(
                    backgroundBlurStyle: nil,
                    backgroundColor: UIColor(red: 1, green: 241.0 / 255, blue: 221.0 / 255, alpha: 1),
                    icon: checkpointBadge,
                    title: .init(text: "Session ready", color: .label),
                    subtitle: .init(text: "Reopen this app to use your remaining time.", color: .secondaryLabel),
                    primaryButtonLabel: .init(text: "Back to Home", color: .black),
                    primaryButtonBackgroundColor: green
                ), false, false)
            }
            let goal = presentation.activity
            let headline = presentation.expired ? "Session complete" : "Opened out of habit?"
            let greeting = presentation.name.map { "\($0), you" } ?? "You"
            let reflection = "\(greeting) chose this time for \(goal ?? "yourself")."
            let action = presentation.resuming ? "Resume session" : presentation.expired ? "Start another session" : "Open anyway"
            let limitReached = !presentation.canContinue
            let limitTitle = presentation.name.map { "\($0), you’re out of sessions for today." }
                ?? "You’re out of sessions for today."
            let redirect = goal.map { "Try \($0) instead." } ?? "Try spending time on one of your goals instead."
            return (ShieldConfiguration(
                backgroundBlurStyle: nil,
                backgroundColor: UIColor(red: 1, green: 241.0 / 255, blue: 221.0 / 255, alpha: 1),
                icon: presentation.expired ? UIImage(named: "HooshCheckpoint") : checkpointBadge,
                title: .init(text: limitReached ? limitTitle : headline, color: ink),
                subtitle: .init(text: "\(presentation.generatedLine ?? (limitReached ? redirect : reflection))\n\n\(presentation.used)/\(presentation.limit) sessions used\(presentation.resuming ? " · 1 in progress" : "")", color: ink),
                primaryButtonLabel: .init(text: "✓ Quit Now · +\(presentation.rewardPoints) ✦", color: ink),
                primaryButtonBackgroundColor: green,
                secondaryButtonLabel: presentation.canContinue ? .init(text: "\(action) · \(minutes) min", color: UIColor(white: 0.40, alpha: 1)) : nil
            ), presentation.expired, false)
        }
        return (makeConfiguration(appName: application.localizedDisplayName ?? "this app"), false, true)
    }

    override func configuration(shielding application: Application, in category: ActivityCategory) -> ShieldConfiguration {
        return configuration(shielding: application)
    }

    override func configuration(shielding webDomain: WebDomain) -> ShieldConfiguration {
        logger.notice("Requested web shield configuration for \(webDomain.domain ?? "unknown domain", privacy: .public)")
        return makeConfiguration(appName: webDomain.domain ?? "this website")
    }

    override func configuration(shielding webDomain: WebDomain, in category: ActivityCategory) -> ShieldConfiguration {
        logger.notice("Requested category web shield configuration for \(webDomain.domain ?? "unknown domain", privacy: .public)")
        return makeConfiguration(appName: webDomain.domain ?? "this website")
    }

    private func makeConfiguration(appName: String) -> ShieldConfiguration {
        var configuration: ShieldConfiguration?
        _ = SharedProtectionExtensionFence.withLegacyAccess {
            configuration = makeLegacyConfiguration(appName: appName)
        }
        return configuration ?? ShieldConfiguration(
            backgroundBlurStyle: nil,
            backgroundColor: UIColor(red: 1, green: 0.945, blue: 0.867, alpha: 1),
            icon: UIImage(named: "HooshCheckpoint"),
            title: .init(text: "Hoosh · check-point", color: UIColor(red: 0.24, green: 0.157, blue: 0, alpha: 1)),
            subtitle: .init(text: "Pause for what matters to you. Open Hoosh to review your current plan.", color: .darkGray),
            primaryButtonLabel: .init(text: "Quit Now", color: .black),
            primaryButtonBackgroundColor: UIColor(red: 0.20, green: 0.776, blue: 0.35, alpha: 1)
        )
    }

    private func makeLegacyConfiguration(appName: String) -> ShieldConfiguration {
        SharedShieldContext.setPendingAppName(appName)
        let responses = SharedOnboardingResponses.load()
        let productivityContext = SharedProductivityContext.load()
        SharedShieldDiagnostics.recordConfigurationRequest(appName: appName, bypassMinutes: responses.bypassMinutes)
        logger.notice("Returning custom shield for \(appName, privacy: .public), minutes: \(responses.bypassMinutes, privacy: .public)")
        let question = stableLine(responses.customQuestion.isEmpty
            ? responses.selectedQuestions.first ?? "Why did you open \(appName)?"
            : responses.customQuestion, limit: 96)
        let nudge = stableLine(SharedFrictionPrompt.makeNudge(from: responses, appName: appName, productivityContext: productivityContext), limit: 96)

        let subtitle = """
        \(question)

        \(nudge)

        Continue for \(responses.bypassMinutes) minutes, or leave now.
        """

        return ShieldConfiguration(
            backgroundBlurStyle: .systemMaterialDark,
            backgroundColor: UIColor(red: 0.07, green: 0.08, blue: 0.10, alpha: 1),
            icon: UIImage(systemName: "brain.head.profile"),
            title: ShieldConfiguration.Label(
                text: "Pause before \(appName)",
                color: .white
            ),
            subtitle: ShieldConfiguration.Label(
                text: subtitle,
                color: UIColor(white: 0.78, alpha: 1)
            ),
            primaryButtonLabel: ShieldConfiguration.Label(
                text: "Close App & Stay Focused",
                color: UIColor(red: 0.03, green: 0.07, blue: 0.04, alpha: 1)
            ),
            primaryButtonBackgroundColor: UIColor(red: 0.13, green: 0.79, blue: 0.33, alpha: 1),
            secondaryButtonLabel: ShieldConfiguration.Label(
                text: "Open for \(responses.bypassMinutes) minutes",
                color: UIColor(white: 0.82, alpha: 1)
            )
        )
    }

    private func stableLine(_ text: String, limit: Int) -> String {
        let cleaned = text
            .replacingOccurrences(of: "\n", with: " ")
            .replacingOccurrences(of: "  ", with: " ")
            .trimmingCharacters(in: .whitespacesAndNewlines)

        guard cleaned.count > limit else { return cleaned }
        let index = cleaned.index(cleaned.startIndex, offsetBy: limit)
        return String(cleaned[..<index]).trimmingCharacters(in: .whitespacesAndNewlines)
    }
}

private enum SharedShieldContext {
    private static let appGroupID = "group.com.AnishaDasgupta.DisconnectApp"
    private static let pendingAppNameKey = "pendingShieldAppName"

    static func setPendingAppName(_ appName: String) {
        let defaults = UserDefaults(suiteName: appGroupID) ?? .standard
        defaults.set(appName, forKey: pendingAppNameKey)
    }
}

private enum SharedShieldDiagnostics {
    private static let appGroupID = "group.com.AnishaDasgupta.DisconnectApp"

    static func recordConfigurationRequest(appName: String, bypassMinutes: Int) {
        guard let defaults = UserDefaults(suiteName: appGroupID) else { return }
        defaults.set(Date(), forKey: "lastShieldConfigurationDate")
        defaults.set(appName, forKey: "lastShieldConfigurationAppName")
        defaults.set(bypassMinutes, forKey: "lastShieldConfigurationMinutes")
    }
}

private struct SharedOnboardingResponses: Codable {
    var focusGoal: String
    var selectedQuestions: [String]
    var customQuestion: String
    var primaryGoal: String
    var focusFeeling: String
    var tinyTask: String
    var scrollTemptation: String
    var scrollCost: String
    var accountabilityAnchor: String
    var bypassMinutes: Int
    var aiFrictionStyle: String
    var aiTone: String
    var persuasionStyle: String

    enum CodingKeys: String, CodingKey {
        case focusGoal
        case selectedQuestions
        case customQuestion
        case primaryGoal
        case focusFeeling
        case tinyTask
        case scrollTemptation
        case scrollCost
        case accountabilityAnchor
        case bypassMinutes
        case aiFrictionStyle
        case aiTone
        case persuasionStyle
    }

    init(
        focusGoal: String,
        selectedQuestions: [String],
        customQuestion: String,
        primaryGoal: String,
        focusFeeling: String,
        tinyTask: String,
        scrollTemptation: String,
        scrollCost: String,
        accountabilityAnchor: String,
        bypassMinutes: Int,
        aiFrictionStyle: String,
        aiTone: String,
        persuasionStyle: String
    ) {
        self.focusGoal = focusGoal
        self.selectedQuestions = selectedQuestions
        self.customQuestion = customQuestion
        self.primaryGoal = primaryGoal
        self.focusFeeling = focusFeeling
        self.tinyTask = tinyTask
        self.scrollTemptation = scrollTemptation
        self.scrollCost = scrollCost
        self.accountabilityAnchor = accountabilityAnchor
        self.bypassMinutes = min(max(bypassMinutes, 5), 60)
        self.aiFrictionStyle = aiFrictionStyle
        self.aiTone = aiTone
        self.persuasionStyle = persuasionStyle
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        focusGoal = try container.decodeIfPresent(String.self, forKey: .focusGoal) ?? "Hit the Gym"
        selectedQuestions = try container.decodeIfPresent([String].self, forKey: .selectedQuestions) ?? ["Why did you open this app?"]
        customQuestion = try container.decodeIfPresent(String.self, forKey: .customQuestion) ?? ""
        primaryGoal = try container.decodeIfPresent(String.self, forKey: .primaryGoal) ?? "Stay focused on what matters today."
        focusFeeling = try container.decodeIfPresent(String.self, forKey: .focusFeeling) ?? "I will feel calmer and more in control."
        tinyTask = try container.decodeIfPresent(String.self, forKey: .tinyTask) ?? "Take five deep breaths or do 10 pushups."
        scrollTemptation = try container.decodeIfPresent(String.self, forKey: .scrollTemptation) ?? "I open it when I want an easy escape."
        scrollCost = try container.decodeIfPresent(String.self, forKey: .scrollCost) ?? "I lose momentum and feel behind."
        accountabilityAnchor = try container.decodeIfPresent(String.self, forKey: .accountabilityAnchor) ?? "the version of me who keeps promises"
        let savedMinutes = try container.decodeIfPresent(Int.self, forKey: .bypassMinutes) ?? 5
        bypassMinutes = min(max(savedMinutes, 5), 60)
        aiFrictionStyle = try container.decodeIfPresent(String.self, forKey: .aiFrictionStyle) ?? "Balanced"
        aiTone = try container.decodeIfPresent(String.self, forKey: .aiTone) ?? "Supportive"
        persuasionStyle = try container.decodeIfPresent(String.self, forKey: .persuasionStyle) ?? "Future Self"
    }

    static func load() -> SharedOnboardingResponses {
        let defaults = UserDefaults(suiteName: "group.com.AnishaDasgupta.DisconnectApp") ?? .standard
        guard let data = defaults.data(forKey: "onboardingResponses"),
              let responses = try? JSONDecoder().decode(SharedOnboardingResponses.self, from: data) else {
            return SharedOnboardingResponses(
                focusGoal: "Hit the Gym",
                selectedQuestions: ["Why did you open this app?"],
                customQuestion: "",
                primaryGoal: "Stay focused on what matters today.",
                focusFeeling: "I will feel calmer and more in control.",
                tinyTask: "Take five deep breaths or do 10 pushups.",
                scrollTemptation: "I open it when I want an easy escape.",
                scrollCost: "I lose momentum and feel behind.",
                accountabilityAnchor: "the version of me who keeps promises",
                bypassMinutes: 5,
                aiFrictionStyle: "Balanced",
                aiTone: "Supportive",
                persuasionStyle: "Future Self"
            )
        }

        return responses
    }
}

private struct SharedProductivityContext: Decodable {
    var actionLine: String
    var contextKind: String
    var contextTitle: String

    var hasExternalTask: Bool {
        !contextTitle.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    var label: String {
        contextKind.lowercased() == "calendar" ? "Calendar" : "Reminder"
    }

    enum CodingKeys: String, CodingKey {
        case actionLine
        case contextKind
        case contextTitle
        case nextCalendarTitle
        case nextReminderTitle
    }

    init(actionLine: String, contextKind: String = "", contextTitle: String = "") {
        self.actionLine = actionLine
        self.contextKind = contextKind
        self.contextTitle = contextTitle
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        actionLine = try container.decodeIfPresent(String.self, forKey: .actionLine) ?? ""
        let reminderTitle = try container.decodeIfPresent(String.self, forKey: .nextReminderTitle) ?? ""
        let calendarTitle = try container.decodeIfPresent(String.self, forKey: .nextCalendarTitle) ?? ""
        contextKind = try container.decodeIfPresent(String.self, forKey: .contextKind) ?? (reminderTitle.isEmpty ? "calendar" : "reminder")
        contextTitle = try container.decodeIfPresent(String.self, forKey: .contextTitle) ?? (reminderTitle.isEmpty ? calendarTitle : reminderTitle)
    }

    static func load() -> SharedProductivityContext {
        let defaults = UserDefaults(suiteName: "group.com.AnishaDasgupta.DisconnectApp") ?? .standard
        guard let data = defaults.data(forKey: "productivityContextSnapshot"),
              let snapshot = try? JSONDecoder().decode(SharedProductivityContext.self, from: data) else {
            return SharedProductivityContext(actionLine: "")
        }

        return snapshot
    }
}

private enum SharedFrictionPrompt {
    static func makeNudge(from responses: SharedOnboardingResponses, appName: String, productivityContext: SharedProductivityContext) -> String {
        if let cached = SharedGeneratedNudgePack.load()?.shieldPrompt.trimmingCharacters(in: .whitespacesAndNewlines),
           !cached.isEmpty {
            return cached.replacingOccurrences(of: "{app}", with: appName)
        }

        let goal = responses.primaryGoal.isEmpty ? "Stay focused on what matters today." : responses.primaryGoal
        let task = productivityTask(from: productivityContext, fallback: replacementTask(goal: goal, task: responses.tinyTask))
        let cost = responses.scrollCost.isEmpty ? "I lose momentum and feel behind." : responses.scrollCost
        let anchor = responses.accountabilityAnchor.isEmpty ? "the version of me who keeps promises" : responses.accountabilityAnchor
        let tone = responses.aiTone.isEmpty ? "Supportive" : responses.aiTone

        if productivityContext.hasExternalTask {
            let title = shortened(productivityContext.contextTitle, fallback: "your next task")
            switch tone {
            case "Direct":
                return "\(productivityContext.label): \(title). \(task)."
            case "Playful":
                return "Plot twist: \(title). \(task), then decide."
            case "Intense":
                return "\(title) is waiting. \(task), not \(appName)."
            default:
                return "Your \(productivityContext.label.lowercased()) says \(title). \(task)."
            }
        }

        switch responses.persuasionStyle {
        case "Goal Cost":
            return "Action: \(task). Protect \(goal) from \(cost.lowercased())."
        case "Tiny Action":
            return "Action: \(task). Then decide if \(appName) still matters."
        case "Identity":
            return "Action: \(task). Do it for \(anchor)."
        default:
            return "Action: \(task). Give \(goal) the first move."
        }
    }

    private static func shieldStyleWrap(_ text: String, goal: String, task: String, style: String, tone: String) -> String {
        let styleLine: String
        switch style {
        case "Reflective":
            styleLine = "Tell the truth, then choose the version of you that gets \(goal)."
        case "Direct":
            styleLine = "Close this and do this now: \(task)"
        default:
            styleLine = "A better first move is available: \(task)"
        }

        let toneLine: String
        switch tone {
        case "Direct":
            toneLine = "No extra debate."
        case "Playful":
            toneLine = "Tiny plot twist: you leave with your day intact."
        case "Intense":
            toneLine = "Do not let the feed spend your ambition for you."
        default:
            toneLine = "You can still make the clean choice."
        }

        return "\(text) \(styleLine) \(toneLine)"
    }

    private static func productivityTask(from context: SharedProductivityContext, fallback: String) -> String {
        let cleaned = context.actionLine.trimmingCharacters(in: .whitespacesAndNewlines)
        return cleaned.isEmpty ? fallback : cleaned
    }

    private static func shortened(_ text: String, fallback: String) -> String {
        let cleaned = text.trimmingCharacters(in: .whitespacesAndNewlines)
        if cleaned.isEmpty { return fallback }
        return cleaned.count <= 30 ? cleaned : String(cleaned.prefix(30))
    }

    private static func replacementTask(goal: String, task: String) -> String {
        let cleanedTask = task.trimmingCharacters(in: .whitespacesAndNewlines)
        if !cleanedTask.isEmpty && cleanedTask != "Take five deep breaths or do 10 pushups." && !isWeakTask(cleanedTask) {
            return cleanedTask
        }

        let lowerGoal = goal.lowercased()
        if lowerGoal.contains("gym") || lowerGoal.contains("workout") || lowerGoal.contains("fitness") || lowerGoal.contains("active") {
            return "do 20 squats or 10 pushups"
        }
        if lowerGoal.contains("study") || lowerGoal.contains("class") || lowerGoal.contains("exam") || lowerGoal.contains("school") {
            return "open your notes for 5 minutes"
        }
        if lowerGoal.contains("read") || lowerGoal.contains("book") {
            return "read two pages"
        }
        if lowerGoal.contains("write") || lowerGoal.contains("draft") || lowerGoal.contains("essay") {
            return "write one rough sentence"
        }
        if lowerGoal.contains("career") || lowerGoal.contains("job") || lowerGoal.contains("application") {
            return "send one message or update one line"
        }
        return "Take five deep breaths or do 10 pushups."
    }

    private static func isWeakTask(_ task: String) -> Bool {
        let lowerTask = task.lowercased()
        return lowerTask == "drink water"
            || lowerTask == "stretch"
            || lowerTask.contains("clear my desk")
            || lowerTask.contains("take five deep breaths")
    }
}

private struct SharedGeneratedNudgePack: Decodable {
    var shieldPrompt: String
    var activeReminders: [String]
    var finalReminders: [String]

    static func load() -> SharedGeneratedNudgePack? {
        let defaults = UserDefaults(suiteName: "group.com.AnishaDasgupta.DisconnectApp") ?? .standard
        guard let data = defaults.data(forKey: "aiGeneratedNudgePack") else { return nil }
        return try? JSONDecoder().decode(SharedGeneratedNudgePack.self, from: data)
    }
}

private enum LegacySharedFrictionPrompt {
    static func makeNudge(from responses: SharedOnboardingResponses, appName: String) -> String {
        switch responses.aiFrictionStyle {
        case "Direct":
            return "You chose \(responses.primaryGoal). If \(appName) is not part of that, close it and do this now: \(responses.tinyTask)"
        case "Reflective":
            return "Before \(appName), picture how you wanted to feel: \(responses.focusFeeling). What choice protects that?"
        default:
            return "Quick reset: \(responses.primaryGoal). Try this instead for one minute: \(responses.tinyTask)"
        }
    }
}
