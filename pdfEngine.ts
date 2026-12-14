import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  PDFDocument,
  PDFName,
  PDFArray,
  PDFString,
  StandardFonts,
  rgb,
  degrees,
  LineCapStyle,
  PDFPage,
  PDFFont,
} from 'pdf-lib';
import type {
  BookmarkItem,
  DocumentMetadata,
  FontFamilyOption,
  HeaderFooterConfig,
  PdfDocumentState,
  PdfOverlay,
  PdfPageInfo,
  PdfTextItem,
  WatermarkConfig,
} from '../types/pdf';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorkerUrl;

export const PAGE_PRESETS = {
  Letter: { width: 612, height: 792 },
  A4: { width: 595.28, height: 841.89 },
  Legal: { width: 612, height: 1008 },
  Tabloid: { width: 792, height: 1224 },
} as const;

export const DEFAULT_WATERMARK: WatermarkConfig = {
  enabled: false,
  text: 'CONFIDENTIAL',
  fontSize: 54,
  color: '#DC2626',
  opacity: 0.18,
  rotation: -40,
  layout: 'center',
  pageRange: 'all',
};

export const DEFAULT_HEADER_FOOTER: HeaderFooterConfig = {
  enabled: false,
  headerLeft: '',
  headerCenter: '',
  headerRight: 'Confidential — Internal Review',
  footerLeft: 'Signet PDF Pro Document Studio',
  footerCenter: '',
  footerRight: 'Page <<Page>> of <<Total>>',
  fontSize: 9,
  color: '#475569',
  batesEnabled: false,
  batesPrefix: 'DOC-',
  batesStart: 1,
  batesDigits: 6,
};

