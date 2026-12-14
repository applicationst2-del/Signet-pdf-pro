import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import * as pdfjsLib from 'pdfjs-dist';
import JSZip from 'jszip';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowUpRight,
  Bold,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Circle,
  Crop,
  Download,
  Edit3,
  FileCheck,
  FilePlus,
  FileText,
  FolderOpen,
  Hand,
  HelpCircle,
  Highlighter,
  Image as ImageIcon,
  Italic,
  Layers,
  Link2,
  ListFilter,
  Maximize2,
  MessageSquarePlus,
  Minus,
  MonitorDown,
  Moon,
  MousePointer,
  PackageCheck,
  PanelLeftClose,
  PanelLeftOpen,
  PenTool,
  Plus,
  Printer,
  Redo2,
  RotateCw,
  Scissors,
  Search,
  Settings2,
  Shield,
  ShieldAlert,
  Square,
  Stamp,
  Strikethrough,
  Sun,
  Type,
  Underline,
  Undo2,
  X,
} from 'lucide-react';
import type {
  DocumentHistorySnapshot,
  FontFamilyOption,
  HeaderFooterConfig,
  PdfDocumentState,
  PdfOverlay,
  PdfTextItem,
  SavedSignature,
  SearchMatch,
  SidebarTab,
  ToolDefaults,
  ToolId,
  WatermarkConfig,
} from './types/pdf';
import {
  createBlankPdfBytes,
  createSamplePdfBytes,
  exportDocumentToPdfBytes,
  extractPagesAsPdfBytes,
  extractPageTextItems,
  formatBytes,
  imagesToPdfBytes,
  loadPdfDocumentState,
  mergePdfBytes,
  PAGE_PRESETS,
  parsePageRange,
  triggerDownload,
  uid,
} from './utils/pdfEngine';
import { PdfPageCanvas } from './components/PdfPageCanvas';
import { StudioSidebar } from './components/StudioSidebar';
import {
  CreateBlankModal,
  CropPageModal,
  ExportModal,
  HeaderFooterModal,
  LinkEditorModal,
  OrganizePagesModal,
  type OtherExportFormat,
  PropertiesModal,
  ShortcutsModal,
  SignaturePadModal,
  StampPickerModal,
  WatermarkModal,
} from './components/StudioModals';
import { downloadCloudflarePagesZip, PWAInstallButton, triggerSignetInstall } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';

type RibbonGroup = 'edit' | 'annotate' | 'sign' | 'organize';

interface PwaLaunchParams {
  files?: Array<{
    kind: string;
    name: string;
    getFile: () => Promise<File>;
  }>;
}

interface PwaLaunchQueue {
  setConsumer: (consumer: (launchParams: PwaLaunchParams) => void | Promise<void>) => void;
}

const SIGNATURE_STORAGE_KEY = 'foliopress_saved_signatures_v1';

