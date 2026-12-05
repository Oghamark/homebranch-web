import type {BookFormatType} from "@/entities/book";
import type {ChapterPosition, SavedPosition} from "../types/SavedPosition";
import type {LocationMap} from "../types/PortableLocation";

export function chapterTitleKey(title: string): string {
    const normalized = title.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    return normalized.replace(/^(?:(?:chapter|ch|part)\s+(?:\d+|[ivxlcdm]+)|\d+)\s+/u, "") || normalized;
}

export function matchChapter<T extends {title: string}>(chapter: ChapterPosition, chapters: T[]): T | null {
    if (!Number.isFinite(chapter.progression) || chapter.progression < 0 || chapter.progression > 1) return null;
    const key = chapterTitleKey(chapter.title);
    if (!key) return null;
    const matches = chapters.filter(item => chapterTitleKey(item.title) === key);
    return matches.length === 1 ? matches[0] : null;
}

export function selectFormatPosition(saved: SavedPosition, format: BookFormatType): SavedPosition {
    const sourceFormat = saved.format;
    const own = saved.formatPositions?.[format];
    if (!sourceFormat && !saved.formatPositions) return saved;
    if (sourceFormat === format) return saved;
    const source = sourceFormat ? saved.formatPositions?.[sourceFormat] : undefined;
    const pairedFormat = sourceFormat === "EPUB" || sourceFormat === "M4B" ? sourceFormat : null;
    const pair = (format === "EPUB" && (!sourceFormat || sourceFormat === "M4B"))
        || (format === "M4B" && (!sourceFormat || sourceFormat === "EPUB"));
    const newer = !own || Date.parse(saved.updatedAt) > Date.parse(own.updatedAt);
    return {
        ...saved, position: own?.position ?? "", deviceName: own?.deviceName ?? saved.deviceName,
        percentage: own?.percentage ?? null, location: own?.location ?? null,
        revision: own?.revision ?? null, updatedAt: own?.updatedAt ?? saved.updatedAt, format,
        ...(pair && newer ? {chapterSync: {
            sourceFormat: pairedFormat,
            source: source?.position === saved.position && source.revision === saved.revision ? source : null,
            updatedAt: saved.updatedAt,
        }} : {}),
    };
}

export function audioChapterTime(chapter: ChapterPosition, chapters: {title: string; startTime: number}[], duration: number): number | null {
    if (!Number.isFinite(duration) || duration <= 0) return null;
    const sections = chapters.filter(item => Number.isFinite(item.startTime) && item.startTime >= 0 && item.startTime < duration)
        .sort((a, b) => a.startTime - b.startTime);
    if (new Set(sections.map(item => item.startTime)).size !== sections.length) return null;
    const match = matchChapter(chapter, sections);
    if (!match) return null;
    const end = sections[sections.indexOf(match) + 1]?.startTime ?? duration;
    return match.startTime + chapter.progression * (end - match.startTime);
}

export function epubChapterTarget(chapter: ChapterPosition, map: LocationMap) {
    const match = matchChapter(chapter, map.chapters.filter(item => item.kind === "chapter" && item.end > item.start));
    if (!match) return null;
    const global = Math.min(match.end - 1, Math.floor(match.start + chapter.progression * (match.end - match.start)));
    const resource = map.resources.find(item => global >= item.start && global < item.end)
        ?? map.resources.find(item => item.start === global + 1 && item.start < match.end);
    return resource ? {chapter: match, resource, offset: Math.max(0, global - resource.start)} : null;
}
