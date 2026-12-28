import SwiftUI
import UIKit

enum MizaniColors {
    private static func adaptive(_ light: UInt32, _ dark: UInt32) -> Color {
        Color(uiColor: UIColor { traits in
            let rgb = traits.userInterfaceStyle == .dark ? dark : light
            return UIColor(
                red: CGFloat((rgb >> 16) & 255) / 255,
                green: CGFloat((rgb >> 8) & 255) / 255,
                blue: CGFloat(rgb & 255) / 255,
                alpha: 1
            )
        })
    }

    static let ink = adaptive(0x17353D, 0xF0F3F3)
    static let teal = adaptive(0x087F72, 0x76D7C2)
    static let onTeal = adaptive(0xFFFFFF, 0x073E38)
    static let muted = adaptive(0x405A5E, 0xB8CAC8)
    static let page = adaptive(0xF7FAF8, 0x171A1C)
    static let card = adaptive(0xFFFFFF, 0x222629)
    static let line = adaptive(0xDEE6E4, 0x43504F)
    static let gold = adaptive(0xE8BF6A, 0xE8BF6A)
}

enum MizaniMotion: String, CaseIterable {
    case auto = "Auto", full = "Full", reduced = "Reduced", off = "Off"
}

struct MizaniActionStyle: ButtonStyle {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @AppStorage("mizaniMotion") private var motion = MizaniMotion.auto

    func makeBody(configuration: Configuration) -> some View {
        let system = ProcessInfo.processInfo
        let conserve = system.isLowPowerModeEnabled || system.physicalMemory <= 3 * 1024 * 1024 * 1024
        let full = !reduceMotion && (motion == .full || (motion == .auto && !conserve))
        return configuration.label
            .opacity(configuration.isPressed ? 0.8 : 1)
            .scaleEffect(full && configuration.isPressed ? 0.96 : 1)
            .animation(full ? .easeOut(duration: 0.12) : nil, value: configuration.isPressed)
    }
}

@main
struct MizaniApp: App {
    var body: some Scene {
        WindowGroup {
            ContentView()
        }
    }
}
