import React, { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  Check,
  Code,
  Copy,
  Download,
  Eraser,
  FilePlus,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Layers,
  MonitorDown,
  PackageCheck,
  PenTool,
  RotateCcw,
  RotateCw,
  Scissors,
  ShieldAlert,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { downloadCloudflarePagesZip, triggerSignetInstall } from './PWAInstallButton';
import type {
  DocumentMetadata,
  HeaderFooterConfig,
  PdfDocumentState,
  PdfPageInfo,
  SavedSignature,
  StampPreset,
  WatermarkConfig,
} from '../types/pdf';
import { PAGE_PRESETS, uid } from '../utils/pdfEngine';

/* ---------- Shared Modal Shell ---------- */
const ModalShell: React.FC<{
  title: string;
  subtitle?: string;
  maxWidth?: string;
  onClose: () => void;
  children: React.ReactNode;
}> = ({ title, subtitle, maxWidth = 'max-w-lg', onClose, children }) => (
  <div
    className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-[2px] flex items-center justify-center p-4"
    onMouseDown={onClose}
  >
    <div
      onMouseDown={(e) => e.stopPropagation()}
      className={`w-full ${maxWidth} bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]`}
    >
      <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">{title}</h2>
          {subtitle && (
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="p-5 overflow-y-auto studio-scroll">{children}</div>
    </div>
  </div>
);

/* ---------- 1. Signature Pad Modal ---------- */
export const SignaturePadModal: React.FC<{
  savedSignatures: SavedSignature[];
  onSaveSignature: (sig: SavedSignature) => void;
  onDeleteSavedSignature: (id: string) => void;
  onInsertSignature: (dataUrl: string, label: string) => void;
  onClose: () => void;
}> = ({
  savedSignatures,
  onSaveSignature,
  onDeleteSavedSignature,
  onInsertSignature,
  onClose,
}) => {
  const [mode, setMode] = useState<'draw' | 'type' | 'upload' | 'saved'>('draw');
  const [inkColor, setInkColor] = useState('#0F172A');
  const [typedName, setTypedName] = useState('Alex Mercer');
  const [saveToLibrary, setSaveToLibrary] = useState(true);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);

  const clearCanvas = () => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    ctx?.clearRect(0, 0, c.width, c.height);
  };

  const getPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * e.currentTarget.width,
      y: ((e.clientY - rect.top) / rect.height) * e.currentTarget.height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    drawingRef.current = true;
    const pos = getPos(e);
    ctx.beginPath();
    ctx.moveTo(pos.x, pos.y);
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const c = canvasRef.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    const pos = getPos(e);
    ctx.lineTo(pos.x, pos.y);
    ctx.stroke();
  };

  const handlePointerUp = () => {
    drawingRef.current = false;
  };

  const handleInsertDrawn = () => {
    const c = canvasRef.current;
    if (!c) return;
    const dataUrl = c.toDataURL('image/png');
    if (saveToLibrary) {
      onSaveSignature({
        id: uid('sig'),
        name: 'Drawn Signature',
        dataUrl,
        createdAt: new Date().toISOString(),
      });
    }
    onInsertSignature(dataUrl, 'Signature');
  };

  const handleInsertTyped = () => {
    if (!typedName.trim()) return;
    const c = document.createElement('canvas');
    c.width = 480;
    c.height = 140;
    const ctx = c.getContext('2d')!;
    ctx.font = '600 64px "Caveat", cursive';
    ctx.fillStyle = inkColor;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillText(typedName.trim(), 240, 74);
    const dataUrl = c.toDataURL('image/png');
    if (saveToLibrary) {
      onSaveSignature({
        id: uid('sig'),
        name: typedName.trim(),
        dataUrl,
        createdAt: new Date().toISOString(),
      });
    }
    onInsertSignature(dataUrl, typedName.trim());
  };

  const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      if (saveToLibrary) {
        onSaveSignature({
          id: uid('sig'),
          name: file.name,
          dataUrl,
          createdAt: new Date().toISOString(),
        });
      }
      onInsertSignature(dataUrl, file.name);
    };
    reader.readAsDataURL(file);
  };

  return (
    <ModalShell
      title="Fill & Sign — Add Signature"
      subtitle="Draw, type, upload, or select a saved digital signature."
      maxWidth="max-w-xl"
      onClose={onClose}
    >
      <div className="space-y-4">
        <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs">
          {(
            [
              { id: 'draw', label: 'Draw' },
              { id: 'type', label: 'Type' },
              { id: 'upload', label: 'Upload' },
              { id: 'saved', label: `Saved (${savedSignatures.length})` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setMode(t.id)}
              className={`py-1.5 rounded-md font-medium transition-colors whitespace-nowrap ${
                mode === t.id
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {(mode === 'draw' || mode === 'type') && (
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              <span>Ink Color</span>
              {['#0F172A', '#1D4ED8', '#DC2626'].map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setInkColor(c)}
                  style={{ backgroundColor: c }}
                  className={`w-5 h-5 rounded-full border-2 ${
                    inkColor === c ? 'border-blue-500 scale-110' : 'border-transparent'
                  }`}
                />
              ))}
            </div>
            <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={saveToLibrary}
                onChange={(e) => setSaveToLibrary(e.target.checked)}
                className="rounded border-slate-300 text-red-600"
              />
              Save for reuse
            </label>
          </div>
        )}

        {mode === 'draw' && (
          <div className="space-y-3">
            <div className="relative rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 overflow-hidden">
              <canvas
                ref={canvasRef}
                width={520}
                height={180}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerLeave={handlePointerUp}
                className="w-full h-[180px] cursor-crosshair touch-none"
              />
              <div className="absolute bottom-6 left-8 right-8 border-b border-dashed border-slate-300 dark:border-slate-700 pointer-events-none" />
              <button
                type="button"
                onClick={clearCanvas}
                className="absolute top-2.5 right-2.5 px-2.5 py-1 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 flex items-center gap-1 hover:text-slate-900"
              >
                <Eraser className="w-3.5 h-3.5" />
                Clear
              </button>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleInsertDrawn}
                className="px-4 py-2 text-xs font-medium rounded-lg bg-red-600 hover:bg-red-700 text-white"
              >
                Place Signature
              </button>
            </div>
          </div>
        )}

        {mode === 'type' && (
          <div className="space-y-3">
            <input
              type="text"
              value={typedName}
              onChange={(e) => setTypedName(e.target.value)}
              placeholder="Type your full name..."
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 outline-none focus:border-red-500"
            />
            <div className="h-32 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 flex items-center justify-center px-4">
              <span
                style={{ fontFamily: '"Caveat", cursive', color: inkColor }}
                className="text-5xl select-none truncate"
              >
                {typedName || 'Your Signature'}
              </span>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleInsertTyped}
                className="px-4 py-2 text-xs font-medium rounded-lg bg-red-600 hover:bg-red-700 text-white"
              >
                Place Signature
              </button>
            </div>
          </div>
        )}

        {mode === 'upload' && (
          <label className="flex flex-col items-center justify-center h-44 rounded-lg border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-red-500 cursor-pointer bg-slate-50 dark:bg-slate-950/50 text-center p-4">
            <Upload className="w-7 h-7 text-slate-400 mb-2" />
            <span className="text-sm font-medium text-slate-700 dark:text-slate-200">
              Upload transparent PNG or JPEG signature
            </span>
            <span className="text-xs text-slate-500 mt-1">Click to choose image file</span>
            <input type="file" accept="image/png,image/jpeg" className="hidden" onChange={handleUpload} />
          </label>
        )}

        {mode === 'saved' && (
          <div className="space-y-2 max-h-64 overflow-y-auto">
            {savedSignatures.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-8">
                No saved signatures yet. Draw or type one with "Save for reuse" checked.
              </p>
            ) : (
              savedSignatures.map((sig) => (
                <div
                  key={sig.id}
                  className="flex items-center justify-between p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-slate-300"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={sig.dataUrl}
                      alt={sig.name}
                      referrerPolicy="no-referrer"
                      className="h-10 w-28 object-contain bg-white rounded border border-slate-200 p-1"
                    />
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-200 truncate">
                      {sig.name}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onInsertSignature(sig.dataUrl, sig.name)}
                      className="px-3 py-1.5 rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium"
                    >
                      Use
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteSavedSignature(sig.id)}
                      className="p-1.5 rounded text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </ModalShell>
  );
};

/* ---------- 2. Organize Pages Studio Modal ---------- */
const OrgThumb: React.FC<{
  page: PdfPageInfo;
  index: number;
  pdfJsDoc: PDFDocumentProxy | null;
}> = ({ page, index, pdfJsDoc }) => {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    let cancel = false;
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const w = 150;
    const rot = page.rotation === 90 || page.rotation === 270;
    const pw = rot ? page.height : page.width;
    const ph = rot ? page.width : page.height;
    const scale = w / pw;
    c.width = w;
    c.height = Math.round(ph * scale);
    if (page.sourceIndex <= 0 || !pdfJsDoc) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, c.width, c.height);
      return;
    }
    (async () => {
      try {
        const p = await pdfJsDoc.getPage(page.sourceIndex);
        if (cancel) return;
        const vp = p.getViewport({ scale, rotation: (p.rotate + page.rotation) % 360 });
        await p.render({ canvasContext: ctx, viewport: vp, canvas: c }).promise;
      } catch {
        // ignore
      }
    })();
    return () => {
      cancel = true;
    };
  }, [pdfJsDoc, page.sourceIndex, page.rotation, page.width, page.height]);

  return <canvas ref={ref} className="bg-white border border-slate-200 dark:border-slate-700 shadow-xs mx-auto" />;
};

export const OrganizePagesModal: React.FC<{
  docState: PdfDocumentState;
  pdfJsDoc: PDFDocumentProxy | null;
  onReorder: (fromIdx: number, toIdx: number) => void;
  onRotate: (idx: number, delta: number) => void;
  onDuplicate: (idx: number) => void;
  onDelete: (idx: number) => void;
  onInsertBlank: (afterIdx: number) => void;
  onMergeFile: (file: File) => void;
  onSplitExtract: (rangeStr: string) => void;
  onClose: () => void;
}> = ({
  docState,
  pdfJsDoc,
  onReorder,
  onRotate,
  onDuplicate,
  onDelete,
  onInsertBlank,
  onMergeFile,
  onSplitExtract,
  onClose,
}) => {
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [splitRange, setSplitRange] = useState(`1-${docState.pages.length}`);

  return (
    <ModalShell
      title="Organize Pages"
      subtitle="Drag pages to reorder, rotate, insert blank sheets, merge another PDF, or split/extract ranges."
      maxWidth="max-w-5xl"
      onClose={onClose}
    >
      <div className="space-y-5">
        {/* Top Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onInsertBlank(docState.pages.length - 1)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5"
            >
              <FilePlus className="w-3.5 h-3.5" />
              Insert Blank Page
            </button>
            <label className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5 cursor-pointer">
              <Layers className="w-3.5 h-3.5" />
              Merge PDF
              <input
                type="file"
                accept=".pdf,application/pdf"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) onMergeFile(f);
                  e.target.value = '';
                }}
              />
            </label>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-500">Extract range:</span>
            <input
              type="text"
              value={splitRange}
              onChange={(e) => setSplitRange(e.target.value)}
              placeholder="e.g. 1-2, 4"
              className="w-28 px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
            />
            <button
              type="button"
              onClick={() => onSplitExtract(splitRange)}
              className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium flex items-center gap-1.5"
            >
              <Scissors className="w-3.5 h-3.5" />
              Extract New PDF
            </button>
          </div>
        </div>

        {/* Page Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
          {docState.pages.map((p, idx) => (
            <div
              key={p.id}
              draggable
              onDragStart={() => setDragIdx(idx)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (dragIdx !== null && dragIdx !== idx) onReorder(dragIdx, idx);
                setDragIdx(null);
              }}
              className="group rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-2.5 flex flex-col gap-2 cursor-grab active:cursor-grabbing hover:border-slate-300 dark:hover:border-slate-600"
            >
              <div className="flex items-center justify-between text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                <span>Page {idx + 1}</span>
                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => onRotate(idx, -90)}
                    title="Rotate Left"
                    className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700"
                  >
                    <RotateCcw className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onRotate(idx, 90)}
                    title="Rotate Right"
                    className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700"
                  >
                    <RotateCw className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDuplicate(idx)}
                    title="Duplicate"
                    className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700"
                  >
                    <Copy className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(idx)}
                    title="Delete"
                    className="p-1 rounded hover:bg-red-100 dark:hover:bg-red-950 hover:text-red-600"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
              <OrgThumb page={p} index={idx} pdfJsDoc={pdfJsDoc} />
            </div>
          ))}
        </div>
      </div>
    </ModalShell>
  );
};

/* ---------- 3. Watermark Modal ---------- */
export const WatermarkModal: React.FC<{
  config: WatermarkConfig;
  onApply: (next: WatermarkConfig) => void;
  onClose: () => void;
}> = ({ config, onApply, onClose }) => {
  const [draft, setDraft] = useState<WatermarkConfig>(config);

  return (
    <ModalShell
      title="Watermark Studio"
      subtitle="Apply diagonal or tiled text watermarks across selected pages."
      onClose={onClose}
    >
      <div className="space-y-4 text-xs">
        <label className="flex items-center justify-between p-3 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer">
          <span className="font-medium text-slate-800 dark:text-slate-100">Enable Watermark</span>
          <input
            type="checkbox"
            checked={draft.enabled}
            onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })}
            className="rounded border-slate-300 text-red-600"
          />
        </label>

        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2">
            <label className="block text-slate-600 dark:text-slate-300 mb-1">Watermark Text</label>
            <input
              type="text"
              value={draft.text}
              onChange={(e) => setDraft({ ...draft, text: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-slate-600 dark:text-slate-300 mb-1">Layout</label>
            <select
              value={draft.layout}
              onChange={(e) => setDraft({ ...draft, layout: e.target.value as 'center' | 'tiled' })}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
            >
              <option value="center">Centered Diagonal</option>
              <option value="tiled">Tiled Pattern</option>
            </select>
          </div>
          <div>
            <label className="block text-slate-600 dark:text-slate-300 mb-1">Pages (e.g. all or 1-3)</label>
            <input
              type="text"
              value={draft.pageRange}
              onChange={(e) => setDraft({ ...draft, pageRange: e.target.value })}
              className="w-full px-3 py-2 font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-slate-600 dark:text-slate-300 mb-1">
              Font Size ({draft.fontSize}pt)
            </label>
            <input
              type="range"
              min={18}
              max={96}
              value={draft.fontSize}
              onChange={(e) => setDraft({ ...draft, fontSize: Number(e.target.value) })}
              className="w-full"
            />
          </div>
          <div>
            <label className="block text-slate-600 dark:text-slate-300 mb-1">
              Opacity ({Math.round(draft.opacity * 100)}%)
            </label>
            <input
              type="range"
              min={5}
              max={75}
              value={Math.round(draft.opacity * 100)}
              onChange={(e) => setDraft({ ...draft, opacity: Number(e.target.value) / 100 })}
              className="w-full"
            />
          </div>
          <div>
            <label className="block text-slate-600 dark:text-slate-300 mb-1">
              Rotation ({draft.rotation}°)
            </label>
            <input
              type="range"
              min={-90}
              max={90}
              value={draft.rotation}
              onChange={(e) => setDraft({ ...draft, rotation: Number(e.target.value) })}
              className="w-full"
            />
          </div>
          <div>
            <label className="block text-slate-600 dark:text-slate-300 mb-1">Color</label>
            <input
              type="color"
              value={draft.color}
              onChange={(e) => setDraft({ ...draft, color: e.target.value })}
              className="w-full h-9 rounded border border-slate-200 dark:border-slate-700 cursor-pointer"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-medium"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onApply(draft);
              onClose();
            }}
            className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white font-medium"
          >
            Apply Watermark
          </button>
        </div>
      </div>
    </ModalShell>
  );
};

/* ---------- 4. Header, Footer & Bates Numbering Modal ---------- */
export const HeaderFooterModal: React.FC<{
  config: HeaderFooterConfig;
  onApply: (next: HeaderFooterConfig) => void;
  onClose: () => void;
}> = ({ config, onApply, onClose }) => {
  const [draft, setDraft] = useState<HeaderFooterConfig>(config);

  return (
    <ModalShell
      title="Headers, Footers & Bates Numbering"
      subtitle="Use <<Page>>, <<Total>>, and <<Date>> tokens for dynamic numbering."
      maxWidth="max-w-xl"
      onClose={onClose}
    >
      <div className="space-y-4 text-xs">
        <label className="flex items-center justify-between p-3 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer">
          <span className="font-medium text-slate-800 dark:text-slate-100">Enable Headers & Footers</span>
          <input
            type="checkbox"
            checked={draft.enabled}
            onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })}
            className="rounded border-slate-300 text-red-600"
          />
        </label>

        <div className="grid grid-cols-3 gap-2.5">
          <div>
            <label className="block text-slate-500 mb-1">Header Left</label>
            <input
              type="text"
              value={draft.headerLeft}
              onChange={(e) => setDraft({ ...draft, headerLeft: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-slate-500 mb-1">Header Center</label>
            <input
              type="text"
              value={draft.headerCenter}
              onChange={(e) => setDraft({ ...draft, headerCenter: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-slate-500 mb-1">Header Right</label>
            <input
              type="text"
              value={draft.headerRight}
              onChange={(e) => setDraft({ ...draft, headerRight: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-slate-500 mb-1">Footer Left</label>
            <input
              type="text"
              value={draft.footerLeft}
              onChange={(e) => setDraft({ ...draft, footerLeft: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-slate-500 mb-1">Footer Center</label>
            <input
              type="text"
              value={draft.footerCenter}
              onChange={(e) => setDraft({ ...draft, footerCenter: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-slate-500 mb-1">Footer Right</label>
            <input
              type="text"
              value={draft.footerRight}
              onChange={(e) => setDraft({ ...draft, footerRight: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>

        <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <label className="flex items-center justify-between cursor-pointer">
            <span className="font-medium text-slate-800 dark:text-slate-100">
              Enable Legal Bates Numbering
            </span>
            <input
              type="checkbox"
              checked={draft.batesEnabled}
              onChange={(e) => setDraft({ ...draft, batesEnabled: e.target.checked })}
              className="rounded border-slate-300 text-red-600"
            />
          </label>
          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="block text-slate-500 mb-1">Prefix</label>
              <input
                type="text"
                value={draft.batesPrefix}
                onChange={(e) => setDraft({ ...draft, batesPrefix: e.target.value })}
                className="w-full px-2.5 py-1.5 font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Start Number</label>
              <input
                type="number"
                min={1}
                value={draft.batesStart}
                onChange={(e) => setDraft({ ...draft, batesStart: Math.max(1, Number(e.target.value)) })}
                className="w-full px-2.5 py-1.5 font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Digits</label>
              <input
                type="number"
                min={3}
                max={10}
                value={draft.batesDigits}
                onChange={(e) =>
                  setDraft({ ...draft, batesDigits: Math.max(3, Math.min(10, Number(e.target.value))) })
                }
                className="w-full px-2.5 py-1.5 font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 font-medium"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onApply(draft);
              onClose();
            }}
            className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white font-medium"
          >
            Apply Settings
          </button>
        </div>
      </div>
    </ModalShell>
  );
};

/* ---------- 5. Stamp Picker Modal ---------- */
const STAMP_PRESETS: Array<{ label: StampPreset; color: string }> = [
  { label: 'APPROVED', color: '#16A34A' },
  { label: 'CONFIDENTIAL', color: '#DC2626' },
  { label: 'DRAFT', color: '#D97706' },
  { label: 'FINAL', color: '#2563EB' },
  { label: 'REVIEWED', color: '#0D9488' },
  { label: 'VOID', color: '#475569' },
  { label: 'TOP SECRET', color: '#991B1B' },
];

export const StampPickerModal: React.FC<{
  onInsertStamp: (label: string, sublabel: string, color: string) => void;
  onClose: () => void;
}> = ({ onInsertStamp, onClose }) => {
  const [customText, setCustomText] = useState('VERIFIED');
  const [customColor, setCustomColor] = useState('#2563EB');
  const [includeTimestamp, setIncludeTimestamp] = useState(true);

  const sub = includeTimestamp
    ? `By Reviewer · ${new Date().toLocaleDateString()}`
    : '';

  return (
    <ModalShell
      title="Apply Document Stamp"
      subtitle="Select a standard workflow stamp or create a custom dynamic stamp."
      onClose={onClose}
    >
      <div className="space-y-4 text-xs">
        <label className="flex items-center gap-2 text-slate-600 dark:text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={includeTimestamp}
            onChange={(e) => setIncludeTimestamp(e.target.checked)}
            className="rounded border-slate-300 text-red-600"
          />
          Include reviewer & date line
        </label>

        <div className="grid grid-cols-2 gap-2.5">
          {STAMP_PRESETS.map((st) => (
            <button
              key={st.label}
              type="button"
              onClick={() => onInsertStamp(st.label, sub, st.color)}
              style={{ borderColor: st.color, color: st.color, backgroundColor: `${st.color}12` }}
              className="border-2 rounded-lg py-3 px-3 text-center hover:scale-[1.01] transition-transform"
            >
              <div className="font-bold tracking-widest text-sm">{st.label}</div>
              {sub && <div className="text-[10px] opacity-80 mt-0.5">{sub}</div>}
            </button>
          ))}
        </div>

        <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
          <label className="block font-medium text-slate-700 dark:text-slate-200">Custom Stamp</label>
          <div className="flex gap-2">
            <input
              type="text"
              value={customText}
              onChange={(e) => setCustomText(e.target.value.toUpperCase())}
              className="flex-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-bold tracking-wider"
            />
            <input
              type="color"
              value={customColor}
              onChange={(e) => setCustomColor(e.target.value)}
              className="w-10 h-9 rounded border border-slate-200 dark:border-slate-700 cursor-pointer"
            />
            <button
              type="button"
              onClick={() => {
                if (!customText.trim()) return;
                onInsertStamp(customText.trim(), sub, customColor);
              }}
              className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-medium"
            >
              Place
            </button>
          </div>
        </div>
      </div>
    </ModalShell>
  );
};

/* ---------- 6. Hyperlink Modal ---------- */
export const LinkEditorModal: React.FC<{
  totalPages: number;
  onSave: (linkType: 'url' | 'page', url: string, targetPage: number) => void;
  onClose: () => void;
}> = ({ totalPages, onSave, onClose }) => {
  const [linkType, setLinkType] = useState<'url' | 'page'>('url');
  const [url, setUrl] = useState('https://example.com');
  const [targetPage, setTargetPage] = useState(1);

  return (
    <ModalShell title="Insert Hyperlink" subtitle="Make the selected region clickable in exported PDFs." onClose={onClose}>
      <div className="space-y-4 text-xs">
        <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => setLinkType('url')}
            className={`py-1.5 rounded font-medium ${
              linkType === 'url' ? 'bg-white dark:bg-slate-700 shadow-xs' : 'text-slate-500'
            }`}
          >
            Web URL
          </button>
          <button
            type="button"
            onClick={() => setLinkType('page')}
            className={`py-1.5 rounded font-medium ${
              linkType === 'page' ? 'bg-white dark:bg-slate-700 shadow-xs' : 'text-slate-500'
            }`}
          >
            Go to Page
          </button>
        </div>

        {linkType === 'url' ? (
          <div>
            <label className="block text-slate-600 dark:text-slate-300 mb-1">Destination URL</label>
            <input
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
          </div>
        ) : (
          <div>
            <label className="block text-slate-600 dark:text-slate-300 mb-1">
              Target Page (1–{totalPages})
            </label>
            <input
              type="number"
              min={1}
              max={totalPages}
              value={targetPage}
              onChange={(e) =>
                setTargetPage(Math.max(1, Math.min(totalPages, Number(e.target.value))))
              }
              className="w-full px-3 py-2 font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
          </div>
        )}

        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700">
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onSave(linkType, url, targetPage)}
            className="px-4 py-2 rounded-lg bg-red-600 text-white font-medium"
          >
            Add Link
          </button>
        </div>
      </div>
    </ModalShell>
  );
};

/* ---------- 7. Crop Page Modal ---------- */
export const CropPageModal: React.FC<{
  currentCrop?: { top: number; right: number; bottom: number; left: number };
  onApply: (crop: { top: number; right: number; bottom: number; left: number }, allPages: boolean) => void;
  onClose: () => void;
}> = ({ currentCrop, onApply, onClose }) => {
  const [top, setTop] = useState(currentCrop?.top ?? 18);
  const [right, setRight] = useState(currentCrop?.right ?? 18);
  const [bottom, setBottom] = useState(currentCrop?.bottom ?? 18);
  const [left, setLeft] = useState(currentCrop?.left ?? 18);
  const [allPages, setAllPages] = useState(false);

  return (
    <ModalShell
      title="Crop Page Margins"
      subtitle="Trim margins in PDF points (72 pt = 1 inch). Previewed with dashed border and applied on export."
      onClose={onClose}
    >
      <div className="space-y-4 text-xs">
        <div className="grid grid-cols-2 gap-3">
          {[
            { label: 'Top (pt)', val: top, set: setTop },
            { label: 'Right (pt)', val: right, set: setRight },
            { label: 'Bottom (pt)', val: bottom, set: setBottom },
            { label: 'Left (pt)', val: left, set: setLeft },
          ].map((m) => (
            <div key={m.label}>
              <label className="block text-slate-600 dark:text-slate-300 mb-1">{m.label}</label>
              <input
                type="number"
                min={0}
                max={240}
                value={m.val}
                onChange={(e) => m.set(Math.max(0, Number(e.target.value)))}
                className="w-full px-3 py-2 font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
          ))}
        </div>
        <label className="flex items-center gap-2 text-slate-600 dark:text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={allPages}
            onChange={(e) => setAllPages(e.target.checked)}
            className="rounded border-slate-300 text-red-600"
          />
          Apply crop margins to all pages
        </label>
        <div className="flex justify-between pt-2">
          <button
            type="button"
            onClick={() => {
              onApply({ top: 0, right: 0, bottom: 0, left: 0 }, allPages);
              onClose();
            }}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600"
          >
            Reset Crop
          </button>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700">
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                onApply({ top, right, bottom, left }, allPages);
                onClose();
              }}
              className="px-4 py-2 rounded-lg bg-red-600 text-white font-medium"
            >
              Apply Crop
            </button>
          </div>
        </div>
      </div>
    </ModalShell>
  );
};

/* ---------- 8. Metadata & Paper Background Modal ---------- */
export const PropertiesModal: React.FC<{
  metadata: DocumentMetadata;
  backgroundTint: string;
  onSave: (meta: DocumentMetadata, bgTint: string) => void;
  onClose: () => void;
}> = ({ metadata, backgroundTint, onSave, onClose }) => {
  const [draft, setDraft] = useState<DocumentMetadata>(metadata);
  const [tint, setTint] = useState(backgroundTint);

  const tints = [
    { label: 'Pure White', color: '#FFFFFF' },
    { label: 'Warm Parchment', color: '#FEFCE8' },
    { label: 'Soft Ivory', color: '#FAF8F5' },
    { label: 'Cool Mist', color: '#F1F5F9' },
  ];

  return (
    <ModalShell
      title="Document Properties & Background"
      subtitle="Edit embedded PDF metadata and global paper tint."
      onClose={onClose}
    >
      <div className="space-y-3 text-xs">
        {(
          [
            { key: 'title', label: 'Document Title' },
            { key: 'author', label: 'Author' },
            { key: 'subject', label: 'Subject' },
            { key: 'keywords', label: 'Keywords (comma-separated)' },
            { key: 'creator', label: 'Creator Application' },
          ] as const
        ).map((f) => (
          <div key={f.key}>
            <label className="block text-slate-600 dark:text-slate-300 mb-1">{f.label}</label>
            <input
              type="text"
              value={draft[f.key]}
              onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
            />
          </div>
        ))}

        <div className="pt-2">
          <label className="block text-slate-600 dark:text-slate-300 mb-2">Page Background Tint</label>
          <div className="grid grid-cols-4 gap-2">
            {tints.map((t) => (
              <button
                key={t.color}
                type="button"
                onClick={() => setTint(t.color)}
                className={`p-2 rounded-lg border text-center ${
                  tint.toUpperCase() === t.color
                    ? 'border-red-600 ring-1 ring-red-500'
                    : 'border-slate-200 dark:border-slate-700'
                }`}
              >
                <div
                  style={{ backgroundColor: t.color }}
                  className="w-full h-5 rounded border border-slate-200 mb-1"
                />
                <span className="text-[11px]">{t.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-3">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700">
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onSave(draft, tint);
              onClose();
            }}
            className="px-4 py-2 rounded-lg bg-red-600 text-white font-medium"
          >
            Save Properties
          </button>
        </div>
      </div>
    </ModalShell>
  );
};

/* ---------- 9. Create Blank PDF Modal ---------- */
export const CreateBlankModal: React.FC<{
  onCreate: (opts: {
    preset: keyof typeof PAGE_PRESETS;
    orientation: 'portrait' | 'landscape';
    pageCount: number;
    title: string;
  }) => void;
  onClose: () => void;
}> = ({ onCreate, onClose }) => {
  const [title, setTitle] = useState('Untitled Document');
  const [preset, setPreset] = useState<keyof typeof PAGE_PRESETS>('Letter');
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [pageCount, setPageCount] = useState(2);

  return (
    <ModalShell title="Create Blank PDF" subtitle="Initialize a fresh multi-page document ready for editing." onClose={onClose}>
      <div className="space-y-4 text-xs">
        <div>
          <label className="block text-slate-600 dark:text-slate-300 mb-1">Document Title</label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
          />
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="block text-slate-600 dark:text-slate-300 mb-1">Page Size</label>
            <select
              value={preset}
              onChange={(e) => setPreset(e.target.value as keyof typeof PAGE_PRESETS)}
              className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              {Object.keys(PAGE_PRESETS).map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-slate-600 dark:text-slate-300 mb-1">Orientation</label>
            <select
              value={orientation}
              onChange={(e) => setOrientation(e.target.value as 'portrait' | 'landscape')}
              className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              <option value="portrait">Portrait</option>
              <option value="landscape">Landscape</option>
            </select>
          </div>
          <div>
            <label className="block text-slate-600 dark:text-slate-300 mb-1">Pages</label>
            <input
              type="number"
              min={1}
              max={50}
              value={pageCount}
              onChange={(e) => setPageCount(Math.max(1, Math.min(50, Number(e.target.value))))}
              className="w-full px-2.5 py-2 font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
          </div>
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700">
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onCreate({ preset, orientation, pageCount, title })}
            className="px-4 py-2 rounded-lg bg-red-600 text-white font-medium"
          >
            Create Document
          </button>
        </div>
      </div>
    </ModalShell>
  );
};

/* ---------- 10. Export Options Modal ---------- */
export type OtherExportFormat = 'doc' | 'html' | 'md' | 'txt' | 'json' | 'csv';

export const ExportModal: React.FC<{
  fileName: string;
  activePageNumber: number;
  totalPages: number;
  hasRedactions: boolean;
  onExportPdf: (opts: { flatten: boolean; burnRedactions: boolean }) => void;
  onExportImages: (format: 'png' | 'jpeg', scope: 'all' | 'current') => void;
  onExportOtherFormat: (format: OtherExportFormat) => void;
  onClose: () => void;
}> = ({
  fileName,
  activePageNumber,
  totalPages,
  hasRedactions,
  onExportPdf,
  onExportImages,
  onExportOtherFormat,
  onClose,
}) => {
  const [flatten, setFlatten] = useState(false);
  const [burnRedactions, setBurnRedactions] = useState(true);

  return (
    <ModalShell
      title="Export & Convert"
      subtitle={`Choose an output format for ${fileName}`}
      maxWidth="max-w-xl"
      onClose={onClose}
    >
      <div className="space-y-4 text-xs">
        <div className="space-y-2.5 p-3.5 rounded-lg border border-slate-200 dark:border-slate-800">
          <h3 className="font-semibold text-sm text-slate-900 dark:text-slate-100">PDF Document Export</h3>
          <label className="flex items-start gap-2.5 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={flatten}
              onChange={(e) => setFlatten(e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-red-600"
            />
            <div>
              <span className="font-medium text-slate-800 dark:text-slate-200 block">
                Flatten Form Fields & Annotations
              </span>
              <span className="text-slate-500">
                Bakes form inputs and note summaries into static print-ready page content.
              </span>
            </div>
          </label>
          <label className="flex items-start gap-2.5 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={burnRedactions}
              onChange={(e) => setBurnRedactions(e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-red-600"
            />
            <div>
              <span className="font-medium text-slate-800 dark:text-slate-200 block">
                Securely Scrub Redacted Pages
              </span>
              <span className="text-slate-500">
                Rasterizes pages containing redactions so hidden text cannot be copied or extracted.
              </span>
            </div>
          </label>
          {hasRedactions && (
            <div className="flex items-center gap-2 text-amber-700 dark:text-amber-400 pt-1">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>This document contains redaction marks that will be permanently burned in.</span>
            </div>
          )}
          <div className="pt-2">
            <button
              type="button"
              onClick={() => onExportPdf({ flatten, burnRedactions })}
              className="w-full py-2.5 px-4 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold flex items-center justify-center gap-2"
            >
              <Download className="w-4 h-4" />
              Download Edited PDF (.pdf)
            </button>
          </div>
        </div>

        <div className="space-y-2.5 p-3.5 rounded-lg border border-slate-200 dark:border-slate-800">
          <h3 className="font-semibold text-sm text-slate-900 dark:text-slate-100">
            Convert to Document & Data Formats
          </h3>
          <p className="text-slate-500">
            Export extracted content, edits, annotations, and form data into editable office or structured formats.
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
            <button
              type="button"
              onClick={() => onExportOtherFormat('doc')}
              className="py-2 px-3 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium flex items-center justify-center gap-1.5"
            >
              <FileText className="w-4 h-4 text-blue-600" />
              Word (.doc)
            </button>
            <button
              type="button"
              onClick={() => onExportOtherFormat('html')}
              className="py-2 px-3 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium flex items-center justify-center gap-1.5"
            >
              <Code className="w-4 h-4 text-amber-600" />
              Web Page (.html)
            </button>
            <button
              type="button"
              onClick={() => onExportOtherFormat('md')}
              className="py-2 px-3 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium flex items-center justify-center gap-1.5"
            >
              <FileText className="w-4 h-4 text-slate-600 dark:text-slate-300" />
              Markdown (.md)
            </button>
            <button
              type="button"
              onClick={() => onExportOtherFormat('txt')}
              className="py-2 px-3 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium flex items-center justify-center gap-1.5"
            >
              <FileText className="w-4 h-4 text-slate-500" />
              Plain Text (.txt)
            </button>
            <button
              type="button"
              onClick={() => onExportOtherFormat('csv')}
              className="py-2 px-3 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium flex items-center justify-center gap-1.5"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
              Forms/Edits (.csv)
            </button>
            <button
              type="button"
              onClick={() => onExportOtherFormat('json')}
              className="py-2 px-3 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium flex items-center justify-center gap-1.5"
            >
              <Code className="w-4 h-4 text-indigo-600" />
              Data (.json)
            </button>
          </div>
        </div>

        <div className="space-y-2.5 p-3.5 rounded-lg border border-slate-200 dark:border-slate-800">
          <h3 className="font-semibold text-sm text-slate-900 dark:text-slate-100">Convert Pages to Images</h3>
          <p className="text-slate-500">
            Render page {activePageNumber} individually or all {totalPages} pages at 2× resolution.
          </p>
          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={() => onExportImages('png', 'current')}
              className="py-2 px-3 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium flex items-center justify-center gap-1.5"
            >
              <ImageIcon className="w-4 h-4" />
              Page {activePageNumber} PNG
            </button>
            <button
              type="button"
              onClick={() => onExportImages('jpeg', 'current')}
              className="py-2 px-3 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium flex items-center justify-center gap-1.5"
            >
              <ImageIcon className="w-4 h-4" />
              Page {activePageNumber} JPEG
            </button>
            <button
              type="button"
              onClick={() => onExportImages('png', 'all')}
              className="py-2 px-3 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium flex items-center justify-center gap-1.5"
            >
              <ImageIcon className="w-4 h-4" />
              All Pages PNG ZIP
            </button>
            <button
              type="button"
              onClick={() => onExportImages('jpeg', 'all')}
              className="py-2 px-3 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium flex items-center justify-center gap-1.5"
            >
              <ImageIcon className="w-4 h-4" />
              All Pages JPEG ZIP
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
          <div>
            <h3 className="font-semibold text-sm text-slate-900 dark:text-slate-100">
              Deploy to Cloudflare Pages &amp; Install App
            </h3>
            <p className="text-slate-500 mt-0.5">
              Download the built static ZIP to drag-and-drop into Cloudflare Pages, or install as an app.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void downloadCloudflarePagesZip()}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 font-semibold flex items-center gap-1.5 whitespace-nowrap hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <PackageCheck className="w-4 h-4 text-red-600" />
              Cloudflare ZIP
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                triggerSignetInstall();
              }}
              className="px-3 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-semibold flex items-center gap-1.5 whitespace-nowrap hover:opacity-90"
            >
              <MonitorDown className="w-4 h-4" />
              Install App
            </button>
          </div>
        </div>
      </div>
    </ModalShell>
  );
};

/* ---------- 11. Keyboard Shortcuts Modal ---------- */
export const ShortcutsModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const rows = [
    ['V', 'Select / Move / Resize tool'],
    ['H', 'Hand Pan tool'],
    ['E', 'Edit Existing PDF Text'],
    ['T', 'Add Text Box'],
    ['M', 'Highlight Text / Area'],
    ['P', 'Freehand Ink Pen'],
    ['N', 'Place Sticky Note'],
    ['Ctrl/Cmd + Z', 'Undo last edit'],
    ['Ctrl/Cmd + Shift + Z', 'Redo edit'],
    ['Ctrl/Cmd + F', 'Find & Redact / Highlight in document'],
    ['Delete / Backspace', 'Remove selected annotation'],
    ['+ / -', 'Zoom In / Zoom Out'],
  ];
  return (
    <ModalShell title="Keyboard Shortcuts" onClose={onClose}>
      <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
        {rows.map(([k, desc]) => (
          <div key={k} className="flex items-center justify-between py-2">
            <span className="text-slate-700 dark:text-slate-300">{desc}</span>
            <kbd className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-[11px] text-slate-800 dark:text-slate-200">
              {k}
            </kbd>
          </div>
        ))}
      </div>
    </ModalShell>
  );
};
