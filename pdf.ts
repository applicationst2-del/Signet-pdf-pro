export type ToolId =
  | 'select'
  | 'hand'
  | 'edit-text'
  | 'text'
  | 'highlight'
  | 'underline'
  | 'strikeout'
  | 'ink'
  | 'rect'
  | 'ellipse'
  | 'line'
  | 'arrow'
  | 'callout'
  | 'note'
  | 'image'
  | 'signature'
  | 'stamp'
  | 'link'
  | 'redact'
  | 'form-text'
  | 'form-checkbox'
  | 'form-dropdown'
  | 'crop';

export type SidebarTab = 'thumbnails' | 'outline' | 'comments' | 'forms' | 'inspector';

export type FontFamilyOption = 'Helvetica' | 'TimesRoman' | 'Courier';

export interface ToolDefaults {
  fontFamily: FontFamilyOption;
  fontSize: number;
  fontBold: boolean;
  fontItalic: boolean;
  textColor: string;
  fillColor: string;
  fillOpacity: number;
  strokeColor: string;
  strokeWidth: number;
  highlightColor: string;
  opacity: number;
  stampPreset: StampPreset;
}

export type StampPreset =
  | 'APPROVED'
  | 'CONFIDENTIAL'
  | 'DRAFT'
  | 'FINAL'
  | 'REVIEWED'
  | 'VOID'
  | 'TOP SECRET';

export interface PdfTextItem {
  id: string;
  text: string;
  /** PDF coordinates in points from top-left of unrotated page (y grows downward for UI convenience) */
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  fontName: string;
  dir: string;
}

export interface PdfPageInfo {
  /** 1-based original index in the backing PDF bytes, or -1 if blank page inserted */
  sourceIndex: number;
  id: string;
  width: number;
  height: number;
  /** Additional rotation in degrees (0, 90, 180, 270) */
  rotation: number;
  /** Optional crop insets in PDF points */
  crop?: {
    top: number;
    right: number;
    bottom: number;
    left: number;
  };
  /** Blank page dimensions if sourceIndex === -1 */
  blankSize?: { width: number; height: number };
}

export interface BaseOverlay {
  id: string;
  pageId: string;
  type:
    | 'text'
    | 'edit-text'
    | 'highlight'
    | 'underline'
    | 'strikeout'
    | 'ink'
    | 'rect'
    | 'ellipse'
    | 'line'
    | 'arrow'
    | 'callout'
    | 'note'
    | 'image'
    | 'signature'
    | 'stamp'
    | 'link'
    | 'redact'
    | 'form-text'
    | 'form-checkbox'
    | 'form-dropdown';
  /** Coordinates in unrotated PDF points from top-left (x, y, width, height) */
  x: number;
  y: number;
  width: number;
  height: number;
  opacity: number;
  author: string;
  createdAt: string;
  locked?: boolean;
}

export interface TextOverlay extends BaseOverlay {
  type: 'text' | 'edit-text' | 'callout';
  text: string;
  fontFamily: FontFamilyOption;
  fontSize: number;
  bold: boolean;
  italic: boolean;
  color: string;
  backgroundColor: string;
  align: 'left' | 'center' | 'right';
  /** Original bbox when editing existing PDF text */
  maskOriginal?: boolean;
  borderColor?: string;
}

export interface MarkupOverlay extends BaseOverlay {
  type: 'highlight' | 'underline' | 'strikeout';
  color: string;
  comment?: string;
}

export interface InkOverlay extends BaseOverlay {
  type: 'ink';
  /** Points relative to page top-left in PDF points */
  points: Array<{ x: number; y: number }>;
  strokeColor: string;
  strokeWidth: number;
}

export interface ShapeOverlay extends BaseOverlay {
  type: 'rect' | 'ellipse' | 'line' | 'arrow';
  strokeColor: string;
  strokeWidth: number;
  fillColor: string;
  fillOpacity: number;
  /** For line/arrow: start and end relative to bounding box or absolute page points */
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
}

export interface NoteOverlay extends BaseOverlay {
  type: 'note';
  text: string;
  color: string;
  replies: Array<{ id: string; author: string; text: string; createdAt: string }>;
}

export interface ImageOverlay extends BaseOverlay {
  type: 'image' | 'signature';
  dataUrl: string;
  label?: string;
}

export interface StampOverlay extends BaseOverlay {
  type: 'stamp';
  label: string;
  sublabel: string;
  color: string;
}

export interface LinkOverlay extends BaseOverlay {
  type: 'link';
  linkType: 'url' | 'page';
  url: string;
  targetPage: number;
}

export interface RedactOverlay extends BaseOverlay {
  type: 'redact';
  applied: boolean;
  label?: string;
}

export interface FormTextOverlay extends BaseOverlay {
  type: 'form-text';
  fieldName: string;
  value: string;
  placeholder: string;
  fontSize: number;
  multiline: boolean;
  required: boolean;
}

export interface FormCheckboxOverlay extends BaseOverlay {
  type: 'form-checkbox';
  fieldName: string;
  checked: boolean;
  label: string;
}

export interface FormDropdownOverlay extends BaseOverlay {
  type: 'form-dropdown';
  fieldName: string;
  options: string[];
  value: string;
}

export type PdfOverlay =
  | TextOverlay
  | MarkupOverlay
  | InkOverlay
  | ShapeOverlay
  | NoteOverlay
  | ImageOverlay
  | StampOverlay
  | LinkOverlay
  | RedactOverlay
  | FormTextOverlay
  | FormCheckboxOverlay
  | FormDropdownOverlay;

export interface WatermarkConfig {
  enabled: boolean;
  text: string;
  fontSize: number;
  color: string;
  opacity: number;
  rotation: number;
  layout: 'center' | 'tiled';
  pageRange: string; // 'all' or e.g. '1-3'
}

export interface HeaderFooterConfig {
  enabled: boolean;
  headerLeft: string;
  headerCenter: string;
  headerRight: string;
  footerLeft: string;
  footerCenter: string;
  footerRight: string;
  fontSize: number;
  color: string;
  batesEnabled: boolean;
  batesPrefix: string;
  batesStart: number;
  batesDigits: number;
}

export interface DocumentMetadata {
  title: string;
  author: string;
  subject: string;
  keywords: string;
  creator: string;
}

export interface BookmarkItem {
  id: string;
  title: string;
  pageNumber: number;
}

export interface SearchMatch {
  id: string;
  pageIndex: number; // 0-based current pages array index
  pageId: string;
  item: PdfTextItem;
  snippet: string;
}

export interface SavedSignature {
  id: string;
  name: string;
  dataUrl: string;
  createdAt: string;
}

export interface DocumentHistorySnapshot {
  pages: PdfPageInfo[];
  overlays: PdfOverlay[];
  watermark: WatermarkConfig;
  headerFooter: HeaderFooterConfig;
  backgroundTint: string;
  metadata: DocumentMetadata;
}

export interface PdfDocumentState {
  id: string;
  fileName: string;
  fileSizeBytes: number;
  /** Original raw PDF bytes for backing source pages */
  sourceBytes: Uint8Array;
  pages: PdfPageInfo[];
  overlays: PdfOverlay[];
  bookmarks: BookmarkItem[];
  metadata: DocumentMetadata;
  watermark: WatermarkConfig;
  headerFooter: HeaderFooterConfig;
  backgroundTint: string;
  historyPast: DocumentHistorySnapshot[];
  historyFuture: DocumentHistorySnapshot[];
  isDirty: boolean;
}
