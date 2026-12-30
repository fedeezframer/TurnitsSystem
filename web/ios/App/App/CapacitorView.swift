import SwiftUI
import SafariServices
import Capacitor
import UserNotifications
import Photos
import AVFoundation
import GoogleSignIn
import AuthenticationServices

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        TurnitsBridgeViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

private final class TurnitsBridgeViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(FirstSessionPermissionsPlugin())
        bridge?.registerPluginInstance(PlanBrowserPlugin())
        bridge?.registerPluginInstance(TurnitsPushPlugin())
        bridge?.registerPluginInstance(TurnitsGoogleSignInPlugin())
        bridge?.registerPluginInstance(TurnitsAppleSignInPlugin())
    }
}

@objc(TurnitsAppleSignInPlugin)
final class TurnitsAppleSignInPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "TurnitsAppleSignInPlugin"
    let jsName = "TurnitsAppleSignIn"
    let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "signIn", returnType: CAPPluginReturnPromise)]

    @MainActor private var coordinator: AppleSignInCoordinator?

    @objc func signIn(_ call: CAPPluginCall) {
        Task { @MainActor in
            guard coordinator == nil, let nonce = call.getString("nonce"), !nonce.isEmpty,
                  let window = bridge?.viewController?.view.window else {
                call.reject("No pudimos iniciar el acceso con Apple.")
                return
            }
            let operation = AppleSignInCoordinator(window: window) { [weak self] result in
                self?.coordinator = nil
                switch result {
                case .success(let values): call.resolve(values)
                case .failure: call.reject("No pudimos verificar el acceso con Apple.")
                }
            }
            coordinator = operation
            operation.start(nonce: nonce)
        }
    }
}

@MainActor
private final class AppleSignInCoordinator: NSObject, ASAuthorizationControllerDelegate, ASAuthorizationControllerPresentationContextProviding {
    private enum SignInError: Error { case missingCredential }

    private let window: UIWindow
    private let complete: (Result<[String: Any], Error>) -> Void
    private var controller: ASAuthorizationController?

    init(window: UIWindow, complete: @escaping (Result<[String: Any], Error>) -> Void) {
        self.window = window
        self.complete = complete
    }

    func start(nonce: String) {
        let request = ASAuthorizationAppleIDProvider().createRequest()
        request.nonce = nonce
        let controller = ASAuthorizationController(authorizationRequests: [request])
        controller.presentationContextProvider = self
        controller.delegate = self
        self.controller = controller
        controller.performRequests()
    }

    func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
        window
    }

    func authorizationController(controller: ASAuthorizationController, didCompleteWithAuthorization authorization: ASAuthorization) {
        guard let credential = authorization.credential as? ASAuthorizationAppleIDCredential,
              let token = credential.identityToken.flatMap({ String(data: $0, encoding: .utf8) }),
              let code = credential.authorizationCode.flatMap({ String(data: $0, encoding: .utf8) }) else {
            complete(.failure(SignInError.missingCredential))
            return
        }
        complete(.success(["credential": token, "authorizationCode": code]))
    }

    func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
        if (error as? ASAuthorizationError)?.code == .canceled {
            complete(.success(["cancelled": true]))
        } else {
            complete(.failure(error))
        }
    }
}

@objc(TurnitsGoogleSignInPlugin)
final class TurnitsGoogleSignInPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "TurnitsGoogleSignInPlugin"
    let jsName = "TurnitsGoogleSignIn"
    let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "signIn", returnType: CAPPluginReturnPromise)]

    @objc func signIn(_ call: CAPPluginCall) {
        Task { @MainActor in
            guard let nonce = call.getString("nonce"), !nonce.isEmpty,
                  let presenter = bridge?.viewController else {
                call.reject("No pudimos iniciar el acceso con Google.")
                return
            }
            GIDSignIn.sharedInstance.signIn(withPresenting: presenter, hint: nil, additionalScopes: nil, nonce: nonce) { result, error in
                if let error = error as NSError?, error.domain == "com.google.GIDSignIn", error.code == -5 {
                    call.resolve(["cancelled": true])
                    return
                }
                guard let token = result?.user.idToken?.tokenString else {
                    call.reject("No pudimos verificar el acceso con Google.")
                    return
                }
                call.resolve(["credential": token])
            }
        }
    }
}

