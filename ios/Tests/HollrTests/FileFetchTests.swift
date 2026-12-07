import XCTest
@testable import Hollr

/// A file fetched whole for the player or the system (Views/Preview/FileFetch.swift): its pieces and its cache name.
final class FileFetchTests: XCTestCase {
    func testPiecesCoverTheFileOnceInOrder() {
        let pieces = FileFetch.pieces(size: 10, piece: 4)
        XCTAssertEqual(pieces.map(\.offset), [0, 4, 8])
        XCTAssertEqual(pieces.map(\.length), [4, 4, 2])
    }

    func testPiecesOfAnExactMultipleEndWithoutAnEmptyOne() {
        let pieces = FileFetch.pieces(size: 2 * FileFetch.piece)
        XCTAssertEqual(pieces.map(\.offset), [0, FileFetch.piece])
        XCTAssertEqual(pieces.map(\.length), [FileFetch.piece, FileFetch.piece])
    }

    func testAnEmptyFileTakesNoPiece() {
        XCTAssertTrue(FileFetch.pieces(size: 0).isEmpty)
    }

    func testCacheNameKeepsTheFilesOwnName() {
        let name = FileFetch.cacheName(server: "s", path: "/home/m/clips/demo.final.mp4", size: 1, mtime: 2)
        XCTAssertEqual((name as NSString).lastPathComponent, "demo.final.mp4")
    }

    func testTheSameFileReusesItsCopy() {
        XCTAssertEqual(FileFetch.cacheName(server: "s", path: "/a/v.mp4", size: 10, mtime: 5),
                       FileFetch.cacheName(server: "s", path: "/a/v.mp4", size: 10, mtime: 5))
    }

    func testAChangedFileOrAnotherServerGetsItsOwnCopy() {
        let base = FileFetch.cacheName(server: "s", path: "/a/v.mp4", size: 10, mtime: 5)
        XCTAssertNotEqual(base, FileFetch.cacheName(server: "s", path: "/a/v.mp4", size: 10, mtime: 6))
        XCTAssertNotEqual(base, FileFetch.cacheName(server: "s", path: "/a/v.mp4", size: 11, mtime: 5))
        XCTAssertNotEqual(base, FileFetch.cacheName(server: "t", path: "/a/v.mp4", size: 10, mtime: 5))
        XCTAssertNotEqual(base, FileFetch.cacheName(server: "s", path: "/b/v.mp4", size: 10, mtime: 5))
    }

    func testMediaByMimeOrExtension() {
        XCTAssertTrue(FileFetch.isMedia(FilePreview(path: "/a/clip", size: 1, mime: "video/webm")))
        XCTAssertTrue(FileFetch.isMedia(FilePreview(path: "/a/song.m4a", size: 1)))
        XCTAssertFalse(FileFetch.isMedia(FilePreview(path: "/a/archive.zip", size: 1, mime: "application/zip")))
    }
}
