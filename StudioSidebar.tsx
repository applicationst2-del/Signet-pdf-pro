import React, { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  Bookmark,
  ChevronRight,
  Copy,
  Download,
  FileText,
  FormInput,
  Layers,
  MessageSquare,
  Plus,
  RotateCw,
  Trash2,
} from 'lucide-react';
import type {
  BookmarkItem,
  PdfDocumentState,
  PdfOverlay,
  PdfPageInfo,
  PdfTextItem,
  SidebarTab,
} from '../types/pdf';

interface ThumbnailCardProps {
  pageInfo: PdfPageInfo;
  index: number;
  pdfJsDoc: PDFDocumentProxy | null;
  isActive: boolean;
  overlayCount: number;
  isChecked: boolean;
  onToggleCheck: () => void;
  onSelect: () => void;
  onRotate: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onDragStart: (idx: number) => void;
  onDropOn: (idx: number) => void;
}

const ThumbnailCard: React.FC<ThumbnailCardProps> = ({
  pageInfo,
  index,
  pdfJsDoc,
  isActive,
  overlayCount,
  isChecked,
  onToggleCheck,
  onSelect,
  onRotate,
  onDuplicate,
  onDelete,
  onDragStart,
  onDropOn,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const targetW = 136;
    const rot90 = pageInfo.rotation === 90 || pageInfo.rotation === 270;
    const w = rot90 ? pageInfo.height : pageInfo.width;
    const h = rot90 ? pageInfo.width : pageInfo.height;
    const scale = targetW / w;
    canvas.width = targetW;
    canvas.height = Math.round(h * scale);

    if (pageInfo.sourceIndex <= 0 || !pdfJsDoc) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      return;
    }

    (async () => {
      try {
        const page = await pdfJsDoc.getPage(pageInfo.sourceIndex);
        if (cancelled) return;
        const vp = page.getViewport({
          scale,
          rotation: (page.rotate + pageInfo.rotation) % 360,
        });
        await page.render({ canvasContext: ctx, viewport: vp, canvas }).promise;
      } catch {
        // ignore cancelled
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [pdfJsDoc, pageInfo.sourceIndex, pageInfo.rotation, pageInfo.width, pageInfo.height]);

  return (
    <div
      draggable
      onDragStart={() => onDragStart(index)}
      onDragOver={(e) => e.preventDefault()}
      onDrop={() => onDropOn(index)}
      onClick={onSelect}
      className={`group relative rounded-lg p-2 cursor-pointer transition-colors border ${
        isActive
          ? 'bg-red-50/70 dark:bg-red-950/30 border-red-500'
          : 'bg-slate-50/70 dark:bg-slate-800/40 border-slate-200 dark:border-slate-700/70 hover:border-slate-300 dark:hover:border-slate-600'
      }`}
    >
      <div className="flex items-center justify-between mb-1.5">
        <label
          onClick={(e) => e.stopPropagation()}
          className="flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300 cursor-pointer"
        >
          <input
            type="checkbox"
            checked={isChecked}
            onChange={onToggleCheck}
            className="rounded border-slate-300 text-red-600 focus:ring-red-500"
          />
          <span>{index + 1}</span>
        </label>

        <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onRotate();
            }}
            title="Rotate 90°"
            className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300"
          >
            <RotateCw className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDuplicate();
            }}
            title="Duplicate page"
            className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300"
          >
            <Copy className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDelete();
            }}
            title="Delete page"
            className="p-1 rounded hover:bg-red-100 dark:hover:bg-red-950 text-slate-600 hover:text-red-600 dark:text-slate-300"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        </div>
      </div>

      <div className="flex justify-center">
        <canvas
          ref={canvasRef}
          className="bg-white shadow-sm border border-slate-200 dark:border-slate-700 max-w-full"
        />
      </div>

      {overlayCount > 0 && (
        <div className="mt-1.5 text-center text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
          {overlayCount} edit{overlayCount === 1 ? '' : 's'}
        </div>
      )}
    </div>
  );
};