@objc(TurnitsPushPlugin)
final class TurnitsPushPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "TurnitsPushPlugin"
    let jsName = "TurnitsPush"
    let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "register", returnType: CAPPluginReturnPromise)]

    @objc func register(_ call: CAPPluginCall) {
        Task { @MainActor in
            let center = UNUserNotificationCenter.current()
            let status = await center.notificationSettings().authorizationStatus
            let authorized = status == .notDetermined
                ? (try? await center.requestAuthorization(options: [.alert, .sound, .badge])) == true
                : status == .authorized || status == .provisional || status == .ephemeral
            guard authorized else {
                call.resolve(["authorized": false])
                return
            }
            guard AppDelegate.pushRegistration == nil else {
                call.reject("Ya se está registrando este dispositivo.")
                return
            }
            let timeout = Task { @MainActor in
                do {
                    try await Task.sleep(nanoseconds: 8_000_000_000)
                    AppDelegate.pushRegistration = nil
                    call.reject("El registro de notificaciones no respondió.")
                } catch {}
            }
            AppDelegate.pushRegistration = { result in
                timeout.cancel()
                AppDelegate.pushRegistration = nil
                switch result {
                case .success(let token): call.resolve(["authorized": true, "token": token])
                case .failure(let error): call.reject(error.localizedDescription)
                }
            }
            UIApplication.shared.registerForRemoteNotifications()
        }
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

@objc(PlanBrowserPlugin)
final class PlanBrowserPlugin: CAPPlugin, CAPBridgedPlugin, SFSafariViewControllerDelegate {
    let identifier = "PlanBrowserPlugin"
    let jsName = "PlanBrowser"
    let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "open", returnType: CAPPluginReturnPromise)]

    private var browser: SFSafariViewController?
    private var pending: CAPPluginCall?
    private var verification: Task<Void, Never>?

    @objc func open(_ call: CAPPluginCall) {
        Task { @MainActor in
            guard pending == nil, let presenter = bridge?.viewController,
                  presenter.presentedViewController == nil,
                  let address = call.getString("url"), let url = URL(string: address),
                  url.scheme == "https", url.host == "turnits.com", url.path == "/planes",
                  let token = call.getString("token"), let slug = call.getString("slug") else {
                call.reject("No se pudo abrir el navegador de planes.")
                return
            }

            let controller = SFSafariViewController(url: url)
            controller.delegate = self
            let endpoint = URL(string: "https://negosocio.onrender.com/verify-session")!
            var request = URLRequest(url: endpoint, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 8)
            request.setValue("Bearer " + token, forHTTPHeaderField: "Authorization")

            browser = controller
            pending = call
            presenter.present(controller, animated: true)
            verification = Task { @MainActor [weak self, weak controller] in
                while !Task.isCancelled {
                    do {
                        try await Task.sleep(nanoseconds: 3_000_000_000)
                        let (data, response) = try await URLSession.shared.data(for: request)
                        guard !Task.isCancelled, let self, let controller, self.browser === controller else { return }
                        if (response as? HTTPURLResponse)?.statusCode == 200,
                           let state = try? JSONDecoder().decode(PlanSessionState.self, from: data),
                           state.active, state.slug == slug, state.suscripcion?.vencida == false {
                            controller.dismiss(animated: true) { self.finish() }
                            return
                        }
                    } catch {
                        if Task.isCancelled { return }
                    }
                }
            }
        }
    }

    func safariViewControllerDidFinish(_ controller: SFSafariViewController) {
        Task { @MainActor [weak self, weak controller] in
            if let self, let controller, self.browser === controller { self.finish() }
        }
    }

    @MainActor
    private func finish() {
        verification?.cancel()
        verification = nil
        browser = nil
        let call = pending
        pending = nil
        call?.resolve()
    }
}

private struct PlanSessionState: Decodable {
    let active: Bool
    let slug: String?
    let suscripcion: Subscription?

    struct Subscription: Decodable {
        let vencida: Bool
    }
}
