import React, { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import {
  ExternalLink,
  MessageSquare,
  RotateCw,
  Trash2,
  Check,
  GripVertical,
} from 'lucide-react';
import type {
  HeaderFooterConfig,
  InkOverlay,
  PdfOverlay,
  PdfPageInfo,
  PdfTextItem,
  SearchMatch,
  ToolDefaults,
  ToolId,
  WatermarkConfig,
} from '../types/pdf';
import { parsePageRange, uid } from '../utils/pdfEngine';

interface PdfPageCanvasProps {
  pageInfo: PdfPageInfo;
  pageNumber: number; // 1-based current index
  totalPages: number;
  pdfJsDoc: PDFDocumentProxy | null;
  zoom: number;
  activeTool: ToolId;
  toolDefaults: ToolDefaults;
  overlays: PdfOverlay[];
  textItems: PdfTextItem[];
  selectedOverlayId: string | null;
  searchMatches: SearchMatch[];
  activeMatchId: string | null;
  watermark: WatermarkConfig;
  headerFooter: HeaderFooterConfig;
  backgroundTint: string;
  isActivePage: boolean;
  onSelectPage: () => void;
  onSelectOverlay: (id: string | null) => void;
  onAddOverlay: (overlay: PdfOverlay) => void;
  onUpdateOverlay: (id: string, patch: Partial<PdfOverlay>, recordHistory?: boolean) => void;
  onDeleteOverlay: (id: string) => void;
  onOpenLinkTarget: (link: { linkType: 'url' | 'page'; url: string; targetPage: number }) => void;
  onRequestImageInsert: (pageId: string, x: number, y: number) => void;
  onRequestSignatureInsert: (pageId: string, x: number, y: number) => void;
  onRequestStampInsert: (pageId: string, x: number, y: number) => void;
  onRequestLinkModal: (pageId: string, rect: { x: number; y: number; width: number; height: number }) => void;
  onApplyCrop?: (pageId: string, crop: { top: number; right: number; bottom: number; left: number }) => void;
}

type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

export const PdfPageCanvas: React.FC<PdfPageCanvasProps> = ({
  pageInfo,
  pageNumber,
  totalPages,
  pdfJsDoc,
  zoom,
  activeTool,
  toolDefaults,
  overlays,
  textItems,
  selectedOverlayId,
  searchMatches,
  activeMatchId,
  watermark,
  headerFooter,
  backgroundTint,
  isActivePage,
  onSelectPage,
  onSelectOverlay,
  onAddOverlay,
  onUpdateOverlay,
  onDeleteOverlay,
  onOpenLinkTarget,
  onRequestImageInsert,
  onRequestSignatureInsert,
  onRequestStampInsert,
  onRequestLinkModal,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const renderTaskRef = useRef<RenderTask | null>(null);

  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [openNoteId, setOpenNoteId] = useState<string | null>(null);
  const [noteReplyDraft, setNoteReplyDraft] = useState('');
  const [hoveredTextId, setHoveredTextId] = useState<string | null>(null);

  // Drawing / Dragging states in PDF point coords
  const [drawDraft, setDrawDraft] = useState<{
    startX: number;
    startY: number;
    currX: number;
    currY: number;
  } | null>(null);
  const [inkDraft, setInkDraft] = useState<Array<{ x: number; y: number }> | null>(null);

  const [dragState, setDragState] = useState<{
    overlayId: string;
    mode: 'move' | ResizeHandle;
    startPointerX: number;
    startPointerY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
    snapshot: PdfOverlay;
  } | null>(null);

  const isRotated90or270 = pageInfo.rotation === 90 || pageInfo.rotation === 270;
  const baseWidth = isRotated90or270 ? pageInfo.height : pageInfo.width;
  const baseHeight = isRotated90or270 ? pageInfo.width : pageInfo.height;
  const displayWidth = Math.round(baseWidth * zoom);
  const displayHeight = Math.round(baseHeight * zoom);

  // Render PDF.js page canvas
  useEffect(() => {
    let cancelled = false;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    canvas.width = Math.max(1, Math.round(displayWidth * dpr));
    canvas.height = Math.max(1, Math.round(displayHeight * dpr));

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (pageInfo.sourceIndex <= 0 || !pdfJsDoc) {
      ctx.fillStyle = backgroundTint || '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      return;
    }

    const renderPage = async () => {
      try {
        if (renderTaskRef.current) {
          renderTaskRef.current.cancel();
        }
        const page = await pdfJsDoc.getPage(pageInfo.sourceIndex);
        if (cancelled) return;
        const viewport = page.getViewport({
          scale: zoom * dpr,
          rotation: (page.rotate + pageInfo.rotation) % 360,
        });
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        const task = page.render({ canvasContext: ctx, viewport, canvas });
        renderTaskRef.current = task;
        await task.promise;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : '';
        if (!msg.includes('Rendering cancelled')) {
          // ignore cancelled renders
        }
      }
    };

    renderPage();
    return () => {
      cancelled = true;
      if (renderTaskRef.current) {
        renderTaskRef.current.cancel();
      }
    };
  }, [pdfJsDoc, pageInfo.sourceIndex, pageInfo.rotation, zoom, displayWidth, displayHeight, backgroundTint]);

  const getPdfCoords = (clientX: number, clientY: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: Math.max(0, Math.min(baseWidth, (clientX - rect.left) / zoom)),
      y: Math.max(0, Math.min(baseHeight, (clientY - rect.top) / zoom)),
    };
  };

  // Global mouse move / up while dragging or resizing an overlay
  useEffect(() => {
    if (!dragState) return;
    const handleMove = (e: MouseEvent) => {
      const pt = getPdfCoords(e.clientX, e.clientY);
      const dx = pt.x - dragState.startPointerX;
      const dy = pt.y - dragState.startPointerY;
      const { mode, origX, origY, origW, origH, overlayId } = dragState;

      if (mode === 'move') {
        onUpdateOverlay(
          overlayId,
          {
            x: Math.max(0, Math.min(baseWidth - origW, origX + dx)),
            y: Math.max(0, Math.min(baseHeight - origH, origY + dy)),
          },
          false
        );
      } else {
        let nx = origX;
        let ny = origY;
        let nw = origW;
        let nh = origH;
        const minSize = 14;
        if (mode.includes('e')) nw = Math.max(minSize, origW + dx);
        if (mode.includes('s')) nh = Math.max(minSize, origH + dy);
        if (mode.includes('w')) {
          const nextW = Math.max(minSize, origW - dx);
          nx = origX + (origW - nextW);
          nw = nextW;
        }
        if (mode.includes('n')) {
          const nextH = Math.max(minSize, origH - dy);
          ny = origY + (origH - nextH);
          nh = nextH;
        }
        onUpdateOverlay(overlayId, { x: nx, y: ny, width: nw, height: nh }, false);
      }
    };

    const handleUp = () => {
      setDragState(null);
    };

    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };
  }, [dragState, zoom, baseWidth, baseHeight]);

  const handleCanvasMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    onSelectPage();

    const pt = getPdfCoords(e.clientX, e.clientY);

    if (activeTool === 'select' || activeTool === 'hand') {
      onSelectOverlay(null);
      setEditingTextId(null);
      setOpenNoteId(null);
      return;
    }

    if (activeTool === 'edit-text') {
      return;
    }

    if (activeTool === 'text' || activeTool === 'callout') {
      const id = uid('txt');
      onAddOverlay({
        id,
        pageId: pageInfo.id,
        type: activeTool === 'callout' ? 'callout' : 'text',
        x: Math.min(pt.x, baseWidth - 180),
        y: Math.min(pt.y, baseHeight - 40),
        width: activeTool === 'callout' ? 210 : 180,
        height: activeTool === 'callout' ? 70 : 32,
        opacity: toolDefaults.opacity,
        author: 'Reviewer',
        createdAt: new Date().toISOString(),
        text: activeTool === 'callout' ? 'Callout note...' : 'Double-click to edit text',
        fontFamily: toolDefaults.fontFamily,
        fontSize: toolDefaults.fontSize,
        bold: toolDefaults.fontBold,
        italic: toolDefaults.fontItalic,
        color: toolDefaults.textColor,
        backgroundColor: activeTool === 'callout' ? '#FEF3C7' : 'transparent',
        borderColor: activeTool === 'callout' ? '#D97706' : undefined,
        align: 'left',
      });
      onSelectOverlay(id);
      setEditingTextId(id);
      return;
    }

    if (activeTool === 'note') {
      const id = uid('note');
      onAddOverlay({
        id,
        pageId: pageInfo.id,
        type: 'note',
        x: Math.min(pt.x, baseWidth - 26),
        y: Math.min(pt.y, baseHeight - 26),
        width: 24,
        height: 24,
        opacity: 1,
        author: 'Reviewer',
        createdAt: new Date().toISOString(),
        text: '',
        color: '#FACC15',
        replies: [],
      });
      onSelectOverlay(id);
      setOpenNoteId(id);
      return;
    }

    if (activeTool === 'image') {
      onRequestImageInsert(pageInfo.id, pt.x, pt.y);
      return;
    }

    if (activeTool === 'signature') {
      onRequestSignatureInsert(pageInfo.id, pt.x, pt.y);
      return;
    }

    if (activeTool === 'stamp') {
      onRequestStampInsert(pageInfo.id, pt.x, pt.y);
      return;
    }

    if (activeTool === 'form-text') {
      const id = uid('ft');
      onAddOverlay({
        id,
        pageId: pageInfo.id,
        type: 'form-text',
        x: Math.min(pt.x, baseWidth - 180),
        y: Math.min(pt.y, baseHeight - 28),
        width: 180,
        height: 26,
        opacity: 1,
        author: 'Form Author',
        createdAt: new Date().toISOString(),
        fieldName: `TextField_${overlays.length + 1}`,
        value: '',
        placeholder: 'Enter text...',
        fontSize: 11,
        multiline: false,
        required: false,
      });
      onSelectOverlay(id);
      return;
    }

    if (activeTool === 'form-checkbox') {
      const id = uid('fcb');
      onAddOverlay({
        id,
        pageId: pageInfo.id,
        type: 'form-checkbox',
        x: Math.min(pt.x, baseWidth - 20),
        y: Math.min(pt.y, baseHeight - 20),
        width: 18,
        height: 18,
        opacity: 1,
        author: 'Form Author',
        createdAt: new Date().toISOString(),
        fieldName: `CheckBox_${overlays.length + 1}`,
        checked: false,
        label: 'Check option',
      });
      onSelectOverlay(id);
      return;
    }

    if (activeTool === 'form-dropdown') {
      const id = uid('fdd');
      onAddOverlay({
        id,
        pageId: pageInfo.id,
        type: 'form-dropdown',
        x: Math.min(pt.x, baseWidth - 170),
        y: Math.min(pt.y, baseHeight - 28),
        width: 170,
        height: 26,
        opacity: 1,
        author: 'Form Author',
        createdAt: new Date().toISOString(),
        fieldName: `Dropdown_${overlays.length + 1}`,
        options: ['Approved', 'Pending Review', 'Revision Required'],
        value: 'Approved',
      });
      onSelectOverlay(id);
      return;
    }

    if (activeTool === 'ink') {
      setInkDraft([pt]);
      return;
    }

    if (
      activeTool === 'highlight' ||
      activeTool === 'underline' ||
      activeTool === 'strikeout' ||
      activeTool === 'rect' ||
      activeTool === 'ellipse' ||
      activeTool === 'line' ||
      activeTool === 'arrow' ||
      activeTool === 'redact' ||
      activeTool === 'link'
    ) {
      setDrawDraft({ startX: pt.x, startY: pt.y, currX: pt.x, currY: pt.y });
    }
  };

  const handleCanvasMouseMove = (e: React.MouseEvent) => {
    const pt = getPdfCoords(e.clientX, e.clientY);
    if (inkDraft) {
      setInkDraft((prev) => (prev ? [...prev, pt] : null));
    } else if (drawDraft) {
      setDrawDraft((prev) => (prev ? { ...prev, currX: pt.x, currY: pt.y } : null));
    }
  };

  const handleCanvasMouseUp = () => {
    if (inkDraft && inkDraft.length > 1) {
      const xs = inkDraft.map((p) => p.x);
      const ys = inkDraft.map((p) => p.y);
      const minX = Math.min(...xs);
      const minY = Math.min(...ys);
      const maxX = Math.max(...xs);
      const maxY = Math.max(...ys);
      const id = uid('ink');
      const inkOverlay: InkOverlay = {
        id,
        pageId: pageInfo.id,
        type: 'ink',
        x: minX,
        y: minY,
        width: Math.max(8, maxX - minX),
        height: Math.max(8, maxY - minY),
        opacity: toolDefaults.opacity,
        author: 'Reviewer',
        createdAt: new Date().toISOString(),
        points: inkDraft,
        strokeColor: toolDefaults.strokeColor,
        strokeWidth: toolDefaults.strokeWidth,
      };
      onAddOverlay(inkOverlay);
      onSelectOverlay(id);
      setInkDraft(null);
      return;
    }
    setInkDraft(null);

    if (!drawDraft) return;
    const x = Math.min(drawDraft.startX, drawDraft.currX);
    const y = Math.min(drawDraft.startY, drawDraft.currY);
    const w = Math.abs(drawDraft.currX - drawDraft.startX);
    const h = Math.abs(drawDraft.currY - drawDraft.startY);
    const sx = drawDraft.startX;
    const sy = drawDraft.startY;
    const ex = drawDraft.currX;
    const ey = drawDraft.currY;
    setDrawDraft(null);

    if (w < 6 && h < 6) return;

    if (activeTool === 'link') {
      onRequestLinkModal(pageInfo.id, { x, y, width: w, height: h });
      return;
    }

    if (activeTool === 'highlight' || activeTool === 'underline' || activeTool === 'strikeout') {
      const id = uid('mk');
      onAddOverlay({
        id,
        pageId: pageInfo.id,
        type: activeTool,
        x,
        y,
        width: Math.max(12, w),
        height: Math.max(10, h),
        opacity: activeTool === 'highlight' ? 0.36 : 0.9,
        author: 'Reviewer',
        createdAt: new Date().toISOString(),
        color: activeTool === 'highlight' ? toolDefaults.highlightColor : toolDefaults.strokeColor,
      });
      onSelectOverlay(id);
      return;
    }

    if (activeTool === 'rect' || activeTool === 'ellipse') {
      const id = uid('shp');
      onAddOverlay({
        id,
        pageId: pageInfo.id,
        type: activeTool,
        x,
        y,
        width: Math.max(12, w),
        height: Math.max(12, h),
        opacity: toolDefaults.opacity,
        author: 'Reviewer',
        createdAt: new Date().toISOString(),
        strokeColor: toolDefaults.strokeColor,
        strokeWidth: toolDefaults.strokeWidth,
        fillColor: toolDefaults.fillColor,
        fillOpacity: toolDefaults.fillOpacity,
      });
      onSelectOverlay(id);
      return;
    }

    if (activeTool === 'line' || activeTool === 'arrow') {
      const id = uid('ln');
      onAddOverlay({
        id,
        pageId: pageInfo.id,
        type: activeTool,
        x,
        y,
        width: Math.max(8, w),
        height: Math.max(8, h),
        x1: sx,
        y1: sy,
        x2: ex,
        y2: ey,
        opacity: toolDefaults.opacity,
        author: 'Reviewer',
        createdAt: new Date().toISOString(),
        strokeColor: toolDefaults.strokeColor,
        strokeWidth: toolDefaults.strokeWidth,
        fillColor: 'transparent',
        fillOpacity: 0,
      });
      onSelectOverlay(id);
      return;
    }

    if (activeTool === 'redact') {
      const id = uid('red');
      onAddOverlay({
        id,
        pageId: pageInfo.id,
        type: 'redact',
        x,
        y,
        width: Math.max(14, w),
        height: Math.max(12, h),
        opacity: 1,
        author: 'Compliance',
        createdAt: new Date().toISOString(),
        applied: false,
      });
      onSelectOverlay(id);
    }
  };

  const handleNativeTextClick = (item: PdfTextItem) => {
    if (activeTool === 'edit-text') {
      const id = uid('etxt');
      onAddOverlay({
        id,
        pageId: pageInfo.id,
        type: 'edit-text',
        x: item.x,
        y: item.y,
        width: Math.max(80, item.width + 18),
        height: Math.max(18, item.height + 4),
        opacity: 1,
        author: 'Editor',
        createdAt: new Date().toISOString(),
        text: item.text,
        fontFamily: 'Helvetica',
        fontSize: Math.max(8, Math.min(36, Math.round(item.fontSize))),
        bold: item.fontName.toLowerCase().includes('bold'),
        italic: item.fontName.toLowerCase().includes('italic') || item.fontName.toLowerCase().includes('oblique'),
        color: '#0F172A',
        backgroundColor: backgroundTint || '#FFFFFF',
        align: 'left',
        maskOriginal: true,
      });
      onSelectOverlay(id);
      setEditingTextId(id);
    } else if (activeTool === 'highlight' || activeTool === 'underline' || activeTool === 'strikeout') {
      const id = uid('mk');
      onAddOverlay({
        id,
        pageId: pageInfo.id,
        type: activeTool,
        x: item.x,
        y: item.y,
        width: item.width,
        height: item.height,
        opacity: activeTool === 'highlight' ? 0.38 : 0.95,
        author: 'Reviewer',
        createdAt: new Date().toISOString(),
        color: activeTool === 'highlight' ? toolDefaults.highlightColor : toolDefaults.strokeColor,
      });
      onSelectOverlay(id);
    } else if (activeTool === 'redact') {
      const id = uid('red');
      onAddOverlay({
        id,
        pageId: pageInfo.id,
        type: 'redact',
        x: item.x - 1,
        y: item.y - 1,
        width: item.width + 2,
        height: item.height + 2,
        opacity: 1,
        author: 'Compliance',
        createdAt: new Date().toISOString(),
        applied: false,
      });
      onSelectOverlay(id);
    }
  };

  const wmPages = parsePageRange(watermark.pageRange, totalPages);
  const showWatermark = watermark.enabled && watermark.text.trim() && wmPages.has(pageNumber);

  const formatHF = (str: string) =>
    str
      .replace(/<<Page>>/gi, String(pageNumber))
      .replace(/<<Total>>/gi, String(totalPages))
      .replace(/<<Date>>/gi, new Date().toLocaleDateString());

  const batesText = headerFooter.batesEnabled
    ? `${headerFooter.batesPrefix}${String(headerFooter.batesStart + pageNumber - 1).padStart(
        headerFooter.batesDigits,
        '0'
      )}`
    : '';

  const cursorClass =
    activeTool === 'hand'
      ? 'cursor-grab active:cursor-grabbing'
      : activeTool === 'select'
        ? 'cursor-default'
        : activeTool === 'text' || activeTool === 'edit-text'
          ? 'cursor-text'
          : 'cursor-crosshair';

  const startMove = (e: React.MouseEvent, ov: PdfOverlay) => {
    if (activeTool !== 'select' || ov.locked) return;
    e.stopPropagation();
    onSelectPage();
    onSelectOverlay(ov.id);
    const pt = getPdfCoords(e.clientX, e.clientY);
    setDragState({
      overlayId: ov.id,
      mode: 'move',
      startPointerX: pt.x,
      startPointerY: pt.y,
      origX: ov.x,
      origY: ov.y,
      origW: ov.width,
      origH: ov.height,
      snapshot: ov,
    });
  };

  const startResize = (e: React.MouseEvent, ov: PdfOverlay, handle: ResizeHandle) => {
    e.stopPropagation();
    const pt = getPdfCoords(e.clientX, e.clientY);
    setDragState({
      overlayId: ov.id,
      mode: handle,
      startPointerX: pt.x,
      startPointerY: pt.y,
      origX: ov.x,
      origY: ov.y,
      origW: ov.width,
      origH: ov.height,
      snapshot: ov,
    });
  };

  const handles: ResizeHandle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

  return (
    <div className="flex flex-col items-center gap-2">
      {/* Quiet page header above sheet */}
      <div
        className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 px-1"
        style={{ width: displayWidth }}
      >
        <span className="font-mono tabular-nums">
          Page {pageNumber} of {totalPages}
          {pageInfo.rotation !== 0 ? ` · Rotated ${pageInfo.rotation}°` : ''}
          {pageInfo.crop ? ' · Cropped' : ''}
        </span>
        <span className="font-mono tabular-nums">
          {(baseWidth / 72).toFixed(1)} × {(baseHeight / 72).toFixed(1)} in
        </span>
      </div>

      {/* Physical Sheet Container */}
      <div
        ref={containerRef}
        onMouseDown={handleCanvasMouseDown}
        onMouseMove={handleCanvasMouseMove}
        onMouseUp={handleCanvasMouseUp}
        style={{
          width: displayWidth,
          height: displayHeight,
          backgroundColor: backgroundTint || '#FFFFFF',
        }}
        className={`relative select-none shadow-[0_6px_28px_rgba(15,23,42,0.12)] dark:shadow-[0_10px_36px_rgba(0,0,0,0.45)] border transition-shadow ${
          isActivePage
            ? 'border-slate-300 dark:border-slate-600 ring-1 ring-blue-500/25'
            : 'border-slate-200 dark:border-slate-700'
        } ${cursorClass}`}
      >
        {/* Base PDF Canvas */}
        <canvas
          ref={canvasRef}
          style={{ width: displayWidth, height: displayHeight }}
          className="block pointer-events-none"
        />

        {/* Background Tint Overlay (for source PDFs so tint tints the white sheet subtly) */}
        {backgroundTint && backgroundTint.toUpperCase() !== '#FFFFFF' && pageInfo.sourceIndex > 0 && (
          <div
            className="absolute inset-0 pointer-events-none mix-blend-multiply"
            style={{ backgroundColor: backgroundTint, opacity: 0.25 }}
          />
        )}

        {/* Crop Margin Preview */}
        {pageInfo.crop && (
          <div
            className="absolute inset-0 pointer-events-none border-dashed border-2 border-amber-500/70"
            style={{
              top: pageInfo.crop.top * zoom,
              right: pageInfo.crop.right * zoom,
              bottom: pageInfo.crop.bottom * zoom,
              left: pageInfo.crop.left * zoom,
            }}
          />
        )}

        {/* Interactive Native Text Hit Targets for Edit Text / Snap Highlight / Redact */}
        {(activeTool === 'edit-text' ||
          activeTool === 'highlight' ||
          activeTool === 'underline' ||
          activeTool === 'strikeout' ||
          activeTool === 'redact') && (
          <div className="absolute inset-0 z-10">
            {textItems.map((item) => {
              const isHovered = hoveredTextId === item.id;
              return (
                <div
                  key={item.id}
                  onMouseEnter={() => setHoveredTextId(item.id)}
                  onMouseLeave={() => setHoveredTextId(null)}
                  onMouseDown={(e) => {
                    if (activeTool === 'edit-text') {
                      e.stopPropagation();
                      handleNativeTextClick(item);
                    }
                  }}
                  onClick={(e) => {
                    if (activeTool !== 'edit-text') {
                      e.stopPropagation();
                      handleNativeTextClick(item);
                    }
                  }}
                  title={activeTool === 'edit-text' ? `Edit: "${item.text}"` : item.text}
                  style={{
                    left: item.x * zoom,
                    top: item.y * zoom,
                    width: item.width * zoom,
                    height: item.height * zoom,
                  }}
                  className={`absolute transition-colors ${
                    activeTool === 'edit-text'
                      ? isHovered
                        ? 'border border-blue-500 bg-blue-500/10 cursor-text'
                        : 'border border-blue-400/20 hover:border-blue-500'
                      : isHovered
                        ? 'bg-amber-300/25 cursor-pointer'
                        : ''
                  }`}
                />
              );
            })}
          </div>
        )}

        {/* Search Match Highlights */}
        {searchMatches.length > 0 && (
          <div className="absolute inset-0 pointer-events-none z-10">
            {searchMatches.map((m) => {
              const isCurrent = m.id === activeMatchId;
              return (
                <div
                  key={m.id}
                  style={{
                    left: m.item.x * zoom,
                    top: m.item.y * zoom,
                    width: m.item.width * zoom,
                    height: m.item.height * zoom,
                  }}
                  className={`absolute rounded-[2px] ${
                    isCurrent
                      ? 'bg-orange-500/45 ring-2 ring-orange-600'
                      : 'bg-yellow-300/45'
                  }`}
                />
              );
            })}
          </div>
        )}

        {/* Live Watermark Preview */}
        {showWatermark && (
          <div className="absolute inset-0 overflow-hidden pointer-events-none z-20 flex items-center justify-center">
            {watermark.layout === 'center' ? (
              <div
                style={{
                  color: watermark.color,
                  opacity: watermark.opacity,
                  fontSize: watermark.fontSize * zoom,
                  transform: `rotate(${watermark.rotation}deg)`,
                }}
                className="font-bold tracking-wider whitespace-nowrap select-none"
              >
                {watermark.text}
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-12 w-full h-full p-8 place-items-center">
                {Array.from({ length: 9 }).map((_, idx) => (
                  <span
                    key={idx}
                    style={{
                      color: watermark.color,
                      opacity: watermark.opacity,
                      fontSize: Math.min(watermark.fontSize, 28) * zoom,
                      transform: `rotate(${watermark.rotation}deg)`,
                    }}
                    className="font-bold whitespace-nowrap select-none"
                  >
                    {watermark.text}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Live Header / Footer / Bates Preview */}
        {(headerFooter.enabled || headerFooter.batesEnabled) && (
          <div className="absolute inset-0 pointer-events-none z-20">
            {headerFooter.enabled && (
              <>
                <div
                  style={{
                    top: 12 * zoom,
                    left: 36 * zoom,
                    right: 36 * zoom,
                    fontSize: headerFooter.fontSize * zoom,
                    color: headerFooter.color,
                  }}
                  className="absolute flex items-center justify-between"
                >
                  <span>{formatHF(headerFooter.headerLeft)}</span>
                  <span>{formatHF(headerFooter.headerCenter)}</span>
                  <span>{formatHF(headerFooter.headerRight)}</span>
                </div>
                <div
                  style={{
                    bottom: 12 * zoom,
                    left: 36 * zoom,
                    right: 36 * zoom,
                    fontSize: headerFooter.fontSize * zoom,
                    color: headerFooter.color,
                  }}
                  className="absolute flex items-center justify-between"
                >
                  <span>{formatHF(headerFooter.footerLeft)}</span>
                  <span>{formatHF(headerFooter.footerCenter)}</span>
                  <span>{formatHF(headerFooter.footerRight)}</span>
                </div>
              </>
            )}
            {headerFooter.batesEnabled && (
              <div
                style={{
                  bottom: 28 * zoom,
                  right: 36 * zoom,
                  fontSize: 9 * zoom,
                }}
                className="absolute font-mono font-semibold text-slate-700"
              >
                {batesText}
              </div>
            )}
          </div>
        )}

        {/* Placed Overlays & Annotations */}
        <div className="absolute inset-0 z-30 pointer-events-none">
          {overlays.map((ov) => {
            const isSelected = ov.id === selectedOverlayId;
            const left = ov.x * zoom;
            const top = ov.y * zoom;
            const width = ov.width * zoom;
            const height = ov.height * zoom;
            const isInteractive = activeTool === 'select';

            return (
              <div
                key={ov.id}
                onMouseDown={(e) => {
                  if (ov.type === 'form-text' || ov.type === 'form-checkbox' || ov.type === 'form-dropdown') {
                    e.stopPropagation();
                    onSelectPage();
                    onSelectOverlay(ov.id);
                    return;
                  }
                  if (ov.type === 'note') {
                    e.stopPropagation();
                    onSelectPage();
                    onSelectOverlay(ov.id);
                    setOpenNoteId((cur) => (cur === ov.id ? null : ov.id));
                    return;
                  }
                  startMove(e, ov);
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  if (ov.type === 'text' || ov.type === 'edit-text' || ov.type === 'callout') {
                    setEditingTextId(ov.id);
                  } else if (ov.type === 'link') {
                    onOpenLinkTarget({
                      linkType: ov.linkType,
                      url: ov.url,
                      targetPage: ov.targetPage,
                    });
                  }
                }}
                style={{
                  left,
                  top,
                  width,
                  height,
                  opacity: ov.type === 'redact' ? 1 : ov.opacity,
                }}
                className={`absolute pointer-events-auto ${
                  isInteractive ? 'cursor-move' : 'pointer-events-none'
                } ${isSelected ? 'ring-2 ring-blue-600' : ''}`}
              >
                {/* Text / Edit-Text / Callout */}
                {(ov.type === 'text' || ov.type === 'edit-text' || ov.type === 'callout') && (
                  <div
                    style={{
                      backgroundColor:
                        ov.type === 'edit-text' || ov.maskOriginal
                          ? ov.backgroundColor || '#FFFFFF'
                          : ov.backgroundColor,
                      borderColor: ov.type === 'callout' ? ov.borderColor || '#D97706' : 'transparent',
                      borderWidth: ov.type === 'callout' ? Math.max(1, 1 * zoom) : 0,
                      borderStyle: 'solid',
                      fontFamily:
                        ov.fontFamily === 'TimesRoman'
                          ? 'Georgia, serif'
                          : ov.fontFamily === 'Courier'
                            ? '"JetBrains Mono", monospace'
                            : '"Public Sans", sans-serif',
                      fontSize: ov.fontSize * zoom,
                      fontWeight: ov.bold ? 700 : 400,
                      fontStyle: ov.italic ? 'italic' : 'normal',
                      color: ov.color,
                      textAlign: ov.align,
                      lineHeight: 1.25,
                    }}
                    className={`w-full h-full px-0.5 overflow-hidden ${
                      ov.type === 'callout' ? 'rounded p-1.5 shadow-sm' : ''
                    }`}
                  >
                    {editingTextId === ov.id ? (
                      <textarea
                        autoFocus
                        value={ov.text}
                        onMouseDown={(e) => e.stopPropagation()}
                        onChange={(e) => onUpdateOverlay(ov.id, { text: e.target.value }, false)}
                        onBlur={() => setEditingTextId(null)}
                        className="w-full h-full bg-transparent resize-none outline-none border border-blue-400/50"
                        style={{
                          fontFamily: 'inherit',
                          fontSize: 'inherit',
                          fontWeight: 'inherit',
                          fontStyle: 'inherit',
                          color: 'inherit',
                          textAlign: ov.align,
                        }}
                      />
                    ) : (
                      <div className="w-full h-full whitespace-pre-wrap break-words">
                        {ov.text}
                      </div>
                    )}
                  </div>
                )}

                {/* Highlight / Underline / Strikeout */}
                {ov.type === 'highlight' && (
                  <div
                    className="w-full h-full mix-blend-multiply"
                    style={{ backgroundColor: ov.color }}
                  />
                )}
                {ov.type === 'underline' && (
                  <div className="w-full h-full flex items-end">
                    <div className="w-full" style={{ height: Math.max(2, 2 * zoom), backgroundColor: ov.color }} />
                  </div>
                )}
                {ov.type === 'strikeout' && (
                  <div className="w-full h-full flex items-center">
                    <div className="w-full" style={{ height: Math.max(2, 2 * zoom), backgroundColor: ov.color }} />
                  </div>
                )}

                {/* Shapes */}
                {ov.type === 'rect' && (
                  <div
                    className="w-full h-full"
                    style={{
                      border: `${Math.max(1, ov.strokeWidth * zoom)}px solid ${ov.strokeColor}`,
                      backgroundColor: ov.fillOpacity > 0 ? ov.fillColor : 'transparent',
                      opacity: 1,
                    }}
                  />
                )}
                {ov.type === 'ellipse' && (
                  <div
                    className="w-full h-full rounded-full"
                    style={{
                      border: `${Math.max(1, ov.strokeWidth * zoom)}px solid ${ov.strokeColor}`,
                      backgroundColor: ov.fillOpacity > 0 ? ov.fillColor : 'transparent',
                    }}
                  />
                )}
                {(ov.type === 'line' || ov.type === 'arrow') && (
                  <svg className="w-full h-full overflow-visible">
                    <defs>
                      <marker
                        id={`arrow_${ov.id}`}
                        markerWidth="8"
                        markerHeight="8"
                        refX="6"
                        refY="3"
                        orient="auto"
                      >
                        <path d="M0,0 L0,6 L7,3 z" fill={ov.strokeColor} />
                      </marker>
                    </defs>
                    <line
                      x1={((ov.x1 ?? ov.x) - ov.x) * zoom}
                      y1={((ov.y1 ?? ov.y) - ov.y) * zoom}
                      x2={((ov.x2 ?? ov.x + ov.width) - ov.x) * zoom}
                      y2={((ov.y2 ?? ov.y + ov.height) - ov.y) * zoom}
                      stroke={ov.strokeColor}
                      strokeWidth={Math.max(1.5, ov.strokeWidth * zoom)}
                      strokeLinecap="round"
                      markerEnd={ov.type === 'arrow' ? `url(#arrow_${ov.id})` : undefined}
                    />
                  </svg>
                )}

                {/* Ink Freehand */}
                {ov.type === 'ink' && (
                  <svg className="w-full h-full overflow-visible">
                    <polyline
                      fill="none"
                      stroke={ov.strokeColor}
                      strokeWidth={Math.max(1.5, ov.strokeWidth * zoom)}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      points={ov.points
                        .map((p) => `${(p.x - ov.x) * zoom},${(p.y - ov.y) * zoom}`)
                        .join(' ')}
                    />
                  </svg>
                )}

                {/* Image / Signature */}
                {(ov.type === 'image' || ov.type === 'signature') && (
                  <img
                    src={ov.dataUrl}
                    alt={ov.label || ov.type}
                    referrerPolicy="no-referrer"
                    draggable={false}
                    className="w-full h-full object-contain pointer-events-none"
                  />
                )}

                {/* Stamp */}
                {ov.type === 'stamp' && (
                  <div
                    style={{
                      borderColor: ov.color,
                      color: ov.color,
                      backgroundColor: `${ov.color}14`,
                    }}
                    className="w-full h-full border-2 rounded flex flex-col items-center justify-center px-1 text-center"
                  >
                    <span
                      style={{ fontSize: Math.max(9, Math.min(18, ov.height * 0.36)) * zoom }}
                      className="font-bold tracking-widest leading-none"
                    >
                      {ov.label}
                    </span>
                    {ov.sublabel && (
                      <span
                        style={{ fontSize: Math.max(6, 7.5 * zoom) }}
                        className="mt-0.5 opacity-85 truncate max-w-full"
                      >
                        {ov.sublabel}
                      </span>
                    )}
                  </div>
                )}

                {/* Redaction Box */}
                {ov.type === 'redact' && (
                  <div
                    className={`w-full h-full flex items-center justify-center text-[10px] font-mono ${
                      ov.applied
                        ? 'bg-black text-black'
                        : 'bg-black/80 border-2 border-dashed border-red-500 text-red-200'
                    }`}
                    title={ov.applied ? 'Redaction Applied' : 'Marked for Redaction (click Apply Redactions)'}
                  >
                    {!ov.applied && width > 56 && <span className="truncate px-1">REDACT</span>}
                  </div>
                )}

                {/* Hyperlink Hotspot */}
                {ov.type === 'link' && (
                  <div
                    className="w-full h-full border border-dashed border-blue-600 bg-blue-500/10 flex items-start justify-end p-0.5 group"
                    title={ov.linkType === 'url' ? `Link: ${ov.url} (double-click to open)` : `Go to Page ${ov.targetPage}`}
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenLinkTarget({
                          linkType: ov.linkType,
                          url: ov.url,
                          targetPage: ov.targetPage,
                        });
                      }}
                      className="p-0.5 rounded bg-blue-600 text-white opacity-80 hover:opacity-100"
                    >
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  </div>
                )}

                {/* Sticky Note */}
                {ov.type === 'note' && (
                  <div className="relative w-full h-full">
                    <div
                      style={{ backgroundColor: ov.color }}
                      className="w-full h-full rounded shadow border border-amber-700/50 flex items-center justify-center text-amber-950 cursor-pointer"
                      title={ov.text || 'Sticky Note'}
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                    </div>
                    {openNoteId === ov.id && (
                      <div
                        onMouseDown={(e) => e.stopPropagation()}
                        className="absolute left-7 top-0 w-64 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg shadow-xl p-3 z-50 text-left"
                      >
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                            Review Note
                          </span>
                          <button
                            type="button"
                            onClick={() => onDeleteOverlay(ov.id)}
                            className="text-slate-400 hover:text-red-600"
                            title="Delete note"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <textarea
                          rows={3}
                          value={ov.text}
                          placeholder="Add review comment..."
                          onChange={(e) => onUpdateOverlay(ov.id, { text: e.target.value }, false)}
                          className="w-full text-xs p-2 rounded border border-slate-200 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-100 outline-none focus:border-blue-500"
                        />
                        {ov.replies.length > 0 && (
                          <div className="mt-2 space-y-1.5 max-h-24 overflow-y-auto">
                            {ov.replies.map((rep) => (
                              <div
                                key={rep.id}
                                className="text-[11px] bg-slate-100 dark:bg-slate-700/60 rounded px-2 py-1 text-slate-700 dark:text-slate-200"
                              >
                                <span className="font-semibold">{rep.author}: </span>
                                {rep.text}
                              </div>
                            ))}
                          </div>
                        )}
                        <div className="mt-2 flex gap-1.5">
                          <input
                            type="text"
                            value={noteReplyDraft}
                            onChange={(e) => setNoteReplyDraft(e.target.value)}
                            placeholder="Reply..."
                            className="flex-1 text-xs px-2 py-1 rounded border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              if (!noteReplyDraft.trim()) return;
                              onUpdateOverlay(ov.id, {
                                replies: [
                                  ...ov.replies,
                                  {
                                    id: uid('rep'),
                                    author: 'Reviewer',
                                    text: noteReplyDraft.trim(),
                                    createdAt: new Date().toISOString(),
                                  },
                                ],
                              });
                              setNoteReplyDraft('');
                            }}
                            className="px-2 py-1 text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 rounded"
                          >
                            Post
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Interactive AcroForm Fields */}
                {ov.type === 'form-text' && (
                  <div className="w-full h-full flex items-center bg-blue-50/90 border border-blue-400 rounded-[2px]">
                    <input
                      type="text"
                      value={ov.value}
                      placeholder={ov.placeholder}
                      onMouseDown={(e) => e.stopPropagation()}
                      onChange={(e) => onUpdateOverlay(ov.id, { value: e.target.value }, false)}
                      style={{ fontSize: ov.fontSize * zoom }}
                      className="w-full h-full px-1.5 bg-transparent text-slate-900 outline-none"
                    />
                  </div>
                )}

                {ov.type === 'form-checkbox' && (
                  <button
                    type="button"
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={() => onUpdateOverlay(ov.id, { checked: !ov.checked })}
                    className={`w-full h-full rounded-[2px] border flex items-center justify-center ${
                      ov.checked
                        ? 'bg-blue-600 border-blue-700 text-white'
                        : 'bg-white border-slate-500 text-transparent'
                    }`}
                  >
                    <Check className="w-3/4 h-3/4 stroke-[3]" />
                  </button>
                )}

                {ov.type === 'form-dropdown' && (
                  <select
                    value={ov.value}
                    onMouseDown={(e) => e.stopPropagation()}
                    onChange={(e) => onUpdateOverlay(ov.id, { value: e.target.value })}
                    style={{ fontSize: Math.max(9, 10 * zoom) }}
                    className="w-full h-full px-1 bg-blue-50/90 border border-blue-400 rounded-[2px] text-slate-900 outline-none"
                  >
                    {ov.options.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                )}

                {/* Selection Resize Handles */}
                {isSelected && isInteractive && (
                  <>
                    {handles.map((h) => {
                      const posClass =
                        h === 'nw'
                          ? '-top-1.5 -left-1.5 cursor-nwse-resize'
                          : h === 'n'
                            ? '-top-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize'
                            : h === 'ne'
                              ? '-top-1.5 -right-1.5 cursor-nesw-resize'
                              : h === 'e'
                                ? 'top-1/2 -right-1.5 -translate-y-1/2 cursor-ew-resize'
                                : h === 'se'
                                  ? '-bottom-1.5 -right-1.5 cursor-nwse-resize'
                                  : h === 's'
                                    ? '-bottom-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize'
                                    : h === 'sw'
                                      ? '-bottom-1.5 -left-1.5 cursor-nesw-resize'
                                      : 'top-1/2 -left-1.5 -translate-y-1/2 cursor-ew-resize';
                      return (
                        <div
                          key={h}
                          onMouseDown={(e) => startResize(e, ov, h)}
                          className={`absolute w-2.5 h-2.5 bg-white border-2 border-blue-600 rounded-[1px] z-40 ${posClass}`}
                        />
                      );
                    })}
                    {/* Quick floating delete handle */}
                    <button
                      type="button"
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteOverlay(ov.id);
                      }}
                      title="Delete selected item"
                      className="absolute -top-7 right-0 px-1.5 py-0.5 rounded bg-slate-900 text-white text-[10px] flex items-center gap-1 shadow hover:bg-red-600 transition-colors"
                    >
                      <Trash2 className="w-3 h-3" />
                      Delete
                    </button>
                  </>
                )}
              </div>
            );
          })}
        </div>

        {/* Live Drawing Preview Layer */}
        {(drawDraft || inkDraft) && (
          <svg
            width={displayWidth}
            height={displayHeight}
            className="absolute inset-0 pointer-events-none z-40"
          >
            {inkDraft && inkDraft.length > 1 && (
              <polyline
                fill="none"
                stroke={toolDefaults.strokeColor}
                strokeWidth={toolDefaults.strokeWidth * zoom}
                strokeLinecap="round"
                strokeLinejoin="round"
                points={inkDraft.map((p) => `${p.x * zoom},${p.y * zoom}`).join(' ')}
              />
            )}
            {drawDraft && (activeTool === 'line' || activeTool === 'arrow') && (
              <line
                x1={drawDraft.startX * zoom}
                y1={drawDraft.startY * zoom}
                x2={drawDraft.currX * zoom}
                y2={drawDraft.currY * zoom}
                stroke={toolDefaults.strokeColor}
                strokeWidth={toolDefaults.strokeWidth * zoom}
                strokeDasharray="4 3"
              />
            )}
            {drawDraft && activeTool !== 'line' && activeTool !== 'arrow' && (
              <rect
                x={Math.min(drawDraft.startX, drawDraft.currX) * zoom}
                y={Math.min(drawDraft.startY, drawDraft.currY) * zoom}
                width={Math.abs(drawDraft.currX - drawDraft.startX) * zoom}
                height={Math.abs(drawDraft.currY - drawDraft.startY) * zoom}
                rx={activeTool === 'ellipse' ? 9999 : 2}
                fill={
                  activeTool === 'highlight'
                    ? toolDefaults.highlightColor
                    : activeTool === 'redact'
                      ? '#000000'
                      : 'rgba(37, 99, 235, 0.08)'
                }
                fillOpacity={activeTool === 'highlight' ? 0.38 : activeTool === 'redact' ? 0.75 : 1}
                stroke={activeTool === 'redact' ? '#DC2626' : '#2563EB'}
                strokeWidth={1.5}
                strokeDasharray="4 3"
              />
            )}
          </svg>
        )}
      </div>
    </div>
  );
};
