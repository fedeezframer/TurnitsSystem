import SwiftUI
import Capacitor
import UserNotifications
import Photos
import AVFoundation

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        TurnitsBridgeViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

private final class TurnitsBridgeViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(FirstSessionPermissionsPlugin())
    }
}

@objc(FirstSessionPermissionsPlugin)
final class FirstSessionPermissionsPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "FirstSessionPermissionsPlugin"
    let jsName = "FirstSessionPermissions"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "request", returnType: CAPPluginReturnPromise)
    ]

    @objc func request(_ call: CAPPluginCall) {
        Task { @MainActor in
            let notifications = UNUserNotificationCenter.current()
            if await notifications.notificationSettings().authorizationStatus == .notDetermined {
                _ = try? await notifications.requestAuthorization(options: [.alert, .sound, .badge])
            }
            if PHPhotoLibrary.authorizationStatus(for: .readWrite) == .notDetermined {
                _ = await PHPhotoLibrary.requestAuthorization(for: .readWrite)
            }
            if AVCaptureDevice.authorizationStatus(for: .video) == .notDetermined {
                _ = await AVCaptureDevice.requestAccess(for: .video)
            }
            call.resolve()
        }
    }
}
