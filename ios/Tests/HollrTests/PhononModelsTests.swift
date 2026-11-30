import XCTest
@testable import Hollr

/// The Swift side of the Phonon download (same rules as desktop/phonon-core/src/download.rs).
final class PhononModelsTests: XCTestCase {
    private var dir: URL!

    override func setUpWithError() throws {
        dir = FileManager.default.temporaryDirectory.appendingPathComponent("phonon-\(UUID().uuidString)", isDirectory: true)
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    }

    override func tearDownWithError() throws {
        try? FileManager.default.removeItem(at: dir)
    }

    /// One single-tensor safetensors file as Ollama's registry stores it.
    private func blob(_ name: String, _ data: [UInt8]) throws -> Data {
        let head = try JSONSerialization.data(withJSONObject: [name: ["dtype": "BF16", "shape": [data.count / 2], "data_offsets": [0, data.count]]])
        var out = withUnsafeBytes(of: UInt64(head.count).littleEndian) { Data($0) }
        out.append(head)
        out.append(contentsOf: data)
        return out
    }

    func testMergesTensorBlobs() throws {
        let files = try [("b.weight", [UInt8]([1, 2, 3, 4])), ("a.bias", [5, 6])].enumerated().map { i, part in
            let file = dir.appendingPathComponent("\(i)")
            try blob(part.0, part.1).write(to: file)
            return file
        }
        let out = dir.appendingPathComponent("model.safetensors")
        XCTAssertEqual(try PhononDownload.mergeSafetensors(files, into: out), ["a.bias", "b.weight"])
        let bytes = try Data(contentsOf: out)
        let len = Int(bytes.prefix(8).withUnsafeBytes { UInt64(littleEndian: $0.loadUnaligned(as: UInt64.self)) })
        XCTAssertEqual(len % 8, 0, "header padded to 8 bytes")
        let header = try XCTUnwrap(JSONSerialization.jsonObject(with: bytes.subdata(in: 8..<8 + len)) as? [String: [String: Any]])
        XCTAssertEqual(header["b.weight"]?["data_offsets"] as? [Int], [0, 4])
        XCTAssertEqual(header["a.bias"]?["data_offsets"] as? [Int], [4, 6])
        XCTAssertEqual(header["a.bias"]?["dtype"] as? String, "BF16")
        XCTAssertEqual([UInt8](bytes.suffix(from: 8 + len)), [1, 2, 3, 4, 5, 6])

        // a truncated blob and a duplicate name are refused
        try blob("a.bias", [5, 6]).prefix(20).write(to: files[1])
        XCTAssertThrowsError(try PhononDownload.mergeSafetensors(files, into: out))
        try blob("b.weight", [5, 6]).write(to: files[1])
        XCTAssertThrowsError(try PhononDownload.mergeSafetensors(files, into: out))
    }

    func testManifestDigests() throws {
        func layer(_ digest: String) -> PhononDownload.Layer {
            .init(mediaType: "application/vnd.ollama.image.tensor", digest: digest, size: 1, name: nil)
        }
        let hex = String(repeating: "ab", count: 32)
        XCTAssertEqual(try layer("sha256:\(hex)").sha256(), hex)
        XCTAssertEqual(layer("sha256:\(hex)").kind, "tensor")
        XCTAssertThrowsError(try layer("sha256:../../etc").sha256())
        XCTAssertThrowsError(try layer("sha256:\(hex.uppercased())").sha256())
        XCTAssertThrowsError(try layer("md5:\(hex)").sha256())

        let file = dir.appendingPathComponent("abc")
        try Data("abc".utf8).write(to: file)
        XCTAssertEqual(try PhononDownload.hash(of: file), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad")
    }

    func testBakesVoiceTensorsIntoTheConfig() throws {
        let config = dir.appendingPathComponent("config.json")
        try Data(#"{"languages": ["de"], "flow_lm": {"d_model": 512}}"#.utf8).write(to: config)
        try PhononDownload.bakeVoices(config: config, tensors: ["flow_lm.bos_emb", "voices.Nele", "voices.default"])
        let cfg = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(contentsOf: config)) as? [String: Any])
        XCTAssertEqual(cfg["voices"] as? [[String: String]], [["name": "Nele", "prefix": "voices.Nele"], ["name": "default", "prefix": "voices.default"]])
        XCTAssertEqual((cfg["flow_lm"] as? [String: Int])?["d_model"], 512, "the rest stays")
    }

    @MainActor
    func testPicksTheModelForALanguage() throws {
        let models = PhononModels(base: dir)
        XCTAssertNil(models.folder(for: .de))
        for id in ["phonon-40m-de", "phonon-31m-en", "phonon-40m-multilingual"] {
            let folder = dir.appendingPathComponent("models/\(id)", isDirectory: true)
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            for file in PhononDownload.modelFiles where !(id == "phonon-40m-multilingual" && file == "model.safetensors") {
                try Data().write(to: folder.appendingPathComponent(file))
            }
        }
        // the multilingual one isn't complete: the German-only one speaks German
        XCTAssertEqual(models.folder(for: .de)?.lastPathComponent, "phonon-40m-de")
        XCTAssertEqual(models.folder(for: .en)?.lastPathComponent, "phonon-31m-en")
        try Data().write(to: dir.appendingPathComponent("models/phonon-40m-multilingual/model.safetensors"))
        XCTAssertEqual(models.folder(for: .de)?.lastPathComponent, "phonon-40m-multilingual")
        models.delete("phonon-40m-multilingual")
        XCTAssertFalse(models.isDownloaded("phonon-40m-multilingual"))
    }

    @MainActor
    func testVoicesOfALanguageThatTheModelHas() throws {
        let models = PhononModels(base: dir)
        XCTAssertEqual(models.voices(for: .de), [], "no model")
        let folder = dir.appendingPathComponent("models/phonon-40m-multilingual", isDirectory: true)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        for file in PhononDownload.modelFiles { try Data().write(to: folder.appendingPathComponent(file)) }
        try Data(#"{"voices": [{"name": "Nele", "prefix": "voices.Nele"}, {"name": "Zoey", "prefix": "voices.Zoey"}]}"#.utf8)
            .write(to: folder.appendingPathComponent("config.json"))
        try Data("""
        {"name": "Zoey", "language": "en", "gender": "female"}
        {"name": "Jonas", "language": "de", "gender": "male"}
        {"name": "Nele", "language": "de", "gender": "female", "description": "warm"}
        """.utf8).write(to: dir.appendingPathComponent("voices.jsonl"))
        XCTAssertEqual(models.voices(for: .de), [PhononModels.Voice(name: "Nele", gender: "female", description: "warm")],
                       "Jonas isn't in this model")
        XCTAssertEqual(models.voices(for: .en).map(\.name), ["Zoey"])
    }
}
