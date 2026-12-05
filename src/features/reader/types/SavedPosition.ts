import type {PortableLocation} from "./PortableLocation";
import type {BookFormatType} from "@/entities/book";

export interface ChapterPosition {
    title: string;
    progression: number;
}

export interface FormatPosition {
    position: string;
    deviceName: string;
    percentage: number | null;
    location: PortableLocation | null;
    revision: string | null;
    updatedAt: string;
    formatId: string;
    chapter: ChapterPosition | null;
}

export interface ChapterSync {
    sourceFormat: "EPUB" | "M4B" | null;
    source: FormatPosition | null;
    updatedAt: string;
}

export interface SavedPosition {
    bookId: string;
    userId: string;
    position: string;
    deviceName: string;
    percentage?: number | null;
    createdAt: string;
    updatedAt: string;
    location?: PortableLocation | null;
    revision?: string | null;
    format?: BookFormatType | null;
    formatPositions?: Partial<Record<BookFormatType, FormatPosition>> | null;
    chapterSync?: ChapterSync;
}

export interface SavePositionRequest {
    position: string;
    deviceName: string;
    percentage?: number;
    location?: PortableLocation;
    format?: BookFormatType;
    audioDuration?: number;
}