interface StudioSidebarProps {
  docState: PdfDocumentState;
  pdfJsDoc: PDFDocumentProxy | null;
  activeTab: SidebarTab;
  activePageIndex: number;
  selectedPageIds: Set<string>;
  pageTextMap: Record<string, PdfTextItem[]>;
  onChangeTab: (tab: SidebarTab) => void;
  onSelectPage: (index: number) => void;
  onTogglePageCheck: (pageId: string) => void;
  onReorderPages: (fromIdx: number, toIdx: number) => void;
  onRotatePage: (index: number) => void;
  onDuplicatePage: (index: number) => void;
  onDeletePage: (index: number) => void;
  onExtractSelectedPages: () => void;
  onAddBookmark: (title: string, pageNumber: number) => void;
  onDeleteBookmark: (id: string) => void;
  onSelectOverlay: (overlayId: string, pageIndex: number) => void;
  onDeleteOverlay: (overlayId: string) => void;
  onUpdateOverlay: (overlayId: string, patch: Partial<PdfOverlay>) => void;
  onExtractAllText: () => void;
}

export const StudioSidebar: React.FC<StudioSidebarProps> = ({
  docState,
  pdfJsDoc,
  activeTab,
  activePageIndex,
  selectedPageIds,
  pageTextMap,
  onChangeTab,
  onSelectPage,
  onTogglePageCheck,
  onReorderPages,
  onRotatePage,
  onDuplicatePage,
  onDeletePage,
  onExtractSelectedPages,
  onAddBookmark,
  onDeleteBookmark,
  onSelectOverlay,
  onDeleteOverlay,
  onUpdateOverlay,
  onExtractAllText,
}) => {
  const [dragFromIdx, setDragFromIdx] = useState<number | null>(null);
  const [newBookmarkTitle, setNewBookmarkTitle] = useState('');
  const [commentFilter, setCommentFilter] = useState<'all' | 'notes' | 'markups' | 'redactions'>('all');

  const tabs: Array<{ id: SidebarTab; label: string; icon: React.ReactNode }> = [
    { id: 'thumbnails', label: 'Pages', icon: <Layers className="w-4 h-4" /> },
    { id: 'outline', label: 'Outline', icon: <Bookmark className="w-4 h-4" /> },
    { id: 'comments', label: 'Edits', icon: <MessageSquare className="w-4 h-4" /> },
    { id: 'forms', label: 'Forms', icon: <FormInput className="w-4 h-4" /> },
    { id: 'inspector', label: 'Info', icon: <FileText className="w-4 h-4" /> },
  ];

  const pageIndexById = new Map(docState.pages.map((p, idx) => [p.id, idx]));

  const filteredOverlays = docState.overlays.filter((ov) => {
    if (commentFilter === 'notes') return ov.type === 'note' || ov.type === 'callout';
    if (commentFilter === 'markups')
      return (
        ov.type === 'highlight' ||
        ov.type === 'underline' ||
        ov.type === 'strikeout' ||
        ov.type === 'text' ||
        ov.type === 'edit-text'
      );
    if (commentFilter === 'redactions') return ov.type === 'redact';
    return true;
  });

  const formOverlays = docState.overlays.filter(
    (ov) => ov.type === 'form-text' || ov.type === 'form-checkbox' || ov.type === 'form-dropdown'
  );

  // Font inventory from extracted text items
  const fontSet = new Set<string>();
  let totalChars = 0;
  Object.values(pageTextMap).forEach((items) => {
    items.forEach((it) => {
      fontSet.add(it.fontName);
      totalChars += it.text.length;
    });
  });

  return (
    <aside className="w-[268px] shrink-0 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col h-full">
      {/* Sidebar Mode Switcher */}
      <div className="grid grid-cols-5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900">
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeTab(tab.id)}
              title={tab.label}
              className={`py-2.5 flex flex-col items-center justify-center gap-1 text-[11px] font-medium border-b-2 transition-colors whitespace-nowrap ${
                active
                  ? 'border-red-600 text-red-600 dark:text-red-400 bg-white dark:bg-slate-900'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Sidebar Content */}
      <div className="flex-1 overflow-y-auto studio-scroll p-3">
        {activeTab === 'thumbnails' && (
          <div className="space-y-2.5">
            {selectedPageIds.size > 0 && (
              <div className="flex items-center justify-between p-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-200 tabular-nums">
                  {selectedPageIds.size} selected
                </span>
                <button
                  type="button"
                  onClick={onExtractSelectedPages}
                  className="px-2.5 py-1 rounded bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-medium whitespace-nowrap hover:opacity-90"
                >
                  Extract PDF
                </button>
              </div>
            )}
            {docState.pages.map((p, idx) => (
              <ThumbnailCard
                key={p.id}
                pageInfo={p}
                index={idx}
                pdfJsDoc={pdfJsDoc}
                isActive={idx === activePageIndex}
                overlayCount={docState.overlays.filter((o) => o.pageId === p.id).length}
                isChecked={selectedPageIds.has(p.id)}
                onToggleCheck={() => onTogglePageCheck(p.id)}
                onSelect={() => onSelectPage(idx)}
                onRotate={() => onRotatePage(idx)}
                onDuplicate={() => onDuplicatePage(idx)}
                onDelete={() => onDeletePage(idx)}
                onDragStart={(i) => setDragFromIdx(i)}
                onDropOn={(toIdx) => {
                  if (dragFromIdx !== null && dragFromIdx !== toIdx) {
                    onReorderPages(dragFromIdx, toIdx);
                  }
                  setDragFromIdx(null);
                }}
              />
            ))}
          </div>
        )}

        {activeTab === 'outline' && (
          <div className="space-y-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newBookmarkTitle.trim()) return;
                onAddBookmark(newBookmarkTitle.trim(), activePageIndex + 1);
                setNewBookmarkTitle('');
              }}
              className="flex gap-1.5"
            >
              <input
                type="text"
                value={newBookmarkTitle}
                onChange={(e) => setNewBookmarkTitle(e.target.value)}
                placeholder={`Bookmark Page ${activePageIndex + 1}...`}
                className="flex-1 min-w-0 text-xs px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 outline-none focus:border-red-500"
              />
              <button
                type="submit"
                title="Add bookmark at current page"
                className="px-2.5 py-1.5 rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </form>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {docState.bookmarks.map((bm: BookmarkItem) => (
                <div
                  key={bm.id}
                  onClick={() => onSelectPage(Math.max(0, bm.pageNumber - 1))}
                  className="group flex items-center justify-between py-2 px-1.5 rounded hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="text-xs text-slate-700 dark:text-slate-200 truncate">
                      {bm.title}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[11px] font-mono tabular-nums text-slate-400">
                      p.{bm.pageNumber}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteBookmark(bm.id);
                      }}
                      className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'comments' && (
          <div className="space-y-3">
            <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px]">
              {(['all', 'notes', 'markups', 'redactions'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setCommentFilter(f)}
                  className={`py-1 rounded font-medium capitalize transition-colors ${
                    commentFilter === f
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>

            {filteredOverlays.length === 0 ? (
              <div className="text-center py-8 px-3 text-xs text-slate-500 dark:text-slate-400">
                No annotations or edits match this filter. Use the toolbar above to highlight, add text, notes, or redactions.
              </div>
            ) : (
              <div className="space-y-2">
                {filteredOverlays.map((ov) => {
                  const pIdx = pageIndexById.get(ov.pageId) ?? 0;
                  const summary =
                    ov.type === 'text' || ov.type === 'edit-text' || ov.type === 'callout'
                      ? ov.text
                      : ov.type === 'note'
                        ? ov.text || 'Empty sticky note'
                        : ov.type === 'stamp'
                          ? `${ov.label} Stamp`
                          : ov.type === 'redact'
                            ? ov.applied
                              ? 'Applied Redaction'
                              : 'Pending Redaction'
                            : ov.type.replace('-', ' ');
                  return (
                    <div
                      key={ov.id}
                      onClick={() => onSelectOverlay(ov.id, pIdx)}
                      className="group p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 cursor-pointer bg-white dark:bg-slate-900"
                    >
                      <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                        <span className="font-medium capitalize text-slate-700 dark:text-slate-200">
                          {ov.type.replace('-', ' ')}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono tabular-nums">Page {pIdx + 1}</span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteOverlay(ov.id);
                            }}
                            className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-red-600"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                      <p className="text-xs text-slate-700 dark:text-slate-300 line-clamp-2">
                        {summary}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeTab === 'forms' && (
          <div className="space-y-3">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Interactive AcroForm fields placed in this document. Values update live and export into real fillable PDF forms.
            </p>
            {formOverlays.length === 0 ? (
              <div className="text-center py-8 px-3 text-xs text-slate-500 dark:text-slate-400">
                No form fields yet. Select Text Field, Checkbox, or Dropdown in the Sign & Forms group to place fields on any page.
              </div>
            ) : (
              <div className="space-y-2.5">
                {formOverlays.map((ov) => {
                  const pIdx = pageIndexById.get(ov.pageId) ?? 0;
                  if (ov.type !== 'form-text' && ov.type !== 'form-checkbox' && ov.type !== 'form-dropdown') {
                    return null;
                  }
                  return (
                    <div
                      key={ov.id}
                      onClick={() => onSelectOverlay(ov.id, pIdx)}
                      className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1.5 cursor-pointer"
                    >
                      <div className="flex items-center justify-between text-[11px] text-slate-500">
                        <span className="font-mono text-slate-700 dark:text-slate-200 truncate">
                          {ov.fieldName}
                        </span>
                        <span className="font-mono tabular-nums">p.{pIdx + 1}</span>
                      </div>
                      <input
                        type="text"
                        value={ov.fieldName}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => onUpdateOverlay(ov.id, { fieldName: e.target.value })}
                        placeholder="Field identifier"
                        className="w-full text-xs px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100"
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeTab === 'inspector' && (
          <div className="space-y-4 text-xs">
            <div className="space-y-2">
              <h4 className="font-semibold text-slate-900 dark:text-slate-100">Document Summary</h4>
              <div className="space-y-1.5 text-slate-600 dark:text-slate-300">
                <div className="flex justify-between">
                  <span>Title</span>
                  <span className="font-medium text-slate-900 dark:text-slate-100 truncate max-w-[140px]">
                    {docState.metadata.title || 'Untitled'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Pages</span>
                  <span className="font-mono tabular-nums">{docState.pages.length}</span>
                </div>
                <div className="flex justify-between">
                  <span>Extracted Characters</span>
                  <span className="font-mono tabular-nums">{totalChars.toLocaleString()}</span>
                </div>
                <div className="flex justify-between">
                  <span>Active Edits</span>
                  <span className="font-mono tabular-nums">{docState.overlays.length}</span>
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <h4 className="font-semibold text-slate-900 dark:text-slate-100">Detected Fonts</h4>
              {fontSet.size === 0 ? (
                <p className="text-slate-500">No embedded font streams scanned yet.</p>
              ) : (
                <ul className="space-y-1 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                  {Array.from(fontSet)
                    .slice(0, 10)
                    .map((f) => (
                      <li key={f} className="truncate">
                        {f}
                      </li>
                    ))}
                </ul>
              )}
            </div>

            <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={onExtractAllText}
                className="w-full py-2 px-3 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-medium flex items-center justify-center gap-2 hover:opacity-90 transition-opacity"
              >
                <Download className="w-3.5 h-3.5" />
                Extract Text (.txt)
              </button>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
