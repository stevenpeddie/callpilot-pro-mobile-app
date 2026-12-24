import ExpoModulesCore
import UIKit

/**
 * Registers for VoIP pushes at launch, before any JS runs, so a push that
 * launched the app in the background is delivered and reported to CallKit.
 */
public class CallPilotAppDelegateSubscriber: ExpoAppDelegateSubscriber {
  public func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    // Register for VoIP pushes only in a build that declares the VoIP
    // background mode; otherwise the JS side never uses the token.
    let modes = Bundle.main.object(forInfoDictionaryKey: "UIBackgroundModes") as? [String] ?? []
    if modes.contains("voip") {
      CallManager.shared.start()
    }
    return true
  }
  public func application(
    _ application: UIApplication,
    didReceiveRemoteNotification userInfo: [AnyHashable: Any],
    fetchCompletionHandler completionHandler: @escaping (UIBackgroundFetchResult) -> Void
  ) {
    DispatchQueue.main.async {
      let handled = CallManager.shared.cancelPush(userInfo)
      completionHandler(handled ? .newData : .noData)
    }
  }
}
