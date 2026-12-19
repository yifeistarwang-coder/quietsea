import React, { useEffect, useState } from 'react';
import {
  X,
  FileText,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Maximize2,
  Minimize2,
  Search,
  ListTree,
  BookOpen,
  Trash2,
  Sparkles,
  Loader2,
  MessageSquarePlus,
  BookmarkPlus,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { MarkdownMath } from '../ui/MarkdownMath';
import type { DocumentMeta, DocumentPage, DocumentSearchHit } from '../../types';
import './DocumentReader.css';

interface DocumentReaderProps {
  doc: DocumentMeta;
  initialPage?: number;
  onClose: () => void;
  onDelete: (docId: string) => Promise<void>;
  onAskAboutDoc: (prompt: string, docId: string, page?: number) => void;
  onSaveExcerptNote?: (text: string) => Promise<void>;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const DocumentReader: React.FC<DocumentReaderProps> = ({
  doc,
  initialPage = 1,
  onClose,
  onDelete,
  onAskAboutDoc,
  onSaveExcerptNote,
}) => {
  const [tab, setTab] = useState<'preview' | 'toc' | 'search'>('preview');
  const [wide, setWide] = useState(doc.kind === 'pdf');
  const [currentPage, setCurrentPage] = useState(Math.max(1, Math.min(doc.pageCount || 1, initialPage)));
  const [pageDraft, setPageDraft] = useState(String(Math.max(1, Math.min(doc.pageCount || 1, initialPage))));
  const [iframeKey, setIframeKey] = useState(0);

  // Text/image page preview state
  const [textViewMode, setTextViewMode] = useState<'page' | 'text'>(doc.kind === 'pdf' ? 'page' : 'text');
  const [imgLoading, setImgLoading] = useState(doc.kind === 'pdf');
  const [imgError, setImgError] = useState(false);
  const [zoomPct, setZoomPct] = useState(100);
  const [pageContent, setPageContent] = useState<DocumentPage | null>(null);
  const [loadingPage, setLoadingPage] = useState(false);

  // Full-text search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [hits, setHits] = useState<DocumentSearchHit[]>([]);
  const [hasSearched, setHasSearched] = useState(false);

  // 2-step delete confirm
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    const clamped = Math.max(1, Math.min(doc.pageCount || 1, initialPage || 1));
    setCurrentPage(clamped);
    setPageDraft(String(clamped));
    setTextViewMode(doc.kind === 'pdf' ? 'page' : 'text');
    setImgLoading(doc.kind === 'pdf');
    setImgError(false);
    setZoomPct(100);
    setIframeKey((k) => k + 1);
    setConfirmDelete(false);
    setSearchQuery('');
    setHits([]);
    setHasSearched(false);
  }, [doc.id, doc.kind, doc.pageCount, initialPage]);

  useEffect(() => {
    if (textViewMode !== 'text' && tab !== 'preview') return;
    if (textViewMode !== 'text') return;
    let cancelled = false;
    setLoadingPage(true);
    fetch(`/api/documents/${doc.id}?page=${currentPage}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data) setPageContent(data.page || null);
      })
      .finally(() => {
        if (!cancelled) setLoadingPage(false);
      });
    return () => {
      cancelled = true;
    };
  }, [doc.id, currentPage, textViewMode, tab]);

  // Preload next PDF page image for snappy reading
  useEffect(() => {
    if (doc.kind !== 'pdf' || textViewMode !== 'page' || currentPage >= (doc.pageCount || 1)) return;
    const img = new Image();
    img.src = `/api/documents/${doc.id}/pages/${currentPage + 1}/image?dpi=144`;
  }, [doc.id, doc.kind, doc.pageCount, textViewMode, currentPage]);

  const jumpToPage = (p: number) => {
    const clamped = Math.max(1, Math.min(doc.pageCount || 1, Math.round(p)));
    if (clamped !== currentPage) {
      setImgLoading(doc.kind === 'pdf');
      setImgError(false);
    }
    setCurrentPage(clamped);
    setPageDraft(String(clamped));
    setTab('preview');
    setIframeKey((k) => k + 1);
  };

  const runSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const q = searchQuery.trim();
    if (!q) return;
    setSearching(true);
    setHasSearched(true);
    try {
      const res = await fetch(`/api/documents/${doc.id}/search?q=${encodeURIComponent(q)}`);
      if (res.ok) {
        const data = await res.json();
        setHits(data.matches || []);
      }
    } finally {
      setSearching(false);
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) {
      setConfirmDelete(true);
      window.setTimeout(() => setConfirmDelete(false), 4000);
      return;
    }
    setDeleting(true);
    try {
      await onDelete(doc.id);
    } finally {
      setDeleting(false);
      setConfirmDelete(false);
    }
  };

  const fileUrl = `/api/documents/${doc.id}/file`;

  return (
    <div className="doc-reader-shell" role="dialog" aria-modal="true" aria-label={`阅读文档：${doc.title}`}>
      <div className="side-drawer-backdrop" onClick={onClose} />
      <aside className={`doc-reader-panel surface-card ${wide ? 'is-wide' : ''}`}>
        <header className="dr-head">
          <div className="dr-head-left">
            <span className="dr-icon">
              <FileText size={16} />
            </span>
            <div className="dr-title-wrap">
              <h2 className="dr-title" title={doc.title}>{doc.title}</h2>
              <div className="dr-meta">
                <span>{doc.name}</span>
                <span>·</span>
                <span>{doc.pageCount} 页</span>
                <span>·</span>
                <span>{formatBytes(doc.sizeBytes)}</span>
                {!doc.hasText && <span className="dr-warn-pill">未提取到文本（可能为扫描版）</span>}
              </div>
            </div>
          </div>

          <div className="dr-head-actions">
            <button
              type="button"
              className="ghost-btn-xs"
              onClick={() => onAskAboutDoc(`请总结《${doc.title}》第 ${currentPage} 页的核心观点、关键公式或实验结论，并标注出处。`, doc.id, currentPage)}
              title="让主脑总结当前阅读页"
            >
              <Sparkles size={12} />
              <span>总结本页</span>
            </button>
            <a
              className="ghost-btn-xs dr-link-btn"
              href={doc.kind === 'pdf' ? `${fileUrl}#page=${currentPage}` : fileUrl}
              target="_blank"
              rel="noreferrer"
              title="在新标签页中打开原文"
            >
              <ExternalLink size={12} />
              <span>新窗口</span>
            </a>
            <button
              type="button"
              className="icon-btn-sm"
              onClick={() => setWide((v) => !v)}
              title={wide ? '切回标准宽度' : '宽屏阅读'}
              aria-label={wide ? '切回标准宽度' : '宽屏阅读'}
            >
              {wide ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            </button>
            <button
              type="button"
              className={`qt-head-btn icon-only ${confirmDelete ? 'is-danger-confirm' : 'is-subtle'}`}
              disabled={deleting}
              onClick={() => void handleDelete()}
              title={confirmDelete ? '再次点击确认删除文档' : '删除文档'}
              aria-label={confirmDelete ? '确认删除文档' : '删除文档'}
            >
              {deleting ? <Loader2 size={13} className="spin" /> : (
                <>
                  <Trash2 size={13} />
                  {confirmDelete && <span>确认?</span>}
                </>
              )}
            </button>
            <button type="button" className="icon-btn-sm" onClick={onClose} aria-label="关闭文档阅读器">
              <X size={15} />
            </button>
          </div>
        </header>

        <div className="dr-toolbar">
          <div className="dr-tabs" role="tablist" aria-label="文档视图切换">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'preview'}
              className={`dr-tab ${tab === 'preview' ? 'active' : ''}`}
              onClick={() => setTab('preview')}
            >
              <BookOpen size={13} />
              <span>原文阅读</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'toc'}
              className={`dr-tab ${tab === 'toc' ? 'active' : ''}`}
              onClick={() => setTab('toc')}
            >
              <ListTree size={13} />
              <span>目录 ({doc.toc?.length || 0})</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'search'}
              className={`dr-tab ${tab === 'search' ? 'active' : ''}`}
              onClick={() => setTab('search')}
            >
              <Search size={13} />
              <span>全文检索</span>
            </button>
          </div>

          <div className="dr-page-nav">
            {doc.kind === 'pdf' && tab === 'preview' && (
              <>
                <div className="dr-mode-switch">
                  <button
                    type="button"
                    className={textViewMode === 'page' ? 'active' : ''}
                    onClick={() => setTextViewMode('page')}
                  >
                    原版页面
                  </button>
                  <button
                    type="button"
                    className={textViewMode === 'text' ? 'active' : ''}
                    onClick={() => setTextViewMode('text')}
                  >
                    纯文本
                  </button>
                </div>
                {textViewMode === 'page' && (
                  <div className="dr-zoom-controls">
                    <button
                      type="button"
                      className="icon-btn-sm"
                      disabled={zoomPct <= 70}
                      onClick={() => setZoomPct((z) => Math.max(70, z - 15))}
                      title="缩小"
                      aria-label="缩小页面"
                    >
                      <ZoomOut size={13} />
                    </button>
                    <button
                      type="button"
                      className="dr-zoom-val"
                      onClick={() => setZoomPct(100)}
                      title="重置为适应宽度"
                    >
                      {zoomPct}%
                    </button>
                    <button
                      type="button"
                      className="icon-btn-sm"
                      disabled={zoomPct >= 200}
                      onClick={() => setZoomPct((z) => Math.min(200, z + 15))}
                      title="放大"
                      aria-label="放大页面"
                    >
                      <ZoomIn size={13} />
                    </button>
                  </div>
                )}
              </>
            )}
            <button
              type="button"
              className="icon-btn-sm"
              disabled={currentPage <= 1}
              onClick={() => jumpToPage(currentPage - 1)}
              aria-label="上一页"
            >
              <ChevronLeft size={14} />
            </button>
            <form
              className="dr-page-form"
              onSubmit={(e) => {
                e.preventDefault();
                jumpToPage(Number(pageDraft) || 1);
              }}
            >
              <input
                type="number"
                min={1}
                max={doc.pageCount || 1}
                value={pageDraft}
                aria-label="跳转到指定页"
                onChange={(e) => setPageDraft(e.target.value)}
                onBlur={() => setPageDraft(String(currentPage))}
              />
              <span>/ {doc.pageCount}</span>
            </form>
            <button
              type="button"
              className="icon-btn-sm"
              disabled={currentPage >= (doc.pageCount || 1)}
              onClick={() => jumpToPage(currentPage + 1)}
              aria-label="下一页"
            >
              <ChevronRight size={14} />
            </button>
          </div>
        </div>

        <div className="dr-body">
          {tab === 'preview' && (
            doc.kind === 'pdf' && textViewMode === 'page' ? (
              <div className="dr-page-stage" key={`${doc.id}-stage-${iframeKey}`}>
                {imgLoading && !imgError && (
                  <div className="dr-page-loading">
                    <Loader2 size={16} className="spin" />
                    <span>正在渲染第 {currentPage} 页…</span>
                  </div>
                )}
                {imgError ? (
                  <div className="dr-empty">
                    <span>页面渲染暂不可用，可</span>
                    <button type="button" className="ghost-btn-xs" onClick={() => setTextViewMode('text')}>
                      切到纯文本
                    </button>
                    <span>或</span>
                    <a className="ghost-btn-xs dr-link-btn" href={`${fileUrl}#page=${currentPage}`} target="_blank" rel="noreferrer">
                      在新窗口打开 PDF
                    </a>
                  </div>
                ) : (
                  <div className="dr-page-img-wrap" style={{ width: zoomPct === 100 ? '100%' : `${zoomPct}%` }}>
                    <img
                      className="dr-page-img"
                      src={`/api/documents/${doc.id}/pages/${currentPage}/image?dpi=144`}
                      alt={`${doc.title} 第 ${currentPage} 页`}
                      onLoad={() => setImgLoading(false)}
                      onError={() => {
                        setImgLoading(false);
                        setImgError(true);
                      }}
                    />
                  </div>
                )}
              </div>
            ) : (
              <div className="dr-text-view">
                {loadingPage ? (
                  <div className="dr-empty"><Loader2 size={16} className="spin" /><span>正在读取第 {currentPage} 页…</span></div>
                ) : pageContent?.text ? (
                  <>
                    <div className="dr-text-head">
                      <span>第 {currentPage} 页提取文本</span>
                      <div className="dr-text-actions">
                        {onSaveExcerptNote && (
                          <button
                            type="button"
                            className="ghost-btn-xs"
                            onClick={() => void onSaveExcerptNote(`[${doc.name} p.${currentPage}] ${pageContent.text.slice(0, 220).replace(/\s+/g, ' ')}…`)}
                          >
                            <BookmarkPlus size={12} />
                            <span>存为当前步骤笔记</span>
                          </button>
                        )}
                        <button
                          type="button"
                          className="ghost-btn-xs"
                          onClick={() => onAskAboutDoc(`关于《${doc.title}》第 ${currentPage} 页的内容，我想核对核心细节：`, doc.id, currentPage)}
                        >
                          <MessageSquarePlus size={12} />
                          <span>引用本页提问</span>
                        </button>
                      </div>
                    </div>
                    {doc.kind === 'markdown' ? (
                      <div className="markdown-body dr-md-body">
                        <MarkdownMath>{pageContent.text}</MarkdownMath>
                      </div>
                    ) : (
                      <pre className="dr-pre">{pageContent.text}</pre>
                    )}
                  </>
                ) : (
                  <div className="dr-empty">第 {currentPage} 页没有可提取的文本内容。</div>
                )}
              </div>
            )
          )}

          {tab === 'toc' && (
            <div className="dr-toc-view">
              {doc.summary && (
                <div className="dr-summary-card">
                  <div className="dr-summary-label">首页摘要预览</div>
                  <p>{doc.summary}</p>
                </div>
              )}
              {doc.toc && doc.toc.length > 0 ? (
                <div className="dr-toc-list">
                  {doc.toc.map((item, idx) => (
                    <div key={`${item.page}-${idx}`} className={`dr-toc-item level-${item.level}`}>
                      <button
                        type="button"
                        className="dr-toc-jump"
                        onClick={() => jumpToPage(item.page)}
                      >
                        <span className="dr-toc-title">{item.title}</span>
                        <span className="dr-toc-page">p.{item.page}</span>
                      </button>
                      <button
                        type="button"
                        className="ghost-btn-xs dr-toc-ask"
                        onClick={() => onAskAboutDoc(`请解读《${doc.title}》「${item.title}」（第 ${item.page} 页）的核心内容、关键假设与证据。`, doc.id, item.page)}
                        title="围绕这一节提问"
                      >
                        <MessageSquarePlus size={12} />
                        <span>提问</span>
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="dr-empty">
                  该文档未嵌入目录书签。你可以用右上页码跳转，或在「全文检索」中直接搜关键词。
                </div>
              )}
            </div>
          )}

          {tab === 'search' && (
            <div className="dr-search-view">
              <form className="dr-search-form" onSubmit={(e) => void runSearch(e)}>
                <Search size={14} />
                <input
                  type="text"
                  autoFocus
                  placeholder="搜关键词、指标、方法名（例如：diversity reward、KernelBench、Table 1）…"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
                <button type="submit" className="solid" disabled={searching || !searchQuery.trim()}>
                  {searching ? <Loader2 size={13} className="spin" /> : '检索'}
                </button>
              </form>

              {!hasSearched ? (
                <div className="dr-empty">支持中英文关键词跨全部 {doc.pageCount} 页快速定位。</div>
              ) : searching ? (
                <div className="dr-empty"><Loader2 size={16} className="spin" /><span>检索中…</span></div>
              ) : hits.length === 0 ? (
                <div className="dr-empty">未找到包含「{searchQuery}」的页面。</div>
              ) : (
                <div className="dr-hit-list">
                  {hits.map((h) => (
                    <div key={h.page} className="dr-hit-card">
                      <div className="dr-hit-head">
                        <button type="button" className="dr-hit-page" onClick={() => jumpToPage(h.page)}>
                          跳转到第 {h.page} 页 →
                        </button>
                        <div className="dr-text-actions">
                          {onSaveExcerptNote && (
                            <button
                              type="button"
                              className="ghost-btn-xs"
                              onClick={() => void onSaveExcerptNote(`[${doc.name} p.${h.page}] ${h.snippet}`)}
                            >
                              <BookmarkPlus size={12} />
                              <span>记入笔记</span>
                            </button>
                          )}
                          <button
                            type="button"
                            className="ghost-btn-xs"
                            onClick={() => onAskAboutDoc(`关于《${doc.title}》第 ${h.page} 页提到的「${searchQuery.trim()}」：请结合原文上下文解释并指出需要注意的局限。`, doc.id, h.page)}
                          >
                            <MessageSquarePlus size={12} />
                            <span>引用提问</span>
                          </button>
                        </div>
                      </div>
                      <p className="dr-hit-snippet">{h.snippet}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
};
