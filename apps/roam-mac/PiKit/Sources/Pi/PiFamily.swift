// Fork: which Pis the app runs, and where they keep their files (README, "Variants"). The variants dev and public share
// this Mac's usual Pis, as `pi-roam` in Terminal has them. The variant core has Pis of its own: it runs each pi-roam with
// `PI_ROAM_FAMILY=core`, by which Pi Roam takes other folders and another port (`packages/env/src/paths.ts`,
// `apps/roam/src/files.ts`), and finds their data and its runtime copies in the same folder here.

import Foundation

/// The Pis an app runs: this Mac's usual ones, or the core variant's own.
enum PiFamily: String, Equatable {
	case usual = ""
	case core

	/// The running app's, read once from its Info.plist (`PiFamily`, Config/App.xcconfig's `PI_FAMILY_<variant>`).
	static let current = named(Bundle.main.object(forInfoDictionaryKey: "PiFamily") as? String)

	/// The family `name` names; the usual one for none (a test's runner).
	///
	/// An unknown name ends the app: with the usual folders instead, it would use another app's Pis.
	static func named(_ name: String?) -> PiFamily {
		guard let family = PiFamily(rawValue: name ?? "") else { fatalError("PiFamily is \(name ?? ""), no family") }
		return family
	}

	/// The folder of the home folder `home` that holds the Pis' data (`pis`) and the runtime copies (`runtime`).
	func support(home: URL) -> URL {
		let name =
			switch self {
			case .usual: "Pi"
			case .core: "Pi Roam Core"
			}
		return home.appending(path: "Library/Application Support/\(name)", directoryHint: .isDirectory)
	}

	/// `environment` for a pi-roam of this family.
	///
	/// The usual one's names no family, also when the app was started from a program of another. The core's fetches no
	/// model list from pi.dev, unless the person's own environment names a place for it: only the model is remote.
	func environment(_ environment: [String: String]) -> [String: String] {
		var environment = environment
		switch self {
		case .usual:
			environment.removeValue(forKey: "PI_ROAM_FAMILY")
		case .core:
			environment["PI_ROAM_FAMILY"] = rawValue
			if environment["PI_ROAM_MODEL_CATALOG", default: ""].isEmpty {
				environment["PI_ROAM_MODEL_CATALOG"] = "off"
			}
		}
		return environment
	}
}
