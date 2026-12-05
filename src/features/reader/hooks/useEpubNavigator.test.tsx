import {useRef} from "react";
import {render, waitFor} from "@testing-library/react";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";
import type {EpubNavigatorListeners} from "@readium/navigator";
import {Locator} from "@readium/shared";
import type {BookModel} from "@/entities/book/model/BookModel";
import {installMemoryStorage} from "@/test/memoryStorage";
import {useEpubNavigator} from "./useEpubNavigator";
import {usePositionConflict} from "./usePositionConflict";
import {getPositionSyncState, getStoredLocator, saveLocatorLocal, storePositionSyncState} from "../utils/savedPositionState";
import type {SavedPosition} from "../types/SavedPosition";
import type {LocationMap} from "../types/PortableLocation";
import type {ReaderThemeState} from "../types/ReaderTheme";

vi.hoisted(async () => {
    const {installMemoryStorage} = await import("@/test/memoryStorage");
    installMemoryStorage();
});

const engine = vi.hoisted(() => ({
    manifest: vi.fn(), saved: vi.fn(), cross: vi.fn(), toast: vi.fn(), go: vi.fn(),
    visible: true, locator: null as Locator | null,
}));
vi.mock("@/shared/api/axios", () => ({axiosInstance: {get: engine.manifest}}));
vi.mock("../api/savedPositionApi", () => ({getSavedPosition: engine.saved, savePosition: vi.fn()}));
vi.mock("@/features/koreader/api", () => ({getCrossReaderProgress: engine.cross}));
vi.mock("@/shared/lib/toast/toast", () => ({default: engine.toast}));
vi.mock("react-pdf", () => ({
    pdfjs: {GlobalWorkerOptions: {}}, Document: () => null, Page: () => null,
}));
vi.mock("@readium/navigator", () => ({
    TextAlignment: {start: "start", left: "left", right: "right", justify: "justify"},
    EpubPreferences: class {},
    EpubNavigator: class {
        constructor(private container: HTMLElement, _publication: unknown, private listeners: EpubNavigatorListeners,
            _positions: unknown, locator: Locator) {engine.locator = locator;}
        get currentLocator() {return engine.locator;}
        load = async () => {
            const frame = document.createElement("iframe");
            frame.className = "readium-navigator-iframe";
            frame.src = engine.locator!.href;
            this.container.appendChild(frame);
            frame.contentDocument!.open();
            frame.contentDocument!.write("<html><body><p id='door'>aaaaaaaaaaaaaaa bbbbbbbbbbbbbbb ccccccccccccccc ddddddddddddddd</p></body></html>");
            frame.contentDocument!.close();
            const rect = new DOMRect(0, 0, 100, 20);
            vi.spyOn(frame, "getBoundingClientRect").mockReturnValue(rect);
            const rangePrototype: object = Object.getPrototypeOf(frame.contentDocument!.createRange());
            Object.defineProperty(rangePrototype, "getClientRects", {
                configurable: true, value: () => engine.visible ? [rect] : [],
            });
            Object.defineProperty(rangePrototype, "getBoundingClientRect", {
                configurable: true, value: () => rect,
            });
            this.listeners.frameLoaded(frame.contentWindow!);
        };
        go = (locator: Locator, _animated: boolean, cb: (ok: boolean) => void) => {
            engine.go(locator);
            engine.locator = locator;
            cb(true);
        };
        goForward = () => {};
        goBackward = () => {};
        submitPreferences = () => {};
        destroy = () => {this.container.replaceChildren();};
    },
}));

