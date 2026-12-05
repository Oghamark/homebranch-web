import {describe, expect, it} from "vitest";
import {audioChapterTime, epubChapterTarget, matchChapter, selectFormatPosition} from "./chapterSync";
import type {FormatPosition, SavedPosition} from "../types/SavedPosition";
import type {LocationMap} from "../types/PortableLocation";

const oldTime = "2026-12-04T10:00:00Z", newTime = "2026-12-04T11:00:00Z";
const snapshot = (position: string, updatedAt: string): FormatPosition => ({
    position, updatedAt, deviceName: "Browser", percentage: 0.3, location: null,
    revision: "2", formatId: "format", chapter: {title: "The Door", progression: 0.5},
});
const map: LocationMap = {
    version: 1, formatId: "epub", contentHash: "hash", fingerprint: "map",
    resources: [{href: "one.xhtml", start: 0, end: 100}, {href: "two.xhtml", start: 101, end: 301}],
    chapters: [
        {id: "opening", title: "Opening", kind: "chapter", href: "one.xhtml", start: 0, end: 50},
        {id: "door", title: "Chapter II: The Door", kind: "chapter", href: "one.xhtml", start: 50, end: 301},
    ],
};

describe("chapter-based audio/text synchronization", () => {
    it.each(["THE DOOR", "Chapter 02: The Door", "02 - The Door", "Part II. The Door"])(
        "matches a unique normalized title: %s", title => {
            expect(matchChapter({title, progression: 0.5}, map.chapters)?.id).toBe("door");
        },
    );
    it("never guesses by order and rejects duplicate titles or invalid progress", () => {
        expect(matchChapter({title: "Missing", progression: 0.5}, map.chapters)).toBeNull();
        expect(matchChapter({title: "The Door", progression: 0.5}, [
            {title: "The Door"}, {title: "Chapter 4: The Door"},
        ])).toBeNull();
        expect(matchChapter({title: "The Door", progression: NaN}, map.chapters)).toBeNull();
    });
    it("places EPUB chapter progress in the correct resource for a chapter spanning resources", () => {
        expect(epubChapterTarget({title: "The Door", progression: 0.5}, map)).toMatchObject({
            resource: {href: "two.xhtml"}, offset: 74,
        });
        expect(epubChapterTarget({title: "The Door", progression: 1}, map)?.offset).toBe(199);
    });
    it("does not mistake a resource fallback for an EPUB chapter", () => {
        expect(epubChapterTarget({title: "Opening", progression: 0.5}, {
            ...map, chapters: [{...map.chapters[0], kind: "resource"}],
        })).toBeNull();
    });
    it("maps to time within a matched audio chapter, including the last chapter", () => {
        const chapters = [{title: "Opening", startTime: 0}, {title: "The Door", startTime: 80}];
        expect(audioChapterTime({title: "The Door", progression: 0.5}, chapters, 200)).toBe(140);
        expect(audioChapterTime({title: "Opening", progression: 0.5}, chapters, 200)).toBe(40);
        expect(audioChapterTime({title: "The Door", progression: 0.5}, chapters, NaN)).toBeNull();
        expect(audioChapterTime({title: "The Door", progression: 0.5}, [...chapters, {title: "Other", startTime: 80}], 200)).toBeNull();
    });
    it("retains the target format's last position and exposes only newer source coordinates", () => {
        const epub = snapshot('{"href":"one.xhtml"}', oldTime);
        const audio = snapshot('{"type":"audio","time":140}', newTime);
        const saved: SavedPosition = {
            bookId: "book", userId: "user", ...audio, createdAt: oldTime,
            format: "M4B", formatPositions: {EPUB: epub, M4B: audio},
        };
        const target = selectFormatPosition(saved, "EPUB");
        expect(target.position).toBe(epub.position);
        expect(target.chapterSync?.source).toEqual(audio);
        expect(selectFormatPosition({...saved, updatedAt: oldTime}, "EPUB").chapterSync).toBeUndefined();
        expect(selectFormatPosition(saved, "M4B").position).toBe(audio.position);
    });
    it("does not reuse stale chapter coordinates after a legacy client writes a new position", () => {
        const audio = snapshot('{"type":"audio","time":140}', oldTime);
        const saved: SavedPosition = {
            ...audio, position: '{"type":"audio","time":190}', updatedAt: newTime,
            bookId: "book", userId: "user", createdAt: oldTime, format: "M4B",
            formatPositions: {M4B: audio},
        };
        const target = selectFormatPosition(saved, "EPUB");
        expect(target.position).toBe("");
        expect(target.chapterSync?.source).toBeNull();
        expect(selectFormatPosition({...saved, position: audio.position, revision: "3"}, "EPUB").chapterSync?.source).toBeNull();
    });
    it("keeps the target snapshot when a legacy audio write cannot identify its format", () => {
        const epub = snapshot('{"href":"one.xhtml"}', oldTime);
        const saved: SavedPosition = {
            ...epub, position: '{"type":"audio","time":190}', updatedAt: newTime,
            bookId: "book", userId: "user", createdAt: oldTime, format: null,
            formatPositions: {EPUB: epub},
        };
        expect(selectFormatPosition(saved, "EPUB").position).toBe(epub.position);
        expect(selectFormatPosition(saved, "EPUB").chapterSync?.source).toBeNull();
    });
});