export default function App() {
  const [darkMode, setDarkMode] = useState(false);
  const [documents, setDocuments] = useState<PdfDocumentState[]>([]);
  const [activeDocId, setActiveDocId] = useState<string | null>(null);
  const pdfJsMapRef = useRef<Record<string, PDFDocumentProxy>>({});
  const [pageTextCache, setPageTextCache] = useState<Record<string, Record<string, PdfTextItem[]>>>({});

  const [activeRibbon, setActiveRibbon] = useState<RibbonGroup>('edit');
  const [activeTool, setActiveTool] = useState<ToolId>('select');
  const [toolDefaults, setToolDefaults] = useState<ToolDefaults>({
    fontFamily: 'Helvetica',
    fontSize: 13,
    fontBold: false,
    fontItalic: false,
    textColor: '#0F172A',
    fillColor: '#DBEAFE',
    fillOpacity: 0.25,
    strokeColor: '#DC2626',
    strokeWidth: 2,
    highlightColor: '#FDE047',
    opacity: 1,
    stampPreset: 'APPROVED',
  });

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('thumbnails');
  const [activePageIndex, setActivePageIndex] = useState(0);
  const [selectedOverlayId, setSelectedOverlayId] = useState<string | null>(null);
  const [selectedPageIds, setSelectedPageIds] = useState<Set<string>>(new Set());

  const [zoom, setZoom] = useState(1.05);
  const [viewMode, setViewMode] = useState<'continuous' | 'single'>('continuous');

  // Search bar
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);

  // Saved Signatures
  const [savedSignatures, setSavedSignatures] = useState<SavedSignature[]>(() => {
    try {
      const raw = localStorage.getItem(SIGNATURE_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as SavedSignature[]) : [];
    } catch {
      return [];
    }
  });

  // Modals
  const [modal, setModal] = useState<
    | null
    | 'signature'
    | 'organize'
    | 'watermark'
    | 'header-footer'
    | 'stamp'
    | 'link'
    | 'crop'
    | 'properties'
    | 'create-blank'
    | 'export'
    | 'shortcuts'
  >(null);

  const [pendingInsertPoint, setPendingInsertPoint] = useState<{
    pageId: string;
    x: number;
    y: number;
    width?: number;
    height?: number;
  } | null>(null);

  const [toast, setToast] = useState<{ message: string; tone?: 'info' | 'success' | 'warn' } | null>(null);
  const [isLoadingDoc, setIsLoadingDoc] = useState(true);
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const pageRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const openPdfInputRef = useRef<HTMLInputElement | null>(null);
  const imagesToPdfInputRef = useRef<HTMLInputElement | null>(null);
  const handPanRef = useRef<{ active: boolean; startX: number; startY: number; scrollLeft: number; scrollTop: number } | null>(null);

  const activeDoc = useMemo(
    () => documents.find((d) => d.id === activeDocId) ?? null,
    [documents, activeDocId]
  );
  const activePdfJs = activeDoc ? pdfJsMapRef.current[activeDoc.id] ?? null : null;
  const activePage = activeDoc?.pages[activePageIndex] ?? null;

  const showToast = useCallback((message: string, tone: 'info' | 'success' | 'warn' = 'info') => {
    setToast({ message, tone });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  // Sync dark mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
  }, [darkMode]);

  // Persist saved signatures
  useEffect(() => {
    try {
      localStorage.setItem(SIGNATURE_STORAGE_KEY, JSON.stringify(savedSignatures));
    } catch {
      // ignore storage quota
    }
  }, [savedSignatures]);

  const indexDocumentText = useCallback(
    async (docState: PdfDocumentState, pdfJsDoc: PDFDocumentProxy) => {
      const map: Record<string, PdfTextItem[]> = {};
      for (const p of docState.pages) {
        if (p.sourceIndex > 0) {
          map[p.id] = await extractPageTextItems(pdfJsDoc, p.sourceIndex);
        } else {
          map[p.id] = [];
        }
      }
      setPageTextCache((prev) => ({ ...prev, [docState.id]: map }));
    },
    []
  );

  const launchedFromOsRef = useRef(false);

  // Load rich sample PDF on startup unless launched directly with an OS PDF file
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const bytes = await createSamplePdfBytes();
        const { docState, pdfJsDoc } = await loadPdfDocumentState(
          bytes,
          'Northstar_Services_Agreement_2026.pdf'
        );
        if (!mounted || launchedFromOsRef.current) return;
        pdfJsMapRef.current[docState.id] = pdfJsDoc;
        setDocuments((prev) => (prev.length === 0 ? [docState] : prev));
        setActiveDocId((cur) => cur ?? docState.id);
        setActivePageIndex(0);
        await indexDocumentText(docState, pdfJsDoc);
      } catch (err) {
        console.error(err);
      } finally {
        if (mounted) setIsLoadingDoc(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [indexDocumentText]);

  // Helper to update active document with optional undo history snapshot
  const mutateActiveDoc = useCallback(
    (updater: (doc: PdfDocumentState) => PdfDocumentState, recordHistory = true) => {
      if (!activeDocId) return;
      setDocuments((prev) =>
        prev.map((doc) => {
          if (doc.id !== activeDocId) return doc;
          const snapshot: DocumentHistorySnapshot = {
            pages: doc.pages,
            overlays: doc.overlays,
            watermark: doc.watermark,
            headerFooter: doc.headerFooter,
            backgroundTint: doc.backgroundTint,
            metadata: doc.metadata,
          };
          const next = updater(doc);
          return {
            ...next,
            isDirty: true,
            historyPast: recordHistory ? [...doc.historyPast.slice(-39), snapshot] : doc.historyPast,
            historyFuture: recordHistory ? [] : doc.historyFuture,
          };
        })
      );
    },
    [activeDocId]
  );

  const handleUndo = useCallback(() => {
    if (!activeDoc || activeDoc.historyPast.length === 0) return;
    setDocuments((prev) =>
      prev.map((doc) => {
        if (doc.id !== activeDoc.id || doc.historyPast.length === 0) return doc;
        const last = doc.historyPast[doc.historyPast.length - 1];
        const currentSnapshot: DocumentHistorySnapshot = {
          pages: doc.pages,
          overlays: doc.overlays,
          watermark: doc.watermark,
          headerFooter: doc.headerFooter,
          backgroundTint: doc.backgroundTint,
          metadata: doc.metadata,
        };
        return {
          ...doc,
          ...last,
          historyPast: doc.historyPast.slice(0, -1),
          historyFuture: [currentSnapshot, ...doc.historyFuture],
        };
      })
    );
    setSelectedOverlayId(null);
  }, [activeDoc]);

  const handleRedo = useCallback(() => {
    if (!activeDoc || activeDoc.historyFuture.length === 0) return;
    setDocuments((prev) =>
      prev.map((doc) => {
        if (doc.id !== activeDoc.id || doc.historyFuture.length === 0) return doc;
        const nextSnap = doc.historyFuture[0];
        const currentSnapshot: DocumentHistorySnapshot = {
          pages: doc.pages,
          overlays: doc.overlays,
          watermark: doc.watermark,
          headerFooter: doc.headerFooter,
          backgroundTint: doc.backgroundTint,
          metadata: doc.metadata,
        };
        return {
          ...doc,
          ...nextSnap,
          historyPast: [...doc.historyPast, currentSnapshot],
          historyFuture: doc.historyFuture.slice(1),
        };
      })
    );
    setSelectedOverlayId(null);
  }, [activeDoc]);

  const handleAddOverlay = useCallback(
    (overlay: PdfOverlay) => {
      mutateActiveDoc((doc) => ({
        ...doc,
        overlays: [...doc.overlays, overlay],
      }));
    },
    [mutateActiveDoc]
  );

  const handleUpdateOverlay = useCallback(
    (id: string, patch: Partial<PdfOverlay>, recordHistory = true) => {
      mutateActiveDoc(
        (doc) => ({
          ...doc,
          overlays: doc.overlays.map((o) => (o.id === id ? ({ ...o, ...patch } as PdfOverlay) : o)),
        }),
        recordHistory
      );
    },
    [mutateActiveDoc]
  );

  const handleDeleteOverlay = useCallback(
    (id: string) => {
      mutateActiveDoc((doc) => ({
        ...doc,
        overlays: doc.overlays.filter((o) => o.id !== id),
      }));
      if (selectedOverlayId === id) setSelectedOverlayId(null);
    },
    [mutateActiveDoc, selectedOverlayId]
  );

  // Scroll to page helper
  const jumpToPage = useCallback(
    (index: number) => {
      if (!activeDoc) return;
      const clamped = Math.max(0, Math.min(activeDoc.pages.length - 1, index));
      setActivePageIndex(clamped);
      const targetPage = activeDoc.pages[clamped];
      if (targetPage && viewMode === 'continuous') {
        const el = pageRefs.current[targetPage.id];
        el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    },
    [activeDoc, viewMode]
  );

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setSearchOpen(true);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        if (isInput) return;
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        if (isInput) return;
        e.preventDefault();
        handleRedo();
        return;
      }
      if (isInput || modal) return;

      const k = e.key.toLowerCase();
      if (k === 'v') setActiveTool('select');
      else if (k === 'h') setActiveTool('hand');
      else if (k === 'e') setActiveTool('edit-text');
      else if (k === 't') setActiveTool('text');
      else if (k === 'm') setActiveTool('highlight');
      else if (k === 'p') setActiveTool('ink');
      else if (k === 'n') setActiveTool('note');
      else if (k === '=' || k === '+') setZoom((z) => Math.min(2.6, +(z + 0.15).toFixed(2)));
      else if (k === '-') setZoom((z) => Math.max(0.4, +(z - 0.15).toFixed(2)));
      else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedOverlayId) {
        e.preventDefault();
        handleDeleteOverlay(selectedOverlayId);
      } else if (e.key === 'Escape') {
        setSelectedOverlayId(null);
        setActiveTool('select');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo, modal, selectedOverlayId, handleDeleteOverlay]);

  // Open PDF file(s)
  const openPdfFile = useCallback(
    async (file: File, replaceUntouchedSample = false) => {
      setIsLoadingDoc(true);
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const { docState, pdfJsDoc } = await loadPdfDocumentState(bytes, file.name);
        pdfJsMapRef.current[docState.id] = pdfJsDoc;
        setDocuments((prev) => {
          if (
            replaceUntouchedSample &&
            prev.length === 1 &&
            !prev[0].isDirty &&
            prev[0].fileName === 'Northstar_Services_Agreement_2026.pdf'
          ) {
            return [docState];
          }
          return [...prev, docState];
        });
        setActiveDocId(docState.id);
        setActivePageIndex(0);
        setSelectedOverlayId(null);
        await indexDocumentText(docState, pdfJsDoc);
        showToast(`Opened ${file.name}`, 'success');
      } catch {
        showToast(`Unable to open ${file.name}. Ensure it is a valid PDF file.`, 'warn');
      } finally {
        setIsLoadingDoc(false);
      }
    },
    [indexDocumentText, showToast]
  );

  // Register PWA File Handling & Android APK Intent consumer so PDFs opened from OS open directly here
  useEffect(() => {
    const launchQueue = (window as unknown as { launchQueue?: PwaLaunchQueue }).launchQueue;
    if (launchQueue?.setConsumer) {
      launchQueue.setConsumer(async (launchParams) => {
        if (!launchParams.files || launchParams.files.length === 0) return;
        launchedFromOsRef.current = true;
        for (let i = 0; i < launchParams.files.length; i++) {
          try {
            const file = await launchParams.files[i].getFile();
            if (file) {
              await openPdfFile(file, i === 0);
            }
          } catch {
            // ignore unreadable handle
          }
        }
      });
    }

    const consumeAndroidPdf = async () => {
      const bridge = (
        window as unknown as {
          SignetAndroidBridge?: { consumePendingPdf?: () => string | null };
        }
      ).SignetAndroidBridge;
      if (!bridge?.consumePendingPdf) return;
      try {
        const raw = bridge.consumePendingPdf();
        if (!raw) return;
        const parsed = JSON.parse(raw) as { fileName?: string; base64?: string };
        if (!parsed.base64) return;
        launchedFromOsRef.current = true;
        const binary = atob(parsed.base64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
          bytes[i] = binary.charCodeAt(i);
        }
        const file = new File([bytes], parsed.fileName || 'document.pdf', {
          type: 'application/pdf',
        });
        await openPdfFile(file, true);
      } catch {
        // ignore invalid payload
      }
    };

    void consumeAndroidPdf();
    const onAndroidPdf = () => {
      void consumeAndroidPdf();
    };
    window.addEventListener('signet-android-pdf', onAndroidPdf);
    return () => window.removeEventListener('signet-android-pdf', onAndroidPdf);
  }, [openPdfFile]);

  const handleOpenImagesAsPdf = async (files: FileList) => {
    const arr = Array.from(files).filter((f) => f.type.startsWith('image/'));
    if (arr.length === 0) return;
    setIsLoadingDoc(true);
    try {
      const bytes = await imagesToPdfBytes(arr);
      const { docState, pdfJsDoc } = await loadPdfDocumentState(bytes, 'Image_Compilation.pdf');
      pdfJsMapRef.current[docState.id] = pdfJsDoc;
      setDocuments((prev) => [...prev, docState]);
      setActiveDocId(docState.id);
      setActivePageIndex(0);
      await indexDocumentText(docState, pdfJsDoc);
      showToast(`Created PDF from ${arr.length} image(s)`, 'success');
    } catch {
      showToast('Failed to convert images to PDF', 'warn');
    } finally {
      setIsLoadingDoc(false);
    }
  };

  const handleCreateBlankPdf = async (opts: {
    preset: keyof typeof PAGE_PRESETS;
    orientation: 'portrait' | 'landscape';
    pageCount: number;
    title: string;
  }) => {
    const bytes = await createBlankPdfBytes(opts);
    const { docState, pdfJsDoc } = await loadPdfDocumentState(bytes, `${opts.title || 'Untitled'}.pdf`);
    pdfJsMapRef.current[docState.id] = pdfJsDoc;
    setDocuments((prev) => [...prev, docState]);
    setActiveDocId(docState.id);
    setActivePageIndex(0);
    setModal(null);
    await indexDocumentText(docState, pdfJsDoc);
    showToast('Created new blank PDF', 'success');
  };

  // Search matches computation
  const searchMatches: SearchMatch[] = useMemo(() => {
    if (!activeDoc || !searchQuery.trim()) return [];
    const q = searchQuery.trim().toLowerCase();
    const textMap = pageTextCache[activeDoc.id] || {};
    const matches: SearchMatch[] = [];
    activeDoc.pages.forEach((p, idx) => {
      const items = textMap[p.id] || [];
      items.forEach((it) => {
        if (it.text.toLowerCase().includes(q)) {
          matches.push({
            id: `${p.id}_${it.id}`,
            pageIndex: idx,
            pageId: p.id,
            item: it,
            snippet: it.text,
          });
        }
      });
    });
    return matches;
  }, [activeDoc, searchQuery, pageTextCache]);

  useEffect(() => {
    setActiveMatchIdx(0);
  }, [searchQuery, activeDocId]);

  const activeMatch = searchMatches[activeMatchIdx] ?? null;

  const navigateMatch = (delta: number) => {
    if (searchMatches.length === 0) return;
    const nextIdx = (activeMatchIdx + delta + searchMatches.length) % searchMatches.length;
    setActiveMatchIdx(nextIdx);
    const m = searchMatches[nextIdx];
    if (m) jumpToPage(m.pageIndex);
  };

  const highlightAllMatches = () => {
    if (searchMatches.length === 0) return;
    mutateActiveDoc((doc) => ({
      ...doc,
      overlays: [
        ...doc.overlays,
        ...searchMatches.map((m) => ({
          id: uid('hl'),
          pageId: m.pageId,
          type: 'highlight' as const,
          x: m.item.x,
          y: m.item.y,
          width: m.item.width,
          height: m.item.height,
          opacity: 0.36,
          author: 'Search Highlight',
          createdAt: new Date().toISOString(),
          color: toolDefaults.highlightColor,
        })),
      ],
    }));
    showToast(`Highlighted ${searchMatches.length} match(es)`, 'success');
  };

  const redactAllMatches = () => {
    if (searchMatches.length === 0) return;
    mutateActiveDoc((doc) => ({
      ...doc,
      overlays: [
        ...doc.overlays,
        ...searchMatches.map((m) => ({
          id: uid('red'),
          pageId: m.pageId,
          type: 'redact' as const,
          x: m.item.x - 1,
          y: m.item.y - 1,
          width: m.item.width + 2,
          height: m.item.height + 2,
          opacity: 1,
          author: 'Search Redact',
          createdAt: new Date().toISOString(),
          applied: false,
        })),
      ],
    }));
    showToast(`Marked ${searchMatches.length} match(es) for redaction`, 'warn');
  };

  // Page organization actions
  const reorderPages = (fromIdx: number, toIdx: number) => {
    mutateActiveDoc((doc) => {
      const next = [...doc.pages];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return { ...doc, pages: next };
    });
    setActivePageIndex(toIdx);
  };

  const rotatePage = (idx: number, delta = 90) => {
    mutateActiveDoc((doc) => ({
      ...doc,
      pages: doc.pages.map((p, i) =>
        i === idx ? { ...p, rotation: (p.rotation + delta + 360) % 360 } : p
      ),
    }));
  };

  const duplicatePage = (idx: number) => {
    mutateActiveDoc((doc) => {
      const target = doc.pages[idx];
      if (!target) return doc;
      const newPageId = uid('page');
      const copyPage = { ...target, id: newPageId };
      const clonedOverlays = doc.overlays
        .filter((o) => o.pageId === target.id)
        .map((o) => ({ ...o, id: uid('ov'), pageId: newPageId }));
      const nextPages = [...doc.pages];
      nextPages.splice(idx + 1, 0, copyPage);
      return { ...doc, pages: nextPages, overlays: [...doc.overlays, ...clonedOverlays] };
    });
    showToast('Page duplicated', 'success');
  };

  const deletePage = (idx: number) => {
    if (!activeDoc || activeDoc.pages.length <= 1) {
      showToast('A document must contain at least one page.', 'warn');
      return;
    }
    const pageId = activeDoc.pages[idx]?.id;
    mutateActiveDoc((doc) => ({
      ...doc,
      pages: doc.pages.filter((_, i) => i !== idx),
      overlays: doc.overlays.filter((o) => o.pageId !== pageId),
    }));
    setActivePageIndex((cur) => Math.max(0, Math.min(cur, activeDoc.pages.length - 2)));
  };

  const insertBlankPage = (afterIdx: number) => {
    const refPage = activeDoc?.pages[afterIdx] || activeDoc?.pages[0];
    const w = refPage?.width || 612;
    const h = refPage?.height || 792;
    mutateActiveDoc((doc) => {
      const newPage = {
        id: uid('page'),
        sourceIndex: -1,
        width: w,
        height: h,
        rotation: 0,
        blankSize: { width: w, height: h },
      };
      const next = [...doc.pages];
      next.splice(afterIdx + 1, 0, newPage);
      return { ...doc, pages: next };
    });
    showToast('Inserted blank page', 'success');
  };

  const handleMergePdfFile = async (file: File) => {
    if (!activeDoc) return;
    try {
      const otherBytes = new Uint8Array(await file.arrayBuffer());
      // Export current state first so existing page order/edits stay intact, then merge
      const baseBytes = await exportDocumentToPdfBytes(activeDoc, {
        flattenFormsAndAnnotations: false,
        burnRedactionsSecurely: false,
        pdfJsDoc: activePdfJs,
      });
      const mergedBytes = await mergePdfBytes(baseBytes, otherBytes);
      const { docState, pdfJsDoc } = await loadPdfDocumentState(mergedBytes, activeDoc.fileName);
      pdfJsMapRef.current[docState.id] = pdfJsDoc;
      setDocuments((prev) => prev.map((d) => (d.id === activeDoc.id ? { ...docState, id: activeDoc.id, isDirty: true } : d)));
      await indexDocumentText({ ...docState, id: activeDoc.id }, pdfJsDoc);
      showToast(`Merged pages from ${file.name}`, 'success');
    } catch {
      showToast('Failed to merge PDF file', 'warn');
    }
  };

  const handleExtractRange = async (rangeStr: string) => {
    if (!activeDoc) return;
    const set = parsePageRange(rangeStr, activeDoc.pages.length);
    if (set.size === 0) {
      showToast('Enter a valid page range (e.g. 1-2, 4)', 'warn');
      return;
    }
    const indices = Array.from(set)
      .sort((a, b) => a - b)
      .map((n) => n - 1);
    const bytes = await extractPagesAsPdfBytes(activeDoc, indices, activePdfJs);
    const baseName = activeDoc.fileName.replace(/\.pdf$/i, '');
    triggerDownload(bytes, `${baseName}_extracted.pdf`);
    showToast(`Extracted ${indices.length} page(s)`, 'success');
  };

  const handleExtractSelectedThumbnails = async () => {
    if (!activeDoc || selectedPageIds.size === 0) return;
    const indices = activeDoc.pages
      .map((p, i) => (selectedPageIds.has(p.id) ? i : -1))
      .filter((i) => i >= 0);
    const bytes = await extractPagesAsPdfBytes(activeDoc, indices, activePdfJs);
    const baseName = activeDoc.fileName.replace(/\.pdf$/i, '');
    triggerDownload(bytes, `${baseName}_selection.pdf`);
    showToast(`Extracted ${indices.length} selected page(s)`, 'success');
  };

  // Apply all pending redactions visually & mark applied
  const handleApplyRedactions = () => {
    if (!activeDoc) return;
    const pendingCount = activeDoc.overlays.filter((o) => o.type === 'redact' && !o.applied).length;
    if (pendingCount === 0) {
      showToast('No pending redactions to apply. Draw a Redact box first.', 'info');
      return;
    }
    mutateActiveDoc((doc) => ({
      ...doc,
      overlays: doc.overlays.map((o) => (o.type === 'redact' ? { ...o, applied: true } : o)),
    }));
    showToast(`Applied ${pendingCount} redaction(s). Export PDF to permanently scrub text.`, 'success');
  };

  // Export PDF / Images / Print
  const handleExportPdf = async (opts: { flatten: boolean; burnRedactions: boolean }) => {
    if (!activeDoc) return;
    try {
      const bytes = await exportDocumentToPdfBytes(activeDoc, {
        flattenFormsAndAnnotations: opts.flatten,
        burnRedactionsSecurely: opts.burnRedactions,
        pdfJsDoc: activePdfJs,
      });
      const outName = activeDoc.fileName.replace(/\.pdf$/i, '') + '_edited.pdf';
      triggerDownload(bytes, outName);
      setModal(null);
      showToast(`Downloaded ${outName}`, 'success');
    } catch (err) {
      console.error(err);
      showToast('Error generating exported PDF', 'warn');
    }
  };

  const handleExportImages = async (format: 'png' | 'jpeg', scope: 'all' | 'current') => {
    if (!activeDoc || !activePdfJs) return;
    try {
      const exportedPdf = await exportDocumentToPdfBytes(activeDoc, {
        flattenFormsAndAnnotations: true,
        burnRedactionsSecurely: true,
        pdfJsDoc: activePdfJs,
      });
      const renderedDoc = await pdfjsLib.getDocument({ data: exportedPdf }).promise;
      const baseName = activeDoc.fileName.replace(/\.pdf$/i, '');
      const ext = format === 'png' ? 'png' : 'jpg';

      const renderPageBlob = async (pageNum: number) => {
        const page = await renderedDoc.getPage(pageNum);
        const vp = page.getViewport({ scale: 2 });
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(vp.width);
        canvas.height = Math.round(vp.height);
        const ctx = canvas.getContext('2d')!;
        if (format === 'jpeg') {
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
        }
        await page.render({ canvasContext: ctx, viewport: vp, canvas }).promise;
        return new Promise<Blob>((r) =>
          canvas.toBlob((b) => r(b!), format === 'png' ? 'image/png' : 'image/jpeg', 0.92)
        );
      };

      if (scope === 'current') {
        const pageNum = Math.min(renderedDoc.numPages, activePageIndex + 1);
        const blob = await renderPageBlob(pageNum);
        triggerDownload(
          blob,
          `${baseName}_page_${String(pageNum).padStart(2, '0')}.${ext}`,
          format === 'png' ? 'image/png' : 'image/jpeg'
        );
        setModal(null);
        showToast(`Exported Page ${pageNum} as ${format.toUpperCase()}`, 'success');
        return;
      }

      const zip = new JSZip();
      for (let i = 1; i <= renderedDoc.numPages; i++) {
        const blob = await renderPageBlob(i);
        zip.file(`${baseName}_page_${String(i).padStart(2, '0')}.${ext}`, blob);
      }
      const zipBlob = await zip.generateAsync({ type: 'blob' });
      triggerDownload(zipBlob, `${baseName}_pages_${format}.zip`, 'application/zip');
      setModal(null);
      showToast(`Exported ${renderedDoc.numPages} ${format.toUpperCase()} images`, 'success');
    } catch {
      showToast('Failed to export page images', 'warn');
    }
  };

  const handleExportOtherFormat = async (format: OtherExportFormat) => {
    if (!activeDoc) return;
    const baseName = activeDoc.fileName.replace(/\.pdf$/i, '');
    const textMap = pageTextCache[activeDoc.id] || {};
    const escHtml = (s: string) =>
      s
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

    const getPageSummary = (pageId: string) => {
      const nativeLines = (textMap[pageId] || []).map((t) => t.text);
      const pageOverlays = activeDoc.overlays.filter((o) => o.pageId === pageId);
      const addedTexts = pageOverlays
        .filter((o) => o.type === 'text' || o.type === 'edit-text' || o.type === 'callout')
        .map((o) => ('text' in o ? o.text : ''));
      const notes = pageOverlays
        .filter((o) => o.type === 'note')
        .map((o) => ('text' in o && o.text ? `[Note: ${o.text}]` : ''));
      const forms = pageOverlays
        .filter((o) => o.type === 'form-text' || o.type === 'form-checkbox' || o.type === 'form-dropdown')
        .map((o) => {
          if (o.type === 'form-text') return `${o.fieldName}: ${o.value || '(empty)'}`;
          if (o.type === 'form-checkbox') return `${o.fieldName}: ${o.checked ? 'Checked' : 'Unchecked'}`;
          if (o.type === 'form-dropdown') return `${o.fieldName}: ${o.value}`;
          return '';
        });
      return { nativeLines, addedTexts, notes, forms };
    };

    try {
      if (format === 'txt') {
        const blocks = activeDoc.pages.map((p, idx) => {
          const s = getPageSummary(p.id);
          const sections = [
            `=== Page ${idx + 1} ===`,
            s.nativeLines.join(' '),
            ...s.addedTexts,
            ...s.notes,
            ...s.forms,
          ].filter(Boolean);
          return sections.join('\n');
        });
        const blob = new Blob([blocks.join('\n\n')], { type: 'text/plain;charset=utf-8' });
        triggerDownload(blob, `${baseName}.txt`, 'text/plain');
        setModal(null);
        showToast(`Exported ${baseName}.txt`, 'success');
        return;
      }

      if (format === 'md') {
        const mdParts: string[] = [
          `# ${activeDoc.metadata.title || baseName}`,
          '',
          activeDoc.metadata.author ? `**Author:** ${activeDoc.metadata.author}` : '',
          activeDoc.metadata.subject ? `**Subject:** ${activeDoc.metadata.subject}` : '',
          '',
        ].filter((v, i, arr) => !(v === '' && arr[i - 1] === ''));

        activeDoc.pages.forEach((p, idx) => {
          const s = getPageSummary(p.id);
          mdParts.push(`## Page ${idx + 1}`, '');
          if (s.nativeLines.length > 0) mdParts.push(s.nativeLines.join(' '), '');
          if (s.addedTexts.length > 0) {
            mdParts.push('### Edited & Added Text', ...s.addedTexts.map((t) => `- ${t}`), '');
          }
          if (s.notes.length > 0) {
            mdParts.push('### Review Notes', ...s.notes.map((n) => `> ${n}`), '');
          }
          if (s.forms.length > 0) {
            mdParts.push('### Form Fields', ...s.forms.map((f) => `- ${f}`), '');
          }
        });
        const blob = new Blob([mdParts.join('\n')], { type: 'text/markdown;charset=utf-8' });
        triggerDownload(blob, `${baseName}.md`, 'text/markdown');
        setModal(null);
        showToast(`Exported ${baseName}.md`, 'success');
        return;
      }

      if (format === 'json') {
        const payload = {
          fileName: activeDoc.fileName,
          metadata: activeDoc.metadata,
          exportedAt: new Date().toISOString(),
          pageCount: activeDoc.pages.length,
          pages: activeDoc.pages.map((p, idx) => ({
            pageNumber: idx + 1,
            widthPt: p.width,
            heightPt: p.height,
            rotation: p.rotation,
            extractedText: (textMap[p.id] || []).map((t) => t.text).join(' '),
            overlays: activeDoc.overlays.filter((o) => o.pageId === p.id),
          })),
        };
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
        triggerDownload(blob, `${baseName}.json`, 'application/json');
        setModal(null);
        showToast(`Exported ${baseName}.json`, 'success');
        return;
      }

      if (format === 'csv') {
        const csvCell = (val: string) => `"${String(val).replace(/"/g, '""')}"`;
        const rows: string[] = [
          ['Page', 'Type', 'Author', 'Identifier', 'Content / Value'].map(csvCell).join(','),
        ];
        const pageIndexById = new Map(activeDoc.pages.map((p, i) => [p.id, i + 1]));
        activeDoc.overlays.forEach((ov) => {
          const pNum = String(pageIndexById.get(ov.pageId) ?? 1);
          let ident = ov.id;
          let content = '';
          if (ov.type === 'text' || ov.type === 'edit-text' || ov.type === 'callout' || ov.type === 'note') {
            content = ov.text;
          } else if (ov.type === 'form-text') {
            ident = ov.fieldName;
            content = ov.value;
          } else if (ov.type === 'form-checkbox') {
            ident = ov.fieldName;
            content = ov.checked ? 'Checked' : 'Unchecked';
          } else if (ov.type === 'form-dropdown') {
            ident = ov.fieldName;
            content = ov.value;
          } else if (ov.type === 'stamp') {
            content = `${ov.label} ${ov.sublabel}`.trim();
          } else if (ov.type === 'link') {
            content = ov.linkType === 'url' ? ov.url : `Page ${ov.targetPage}`;
          }
          rows.push([pNum, ov.type, ov.author, ident, content].map(csvCell).join(','));
        });
        const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8' });
        triggerDownload(blob, `${baseName}_annotations_forms.csv`, 'text/csv');
        setModal(null);
        showToast(`Exported ${baseName}_annotations_forms.csv`, 'success');
        return;
      }

      if (format === 'doc') {
        const sections = activeDoc.pages
          .map((p, idx) => {
            const s = getPageSummary(p.id);
            const paras = [
              s.nativeLines.length > 0 ? `<p>${escHtml(s.nativeLines.join(' '))}</p>` : '',
              ...s.addedTexts.map((t) => `<p><strong>[Edited/Added]:</strong> ${escHtml(t)}</p>`),
              ...s.notes.map((n) => `<p><em>${escHtml(n)}</em></p>`),
              ...s.forms.map((f) => `<p><code>${escHtml(f)}</code></p>`),
            ]
              .filter(Boolean)
              .join('\n');
            return `<h2>Page ${idx + 1}</h2>\n${paras || '<p>(Blank Page)</p>'}`;
          })
          .join('\n<hr />\n');

        const docHtml = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head><meta charset="utf-8" /><title>${escHtml(activeDoc.metadata.title || baseName)}</title>
<style>body{font-family:Calibri,Arial,sans-serif;line-height:1.5;color:#111827;margin:36px;}h1{font-size:20pt;margin-bottom:4px;}h2{font-size:13pt;color:#1e293b;margin-top:20px;}p{font-size:11pt;margin:6px 0;}</style>
</head><body>
<h1>${escHtml(activeDoc.metadata.title || baseName)}</h1>
${activeDoc.metadata.author ? `<p><strong>Author:</strong> ${escHtml(activeDoc.metadata.author)}</p>` : ''}
${sections}
</body></html>`;
        const blob = new Blob(['\ufeff', docHtml], { type: 'application/msword' });
        triggerDownload(blob, `${baseName}.doc`, 'application/msword');
        setModal(null);
        showToast(`Exported ${baseName}.doc (Word compatible)`, 'success');
        return;
      }

      if (format === 'html') {
        const exportedPdf = await exportDocumentToPdfBytes(activeDoc, {
          flattenFormsAndAnnotations: true,
          burnRedactionsSecurely: true,
          pdfJsDoc: activePdfJs,
        });
        const renderedDoc = await pdfjsLib.getDocument({ data: exportedPdf }).promise;
        const pageBlocks: string[] = [];

        for (let i = 1; i <= renderedDoc.numPages; i++) {
          const page = await renderedDoc.getPage(i);
          const vp = page.getViewport({ scale: 1.5 });
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(vp.width);
          canvas.height = Math.round(vp.height);
          const ctx = canvas.getContext('2d')!;
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          await page.render({ canvasContext: ctx, viewport: vp, canvas }).promise;
          const imgData = canvas.toDataURL('image/jpeg', 0.9);
          const pInfo = activeDoc.pages[i - 1];
          const s = pInfo ? getPageSummary(pInfo.id) : { nativeLines: [], addedTexts: [], notes: [], forms: [] };
          pageBlocks.push(
            `<section class="page-card">
              <div class="page-label">Page ${i} of ${renderedDoc.numPages}</div>
              <img src="${imgData}" alt="Page ${i}" />
              <div class="transcript">${escHtml(
                [...s.nativeLines, ...s.addedTexts, ...s.notes, ...s.forms].join(' ')
              )}</div>
            </section>`
          );
        }

        const htmlOut = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${escHtml(activeDoc.metadata.title || baseName)}</title>
<style>
  body{margin:0;padding:32px 16px;background:#f1f5f9;font-family:system-ui,-apple-system,sans-serif;color:#0f172a;}
  .wrap{max-width:860px;margin:0 auto;}
  header{margin-bottom:24px;}
  h1{font-size:22px;margin:0 0 4px;}
  .meta{font-size:13px;color:#475569;}
  .page-card{background:#fff;border:1px solid #cbd5e1;border-radius:8px;padding:16px;margin-bottom:24px;box-shadow:0 4px 16px rgba(15,23,42,0.06);}
  .page-label{font-size:12px;color:#64748b;margin-bottom:8px;font-family:monospace;}
  .page-card img{width:100%;height:auto;display:block;border:1px solid #e2e8f0;}
  .transcript{margin-top:12px;padding-top:12px;border-top:1px solid #e2e8f0;font-size:12px;line-height:1.5;color:#334155;}
</style>
</head>
<body>
<div class="wrap">
  <header>
    <h1>${escHtml(activeDoc.metadata.title || baseName)}</h1>
    <div class="meta">${escHtml(activeDoc.metadata.author || 'Signet PDF Pro Export')} · ${renderedDoc.numPages} pages</div>
  </header>
  ${pageBlocks.join('\n')}
</div>
</body>
</html>`;
        const blob = new Blob([htmlOut], { type: 'text/html;charset=utf-8' });
        triggerDownload(blob, `${baseName}.html`, 'text/html');
        setModal(null);
        showToast(`Exported ${baseName}.html`, 'success');
      }
    } catch (err) {
      console.error(err);
      showToast(`Failed to export ${format.toUpperCase()} file`, 'warn');
    }
  };

  const handlePrintPdf = async () => {
    if (!activeDoc) return;
    try {
      const bytes = await exportDocumentToPdfBytes(activeDoc, {
        flattenFormsAndAnnotations: true,
        burnRedactionsSecurely: true,
        pdfJsDoc: activePdfJs,
      });
      const blob = new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      iframe.src = url;
      iframe.onload = () => {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
        setTimeout(() => {
          document.body.removeChild(iframe);
          URL.revokeObjectURL(url);
        }, 60000);
      };
      document.body.appendChild(iframe);
    } catch {
      showToast('Print preparation failed', 'warn');
    }
  };

  const handleExtractAllText = () => {
    if (!activeDoc) return;
    const textMap = pageTextCache[activeDoc.id] || {};
    const blocks = activeDoc.pages.map((p, idx) => {
      const items = textMap[p.id] || [];
      return `=== Page ${idx + 1} ===\n${items.map((i) => i.text).join(' ')}`;
    });
    const blob = new Blob([blocks.join('\n\n')], { type: 'text/plain;charset=utf-8' });
    triggerDownload(blob, `${activeDoc.fileName.replace(/\.pdf$/i, '')}_text.txt`, 'text/plain');
    showToast('Extracted document text (.txt)', 'success');
  };

  const handleFitWidth = () => {
    const vpWidth = viewportRef.current?.clientWidth ?? 900;
    const pageW = activePage?.width ?? 612;
    const nextZoom = Math.max(0.5, Math.min(2.2, (vpWidth - 96) / pageW));
    setZoom(Number(nextZoom.toFixed(2)));
  };

  const selectedOverlay = useMemo(
    () => activeDoc?.overlays.find((o) => o.id === selectedOverlayId) ?? null,
    [activeDoc, selectedOverlayId]
  );

  // Image insert handler
  const handleImageFilePicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !pendingInsertPoint) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const img = new Image();
      img.onload = () => {
        const aspect = img.width / Math.max(1, img.height);
        const w = Math.min(240, Math.max(90, img.width * 0.4));
        const h = w / aspect;
        const id = uid('img');
        handleAddOverlay({
          id,
          pageId: pendingInsertPoint.pageId,
          type: 'image',
          x: pendingInsertPoint.x,
          y: pendingInsertPoint.y,
          width: w,
          height: h,
          opacity: toolDefaults.opacity,
          author: 'Editor',
          createdAt: new Date().toISOString(),
          dataUrl,
          label: file.name,
        });
        setSelectedOverlayId(id);
        setActiveTool('select');
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const closeDocTab = (id: string) => {
    setDocuments((prev) => {
      const next = prev.filter((d) => d.id !== id);
      if (activeDocId === id) {
        setActiveDocId(next[0]?.id ?? null);
        setActivePageIndex(0);
      }
      return next;
    });
  };

  const ribbonTools: Record<
    RibbonGroup,
    Array<{
      id: ToolId | string;
      label: string;
      icon: React.ReactNode;
      action?: () => void;
      badge?: boolean;
    }>
  > = {
    edit: [
      { id: 'select', label: 'Select', icon: <MousePointer className="w-4 h-4" /> },
      { id: 'hand', label: 'Pan', icon: <Hand className="w-4 h-4" /> },
      { id: 'edit-text', label: 'Edit PDF Text', icon: <Edit3 className="w-4 h-4" /> },
      { id: 'text', label: 'Add Text', icon: <Type className="w-4 h-4" /> },
      {
        id: 'image',
        label: 'Add Image',
        icon: <ImageIcon className="w-4 h-4" />,
      },
      { id: 'link', label: 'Hyperlink', icon: <Link2 className="w-4 h-4" /> },
      {
        id: 'crop-modal',
        label: 'Crop Page',
        icon: <Crop className="w-4 h-4" />,
        action: () => setModal('crop'),
      },
    ],
    annotate: [
      { id: 'select', label: 'Select', icon: <MousePointer className="w-4 h-4" /> },
      { id: 'highlight', label: 'Highlight', icon: <Highlighter className="w-4 h-4" /> },
      { id: 'underline', label: 'Underline', icon: <Underline className="w-4 h-4" /> },
      { id: 'strikeout', label: 'Strikeout', icon: <Strikethrough className="w-4 h-4" /> },
      { id: 'note', label: 'Sticky Note', icon: <MessageSquarePlus className="w-4 h-4" /> },
      { id: 'ink', label: 'Draw Ink', icon: <PenTool className="w-4 h-4" /> },
      { id: 'rect', label: 'Rectangle', icon: <Square className="w-4 h-4" /> },
      { id: 'ellipse', label: 'Circle', icon: <Circle className="w-4 h-4" /> },
      { id: 'line', label: 'Line', icon: <Minus className="w-4 h-4" /> },
      { id: 'arrow', label: 'Arrow', icon: <ArrowUpRight className="w-4 h-4" /> },
      { id: 'callout', label: 'Callout', icon: <FileText className="w-4 h-4" /> },
    ],
    sign: [
      {
        id: 'signature',
        label: 'Sign Document',
        icon: <PenTool className="w-4 h-4" />,
        action: () => {
          if (activePage) {
            setPendingInsertPoint({ pageId: activePage.id, x: 120, y: 240 });
            setModal('signature');
          }
        },
      },
      {
        id: 'date-stamp',
        label: 'Insert Date',
        icon: <FileCheck className="w-4 h-4" />,
        action: () => {
          if (!activePage) return;
          const id = uid('date');
          handleAddOverlay({
            id,
            pageId: activePage.id,
            type: 'text',
            x: 160,
            y: 260,
            width: 140,
            height: 24,
            opacity: 1,
            author: 'Signer',
            createdAt: new Date().toISOString(),
            text: new Date().toLocaleDateString(),
            fontFamily: 'Helvetica',
            fontSize: 12,
            bold: false,
            italic: false,
            color: '#0F172A',
            backgroundColor: 'transparent',
            align: 'left',
          });
          setSelectedOverlayId(id);
          setActiveTool('select');
        },
      },
      {
        id: 'stamp',
        label: 'Stamp',
        icon: <Stamp className="w-4 h-4" />,
        action: () => {
          if (activePage) {
            setPendingInsertPoint({ pageId: activePage.id, x: 210, y: 180 });
            setModal('stamp');
          }
        },
      },
      { id: 'form-text', label: 'Text Field', icon: <Type className="w-4 h-4" /> },
      { id: 'form-checkbox', label: 'Checkbox', icon: <CheckSquare className="w-4 h-4" /> },
      { id: 'form-dropdown', label: 'Dropdown', icon: <ListFilter className="w-4 h-4" /> },
    ],
    organize: [
      {
        id: 'org-pages',
        label: 'Organize Pages',
        icon: <Layers className="w-4 h-4" />,
        action: () => setModal('organize'),
      },
      {
        id: 'watermark-modal',
        label: 'Watermark',
        icon: <Shield className="w-4 h-4" />,
        action: () => setModal('watermark'),
      },
      {
        id: 'hf-modal',
        label: 'Header / Footer / Bates',
        icon: <FileText className="w-4 h-4" />,
        action: () => setModal('header-footer'),
      },
      { id: 'redact', label: 'Mark Redaction', icon: <ShieldAlert className="w-4 h-4" /> },
      {
        id: 'apply-redact',
        label: 'Apply Redactions',
        icon: <Scissors className="w-4 h-4" />,
        action: handleApplyRedactions,
      },
      {
        id: 'props-modal',
        label: 'Properties & Tint',
        icon: <Settings2 className="w-4 h-4" />,
        action: () => setModal('properties'),
      },
      {
        id: 'install-app',
        label: 'Install App',
        icon: <MonitorDown className="w-4 h-4" />,
        action: () => triggerSignetInstall(),
      },
      {
        id: 'cf-zip',
        label: 'Cloudflare ZIP',
        icon: <PackageCheck className="w-4 h-4" />,
        action: () => {
          void downloadCloudflarePagesZip().then((ok) => {
            showToast(
              ok
                ? 'Downloaded signet-pdf-pro-cloudflare-pages.zip'
                : 'Could not prepare Cloudflare Pages ZIP',
              ok ? 'success' : 'warn'
            );
          });
        },
      },
    ],
  };

  // Drag-and-drop file import onto viewport
  const handleFileDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingFile(false);
    const files = Array.from(e.dataTransfer.files);
    const pdfs = files.filter((f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'));
    const imgs = files.filter((f) => f.type.startsWith('image/'));
    if (pdfs.length > 0) {
      pdfs.forEach((f) => openPdfFile(f));
    } else if (imgs.length > 0) {
      const dt = new DataTransfer();
      imgs.forEach((im) => dt.items.add(im));
      handleOpenImagesAsPdf(dt.files);
    }
  };

  return (
    <div className="h-screen w-screen flex flex-col bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-hidden">
      {/* Hidden File Inputs */}
      <input
        ref={openPdfInputRef}
        type="file"
        accept=".pdf,application/pdf"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) openPdfFile(f);
          e.target.value = '';
        }}
      />
      <input
        ref={imagesToPdfInputRef}
        type="file"
        accept="image/png,image/jpeg"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files) handleOpenImagesAsPdf(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={imageInputRef}
        type="file"
        accept="image/png,image/jpeg,image/svg+xml"
        className="hidden"
        onChange={handleImageFilePicked}
      />

      {/* TOP HEADER BAR — Clean 3-Zone Studio Contract */}
      <header className="h-12 w-full shrink-0 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-2.5 sm:px-3 lg:px-4 flex items-center justify-between gap-2 sm:gap-3 lg:gap-5">
        {/* Zone 1: Brand Wordmark */}
        <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 shrink">
          <div className="w-7 h-7 rounded-md bg-red-600 flex items-center justify-center text-white font-bold text-sm tracking-tight shadow-xs shrink-0">
            S
          </div>
          <span className="font-semibold tracking-tight text-xs sm:text-sm text-slate-900 dark:text-white truncate">
            Signet PDF Pro
          </span>
        </div>

        {/* Zone 2: Open Document Tabs */}
        <div className="flex-1 hidden sm:flex items-center gap-1 overflow-x-auto no-scrollbar min-w-0">
          {documents.map((doc) => {
            const isActive = doc.id === activeDocId;
            return (
              <div
                key={doc.id}
                onClick={() => {
                  setActiveDocId(doc.id);
                  setActivePageIndex(0);
                  setSelectedOverlayId(null);
                }}
                className={`group flex items-center gap-2 px-3 py-1.5 rounded-md text-xs cursor-pointer transition-colors max-w-[190px] lg:max-w-[230px] shrink-0 border ${
                  isActive
                    ? 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-medium'
                    : 'bg-transparent border-transparent text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                }`}
              >
                <span className="truncate">{doc.fileName}</span>
                {doc.isDirty && <span className="text-red-600 font-bold">*</span>}
                {documents.length > 1 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      closeDocTab(doc.id);
                    }}
                    className="opacity-60 hover:opacity-100 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            );
          })}

          <div className="flex items-center gap-1 pl-1 shrink-0">
            <button
              type="button"
              onClick={() => openPdfInputRef.current?.click()}
              title="Open PDF from computer"
              className="px-2 py-1 rounded-md text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1 whitespace-nowrap"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              Open
            </button>
            <button
              type="button"
              onClick={() => setModal('create-blank')}
              title="Create new blank PDF"
              className="px-2 py-1 rounded-md text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1 whitespace-nowrap"
            >
              <FilePlus className="w-3.5 h-3.5" />
              New
            </button>
            <button
              type="button"
              onClick={() => imagesToPdfInputRef.current?.click()}
              title="Create PDF from images"
              className="hidden lg:flex px-2 py-1 rounded-md text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 items-center gap-1 whitespace-nowrap"
            >
              <ImageIcon className="w-3.5 h-3.5" />
              Images to PDF
            </button>
          </div>
        </div>

        {/* Zone 3: Primary Actions */}
        <div className="flex items-center gap-1.5 lg:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setDarkMode((d) => !d)}
            title={darkMode ? 'Switch to Light Studio' : 'Switch to Dark Studio'}
            className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => setModal('shortcuts')}
            title="Keyboard shortcuts"
            className="hidden lg:flex p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <HelpCircle className="w-4 h-4" />
          </button>
          <PWAInstallButton />
          <button
            type="button"
            onClick={handlePrintPdf}
            disabled={!activeDoc}
            title="Print PDF"
            className="hidden md:flex px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 items-center gap-1.5 whitespace-nowrap disabled:opacity-40"
          >
            <Printer className="w-3.5 h-3.5" />
            Print
          </button>
          <button
            type="button"
            onClick={() => setModal('export')}
            disabled={!activeDoc}
            className="px-3 py-1.5 rounded-md bg-red-600 hover:bg-red-700 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shadow-xs disabled:opacity-40 transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Export / Convert</span>
            <span className="sm:hidden">Export</span>
          </button>
        </div>
      </header>

      {/* WORKFLOW RIBBON & TOOLS */}
      <div className="shrink-0 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
        {/* Category Tabs + Active Tool Buttons */}
        <div className="px-4 py-1.5 flex items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800/80 overflow-x-auto no-scrollbar">
          <div className="flex items-center gap-4 shrink-0">
            {/* Group Switcher */}
            <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs shrink-0">
              {(
                [
                  { id: 'edit', label: 'Edit' },
                  { id: 'annotate', label: 'Annotate' },
                  { id: 'sign', label: 'Sign & Forms' },
                  { id: 'organize', label: 'Organize & Protect' },
                ] as const
              ).map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setActiveRibbon(g.id)}
                  className={`px-3 py-1 rounded-md font-medium whitespace-nowrap transition-colors ${
                    activeRibbon === g.id
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {g.label}
                </button>
              ))}
            </div>

            <div className="h-5 w-px bg-slate-200 dark:bg-slate-800 shrink-0" />

            {/* Tools in Active Group */}
            <div className="flex items-center gap-1 shrink-0">
              {ribbonTools[activeRibbon].map((t) => {
                const isSelected = !t.action && activeTool === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      if (t.action) {
                        t.action();
                      } else {
                        setActiveTool(t.id as ToolId);
                      }
                    }}
                    className={`px-2.5 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                      isSelected
                        ? 'bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 ring-1 ring-red-500/40'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {t.icon}
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Undo / Redo / Find */}
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={handleUndo}
              disabled={!activeDoc || activeDoc.historyPast.length === 0}
              title="Undo (Ctrl+Z)"
              className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={!activeDoc || activeDoc.historyFuture.length === 0}
              title="Redo (Ctrl+Shift+Z)"
              className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35"
            >
              <Redo2 className="w-4 h-4" />
            </button>
            <div className="h-4 w-px bg-slate-200 dark:bg-slate-800 mx-1" />
            <button
              type="button"
              onClick={() => setSearchOpen((s) => !s)}
              title="Find & Redact (Ctrl+F)"
              className={`px-2.5 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 whitespace-nowrap ${
                searchOpen
                  ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Search className="w-3.5 h-3.5" />
              Find
            </button>
          </div>
        </div>

        {/* Secondary Contextual Properties & Navigation Strip */}
        <div className="px-4 py-1.5 flex items-center justify-between gap-4 bg-slate-50/70 dark:bg-slate-900/60 text-xs overflow-x-auto no-scrollbar">
          {/* Left: Contextual Style Controls */}
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setSidebarOpen((o) => !o)}
              title={sidebarOpen ? 'Hide Sidebar' : 'Show Sidebar'}
              className="p-1.5 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
            >
              {sidebarOpen ? (
                <PanelLeftClose className="w-4 h-4" />
              ) : (
                <PanelLeftOpen className="w-4 h-4" />
              )}
            </button>

            <div className="h-4 w-px bg-slate-200 dark:bg-slate-700" />

            {/* Typography controls when Text/Edit-Text/Callout is active or selected */}
            {(activeTool === 'text' ||
              activeTool === 'edit-text' ||
              activeTool === 'callout' ||
              selectedOverlay?.type === 'text' ||
              selectedOverlay?.type === 'edit-text' ||
              selectedOverlay?.type === 'callout') && (
              <div className="flex items-center gap-1.5">
                <select
                  value={
                    selectedOverlay &&
                    (selectedOverlay.type === 'text' ||
                      selectedOverlay.type === 'edit-text' ||
                      selectedOverlay.type === 'callout')
                      ? selectedOverlay.fontFamily
                      : toolDefaults.fontFamily
                  }
                  onChange={(e) => {
                    const val = e.target.value as FontFamilyOption;
                    if (
                      selectedOverlay &&
                      (selectedOverlay.type === 'text' ||
                        selectedOverlay.type === 'edit-text' ||
                        selectedOverlay.type === 'callout')
                    ) {
                      handleUpdateOverlay(selectedOverlay.id, { fontFamily: val });
                    } else {
                      setToolDefaults((d) => ({ ...d, fontFamily: val }));
                    }
                  }}
                  className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                >
                  <option value="Helvetica">Sans (Helvetica)</option>
                  <option value="TimesRoman">Serif (Times)</option>
                  <option value="Courier">Mono (Courier)</option>
                </select>

                <input
                  type="number"
                  min={7}
                  max={72}
                  value={
                    selectedOverlay &&
                    (selectedOverlay.type === 'text' ||
                      selectedOverlay.type === 'edit-text' ||
                      selectedOverlay.type === 'callout')
                      ? selectedOverlay.fontSize
                      : toolDefaults.fontSize
                  }
                  onChange={(e) => {
                    const val = Math.max(7, Math.min(72, Number(e.target.value)));
                    if (
                      selectedOverlay &&
                      (selectedOverlay.type === 'text' ||
                        selectedOverlay.type === 'edit-text' ||
                        selectedOverlay.type === 'callout')
                    ) {
                      handleUpdateOverlay(selectedOverlay.id, { fontSize: val });
                    } else {
                      setToolDefaults((d) => ({ ...d, fontSize: val }));
                    }
                  }}
                  className="w-14 px-2 py-1 font-mono tabular-nums rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />

                <button
                  type="button"
                  onClick={() => {
                    if (
                      selectedOverlay &&
                      (selectedOverlay.type === 'text' ||
                        selectedOverlay.type === 'edit-text' ||
                        selectedOverlay.type === 'callout')
                    ) {
                      handleUpdateOverlay(selectedOverlay.id, { bold: !selectedOverlay.bold });
                    } else {
                      setToolDefaults((d) => ({ ...d, fontBold: !d.fontBold }));
                    }
                  }}
                  className={`p-1.5 rounded ${
                    (
                      selectedOverlay &&
                      (selectedOverlay.type === 'text' ||
                        selectedOverlay.type === 'edit-text' ||
                        selectedOverlay.type === 'callout')
                        ? selectedOverlay.bold
                        : toolDefaults.fontBold
                    )
                      ? 'bg-slate-200 dark:bg-slate-700'
                      : 'hover:bg-slate-200/70 dark:hover:bg-slate-800'
                  }`}
                >
                  <Bold className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (
                      selectedOverlay &&
                      (selectedOverlay.type === 'text' ||
                        selectedOverlay.type === 'edit-text' ||
                        selectedOverlay.type === 'callout')
                    ) {
                      handleUpdateOverlay(selectedOverlay.id, { italic: !selectedOverlay.italic });
                    } else {
                      setToolDefaults((d) => ({ ...d, fontItalic: !d.fontItalic }));
                    }
                  }}
                  className={`p-1.5 rounded ${
                    (
                      selectedOverlay &&
                      (selectedOverlay.type === 'text' ||
                        selectedOverlay.type === 'edit-text' ||
                        selectedOverlay.type === 'callout')
                        ? selectedOverlay.italic
                        : toolDefaults.fontItalic
                    )
                      ? 'bg-slate-200 dark:bg-slate-700'
                      : 'hover:bg-slate-200/70 dark:hover:bg-slate-800'
                  }`}
                >
                  <Italic className="w-3.5 h-3.5" />
                </button>

                {selectedOverlay &&
                  (selectedOverlay.type === 'text' ||
                    selectedOverlay.type === 'edit-text' ||
                    selectedOverlay.type === 'callout') && (
                    <div className="flex items-center border border-slate-200 dark:border-slate-700 rounded overflow-hidden">
                      {(['left', 'center', 'right'] as const).map((al) => (
                        <button
                          key={al}
                          type="button"
                          onClick={() => handleUpdateOverlay(selectedOverlay.id, { align: al })}
                          className={`p-1 ${
                            selectedOverlay.align === al
                              ? 'bg-slate-200 dark:bg-slate-700'
                              : 'bg-white dark:bg-slate-800'
                          }`}
                        >
                          {al === 'left' ? (
                            <AlignLeft className="w-3.5 h-3.5" />
                          ) : al === 'center' ? (
                            <AlignCenter className="w-3.5 h-3.5" />
                          ) : (
                            <AlignRight className="w-3.5 h-3.5" />
                          )}
                        </button>
                      ))}
                    </div>
                  )}

                <input
                  type="color"
                  title="Text Color"
                  value={
                    selectedOverlay &&
                    (selectedOverlay.type === 'text' ||
                      selectedOverlay.type === 'edit-text' ||
                      selectedOverlay.type === 'callout')
                      ? selectedOverlay.color
                      : toolDefaults.textColor
                  }
                  onChange={(e) => {
                    const val = e.target.value;
                    if (
                      selectedOverlay &&
                      (selectedOverlay.type === 'text' ||
                        selectedOverlay.type === 'edit-text' ||
                        selectedOverlay.type === 'callout')
                    ) {
                      handleUpdateOverlay(selectedOverlay.id, { color: val });
                    } else {
                      setToolDefaults((d) => ({ ...d, textColor: val }));
                    }
                  }}
                  className="w-6 h-6 rounded border border-slate-300 dark:border-slate-700 cursor-pointer"
                />
              </div>
            )}

            {/* Highlight Color Presets */}
            {(activeTool === 'highlight' || selectedOverlay?.type === 'highlight') && (
              <div className="flex items-center gap-1.5">
                <span className="text-slate-500">Highlight:</span>
                {['#FDE047', '#86EFAC', '#93C5FD', '#FDA4AF', '#FDBA74'].map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => {
                      if (selectedOverlay?.type === 'highlight') {
                        handleUpdateOverlay(selectedOverlay.id, { color: c });
                      } else {
                        setToolDefaults((d) => ({ ...d, highlightColor: c }));
                      }
                    }}
                    style={{ backgroundColor: c }}
                    className={`w-5 h-5 rounded-full border ${
                      (selectedOverlay?.type === 'highlight'
                        ? selectedOverlay.color
                        : toolDefaults.highlightColor) === c
                        ? 'border-slate-900 dark:border-white scale-110'
                        : 'border-slate-300'
                    }`}
                  />
                ))}
              </div>
            )}

            {/* Stroke & Shape Controls */}
            {(activeTool === 'ink' ||
              activeTool === 'rect' ||
              activeTool === 'ellipse' ||
              activeTool === 'line' ||
              activeTool === 'arrow' ||
              activeTool === 'underline' ||
              activeTool === 'strikeout' ||
              selectedOverlay?.type === 'ink' ||
              selectedOverlay?.type === 'rect' ||
              selectedOverlay?.type === 'ellipse' ||
              selectedOverlay?.type === 'line' ||
              selectedOverlay?.type === 'arrow') && (
              <div className="flex items-center gap-2">
                <span className="text-slate-500">Stroke:</span>
                <input
                  type="color"
                  value={
                    selectedOverlay && 'strokeColor' in selectedOverlay
                      ? selectedOverlay.strokeColor
                      : toolDefaults.strokeColor
                  }
                  onChange={(e) => {
                    const val = e.target.value;
                    if (selectedOverlay && 'strokeColor' in selectedOverlay) {
                      handleUpdateOverlay(selectedOverlay.id, { strokeColor: val });
                    } else {
                      setToolDefaults((d) => ({ ...d, strokeColor: val }));
                    }
                  }}
                  className="w-6 h-6 rounded border border-slate-300 cursor-pointer"
                />
                <input
                  type="range"
                  min={1}
                  max={10}
                  value={
                    selectedOverlay && 'strokeWidth' in selectedOverlay
                      ? selectedOverlay.strokeWidth
                      : toolDefaults.strokeWidth
                  }
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    if (selectedOverlay && 'strokeWidth' in selectedOverlay) {
                      handleUpdateOverlay(selectedOverlay.id, { strokeWidth: val });
                    } else {
                      setToolDefaults((d) => ({ ...d, strokeWidth: val }));
                    }
                  }}
                  className="w-20"
                />
                {(activeTool === 'rect' ||
                  activeTool === 'ellipse' ||
                  selectedOverlay?.type === 'rect' ||
                  selectedOverlay?.type === 'ellipse') && (
                  <>
                    <span className="text-slate-500">Fill:</span>
                    <input
                      type="color"
                      value={
                        selectedOverlay && 'fillColor' in selectedOverlay
                          ? selectedOverlay.fillColor
                          : toolDefaults.fillColor
                      }
                      onChange={(e) => {
                        const val = e.target.value;
                        if (selectedOverlay && 'fillColor' in selectedOverlay) {
                          handleUpdateOverlay(selectedOverlay.id, { fillColor: val });
                        } else {
                          setToolDefaults((d) => ({ ...d, fillColor: val }));
                        }
                      }}
                      className="w-6 h-6 rounded border border-slate-300 cursor-pointer"
                    />
                    <label className="flex items-center gap-1 cursor-pointer text-slate-600 dark:text-slate-300">
                      <input
                        type="checkbox"
                        checked={
                          (selectedOverlay && 'fillOpacity' in selectedOverlay
                            ? selectedOverlay.fillOpacity
                            : toolDefaults.fillOpacity) > 0
                        }
                        onChange={(e) => {
                          const val = e.target.checked ? 0.25 : 0;
                          if (selectedOverlay && 'fillOpacity' in selectedOverlay) {
                            handleUpdateOverlay(selectedOverlay.id, { fillOpacity: val });
                          } else {
                            setToolDefaults((d) => ({ ...d, fillOpacity: val }));
                          }
                        }}
                      />
                      Filled
                    </label>
                  </>
                )}
              </div>
            )}

            {/* Quiet Tool Hint when Select or Edit-Text active */}
            {activeTool === 'edit-text' && !selectedOverlay && (
              <span className="text-blue-600 dark:text-blue-400 font-medium">
                Click any highlighted PDF text line to edit it inline
              </span>
            )}
            {activeTool === 'redact' && (
              <span className="text-red-600 dark:text-red-400 font-medium">
                Drag over sensitive text or regions, then click Apply Redactions
              </span>
            )}
          </div>

          {/* Right: Page Navigation, Rotate, View Mode, Zoom */}
          <div className="flex items-center gap-2 shrink-0 text-slate-600 dark:text-slate-300">
            {activeDoc && (
              <>
                <span className="hidden xl:inline text-slate-400 font-mono tabular-nums">
                  {formatBytes(activeDoc.fileSizeBytes)} · {activeDoc.overlays.length} edit
                  {activeDoc.overlays.length === 1 ? '' : 's'}
                </span>
                <div className="hidden xl:block h-4 w-px bg-slate-200 dark:bg-slate-700" />

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => jumpToPage(activePageIndex - 1)}
                    disabled={activePageIndex === 0}
                    className="p-1 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800 disabled:opacity-35"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <span className="font-mono tabular-nums px-1">
                    {activePageIndex + 1} / {activeDoc.pages.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => jumpToPage(activePageIndex + 1)}
                    disabled={activePageIndex >= activeDoc.pages.length - 1}
                    className="p-1 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800 disabled:opacity-35"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => rotatePage(activePageIndex, 90)}
                  title="Rotate current page 90°"
                  className="p-1.5 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                </button>

                <div className="flex items-center p-0.5 rounded bg-slate-200/70 dark:bg-slate-800 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setViewMode('continuous')}
                    className={`px-2 py-0.5 rounded ${
                      viewMode === 'continuous'
                        ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-500'
                    }`}
                  >
                    Scroll
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('single')}
                    className={`px-2 py-0.5 rounded ${
                      viewMode === 'single'
                        ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-500'
                    }`}
                  >
                    Single
                  </button>
                </div>

                <div className="h-4 w-px bg-slate-200 dark:bg-slate-700" />

                {/* Zoom Controls */}
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.max(0.4, +(z - 0.15).toFixed(2)))}
                    className="p-1 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <select
                    value={Math.round(zoom * 100)}
                    onChange={(e) => setZoom(Number(e.target.value) / 100)}
                    className="px-1.5 py-0.5 font-mono tabular-nums rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                  >
                    {[50, 75, 90, 100, 105, 125, 150, 200].map((pct) => (
                      <option key={pct} value={pct}>
                        {pct}%
                      </option>
                    ))}
                    {![50, 75, 90, 100, 105, 125, 150, 200].includes(Math.round(zoom * 100)) && (
                      <option value={Math.round(zoom * 100)}>{Math.round(zoom * 100)}%</option>
                    )}
                  </select>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.min(2.6, +(z + 0.15).toFixed(2)))}
                    className="p-1 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={handleFitWidth}
                    title="Fit page width"
                    className="p-1.5 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* MAIN STUDIO WORKSPACE */}
      <div className="flex-1 flex min-h-0 relative">
        {/* Left Sidebar */}
        {sidebarOpen && activeDoc && (
          <StudioSidebar
            docState={activeDoc}
            pdfJsDoc={activePdfJs}
            activeTab={sidebarTab}
            activePageIndex={activePageIndex}
            selectedPageIds={selectedPageIds}
            pageTextMap={pageTextCache[activeDoc.id] || {}}
            onChangeTab={setSidebarTab}
            onSelectPage={jumpToPage}
            onTogglePageCheck={(pid) => {
              setSelectedPageIds((prev) => {
                const next = new Set(prev);
                if (next.has(pid)) next.delete(pid);
                else next.add(pid);
                return next;
              });
            }}
            onReorderPages={reorderPages}
            onRotatePage={(idx) => rotatePage(idx, 90)}
            onDuplicatePage={duplicatePage}
            onDeletePage={deletePage}
            onExtractSelectedPages={handleExtractSelectedThumbnails}
            onAddBookmark={(title, pageNumber) => {
              mutateActiveDoc((doc) => ({
                ...doc,
                bookmarks: [...doc.bookmarks, { id: uid('bm'), title, pageNumber }],
              }));
            }}
            onDeleteBookmark={(id) => {
              mutateActiveDoc((doc) => ({
                ...doc,
                bookmarks: doc.bookmarks.filter((b) => b.id !== id),
              }));
            }}
            onSelectOverlay={(ovId, pIdx) => {
              jumpToPage(pIdx);
              setSelectedOverlayId(ovId);
              setActiveTool('select');
            }}
            onDeleteOverlay={handleDeleteOverlay}
            onUpdateOverlay={(id, patch) => handleUpdateOverlay(id, patch)}
            onExtractAllText={handleExtractAllText}
          />
        )}

        {/* Center Document Viewport */}
        <main
          ref={viewportRef}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDraggingFile(true);
          }}
          onDragLeave={() => setIsDraggingFile(false)}
          onDrop={handleFileDrop}
          onMouseDown={(e) => {
            if (activeTool === 'hand' && viewportRef.current) {
              handPanRef.current = {
                active: true,
                startX: e.clientX,
                startY: e.clientY,
                scrollLeft: viewportRef.current.scrollLeft,
                scrollTop: viewportRef.current.scrollTop,
              };
            }
          }}
          onMouseMove={(e) => {
            if (handPanRef.current?.active && viewportRef.current) {
              const dx = e.clientX - handPanRef.current.startX;
              const dy = e.clientY - handPanRef.current.startY;
              viewportRef.current.scrollLeft = handPanRef.current.scrollLeft - dx;
              viewportRef.current.scrollTop = handPanRef.current.scrollTop - dy;
            }
          }}
          onMouseUp={() => {
            handPanRef.current = null;
          }}
          className="flex-1 overflow-auto studio-scroll relative bg-slate-200/75 dark:bg-slate-950 p-6 sm:p-10"
        >
          {/* Floating Find & Redact Bar */}
          {searchOpen && (
            <div className="sticky top-0 z-40 ml-auto w-full max-w-md mb-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg p-2.5 flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <Search className="w-4 h-4 text-slate-400 shrink-0" />
                <input
                  autoFocus
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Find text in document..."
                  className="flex-1 text-xs bg-transparent outline-none text-slate-900 dark:text-slate-100"
                />
                <span className="text-[11px] font-mono tabular-nums text-slate-500">
                  {searchMatches.length === 0
                    ? '0 / 0'
                    : `${activeMatchIdx + 1} / ${searchMatches.length}`}
                </span>
                <button
                  type="button"
                  onClick={() => navigateMatch(-1)}
                  disabled={searchMatches.length === 0}
                  className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35"
                >
                  <ChevronUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => navigateMatch(1)}
                  disabled={searchMatches.length === 0}
                  className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35"
                >
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setSearchOpen(false)}
                  className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              {searchMatches.length > 0 && (
                <div className="flex items-center justify-end gap-2 pt-1 border-t border-slate-100 dark:border-slate-800 text-[11px]">
                  <button
                    type="button"
                    onClick={highlightAllMatches}
                    className="px-2.5 py-1 rounded bg-amber-100 dark:bg-amber-900/40 text-amber-900 dark:text-amber-200 font-medium hover:opacity-90"
                  >
                    Highlight All
                  </button>
                  <button
                    type="button"
                    onClick={redactAllMatches}
                    className="px-2.5 py-1 rounded bg-red-600 text-white font-medium hover:bg-red-700"
                  >
                    Redact All Matches
                  </button>
                </div>
              )}
            </div>
          )}

          {isDraggingFile && (
            <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center pointer-events-none">
              <div className="bg-white dark:bg-slate-900 border-2 border-dashed border-red-500 rounded-2xl px-10 py-8 text-center shadow-2xl">
                <p className="text-base font-semibold text-slate-900 dark:text-white">
                  Drop PDF or Images to Open
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Opens immediately in a new document tab
                </p>
              </div>
            </div>
          )}

          {isLoadingDoc && documents.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center gap-3 text-slate-500">
              <div className="w-8 h-8 border-2 border-slate-300 border-t-red-600 rounded-full animate-spin" />
              <span className="text-sm font-medium">Loading PDF workspace...</span>
            </div>
          ) : !activeDoc ? (
            <div className="h-full flex flex-col items-center justify-center gap-4 text-center max-w-md mx-auto">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                No PDF Open
              </h2>
              <p className="text-xs text-slate-500">
                Open a PDF file from your computer, drag and drop a document here, or create a new blank PDF.
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => openPdfInputRef.current?.click()}
                  className="px-4 py-2 rounded-lg bg-red-600 text-white text-xs font-medium"
                >
                  Open PDF
                </button>
                <button
                  type="button"
                  onClick={() => setModal('create-blank')}
                  className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium"
                >
                  Create Blank
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-8 pb-16">
              {(viewMode === 'continuous'
                ? activeDoc.pages.map((p, idx) => ({ page: p, idx }))
                : activePage
                  ? [{ page: activePage, idx: activePageIndex }]
                  : []
              ).map(({ page, idx }) => (
                <div
                  key={page.id}
                  ref={(el) => {
                    pageRefs.current[page.id] = el;
                  }}
                >
                  <PdfPageCanvas
                    pageInfo={page}
                    pageNumber={idx + 1}
                    totalPages={activeDoc.pages.length}
                    pdfJsDoc={activePdfJs}
                    zoom={zoom}
                    activeTool={activeTool}
                    toolDefaults={toolDefaults}
                    overlays={activeDoc.overlays.filter((o) => o.pageId === page.id)}
                    textItems={(pageTextCache[activeDoc.id] || {})[page.id] || []}
                    selectedOverlayId={selectedOverlayId}
                    searchMatches={searchMatches.filter((m) => m.pageId === page.id)}
                    activeMatchId={activeMatch?.id ?? null}
                    watermark={activeDoc.watermark}
                    headerFooter={activeDoc.headerFooter}
                    backgroundTint={activeDoc.backgroundTint}
                    isActivePage={idx === activePageIndex}
                    onSelectPage={() => setActivePageIndex(idx)}
                    onSelectOverlay={setSelectedOverlayId}
                    onAddOverlay={handleAddOverlay}
                    onUpdateOverlay={handleUpdateOverlay}
                    onDeleteOverlay={handleDeleteOverlay}
                    onOpenLinkTarget={(lnk) => {
                      if (lnk.linkType === 'page') {
                        jumpToPage(lnk.targetPage - 1);
                      } else if (lnk.url) {
                        const a = document.createElement('a');
                        a.href = lnk.url;
                        a.target = '_blank';
                        a.rel = 'noopener noreferrer';
                        a.click();
                      }
                    }}
                    onRequestImageInsert={(pageId, x, y) => {
                      setPendingInsertPoint({ pageId, x, y });
                      imageInputRef.current?.click();
                    }}
                    onRequestSignatureInsert={(pageId, x, y) => {
                      setPendingInsertPoint({ pageId, x, y });
                      setModal('signature');
                    }}
                    onRequestStampInsert={(pageId, x, y) => {
                      setPendingInsertPoint({ pageId, x, y });
                      setModal('stamp');
                    }}
                    onRequestLinkModal={(pageId, rect) => {
                      setPendingInsertPoint({ pageId, ...rect });
                      setModal('link');
                    }}
                  />
                </div>
              ))}
            </div>
          )}
        </main>
      </div>

      {/* Non-intrusive Toast Notification */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium shadow-xl flex items-center gap-2">
          <span>{toast.message}</span>
          <button type="button" onClick={() => setToast(null)} className="opacity-70 hover:opacity-100">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* MODALS */}
      {modal === 'signature' && pendingInsertPoint && (
        <SignaturePadModal
          savedSignatures={savedSignatures}
          onSaveSignature={(sig) => setSavedSignatures((prev) => [sig, ...prev])}
          onDeleteSavedSignature={(id) =>
            setSavedSignatures((prev) => prev.filter((s) => s.id !== id))
          }
          onInsertSignature={(dataUrl, label) => {
            const id = uid('sig');
            handleAddOverlay({
              id,
              pageId: pendingInsertPoint.pageId,
              type: 'signature',
              x: pendingInsertPoint.x,
              y: pendingInsertPoint.y,
              width: 170,
              height: 54,
              opacity: 1,
              author: 'Signer',
              createdAt: new Date().toISOString(),
              dataUrl,
              label,
            });
            setSelectedOverlayId(id);
            setActiveTool('select');
            setModal(null);
            setPendingInsertPoint(null);
          }}
          onClose={() => {
            setModal(null);
            setPendingInsertPoint(null);
          }}
        />
      )}

      {modal === 'organize' && activeDoc && (
        <OrganizePagesModal
          docState={activeDoc}
          pdfJsDoc={activePdfJs}
          onReorder={reorderPages}
          onRotate={rotatePage}
          onDuplicate={duplicatePage}
          onDelete={deletePage}
          onInsertBlank={insertBlankPage}
          onMergeFile={handleMergePdfFile}
          onSplitExtract={handleExtractRange}
          onClose={() => setModal(null)}
        />
      )}

      {modal === 'watermark' && activeDoc && (
        <WatermarkModal
          config={activeDoc.watermark}
          onApply={(wm: WatermarkConfig) => {
            mutateActiveDoc((doc) => ({ ...doc, watermark: wm }));
            showToast(wm.enabled ? 'Watermark updated' : 'Watermark disabled', 'success');
          }}
          onClose={() => setModal(null)}
        />
      )}

      {modal === 'header-footer' && activeDoc && (
        <HeaderFooterModal
          config={activeDoc.headerFooter}
          onApply={(hf: HeaderFooterConfig) => {
            mutateActiveDoc((doc) => ({ ...doc, headerFooter: hf }));
            showToast('Headers, footers & numbering updated', 'success');
          }}
          onClose={() => setModal(null)}
        />
      )}

      {modal === 'stamp' && pendingInsertPoint && (
        <StampPickerModal
          onInsertStamp={(label, sublabel, color) => {
            const id = uid('st');
            handleAddOverlay({
              id,
              pageId: pendingInsertPoint.pageId,
              type: 'stamp',
              x: pendingInsertPoint.x,
              y: pendingInsertPoint.y,
              width: 156,
              height: 54,
              opacity: 0.92,
              author: 'Reviewer',
              createdAt: new Date().toISOString(),
              label,
              sublabel,
              color,
            });
            setSelectedOverlayId(id);
            setActiveTool('select');
            setModal(null);
            setPendingInsertPoint(null);
          }}
          onClose={() => {
            setModal(null);
            setPendingInsertPoint(null);
          }}
        />
      )}

      {modal === 'link' && pendingInsertPoint && activeDoc && (
        <LinkEditorModal
          totalPages={activeDoc.pages.length}
          onSave={(linkType, url, targetPage) => {
            const id = uid('lnk');
            handleAddOverlay({
              id,
              pageId: pendingInsertPoint.pageId,
              type: 'link',
              x: pendingInsertPoint.x,
              y: pendingInsertPoint.y,
              width: pendingInsertPoint.width || 120,
              height: pendingInsertPoint.height || 24,
              opacity: 1,
              author: 'Editor',
              createdAt: new Date().toISOString(),
              linkType,
              url,
              targetPage,
            });
            setSelectedOverlayId(id);
            setActiveTool('select');
            setModal(null);
            setPendingInsertPoint(null);
          }}
          onClose={() => {
            setModal(null);
            setPendingInsertPoint(null);
          }}
        />
      )}

      {modal === 'crop' && activePage && (
        <CropPageModal
          currentCrop={activePage.crop}
          onApply={(crop, allPages) => {
            const isZero = crop.top === 0 && crop.right === 0 && crop.bottom === 0 && crop.left === 0;
            mutateActiveDoc((doc) => ({
              ...doc,
              pages: doc.pages.map((p, idx) =>
                allPages || idx === activePageIndex
                  ? { ...p, crop: isZero ? undefined : crop }
                  : p
              ),
            }));
            showToast(isZero ? 'Crop cleared' : 'Crop margins applied', 'success');
          }}
          onClose={() => setModal(null)}
        />
      )}

      {modal === 'properties' && activeDoc && (
        <PropertiesModal
          metadata={activeDoc.metadata}
          backgroundTint={activeDoc.backgroundTint}
          onSave={(metadata, backgroundTint) => {
            mutateActiveDoc((doc) => ({ ...doc, metadata, backgroundTint }));
            showToast('Document properties saved', 'success');
          }}
          onClose={() => setModal(null)}
        />
      )}

      {modal === 'create-blank' && (
        <CreateBlankModal onCreate={handleCreateBlankPdf} onClose={() => setModal(null)} />
      )}

      {modal === 'export' && activeDoc && (
        <ExportModal
          fileName={activeDoc.fileName}
          activePageNumber={activePageIndex + 1}
          totalPages={activeDoc.pages.length}
          hasRedactions={activeDoc.overlays.some((o) => o.type === 'redact')}
          onExportPdf={handleExportPdf}
          onExportImages={handleExportImages}
          onExportOtherFormat={handleExportOtherFormat}
          onClose={() => setModal(null)}
        />
      )}

      {modal === 'shortcuts' && <ShortcutsModal onClose={() => setModal(null)} />}
      <OfflineIndicator />
    </div>
  );
}