const time = "2026-12-04T10:00:00Z", later = "2026-12-04T11:00:00Z";
const href = "http://localhost/epub/door.xhtml";
const map: LocationMap = {
    version: 1, formatId: "epub", contentHash: "hash", fingerprint: "map",
    resources: [{href: "door.xhtml", start: 0, end: 63}],
    chapters: [{id: "door", title: "Chapter II: The Door", kind: "chapter", href: "door.xhtml", start: 0, end: 63}],
};
const book: BookModel = {
    id: "book", title: "Chapter synchronization fixture", author: "Homebranch", fileName: "book.epub",
    isFavorite: false, uploadedByUserId: "account",
    formats: [{id: "epub", format: "EPUB", fileName: "book.epub"}, {id: "m4b", format: "M4B", fileName: "book.m4b"}],
};
const saved: SavedPosition = {
    bookId: "book", userId: "account", deviceName: "Other device", format: "EPUB",
    position: JSON.stringify({href, type: "application/xhtml+xml", locations: {progression: 0.1}}),
    createdAt: time, updatedAt: time, revision: "1",
    chapterSync: {sourceFormat: "M4B", updatedAt: later, source: {
        position: '{"type":"audio","time":45}', deviceName: "Audio", percentage: 0.5,
        location: null, revision: "2", updatedAt: later, formatId: "m4b",
        chapter: {title: "The Door", progression: 0.25},
    }},
};
const theme: ReaderThemeState = {
    mode: "light", fontFamily: "System Default", fontSize: 100, scroll: false, columnCount: null,
    textAlign: null, lineHeight: null, letterSpacing: null, wordSpacing: null,
    paragraphSpacing: null, hyphens: null, pageGutter: null,
};
let reader: ReturnType<typeof useEpubNavigator>;
let conflict: ReturnType<typeof usePositionConflict>;
const enabled = {current: false}, hold = {current: false};
function Harness() {
    const base = useRef<string | undefined>(undefined);
    reader = useEpubNavigator(book, "EPUB", theme, () => {}, false, base, undefined, undefined, undefined, enabled, hold);
    conflict = usePositionConflict(book.id, reader.navigatorRef, "Browser", reader.isLoaded, () => {},
        async () => {}, reader.resolveStoredLocator, base, enabled, reader.resolvePercentage, reader.resolvePortable, hold);
    return <div ref={reader.containerRef}/>;
}
beforeEach(() => {
    installMemoryStorage();
    sessionStorage.setItem("user_id", "account");
    vi.clearAllMocks();
    enabled.current = false; hold.current = false; engine.visible = true;
    engine.saved.mockResolvedValue(saved);
    engine.cross.mockResolvedValue({source: "web", percentage: 0.5, device: "Audio", revision: "2", updatedAt: later, accuracy: "exact"});
    engine.manifest.mockResolvedValue({data: {
        metadata: {title: book.title, language: "en"},
        links: [{rel: "self", href: "http://localhost/epub/manifest", type: "application/webpub+json"}],
        readingOrder: [{href, type: "application/xhtml+xml", title: "The Door"}],
        locationMap: map,
    }});
    vi.stubGlobal("fetch", vi.fn(async () => new Response(
        "<html><body><p id='door'>aaaaaaaaaaaaaaa bbbbbbbbbbbbbbb ccccccccccccccc ddddddddddddddd</p></body></html>",
        {status: 200, headers: {"Content-Type": "application/xhtml+xml"}},
    )));
});
afterEach(() => {vi.restoreAllMocks(); vi.unstubAllGlobals();});

describe("M4B to EPUB chapter restoration", () => {
    it.each([false, true])("visibly restores chapter progress without offering an older EPUB or local PDF position: %s", async localPdf => {
        if (localPdf) saveLocatorLocal("book", new Locator({href: "book.pdf", type: "application/pdf"}));
        render(<Harness/>);
        await waitFor(() => expect(reader.isLoaded).toBe(true));
        await waitFor(() => expect(hold.current).toBe(true));
        expect(engine.locator?.text?.highlight).toMatch(/^bbbbbbbbbbbbbbb/);
        expect(getStoredLocator("book")?.text?.highlight).toMatch(/^bbbbbbbbbbbbbbb/);
        expect(getPositionSyncState("book")).toMatchObject({revision: "2", pending: false, restored: true});
        expect(conflict.modalCase).toBeNull();
        expect(enabled.current).toBe(false);
        expect(engine.toast).toHaveBeenCalledWith(expect.objectContaining({message: expect.stringContaining("Synced approximately 25%")}));
    });

    it.each(["missing", "ambiguous", "changed-format", "pending-local", "not-visible"] as const)(
        "preserves the EPUB position instead of guessing when synchronization is %s", async reason => {
            if (reason === "missing") engine.manifest.mockResolvedValue({data: {
                metadata: {title: book.title}, links: [{rel: "self", href: "http://localhost/epub/manifest"}],
                readingOrder: [{href, type: "application/xhtml+xml"}], locationMap: {...map, chapters: []},
            }});
            if (reason === "ambiguous") engine.manifest.mockResolvedValue({data: {
                metadata: {title: book.title}, links: [{rel: "self", href: "http://localhost/epub/manifest"}],
                readingOrder: [{href, type: "application/xhtml+xml"}],
                locationMap: {...map, chapters: [...map.chapters, {...map.chapters[0], id: "duplicate", title: "The Door"}]},
            }});
            if (reason === "changed-format") engine.saved.mockResolvedValue({
                ...saved, chapterSync: {...saved.chapterSync, source: {...saved.chapterSync!.source, formatId: "replaced"}},
            });
            if (reason === "pending-local") storePositionSyncState("book", {revision: "1", pending: true});
            if (reason === "not-visible") engine.visible = false;
            render(<Harness/>);
            await waitFor(() => expect(reader.isLoaded).toBe(true), {timeout: 2000});
            expect(engine.locator?.locations.progression).toBe(0.1);
            expect(getStoredLocator("book")).toBeNull();
            expect(engine.toast).toHaveBeenCalledWith(expect.objectContaining({message: expect.stringContaining("Chapter synchronization unavailable")}));
            expect(engine.toast).not.toHaveBeenCalledWith(expect.objectContaining({message: expect.stringContaining("Synced approximately")}));
        },
    );
});
