import UIKit
import UserNotifications
import UserNotificationsUI

final class NudgeViewController: UIViewController, UNNotificationContentExtension {
  private let ink = UIColor(red: 61.0 / 255, green: 40.0 / 255, blue: 0, alpha: 1)
  private let cream = UIColor(red: 1, green: 250.0 / 255, blue: 242.0 / 255, alpha: 1)
  private let yellow = UIColor(red: 1, green: 216.0 / 255, blue: 161.0 / 255, alpha: 1)
  private let charcoal = UIColor(white: 0.10, alpha: 1)
  private let headline = UILabel()
  private let message = UILabel()
  private let reward = UILabel()
  private let scrollView = UIScrollView()
  private let layout = UIStackView()
  private let actions = UIStackView()
  private var regularHeaderConstraints: [NSLayoutConstraint] = []
  private var compactHeaderConstraints: [NSLayoutConstraint] = []
  private var compactHeader = false
  private var canAccept = false

  override func viewDidLoad() {
    super.viewDidLoad()
    view.backgroundColor = cream

    style(headline, size: 18, weight: .bold, role: .headline, color: charcoal)
    headline.accessibilityTraits.insert(.header)
    style(message, size: 15, weight: .regular, role: .body, color: UIColor(white: 0.40, alpha: 1))

    let skip = button("Skip", symbol: "xmark",
      foreground: UIColor(red: 109.0 / 255, green: 105.0 / 255, blue: 95.0 / 255, alpha: 1),
      background: UIColor(red: 240.0 / 255, green: 235.0 / 255, blue: 224.0 / 255, alpha: 1),
      action: #selector(skipNudge))
    let accept = button("Accept", symbol: "checkmark",
      foreground: UIColor(red: 11.0 / 255, green: 51.0 / 255, blue: 32.0 / 255, alpha: 1),
      background: UIColor(red: 51.0 / 255, green: 198.0 / 255, blue: 89.0 / 255, alpha: 1),
      action: #selector(acceptNudge))
    accept.accessibilityHint = "End this session and earn credits"
    actions.axis = .horizontal
    actions.distribution = .fillEqually
    actions.spacing = 10
    actions.addArrangedSubview(skip)
    actions.addArrangedSubview(accept)

    let body = UIStackView(arrangedSubviews: [headline, message, actions])
    body.axis = .vertical
    body.spacing = 12
    body.isLayoutMarginsRelativeArrangement = true
    body.directionalLayoutMargins = NSDirectionalEdgeInsets(top: 16, leading: 16, bottom: 16, trailing: 16)

    layout.axis = .vertical
    layout.addArrangedSubview(makeHeader())
    layout.addArrangedSubview(body)
    layout.translatesAutoresizingMaskIntoConstraints = false
    scrollView.translatesAutoresizingMaskIntoConstraints = false
    scrollView.contentInsetAdjustmentBehavior = .never
    view.addSubview(scrollView)
    scrollView.addSubview(layout)
    NSLayoutConstraint.activate([
      scrollView.topAnchor.constraint(equalTo: view.topAnchor),
      scrollView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
      scrollView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
      scrollView.bottomAnchor.constraint(equalTo: view.bottomAnchor),
      layout.topAnchor.constraint(equalTo: scrollView.contentLayoutGuide.topAnchor),
      layout.leadingAnchor.constraint(equalTo: scrollView.contentLayoutGuide.leadingAnchor),
      layout.trailingAnchor.constraint(equalTo: scrollView.contentLayoutGuide.trailingAnchor),
      layout.bottomAnchor.constraint(equalTo: scrollView.contentLayoutGuide.bottomAnchor),
      layout.widthAnchor.constraint(equalTo: scrollView.frameLayoutGuide.widthAnchor)
    ])
  }

  func didReceive(_ notification: UNNotification) {
    loadViewIfNeeded()
    let info = notification.request.content.userInfo
    let remaining = info["remainingSeconds"] as? Int ?? 0
    let points = info["rewardPoints"] as? Int ?? 30
    let recommendation = info["recommendation"] as? String ?? "Make room for what matters to you."
    let minutes = max(1, (remaining + 59) / 60)
    headline.text = remaining > 0
      ? "\(minutes) \(minutes == 1 ? "minute" : "minutes") before your timer ends…"
      : "Ready for a break?"
    message.text = "\(recommendation) End your session now and earn \(points) credits."
    reward.text = "+\(points) ✦"
    reward.accessibilityLabel = "\(points) credits"
    canAccept = info["tapToPause"] as? Bool == true
    actions.isUserInteractionEnabled = true
    scrollView.setContentOffset(.zero, animated: false)
    actions.arrangedSubviews.last?.isHidden = !canAccept
    // Both categories use these controls. Avoid duplicate legacy system action rows.
    extensionContext?.notificationActions = []
    resizeContent()
  }

  override func viewDidLayoutSubviews() {
    super.viewDidLayoutSubviews()
    resizeContent()
  }

  private func resizeContent() {
    let width = view.bounds.width
    guard width > 0 else { return }
    let needsCompactHeader = traitCollection.preferredContentSizeCategory.isAccessibilityCategory
    if needsCompactHeader != compactHeader {
      NSLayoutConstraint.deactivate(compactHeader ? compactHeaderConstraints : regularHeaderConstraints)
      compactHeader = needsCompactHeader
      NSLayoutConstraint.activate(compactHeader ? compactHeaderConstraints : regularHeaderConstraints)
    }
    actions.axis = width < 285 || compactHeader ? .vertical : .horizontal
    let size = layout.systemLayoutSizeFitting(CGSize(width: width, height: 0),
      withHorizontalFittingPriority: .required, verticalFittingPriority: .fittingSizeLevel)
    let maxHeight = (view.window?.windowScene?.screen.bounds.height ?? 640) * 0.75
    let preferred = CGSize(width: width, height: min(ceil(size.height), maxHeight))
    if preferredContentSize != preferred { preferredContentSize = preferred }
  }

  private func makeHeader() -> UIView {
    let header = UIView()
    header.backgroundColor = yellow
    let dino = UIImageView(image: UIImage(named: "nudge-dino"))
    dino.contentMode = .scaleAspectFit
    dino.isAccessibilityElement = false

    let caption = UILabel()
    caption.text = "NUDGE"
    style(caption, size: 10, weight: .bold, role: .caption2, color: ink)
    let recommendation = UILabel()
    recommendation.text = "Recommendation for you"
    style(recommendation, size: 13, weight: .bold, role: .footnote, color: ink)
    let copy = UIStackView(arrangedSubviews: [caption, recommendation])
    copy.axis = .vertical
    copy.spacing = 2

    style(reward, size: 10, weight: .bold, role: .caption2, color: yellow)
    let chip = UIStackView(arrangedSubviews: [reward])
    chip.isLayoutMarginsRelativeArrangement = true
    chip.directionalLayoutMargins = NSDirectionalEdgeInsets(top: 4, leading: 10, bottom: 4, trailing: 10)
    chip.backgroundColor = charcoal
    chip.layer.cornerRadius = 12

    for item in [dino, copy, chip] {
      item.translatesAutoresizingMaskIntoConstraints = false
      header.addSubview(item)
    }
    NSLayoutConstraint.activate([
      header.heightAnchor.constraint(greaterThanOrEqualToConstant: 124),
      dino.leadingAnchor.constraint(equalTo: header.leadingAnchor, constant: 12),
      dino.heightAnchor.constraint(equalTo: dino.widthAnchor, multiplier: 0.90),
      chip.topAnchor.constraint(equalTo: header.topAnchor, constant: 14),
      chip.trailingAnchor.constraint(equalTo: header.trailingAnchor, constant: -16),
      copy.trailingAnchor.constraint(equalTo: header.trailingAnchor, constant: -16)
    ])
    regularHeaderConstraints = [
      dino.centerYAnchor.constraint(equalTo: header.centerYAnchor),
      dino.widthAnchor.constraint(equalTo: header.widthAnchor, multiplier: 0.343),
      copy.leadingAnchor.constraint(equalTo: dino.trailingAnchor, constant: 16),
      copy.topAnchor.constraint(greaterThanOrEqualTo: chip.bottomAnchor, constant: 10),
      copy.bottomAnchor.constraint(equalTo: header.bottomAnchor, constant: -28)
    ]
    compactHeaderConstraints = [
      dino.topAnchor.constraint(equalTo: header.topAnchor, constant: 12),
      dino.widthAnchor.constraint(equalToConstant: 60),
      copy.leadingAnchor.constraint(equalTo: header.leadingAnchor, constant: 16),
      copy.topAnchor.constraint(greaterThanOrEqualTo: dino.bottomAnchor, constant: 6),
      copy.topAnchor.constraint(greaterThanOrEqualTo: chip.bottomAnchor, constant: 6),
      copy.bottomAnchor.constraint(equalTo: header.bottomAnchor, constant: -16)
    ]
    NSLayoutConstraint.activate(regularHeaderConstraints)
    return header
  }

  private func style(_ label: UILabel, size: CGFloat, weight: UIFont.Weight, role: UIFont.TextStyle, color: UIColor) {
    label.font = scaledFont(size, weight: weight, role: role)
    label.adjustsFontForContentSizeCategory = true
    label.textColor = color
    label.numberOfLines = 0
  }

  private func scaledFont(_ size: CGFloat, weight: UIFont.Weight, role: UIFont.TextStyle) -> UIFont {
    let name = weight == .bold ? "SpaceGrotesk-Bold" : "SpaceGrotesk-Regular"
    let font = UIFont(name: name, size: size) ?? .systemFont(ofSize: size, weight: weight)
    return UIFontMetrics(forTextStyle: role).scaledFont(for: font)
  }

  private func button(_ title: String, symbol: String, foreground: UIColor, background: UIColor, action: Selector) -> UIButton {
    var configuration = UIButton.Configuration.filled()
    configuration.attributedTitle = AttributedString(title, attributes: AttributeContainer([
      .font: scaledFont(16, weight: .bold, role: .body)
    ]))
    configuration.image = UIImage(systemName: symbol, withConfiguration: UIImage.SymbolConfiguration(textStyle: .caption1, scale: .small))
    configuration.imagePadding = 5
    configuration.baseForegroundColor = foreground
    configuration.baseBackgroundColor = background
    configuration.cornerStyle = .fixed
    configuration.background.cornerRadius = 16
    let button = UIButton(configuration: configuration)
    button.titleLabel?.adjustsFontForContentSizeCategory = true
    button.heightAnchor.constraint(greaterThanOrEqualToConstant: 48).isActive = true
    button.addTarget(self, action: action, for: .touchUpInside)
    return button
  }

  @objc private func skipNudge() {
    extensionContext?.dismissNotificationContentExtension()
  }

  @objc private func acceptNudge() {
    guard canAccept else { return }
    canAccept = false
    actions.isUserInteractionEnabled = false
    // The system dismisses the card and delivers the response to Hoosh.
    extensionContext?.performNotificationDefaultAction()
  }
}