export function uid(prefix = 'id'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}_${Date.now().toString(36)}`;
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16) / 255;
    const g = parseInt(clean[1] + clean[1], 16) / 255;
    const b = parseInt(clean[2] + clean[2], 16) / 255;
    return { r, g, b };
  }
  if (clean.length >= 6) {
    const r = parseInt(clean.slice(0, 2), 16) / 255;
    const g = parseInt(clean.slice(2, 4), 16) / 255;
    const b = parseInt(clean.slice(4, 6), 16) / 255;
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return { r, g, b };
    }
  }
  return { r: 0.08, g: 0.1, b: 0.15 };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function parsePageRange(rangeStr: string, totalPages: number): Set<number> {
  const result = new Set<number>();
  const trimmed = rangeStr.trim().toLowerCase();
  if (!trimmed || trimmed === 'all') {
    for (let i = 1; i <= totalPages; i++) result.add(i);
    return result;
  }
  const parts = trimmed.split(',');
  for (const part of parts) {
    const seg = part.trim();
    if (!seg) continue;
    if (seg.includes('-')) {
      const [aRaw, bRaw] = seg.split('-');
      const a = Math.max(1, parseInt(aRaw, 10));
      const b = Math.min(totalPages, parseInt(bRaw, 10));
      if (!Number.isNaN(a) && !Number.isNaN(b) && a <= b) {
        for (let i = a; i <= b; i++) result.add(i);
      }
    } else {
      const n = parseInt(seg, 10);
      if (!Number.isNaN(n) && n >= 1 && n <= totalPages) {
        result.add(n);
      }
    }
  }
  return result;
}

/**
 * Generates a realistic multi-page PDF document on startup using pdf-lib
 * so users have rich text, vector tables, diagrams, and fillable sections immediately.
 */
export async function createSamplePdfBytes(): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle('Q4 Engineering & Operations Agreement');
  pdf.setAuthor('Northstar Systems Inc.');
  pdf.setSubject('Master Services Statement & Technical Compliance Addendum');
  pdf.setKeywords(['agreement', 'engineering', 'operations', '2026']);
  pdf.setCreator('Signet PDF Pro Studio');

  const helv = await pdf.embedFont(StandardFonts.Helvetica);
  const helvBold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const helvOblique = await pdf.embedFont(StandardFonts.HelveticaOblique);
  const times = await pdf.embedFont(StandardFonts.TimesRoman);
  const mono = await pdf.embedFont(StandardFonts.Courier);

  // Page 1 — Executive Summary & Contract Header
  const p1 = pdf.addPage([612, 792]);
  p1.drawRectangle({ x: 0, y: 726, width: 612, height: 66, color: rgb(0.06, 0.09, 0.16) });
  p1.drawRectangle({ x: 48, y: 746, width: 6, height: 28, color: rgb(0.86, 0.15, 0.15) });
  p1.drawText('NORTHSTAR SYSTEMS INC.', {
    x: 64,
    y: 760,
    size: 11,
    font: helvBold,
    color: rgb(0.95, 0.96, 0.98),
  });
  p1.drawText('MASTER SERVICES & COMPLIANCE AGREEMENT', {
    x: 64,
    y: 743,
    size: 9,
    font: helv,
    color: rgb(0.7, 0.76, 0.84),
  });
  p1.drawText('REF: NS-2026-0418', {
    x: 468,
    y: 753,
    size: 9,
    font: mono,
    color: rgb(0.8, 0.85, 0.92),
  });

  p1.drawText('Statement of Work & Technical Delivery Schedule', {
    x: 48,
    y: 682,
    size: 20,
    font: helvBold,
    color: rgb(0.08, 0.11, 0.18),
  });
  p1.drawText('Effective Date: December 15, 2026   |   Classification: Commercial Confidential', {
    x: 48,
    y: 660,
    size: 10,
    font: helv,
    color: rgb(0.38, 0.45, 0.54),
  });

  p1.drawLine({
    start: { x: 48, y: 646 },
    end: { x: 564, y: 646 },
    thickness: 0.75,
    color: rgb(0.85, 0.88, 0.92),
  });

  const p1Paragraphs = [
    '1. Scope of Engagement',
    'Northstar Systems Inc. ("Provider") agrees to deliver precision telemetry software, automated',
    'verification pipelines, and regulatory compliance documentation for Meridian Orbital Holdings',
    '("Client"). All deliverables defined in Section 2 must pass independent acceptance testing prior',
    'to final production handover and invoice settlement.',
    '',
    '2. Delivery Milestones & Fee Schedule',
    'The engagement is structured across three sequential phases with fixed milestone acceptance.',
  ];
  let yCursor = 618;
  for (const line of p1Paragraphs) {
    const isHeading = line.startsWith('1.') || line.startsWith('2.');
    p1.drawText(line, {
      x: 48,
      y: yCursor,
      size: isHeading ? 13 : 10.5,
      font: isHeading ? helvBold : helv,
      color: isHeading ? rgb(0.08, 0.11, 0.18) : rgb(0.22, 0.27, 0.34),
    });
    yCursor -= isHeading ? 20 : 16;
  }

  // Table on Page 1
  const tableTop = 456;
  p1.drawRectangle({
    x: 48,
    y: tableTop - 24,
    width: 516,
    height: 24,
    color: rgb(0.95, 0.96, 0.98),
    borderColor: rgb(0.82, 0.85, 0.9),
    borderWidth: 0.75,
  });
  p1.drawText('Phase', { x: 58, y: tableTop - 16, size: 9.5, font: helvBold, color: rgb(0.15, 0.2, 0.28) });
  p1.drawText('Deliverable Description', { x: 132, y: tableTop - 16, size: 9.5, font: helvBold, color: rgb(0.15, 0.2, 0.28) });
  p1.drawText('Target Date', { x: 390, y: tableTop - 16, size: 9.5, font: helvBold, color: rgb(0.15, 0.2, 0.28) });
  p1.drawText('Fee (USD)', { x: 492, y: tableTop - 16, size: 9.5, font: helvBold, color: rgb(0.15, 0.2, 0.28) });

  const rows = [
    ['Phase I', 'Architecture Blueprint & Threat Model Audit', 'Jan 18, 2027', '$24,500'],
    ['Phase II', 'Core Telemetry Ingestion & Dashboard Release', 'Feb 24, 2027', '$48,000'],
    ['Phase III', 'SOC 2 Readiness & Production Cutover', 'Mar 30, 2027', '$32,500'],
    ['Total', 'Fixed-Price Engagement Total (Net 30)', 'Q1 2027', '$105,000'],
  ];
  rows.forEach((row, idx) => {
    const rowY = tableTop - 24 - (idx + 1) * 26;
    const isTotal = idx === rows.length - 1;
    p1.drawRectangle({
      x: 48,
      y: rowY,
      width: 516,
      height: 26,
      color: isTotal ? rgb(0.97, 0.98, 0.99) : rgb(1, 1, 1),
      borderColor: rgb(0.86, 0.89, 0.93),
      borderWidth: 0.5,
    });
    const f = isTotal ? helvBold : helv;
    p1.drawText(row[0], { x: 58, y: rowY + 9, size: 9.5, font: f, color: rgb(0.15, 0.2, 0.28) });
    p1.drawText(row[1], { x: rowY ? 132 : 132, y: rowY + 9, size: 9.5, font: f, color: rgb(0.22, 0.27, 0.34) });
    p1.drawText(row[2], { x: 390, y: rowY + 9, size: 9.5, font: mono, color: rgb(0.28, 0.34, 0.42) });
    p1.drawText(row[3], { x: 492, y: rowY + 9, size: 9.5, font: mono, color: rgb(0.08, 0.11, 0.18) });
  });

  // Notice callout box
  p1.drawRectangle({
    x: 48,
    y: 230,
    width: 516,
    height: 70,
    color: rgb(0.98, 0.97, 0.95),
    borderColor: rgb(0.88, 0.84, 0.78),
    borderWidth: 0.75,
  });
  p1.drawText('CONFIDENTIALITY & REDACTION NOTICE', {
    x: 64,
    y: 280,
    size: 9.5,
    font: helvBold,
    color: rgb(0.7, 0.16, 0.16),
  });
  p1.drawText(
    'Account routing identifier: ACCT-9942-8810-MERIDIAN (verify before wire authorization).',
    { x: 64, y: 262, size: 9.5, font: mono, color: rgb(0.22, 0.25, 0.3) }
  );
  p1.drawText(
    'Use the Redact or Edit Text tools in Signet PDF Pro to update or sanitize sensitive terms prior to sharing.',
    { x: 64, y: 245, size: 9.5, font: helvOblique, color: rgb(0.35, 0.4, 0.48) }
  );

  p1.drawText('Northstar Systems Inc. — Confidential Commercial Record', {
    x: 48,
    y: 42,
    size: 8.5,
    font: helv,
    color: rgb(0.5, 0.56, 0.64),
  });
  p1.drawText('Page 1 of 3', {
    x: 514,
    y: 42,
    size: 8.5,
    font: mono,
    color: rgb(0.5, 0.56, 0.64),
  });

  // Page 2 — Technical Performance Metrics & Bar Visualization
  const p2 = pdf.addPage([612, 792]);
  p2.drawText('3. Service Level Objectives & System Benchmarks', {
    x: 48,
    y: 726,
    size: 16,
    font: helvBold,
    color: rgb(0.08, 0.11, 0.18),
  });
  p2.drawText(
    'All telemetry endpoints must maintain 99.95% monthly availability and sub-45ms ingestion latency.',
    { x: 48, y: 702, size: 10.5, font: helv, color: rgb(0.25, 0.3, 0.38) }
  );

  // Simple clean vector bar chart on Page 2
  p2.drawRectangle({
    x: 48,
    y: 472,
    width: 516,
    height: 204,
    color: rgb(0.985, 0.99, 0.995),
    borderColor: rgb(0.85, 0.88, 0.92),
    borderWidth: 0.75,
  });
  p2.drawText('Quarterly Ingestion Throughput (Millions of Events / Day)', {
    x: 66,
    y: 652,
    size: 10.5,
    font: helvBold,
    color: rgb(0.12, 0.16, 0.24),
  });

  const bars = [
    { label: 'Q1', val: 84, color: rgb(0.2, 0.38, 0.72) },
    { label: 'Q2', val: 112, color: rgb(0.2, 0.38, 0.72) },
    { label: 'Q3', val: 146, color: rgb(0.14, 0.52, 0.45) },
    { label: 'Q4', val: 182, color: rgb(0.86, 0.15, 0.15) },
  ];
  bars.forEach((b, i) => {
    const bx = 92 + i * 116;
    const bh = (b.val / 200) * 124;
    p2.drawRectangle({ x: bx, y: 506, width: 52, height: bh, color: b.color });
    p2.drawText(`${b.val}M`, {
      x: bx + 13,
      y: 506 + bh + 6,
      size: 9,
      font: mono,
      color: rgb(0.15, 0.2, 0.28),
    });
    p2.drawText(b.label, {
      x: bx + 18,
      y: 488,
      size: 9.5,
      font: helvBold,
      color: rgb(0.3, 0.36, 0.44),
    });
  });

  const p2Body = [
    '4. Intellectual Property & Audit Rights',
    'Upon full settlement of milestone invoices, Client receives perpetual, worldwide license rights',
    'to all custom integration modules produced under this agreement. Provider retains ownership of',
    'pre-existing diagnostic libraries and generic connector frameworks.',
    '',
    '5. Governing Law & Dispute Resolution',
    'This Agreement is governed by the laws of the State of Delaware without regard to conflict of',
    'law principles. Any unresolved dispute exceeding thirty (30) days shall proceed to binding',
    'arbitration administered in Wilmington, Delaware.',
  ];
  let y2 = 432;
  for (const line of p2Body) {
    const isH = line.startsWith('4.') || line.startsWith('5.');
    p2.drawText(line, {
      x: 48,
      y: y2,
      size: isH ? 12.5 : 10.5,
      font: isH ? helvBold : times,
      color: isH ? rgb(0.08, 0.11, 0.18) : rgb(0.2, 0.24, 0.3),
    });
    y2 -= isH ? 20 : 16;
  }

  p2.drawText('Northstar Systems Inc. — Confidential Commercial Record', {
    x: 48,
    y: 42,
    size: 8.5,
    font: helv,
    color: rgb(0.5, 0.56, 0.64),
  });
  p2.drawText('Page 2 of 3', {
    x: 514,
    y: 42,
    size: 8.5,
    font: mono,
    color: rgb(0.5, 0.56, 0.64),
  });

  // Page 3 — Execution & Signature Block (with real interactive AcroForm fields!)
  const p3 = pdf.addPage([612, 792]);
  p3.drawText('6. Authorization & Execution', {
    x: 48,
    y: 726,
    size: 16,
    font: helvBold,
    color: rgb(0.08, 0.11, 0.18),
  });
  p3.drawText(
    'IN WITNESS WHEREOF, the authorized representatives of the parties have executed this Agreement.',
    { x: 48, y: 700, size: 10.5, font: times, color: rgb(0.22, 0.26, 0.33) }
  );

  // Two clean signature blocks
  const drawPartyBlock = (title: string, x: number, y: number) => {
    p3.drawRectangle({
      x,
      y,
      width: 244,
      height: 196,
      color: rgb(0.99, 0.995, 1),
      borderColor: rgb(0.84, 0.87, 0.91),
      borderWidth: 0.75,
    });
    p3.drawText(title, { x: x + 16, y: y + 170, size: 10.5, font: helvBold, color: rgb(0.1, 0.14, 0.22) });
    p3.drawText('Authorized Signature:', { x: x + 16, y: y + 144, size: 8.5, font: helv, color: rgb(0.42, 0.48, 0.56) });
    p3.drawLine({ start: { x: x + 16, y: y + 106 }, end: { x: x + 228, y: y + 106 }, thickness: 0.75, color: rgb(0.6, 0.65, 0.72) });
    p3.drawText('Printed Name & Title:', { x: x + 16, y: y + 84, size: 8.5, font: helv, color: rgb(0.42, 0.48, 0.56) });
    p3.drawLine({ start: { x: x + 16, y: y + 54 }, end: { x: x + 228, y: y + 54 }, thickness: 0.75, color: rgb(0.6, 0.65, 0.72) });
    p3.drawText('Date Executed:', { x: x + 16, y: y + 34, size: 8.5, font: helv, color: rgb(0.42, 0.48, 0.56) });
    p3.drawLine({ start: { x: x + 88, y: y + 32 }, end: { x: x + 228, y: y + 32 }, thickness: 0.75, color: rgb(0.6, 0.65, 0.72) });
  };

  drawPartyBlock('FOR NORTHSTAR SYSTEMS INC.', 48, 466);
  drawPartyBlock('FOR MERIDIAN ORBITAL HOLDINGS', 320, 466);

  p3.drawText('Checklist Before Final Distribution:', {
    x: 48,
    y: 416,
    size: 11,
    font: helvBold,
    color: rgb(0.12, 0.16, 0.24),
  });
  const checklist = [
    '[  ]  Verify milestone dates and Phase III deliverables',
    '[  ]  Confirm wire routing redaction before external circulation',
    '[  ]  Apply digital signature and APPROVED stamp in Signet PDF Pro',
  ];
  checklist.forEach((c, idx) => {
    p3.drawText(c, { x: 48, y: 392 - idx * 20, size: 10, font: helv, color: rgb(0.25, 0.3, 0.38) });
  });

  p3.drawText('Northstar Systems Inc. — Confidential Commercial Record', {
    x: 48,
    y: 42,
    size: 8.5,
    font: helv,
    color: rgb(0.5, 0.56, 0.64),
  });
  p3.drawText('Page 3 of 3', {
    x: 514,
    y: 42,
    size: 8.5,
    font: mono,
    color: rgb(0.5, 0.56, 0.64),
  });

  return pdf.save();
}

export async function createBlankPdfBytes(opts: {
  preset: keyof typeof PAGE_PRESETS;
  orientation: 'portrait' | 'landscape';
  pageCount: number;
  title?: string;
}): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(opts.title || 'Untitled Document');
  pdf.setCreator('Signet PDF Pro Studio');
  const base = PAGE_PRESETS[opts.preset];
  const width = opts.orientation === 'portrait' ? base.width : base.height;
  const height = opts.orientation === 'portrait' ? base.height : base.width;
  for (let i = 0; i < Math.max(1, opts.pageCount); i++) {
    pdf.addPage([width, height]);
  }
  return pdf.save();
}

export async function imagesToPdfBytes(files: File[]): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle('Image Compilation');
  pdf.setCreator('Signet PDF Pro Studio');

  for (const file of files) {
    const ab = await file.arrayBuffer();
    const bytes = new Uint8Array(ab);
    const isPng = file.type.includes('png') || file.name.toLowerCase().endsWith('.png');
    let embedded;
    if (isPng) {
      embedded = await pdf.embedPng(bytes);
    } else {
      embedded = await pdf.embedJpg(bytes);
    }
    const { width, height } = embedded.scale(1);
    const page = pdf.addPage([width, height]);
    page.drawImage(embedded, { x: 0, y: 0, width, height });
  }
  return pdf.save();
}

export async function loadPdfDocumentState(
  rawBytes: Uint8Array,
  fileName: string
): Promise<{
  docState: PdfDocumentState;
  pdfJsDoc: pdfjsLib.PDFDocumentProxy;
}> {
  const bytesCopy = new Uint8Array(rawBytes);
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(bytesCopy) });
  const pdfJsDoc = await loadingTask.promise;

  let metadata: DocumentMetadata = {
    title: fileName.replace(/\.pdf$/i, ''),
    author: '',
    subject: '',
    keywords: '',
    creator: 'Signet PDF Pro Studio',
  };

  try {
    const metaResult = await pdfJsDoc.getMetadata();
    const info = (metaResult?.info ?? {}) as Record<string, unknown>;
    metadata = {
      title: String(info.Title || fileName.replace(/\.pdf$/i, '')),
      author: String(info.Author || ''),
      subject: String(info.Subject || ''),
      keywords: String(info.Keywords || ''),
      creator: String(info.Creator || 'Signet PDF Pro Studio'),
    };
  } catch {
    // ignore malformed metadata
  }

  const pages: PdfPageInfo[] = [];
  for (let i = 1; i <= pdfJsDoc.numPages; i++) {
    const page = await pdfJsDoc.getPage(i);
    const vp = page.getViewport({ scale: 1 });
    pages.push({
      id: uid('page'),
      sourceIndex: i,
      width: vp.width,
      height: vp.height,
      rotation: 0,
    });
  }

  const bookmarks: BookmarkItem[] = [];
  try {
    const outline = await pdfJsDoc.getOutline();
    if (outline && outline.length > 0) {
      for (const item of outline) {
        let pageNum = 1;
        if (Array.isArray(item.dest) && item.dest[0]) {
          try {
            const idx = await pdfJsDoc.getPageIndex(item.dest[0] as never);
            pageNum = idx + 1;
          } catch {
            pageNum = 1;
          }
        }
        bookmarks.push({
          id: uid('bm'),
          title: item.title || 'Untitled Bookmark',
          pageNumber: pageNum,
        });
      }
    }
  } catch {
    // ignore outline extraction issues
  }

  if (bookmarks.length === 0 && pages.length > 0) {
    pages.forEach((_, idx) => {
      bookmarks.push({
        id: uid('bm'),
        title: `Page ${idx + 1}`,
        pageNumber: idx + 1,
      });
    });
  }

  const docState: PdfDocumentState = {
    id: uid('doc'),
    fileName,
    fileSizeBytes: bytesCopy.byteLength,
    sourceBytes: bytesCopy,
    pages,
    overlays: [],
    bookmarks,
    metadata,
    watermark: { ...DEFAULT_WATERMARK },
    headerFooter: { ...DEFAULT_HEADER_FOOTER },
    backgroundTint: '#FFFFFF',
    historyPast: [],
    historyFuture: [],
    isDirty: false,
  };

  return { docState, pdfJsDoc };
}

/**
 * Extracts text items with normalized top-left PDF coordinates (unrotated scale=1)
 * for inline text editing, full-text search, and smart highlight snapping.
 */
export async function extractPageTextItems(
  pdfJsDoc: pdfjsLib.PDFDocumentProxy,
  sourceIndex: number
): Promise<PdfTextItem[]> {
  if (sourceIndex < 1 || sourceIndex > pdfJsDoc.numPages) return [];
  const page = await pdfJsDoc.getPage(sourceIndex);
  const vp = page.getViewport({ scale: 1 });
  const textContent = await page.getTextContent();
  const items: PdfTextItem[] = [];

  for (let i = 0; i < textContent.items.length; i++) {
    const raw = textContent.items[i] as {
      str?: string;
      transform?: number[];
      width?: number;
      height?: number;
      fontName?: string;
      dir?: string;
    };
    if (!raw.str || !raw.str.trim() || !raw.transform) continue;
    const tx = pdfjsLib.Util.transform(vp.transform, raw.transform);
    const fontHeight = Math.hypot(tx[2], tx[3]) || raw.height || 11;
    const x = tx[4];
    // tx[5] is baseline in viewport top-left coords
    const y = tx[5] - fontHeight * 0.85;
    const width = Math.max(8, raw.width || raw.str.length * fontHeight * 0.52);
    const height = Math.max(10, fontHeight * 1.18);

    items.push({
      id: `txt_${sourceIndex}_${i}`,
      text: raw.str,
      x,
      y,
      width,
      height,
      fontSize: Math.round(fontHeight * 10) / 10,
      fontName: raw.fontName || 'Helvetica',
      dir: raw.dir || 'ltr',
    });
  }

  return items;
}

/**
 * Checks whether a string can be safely encoded in WinAnsi (StandardFonts in pdf-lib)
 */
function isWinAnsiSafe(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code === 10 || code === 13 || code === 9) continue;
    if (code < 32 || (code > 126 && code < 160) || code > 255) {
      return false;
    }
  }
  return true;
}

async function renderTextToPngBytes(opts: {
  text: string;
  width: number;
  height: number;
  fontSize: number;
  fontFamily: FontFamilyOption;
  bold: boolean;
  italic: boolean;
  color: string;
  backgroundColor?: string;
  align: 'left' | 'center' | 'right';
}): Promise<Uint8Array> {
  const scale = 3;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(16, Math.ceil(opts.width * scale));
  canvas.height = Math.max(16, Math.ceil(opts.height * scale));
  const ctx = canvas.getContext('2d')!;
  ctx.scale(scale, scale);

  if (opts.backgroundColor && opts.backgroundColor !== 'transparent') {
    ctx.fillStyle = opts.backgroundColor;
    ctx.fillRect(0, 0, opts.width, opts.height);
  }

  const familyCss =
    opts.fontFamily === 'TimesRoman'
      ? 'Georgia, "Times New Roman", serif'
      : opts.fontFamily === 'Courier'
        ? '"JetBrains Mono", monospace'
        : '"Public Sans", Helvetica, Arial, sans-serif';
  ctx.font = `${opts.italic ? 'italic ' : ''}${opts.bold ? '700 ' : '400 '}${opts.fontSize}px ${familyCss}`;
  ctx.fillStyle = opts.color;
  ctx.textBaseline = 'top';

  const lines = opts.text.split('\n');
  const lineH = opts.fontSize * 1.25;
  lines.forEach((line, i) => {
    let drawX = 2;
    if (opts.align === 'center') {
      ctx.textAlign = 'center';
      drawX = opts.width / 2;
    } else if (opts.align === 'right') {
      ctx.textAlign = 'right';
      drawX = opts.width - 2;
    } else {
      ctx.textAlign = 'left';
    }
    ctx.fillText(line, drawX, 2 + i * lineH);
  });

  const blob = await new Promise<Blob>((resolve) =>
    canvas.toBlob((b) => resolve(b!), 'image/png')
  );
  return new Uint8Array(await blob.arrayBuffer());
}

function dataUrlToUint8Array(dataUrl: string): { bytes: Uint8Array; isPng: boolean } {
  const [header, base64] = dataUrl.split(',');
  const isPng = header.includes('png') || header.includes('svg');
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return { bytes, isPng };
}

async function svgOrDataUrlToPngBytes(dataUrl: string, targetW: number, targetH: number): Promise<Uint8Array> {
  if (dataUrl.startsWith('data:image/png')) {
    return dataUrlToUint8Array(dataUrl).bytes;
  }
  return new Promise<Uint8Array>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(64, Math.round(targetW * 3));
      canvas.height = Math.max(64, Math.round(targetH * 3));
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(async (blob) => {
        if (!blob) return reject(new Error('Image conversion failed'));
        resolve(new Uint8Array(await blob.arrayBuffer()));
      }, 'image/png');
    };
    img.onerror = () => reject(new Error('Failed to decode image overlay'));
    img.src = dataUrl;
  });
}

function resolveFont(
  fonts: Record<string, PDFFont>,
  family: FontFamilyOption,
  bold: boolean,
  italic: boolean
): PDFFont {
  const key = `${family}_${bold ? 'B' : 'R'}${italic ? 'I' : ''}`;
  return fonts[key] || fonts.Helvetica_R;
}

export interface ExportOptions {
  flattenFormsAndAnnotations: boolean;
  burnRedactionsSecurely: boolean;
  pdfJsDoc?: pdfjsLib.PDFDocumentProxy | null;
}

/**
 * Compiles the entire edited Signet PDF Pro document state into a real, standards-compliant PDF.
 */
export async function exportDocumentToPdfBytes(
  docState: PdfDocumentState,
  options: ExportOptions
): Promise<Uint8Array> {
  const outPdf = await PDFDocument.create();
  const srcPdf = await PDFDocument.load(docState.sourceBytes, { ignoreEncryption: true });

  // Embed standard font matrix
  const fonts: Record<string, PDFFont> = {
    Helvetica_R: await outPdf.embedFont(StandardFonts.Helvetica),
    Helvetica_B: await outPdf.embedFont(StandardFonts.HelveticaBold),
    Helvetica_RI: await outPdf.embedFont(StandardFonts.HelveticaOblique),
    Helvetica_BI: await outPdf.embedFont(StandardFonts.HelveticaBoldOblique),
    TimesRoman_R: await outPdf.embedFont(StandardFonts.TimesRoman),
    TimesRoman_B: await outPdf.embedFont(StandardFonts.TimesRomanBold),
    TimesRoman_RI: await outPdf.embedFont(StandardFonts.TimesRomanItalic),
    TimesRoman_BI: await outPdf.embedFont(StandardFonts.TimesRomanBoldItalic),
    Courier_R: await outPdf.embedFont(StandardFonts.Courier),
    Courier_B: await outPdf.embedFont(StandardFonts.CourierBold),
    Courier_RI: await outPdf.embedFont(StandardFonts.CourierOblique),
    Courier_BI: await outPdf.embedFont(StandardFonts.CourierBoldOblique),
  };

  outPdf.setTitle(docState.metadata.title || docState.fileName);
  outPdf.setAuthor(docState.metadata.author || '');
  outPdf.setSubject(docState.metadata.subject || '');
  if (docState.metadata.keywords) {
    outPdf.setKeywords(
      docState.metadata.keywords
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    );
  }
  outPdf.setCreator(docState.metadata.creator || 'Signet PDF Pro Studio');

  const form = outPdf.getForm();
  const totalPages = docState.pages.length;
  const wmPages = parsePageRange(docState.watermark.pageRange, totalPages);

  // First pass: assemble pages (copying source pages or creating blank pages)
  const assembledPages: PDFPage[] = [];

  for (let pIdx = 0; pIdx < docState.pages.length; pIdx++) {
    const pInfo = docState.pages[pIdx];
    const pageOverlays = docState.overlays.filter((o) => o.pageId === pInfo.id);
    const hasRedactions = pageOverlays.some((o) => o.type === 'redact');

    // If burnRedactionsSecurely is enabled and page has redactions & sourceIndex > 0 & pdfJsDoc provided,
    // rasterize the underlying page at high DPI with permanent black boxes burned in so text cannot be extracted!
    let page: PDFPage;
    if (
      options.burnRedactionsSecurely &&
      hasRedactions &&
      pInfo.sourceIndex > 0 &&
      options.pdfJsDoc
    ) {
      const pdfJsPage = await options.pdfJsDoc.getPage(pInfo.sourceIndex);
      const scale = 2.5;
      const vp = pdfJsPage.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(vp.width);
      canvas.height = Math.round(vp.height);
      const ctx = canvas.getContext('2d')!;
      await pdfJsPage.render({ canvasContext: ctx, viewport: vp, canvas }).promise;

      // Burn redactions permanently into raster
      for (const ov of pageOverlays) {
        if (ov.type === 'redact') {
          ctx.fillStyle = '#000000';
          ctx.fillRect(ov.x * scale, ov.y * scale, ov.width * scale, ov.height * scale);
        }
      }

      const blob = await new Promise<Blob>((r) => canvas.toBlob((b) => r(b!), 'image/png'));
      const pngBytes = new Uint8Array(await blob.arrayBuffer());
      const embedded = await outPdf.embedPng(pngBytes);
      page = outPdf.addPage([pInfo.width, pInfo.height]);
      page.drawImage(embedded, { x: 0, y: 0, width: pInfo.width, height: pInfo.height });
    } else if (pInfo.sourceIndex > 0 && pInfo.sourceIndex <= srcPdf.getPageCount()) {
      const [copied] = await outPdf.copyPages(srcPdf, [pInfo.sourceIndex - 1]);
      page = outPdf.addPage(copied);
    } else {
      const w = pInfo.blankSize?.width || pInfo.width || 612;
      const h = pInfo.blankSize?.height || pInfo.height || 792;
      page = outPdf.addPage([w, h]);
    }

    // Apply background tint if non-white
    if (docState.backgroundTint && docState.backgroundTint.toUpperCase() !== '#FFFFFF') {
      const { width, height } = page.getSize();
      const tint = hexToRgb(docState.backgroundTint);
      page.drawRectangle({
        x: 0,
        y: 0,
        width,
        height,
        color: rgb(tint.r, tint.g, tint.b),
        opacity: 0.16,
      });
    }

    assembledPages.push(page);
  }

  // Second pass: draw overlays, watermarks, headers/footers, rotations, crops, links
  for (let pIdx = 0; pIdx < docState.pages.length; pIdx++) {
    const pInfo = docState.pages[pIdx];
    const page = assembledPages[pIdx];
    const { width: pageW, height: pageH } = page.getSize();
    const pageOverlays = docState.overlays.filter((o) => o.pageId === pInfo.id);

    // Helper: convert UI top-left coords to PDF bottom-left coords
    const toPdfY = (topY: number, boxH = 0) => pageH - topY - boxH;

    for (const ov of pageOverlays) {
      if (ov.type === 'highlight') {
        const c = hexToRgb(ov.color);
        page.drawRectangle({
          x: ov.x,
          y: toPdfY(ov.y, ov.height),
          width: ov.width,
          height: ov.height,
          color: rgb(c.r, c.g, c.b),
          opacity: ov.opacity ?? 0.35,
        });
      } else if (ov.type === 'underline') {
        const c = hexToRgb(ov.color);
        const lineY = toPdfY(ov.y, ov.height) + 1;
        page.drawLine({
          start: { x: ov.x, y: lineY },
          end: { x: ov.x + ov.width, y: lineY },
          thickness: 1.5,
          color: rgb(c.r, c.g, c.b),
          opacity: ov.opacity ?? 0.9,
        });
      } else if (ov.type === 'strikeout') {
        const c = hexToRgb(ov.color);
        const lineY = toPdfY(ov.y, ov.height) + ov.height * 0.5;
        page.drawLine({
          start: { x: ov.x, y: lineY },
          end: { x: ov.x + ov.width, y: lineY },
          thickness: 1.5,
          color: rgb(c.r, c.g, c.b),
          opacity: ov.opacity ?? 0.9,
        });
      } else if (ov.type === 'rect') {
        const stroke = hexToRgb(ov.strokeColor);
        const fill = hexToRgb(ov.fillColor);
        page.drawRectangle({
          x: ov.x,
          y: toPdfY(ov.y, ov.height),
          width: ov.width,
          height: ov.height,
          borderColor: rgb(stroke.r, stroke.g, stroke.b),
          borderWidth: ov.strokeWidth,
          color: ov.fillOpacity > 0 ? rgb(fill.r, fill.g, fill.b) : undefined,
          opacity: ov.fillOpacity > 0 ? ov.fillOpacity : undefined,
          borderOpacity: ov.opacity,
        });
      } else if (ov.type === 'ellipse') {
        const stroke = hexToRgb(ov.strokeColor);
        const fill = hexToRgb(ov.fillColor);
        page.drawEllipse({
          x: ov.x + ov.width / 2,
          y: toPdfY(ov.y, ov.height) + ov.height / 2,
          xScale: Math.max(1, ov.width / 2),
          yScale: Math.max(1, ov.height / 2),
          borderColor: rgb(stroke.r, stroke.g, stroke.b),
          borderWidth: ov.strokeWidth,
          color: ov.fillOpacity > 0 ? rgb(fill.r, fill.g, fill.b) : undefined,
          opacity: ov.fillOpacity > 0 ? ov.fillOpacity : undefined,
          borderOpacity: ov.opacity,
        });
      } else if (ov.type === 'line' || ov.type === 'arrow') {
        const stroke = hexToRgb(ov.strokeColor);
        const sx = ov.x1 ?? ov.x;
        const sy = pageH - (ov.y1 ?? ov.y);
        const ex = ov.x2 ?? ov.x + ov.width;
        const ey = pageH - (ov.y2 ?? ov.y + ov.height);
        page.drawLine({
          start: { x: sx, y: sy },
          end: { x: ex, y: ey },
          thickness: ov.strokeWidth,
          color: rgb(stroke.r, stroke.g, stroke.b),
          opacity: ov.opacity,
          lineCap: LineCapStyle.Round,
        });
        if (ov.type === 'arrow') {
          const angle = Math.atan2(ey - sy, ex - sx);
          const headLen = Math.max(8, ov.strokeWidth * 3.5);
          const a1 = angle + Math.PI * 0.82;
          const a2 = angle - Math.PI * 0.82;
          page.drawLine({
            start: { x: ex, y: ey },
            end: { x: ex + headLen * Math.cos(a1), y: ey + headLen * Math.sin(a1) },
            thickness: ov.strokeWidth,
            color: rgb(stroke.r, stroke.g, stroke.b),
            opacity: ov.opacity,
            lineCap: LineCapStyle.Round,
          });
          page.drawLine({
            start: { x: ex, y: ey },
            end: { x: ex + headLen * Math.cos(a2), y: ey + headLen * Math.sin(a2) },
            thickness: ov.strokeWidth,
            color: rgb(stroke.r, stroke.g, stroke.b),
            opacity: ov.opacity,
            lineCap: LineCapStyle.Round,
          });
        }
      } else if (ov.type === 'ink') {
        const stroke = hexToRgb(ov.strokeColor);
        for (let i = 1; i < ov.points.length; i++) {
          const a = ov.points[i - 1];
          const b = ov.points[i];
          page.drawLine({
            start: { x: a.x, y: pageH - a.y },
            end: { x: b.x, y: pageH - b.y },
            thickness: ov.strokeWidth,
            color: rgb(stroke.r, stroke.g, stroke.b),
            opacity: ov.opacity,
            lineCap: LineCapStyle.Round,
          });
        }
      } else if (ov.type === 'text' || ov.type === 'edit-text' || ov.type === 'callout') {
        // Mask original PDF text region when editing existing PDF text
        if (ov.type === 'edit-text' || ov.maskOriginal) {
          const bg =
            ov.backgroundColor && ov.backgroundColor !== 'transparent'
              ? hexToRgb(ov.backgroundColor)
              : { r: 1, g: 1, b: 1 };
          page.drawRectangle({
            x: ov.x - 1,
            y: toPdfY(ov.y, ov.height) - 1,
            width: ov.width + 2,
            height: ov.height + 2,
            color: rgb(bg.r, bg.g, bg.b),
          });
        } else if (ov.type === 'callout' || (ov.backgroundColor && ov.backgroundColor !== 'transparent')) {
          const bg =
            ov.backgroundColor && ov.backgroundColor !== 'transparent'
              ? hexToRgb(ov.backgroundColor)
              : { r: 0.99, g: 0.98, b: 0.91 };
          const border = ov.borderColor ? hexToRgb(ov.borderColor) : { r: 0.85, g: 0.55, b: 0.1 };
          page.drawRectangle({
            x: ov.x,
            y: toPdfY(ov.y, ov.height),
            width: ov.width,
            height: ov.height,
            color: rgb(bg.r, bg.g, bg.b),
            borderColor: ov.type === 'callout' ? rgb(border.r, border.g, border.b) : undefined,
            borderWidth: ov.type === 'callout' ? 1 : 0,
            opacity: ov.opacity,
          });
        }

        if (isWinAnsiSafe(ov.text)) {
          const font = resolveFont(fonts, ov.fontFamily, ov.bold, ov.italic);
          const col = hexToRgb(ov.color);
          const lines = ov.text.split('\n');
          const lineHeight = ov.fontSize * 1.25;
          lines.forEach((line, lIdx) => {
            const textW = font.widthOfTextAtSize(line, ov.fontSize);
            let drawX = ov.x + 2;
            if (ov.align === 'center') drawX = ov.x + (ov.width - textW) / 2;
            if (ov.align === 'right') drawX = ov.x + ov.width - textW - 2;
            const drawY = pageH - ov.y - ov.fontSize - lIdx * lineHeight;
            page.drawText(line, {
              x: drawX,
              y: drawY,
              size: ov.fontSize,
              font,
              color: rgb(col.r, col.g, col.b),
              opacity: ov.opacity,
            });
          });
        } else {
          const pngBytes = await renderTextToPngBytes({
            text: ov.text,
            width: ov.width,
            height: ov.height,
            fontSize: ov.fontSize,
            fontFamily: ov.fontFamily,
            bold: ov.bold,
            italic: ov.italic,
            color: ov.color,
            align: ov.align,
          });
          const embedded = await outPdf.embedPng(pngBytes);
          page.drawImage(embedded, {
            x: ov.x,
            y: toPdfY(ov.y, ov.height),
            width: ov.width,
            height: ov.height,
            opacity: ov.opacity,
          });
        }
      } else if (ov.type === 'image' || ov.type === 'signature') {
        try {
          const pngBytes = await svgOrDataUrlToPngBytes(ov.dataUrl, ov.width, ov.height);
          const embedded = await outPdf.embedPng(pngBytes);
          page.drawImage(embedded, {
            x: ov.x,
            y: toPdfY(ov.y, ov.height),
            width: ov.width,
            height: ov.height,
            opacity: ov.opacity,
          });
        } catch {
          // skip corrupt image
        }
      } else if (ov.type === 'stamp') {
        const c = hexToRgb(ov.color);
        const py = toPdfY(ov.y, ov.height);
        page.drawRectangle({
          x: ov.x,
          y: py,
          width: ov.width,
          height: ov.height,
          borderColor: rgb(c.r, c.g, c.b),
          borderWidth: 2,
          color: rgb(c.r, c.g, c.b),
          opacity: 0.08,
          borderOpacity: ov.opacity,
        });
        const stampFont = fonts.Helvetica_B;
        const mainSize = Math.min(18, Math.max(11, ov.height * 0.36));
        const mainText = isWinAnsiSafe(ov.label) ? ov.label : 'APPROVED';
        const tw = stampFont.widthOfTextAtSize(mainText, mainSize);
        page.drawText(mainText, {
          x: ov.x + (ov.width - tw) / 2,
          y: py + ov.height * 0.45,
          size: mainSize,
          font: stampFont,
          color: rgb(c.r, c.g, c.b),
          opacity: ov.opacity,
        });
        if (ov.sublabel && isWinAnsiSafe(ov.sublabel)) {
          const subSize = 7.5;
          const sw = fonts.Helvetica_R.widthOfTextAtSize(ov.sublabel, subSize);
          page.drawText(ov.sublabel, {
            x: ov.x + (ov.width - sw) / 2,
            y: py + ov.height * 0.16,
            size: subSize,
            font: fonts.Helvetica_R,
            color: rgb(c.r, c.g, c.b),
            opacity: ov.opacity,
          });
        }
      } else if (ov.type === 'note') {
        const c = hexToRgb(ov.color);
        const py = toPdfY(ov.y, ov.height);
        page.drawRectangle({
          x: ov.x,
          y: py,
          width: ov.width,
          height: ov.height,
          color: rgb(c.r, c.g, c.b),
          borderColor: rgb(0.45, 0.35, 0.05),
          borderWidth: 0.75,
          opacity: 0.9,
        });
        if (options.flattenFormsAndAnnotations && ov.text && isWinAnsiSafe(ov.text)) {
          page.drawText(ov.text.slice(0, 60), {
            x: ov.x + ov.width + 4,
            y: py + 6,
            size: 8,
            font: fonts.Helvetica_R,
            color: rgb(0.2, 0.2, 0.25),
          });
        }
      } else if (ov.type === 'redact') {
        const py = toPdfY(ov.y, ov.height);
        page.drawRectangle({
          x: ov.x,
          y: py,
          width: ov.width,
          height: ov.height,
          color: rgb(0, 0, 0),
          opacity: 1,
        });
      } else if (ov.type === 'link') {
        const py = toPdfY(ov.y, ov.height);
        const rect = [ov.x, py, ov.x + ov.width, py + ov.height];
        if (ov.linkType === 'url' && ov.url) {
          const linkAnnot = outPdf.context.obj({
            Type: 'Annot',
            Subtype: 'Link',
            Rect: rect,
            Border: [0, 0, 0],
            A: {
              Type: 'Action',
              S: 'URI',
              URI: PDFString.of(ov.url),
            },
          });
          const ref = outPdf.context.register(linkAnnot);
          const annots = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
          if (annots) {
            annots.push(ref);
          } else {
            page.node.set(PDFName.of('Annots'), outPdf.context.obj([ref]));
          }
        } else if (ov.linkType === 'page') {
          const targetIdx = Math.max(0, Math.min(assembledPages.length - 1, ov.targetPage - 1));
          const targetRef = assembledPages[targetIdx].ref;
          const linkAnnot = outPdf.context.obj({
            Type: 'Annot',
            Subtype: 'Link',
            Rect: rect,
            Border: [0, 0, 0],
            Dest: [targetRef, PDFName.of('Fit')],
          });
          const ref = outPdf.context.register(linkAnnot);
          const annots = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
          if (annots) {
            annots.push(ref);
          } else {
            page.node.set(PDFName.of('Annots'), outPdf.context.obj([ref]));
          }
        }
      } else if (ov.type === 'form-text') {
        const py = toPdfY(ov.y, ov.height);
        if (options.flattenFormsAndAnnotations) {
          page.drawRectangle({
            x: ov.x,
            y: py,
            width: ov.width,
            height: ov.height,
            color: rgb(0.97, 0.98, 1),
            borderColor: rgb(0.7, 0.75, 0.85),
            borderWidth: 0.75,
          });
          const txt = ov.value || '';
          if (txt && isWinAnsiSafe(txt)) {
            page.drawText(txt, {
              x: ov.x + 4,
              y: py + Math.max(4, (ov.height - ov.fontSize) / 2),
              size: ov.fontSize,
              font: fonts.Helvetica_R,
              color: rgb(0.08, 0.1, 0.15),
            });
          }
        } else {
          const safeName = `${ov.fieldName}_${ov.id.slice(-4)}`;
          const tf = form.createTextField(safeName);
          if (ov.value) tf.setText(ov.value);
          if (ov.multiline) tf.enableMultiline();
          tf.addToPage(page, {
            x: ov.x,
            y: py,
            width: ov.width,
            height: ov.height,
            borderWidth: 1,
            borderColor: rgb(0.55, 0.65, 0.8),
            backgroundColor: rgb(0.96, 0.98, 1),
          });
        }
      } else if (ov.type === 'form-checkbox') {
        const py = toPdfY(ov.y, ov.height);
        if (options.flattenFormsAndAnnotations) {
          page.drawRectangle({
            x: ov.x,
            y: py,
            width: ov.width,
            height: ov.height,
            color: rgb(1, 1, 1),
            borderColor: rgb(0.35, 0.42, 0.52),
            borderWidth: 1,
          });
          if (ov.checked) {
            page.drawLine({
              start: { x: ov.x + 3, y: py + ov.height * 0.5 },
              end: { x: ov.x + ov.width * 0.42, y: py + 3 },
              thickness: 2,
              color: rgb(0.1, 0.35, 0.85),
            });
            page.drawLine({
              start: { x: ov.x + ov.width * 0.42, y: py + 3 },
              end: { x: ov.x + ov.width - 3, y: py + ov.height - 3 },
              thickness: 2,
              color: rgb(0.1, 0.35, 0.85),
            });
          }
        } else {
          const safeName = `${ov.fieldName}_${ov.id.slice(-4)}`;
          const cb = form.createCheckBox(safeName);
          if (ov.checked) cb.check();
          cb.addToPage(page, {
            x: ov.x,
            y: py,
            width: ov.width,
            height: ov.height,
            borderWidth: 1,
            borderColor: rgb(0.45, 0.55, 0.7),
          });
        }
      } else if (ov.type === 'form-dropdown') {
        const py = toPdfY(ov.y, ov.height);
        if (options.flattenFormsAndAnnotations) {
          page.drawRectangle({
            x: ov.x,
            y: py,
            width: ov.width,
            height: ov.height,
            color: rgb(0.97, 0.98, 1),
            borderColor: rgb(0.7, 0.75, 0.85),
            borderWidth: 0.75,
          });
          if (ov.value && isWinAnsiSafe(ov.value)) {
            page.drawText(ov.value, {
              x: ov.x + 4,
              y: py + Math.max(4, (ov.height - 10) / 2),
              size: 10,
              font: fonts.Helvetica_R,
              color: rgb(0.08, 0.1, 0.15),
            });
          }
        } else {
          const safeName = `${ov.fieldName}_${ov.id.slice(-4)}`;
          const dd = form.createDropdown(safeName);
          dd.addOptions(ov.options.length > 0 ? ov.options : ['Option 1', 'Option 2']);
          if (ov.value) dd.select(ov.value);
          dd.addToPage(page, {
            x: ov.x,
            y: py,
            width: ov.width,
            height: ov.height,
            borderWidth: 1,
            borderColor: rgb(0.55, 0.65, 0.8),
            backgroundColor: rgb(0.96, 0.98, 1),
          });
        }
      }
    }

    // Watermark
    if (docState.watermark.enabled && docState.watermark.text.trim() && wmPages.has(pIdx + 1)) {
      const wm = docState.watermark;
      const col = hexToRgb(wm.color);
      const wmText = isWinAnsiSafe(wm.text) ? wm.text : 'WATERMARK';
      if (wm.layout === 'center') {
        const tw = fonts.Helvetica_B.widthOfTextAtSize(wmText, wm.fontSize);
        page.drawText(wmText, {
          x: (pageW - tw * Math.cos((wm.rotation * Math.PI) / 180)) / 2,
          y: pageH / 2 - (tw * Math.sin((wm.rotation * Math.PI) / 180)) / 2,
          size: wm.fontSize,
          font: fonts.Helvetica_B,
          color: rgb(col.r, col.g, col.b),
          opacity: wm.opacity,
          rotate: degrees(wm.rotation),
        });
      } else {
        const stepX = 210;
        const stepY = 170;
        const size = Math.min(wm.fontSize, 28);
        for (let gx = 40; gx < pageW; gx += stepX) {
          for (let gy = 60; gy < pageH; gy += stepY) {
            page.drawText(wmText, {
              x: gx,
              y: gy,
              size,
              font: fonts.Helvetica_B,
              color: rgb(col.r, col.g, col.b),
              opacity: wm.opacity,
              rotate: degrees(wm.rotation),
            });
          }
        }
      }
    }

    // Header & Footer + Bates Numbering
    if (docState.headerFooter.enabled || docState.headerFooter.batesEnabled) {
      const hf = docState.headerFooter;
      const col = hexToRgb(hf.color);
      const replaceVars = (str: string) =>
        str
          .replace(/<<Page>>/gi, String(pIdx + 1))
          .replace(/<<Total>>/gi, String(totalPages))
          .replace(/<<Date>>/gi, new Date().toLocaleDateString());

      if (hf.enabled) {
        const margin = 36;
        const topY = pageH - 24;
        const botY = 18;
        const drawAligned = (txt: string, y: number, align: 'left' | 'center' | 'right') => {
          const val = replaceVars(txt);
          if (!val || !isWinAnsiSafe(val)) return;
          const w = fonts.Helvetica_R.widthOfTextAtSize(val, hf.fontSize);
          const x =
            align === 'left'
              ? margin
              : align === 'center'
                ? (pageW - w) / 2
                : pageW - margin - w;
          page.drawText(val, {
            x,
            y,
            size: hf.fontSize,
            font: fonts.Helvetica_R,
            color: rgb(col.r, col.g, col.b),
          });
        };
        drawAligned(hf.headerLeft, topY, 'left');
        drawAligned(hf.headerCenter, topY, 'center');
        drawAligned(hf.headerRight, topY, 'right');
        drawAligned(hf.footerLeft, botY, 'left');
        drawAligned(hf.footerCenter, botY, 'center');
        drawAligned(hf.footerRight, botY, 'right');
      }

      if (hf.batesEnabled) {
        const num = String(hf.batesStart + pIdx).padStart(hf.batesDigits, '0');
        const bates = `${hf.batesPrefix}${num}`;
        const bw = fonts.Courier_B.widthOfTextAtSize(bates, 9);
        page.drawText(bates, {
          x: pageW - 36 - bw,
          y: 30,
          size: 9,
          font: fonts.Courier_B,
          color: rgb(0.15, 0.2, 0.3),
        });
      }
    }

    // Apply page rotation
    if (pInfo.rotation !== 0) {
      const existingRot = page.getRotation().angle;
      page.setRotation(degrees((existingRot + pInfo.rotation) % 360));
    }

    // Apply page crop box
    if (pInfo.crop) {
      const { top, right, bottom, left } = pInfo.crop;
      const cw = Math.max(72, pageW - left - right);
      const ch = Math.max(72, pageH - top - bottom);
      page.setCropBox(left, bottom, cw, ch);
      page.setMediaBox(left, bottom, cw, ch);
    }
  }

  return outPdf.save();
}

export async function mergePdfBytes(
  baseBytes: Uint8Array,
  otherBytes: Uint8Array
): Promise<Uint8Array> {
  const basePdf = await PDFDocument.load(baseBytes, { ignoreEncryption: true });
  const otherPdf = await PDFDocument.load(otherBytes, { ignoreEncryption: true });
  const indices = otherPdf.getPageIndices();
  const copied = await basePdf.copyPages(otherPdf, indices);
  for (const p of copied) basePdf.addPage(p);
  return basePdf.save();
}

export async function extractPagesAsPdfBytes(
  docState: PdfDocumentState,
  pageIndicesZeroBased: number[],
  pdfJsDoc?: pdfjsLib.PDFDocumentProxy | null
): Promise<Uint8Array> {
  const subsetPages = pageIndicesZeroBased
    .filter((i) => i >= 0 && i < docState.pages.length)
    .map((i) => docState.pages[i]);
  const subsetIds = new Set(subsetPages.map((p) => p.id));
  const subsetDoc: PdfDocumentState = {
    ...docState,
    pages: subsetPages,
    overlays: docState.overlays.filter((o) => subsetIds.has(o.pageId)),
  };
  return exportDocumentToPdfBytes(subsetDoc, {
    flattenFormsAndAnnotations: false,
    burnRedactionsSecurely: true,
    pdfJsDoc,
  });
}

interface AndroidBridgeWindow {
  SignetAndroidBridge?: {
    consumePendingPdf?: () => string | null;
    saveFileBase64?: (fileName: string, mimeType: string, base64Data: string) => boolean;
  };
}

export function triggerDownload(bytes: Uint8Array | Blob, fileName: string, mime = 'application/pdf') {
  const androidBridge = (window as unknown as AndroidBridgeWindow).SignetAndroidBridge;
  if (androidBridge?.saveFileBase64) {
    const saveAsync = async () => {
      const u8 =
        bytes instanceof Blob ? new Uint8Array(await bytes.arrayBuffer()) : new Uint8Array(bytes);
      let binary = '';
      const chunk = 0x8000;
      for (let i = 0; i < u8.length; i += chunk) {
        binary += String.fromCharCode(...u8.subarray(i, i + chunk));
      }
      androidBridge.saveFileBase64?.(fileName, mime, btoa(binary));
    };
    void saveAsync();
    return;
  }

  const blob = bytes instanceof Blob ? bytes : new Blob([new Uint8Array(bytes)], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
