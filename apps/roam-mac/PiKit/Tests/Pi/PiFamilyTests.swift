// The family of Pis an app runs (PiFamily.swift): the core variant's app gets no folder of the other variants' and
// starts each pi-roam as one of its own family, and theirs never as one of the core's.

import Foundation
import Testing

@testable import PiKit

@Suite struct PiFamilyTests {
	private static let home = URL(filePath: "/Users/ada", directoryHint: .isDirectory)

	@Test func theCoreHasNoFolderOfTheUsualPis() {
		let usual = [
			PiFamily.usual.support(home: Self.home), Pi.pisFolder(home: Self.home, family: .usual),
			RuntimeCopies.folder(home: Self.home, family: .usual),
		].map { $0.path(percentEncoded: false) }
		let core = [
			PiFamily.core.support(home: Self.home), Pi.pisFolder(home: Self.home, family: .core),
			RuntimeCopies.folder(home: Self.home, family: .core),
		].map { $0.path(percentEncoded: false) }
		for own in core {
			// Each path ends with a slash.
			for other in usual { #expect(!own.hasPrefix(other) && !other.hasPrefix(own), "\(own) \(other)") }
		}
	}

	@Test func theCoreFindsItsPisWherePiRoamKeepsThem() {
		// The folder `packages/env/test/paths.test.ts` expects of Pi Roam.
		#expect(
			Pi.pisFolder(home: Self.home, family: .core)
				== URL(
					filePath: "/Users/ada/Library/Application Support/Pi Roam Core/pis", directoryHint: .isDirectory))
	}

	@Test func everyPiRoamGetsTheFamilyOfItsApp() {
		let shell = ["PATH": "/usr/bin", "PI_ROAM_FAMILY": "core"]
		#expect(
			piRoamEnvironment(shell, home: Self.home, family: .usual) == ["PATH": "/usr/bin", "HOME": "/Users/ada"])
		#expect(
			piRoamEnvironment(["PI_ROAM_FAMILY": ""], home: Self.home, family: .core)
				== ["PI_ROAM_FAMILY": "core", "PI_ROAM_MODEL_CATALOG": "off", "HOME": "/Users/ada"])
	}

	@Test func aModelCatalogThePersonNamesStays() {
		let named = ["PI_ROAM_MODEL_CATALOG": "https://models.example.com"]
		#expect(PiFamily.core.environment(named)["PI_ROAM_MODEL_CATALOG"] == "https://models.example.com")
		#expect(PiFamily.usual.environment([:]) == [:])
	}

	@Test func anAppWithoutAFamilyHasTheUsualPis() {
		#expect(PiFamily.named(nil) == .usual)
		#expect(PiFamily.named("") == .usual)
		#expect(PiFamily.named("core") == .core)
	}
}
