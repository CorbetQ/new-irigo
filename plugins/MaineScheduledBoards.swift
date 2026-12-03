import ActivityKit
import Foundation

enum MaineScheduledBoards {
  private static let name = "MaineBoard"

  private struct Window: Decodable {
    let key: String
    let boardId: String
    let title: String
    let startsAt: Double
    let endsAt: Double
  }

  private static func window(_ json: Data) -> Window? {
    try? JSONDecoder().decode(Window.self, from: json)
  }

  @MainActor
  static func sync(_ payload: String, foreground: Bool) async -> [String] {
    let now = Date()
    let raw = (try? JSONSerialization.jsonObject(with: Data(payload.utf8))) as? [[String: Any]] ?? []
    let plan = raw.compactMap { row -> (Window, String)? in
      guard let data = try? JSONSerialization.data(withJSONObject: row, options: [.sortedKeys]),
            let card = window(data), card.endsAt > now.timeIntervalSince1970,
            let props = String(data: data, encoding: .utf8) else { return nil }
      return (card, props)
    }
    let desired = Dictionary(uniqueKeysWithValues: plan.map { ($0.0.key, $0.1) })
    var existing: [String: Activity<LiveActivityAttributes>] = [:]
    for activity in Activity<LiveActivityAttributes>.activities where activity.content.state.name == name {
      guard let props = activity.content.state.props, let prior = window(Data(props.utf8)),
            desired[prior.key] != nil, existing[prior.key] == nil else {
        await activity.end(nil, dismissalPolicy: .immediate)
        continue
      }
      if activity.activityState != .ended && activity.activityState != .dismissed {
        existing[prior.key] = activity
      }
    }
    guard ActivityAuthorizationInfo().areActivitiesEnabled else { return [] }

    var registered: [String] = []
    var awaiting = Set<String>()
    for (card, props) in plan {
      let start = Date(timeIntervalSince1970: card.startsAt)
      let future = start > now
      let content = ActivityContent(
        state: LiveActivityAttributes.ContentState(name: name, props: props),
        staleDate: Date(timeIntervalSince1970: card.endsAt)
      )
      let attributes = LiveActivityAttributes(url: "maineenroute://live-boards")
      if let activity = existing[card.key] {
        if activity.content.state.props != props { await activity.update(content) }
        registered.append(card.key)
        if future { awaiting.insert(card.boardId) }
      } else if foreground {
        do {
          if future {
            guard #available(iOS 26.0, *), !awaiting.contains(card.boardId) else { continue }
            _ = try Activity<LiveActivityAttributes>.request(
              attributes: attributes, content: content, pushType: nil, style: .standard,
              alertConfiguration: .init(title: "Tableau Live", body: LocalizedStringResource(stringLiteral: card.title), sound: .default),
              start: start
            )
            awaiting.insert(card.boardId)
          } else {
            _ = try Activity<LiveActivityAttributes>.request(attributes: attributes, content: content, pushType: nil)
          }
          registered.append(card.key)
        } catch { /* The system can reject creation when activity slots are already occupied. */ }
      }
    }
    return registered
  }
}
