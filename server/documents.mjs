import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, statSync } from 'node:fs';
import { basename, extname, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { randomUUID } from 'node:crypto';

const execFileAsync = promisify(execFile);

export const MAX_UPLOAD_BYTES = 35 * 1024 * 1024; // 35 MB

const DATA_DIR = process.env.QUIETSEA_DATA_DIR
  ? resolve(process.env.QUIETSEA_DATA_DIR)
  : join(process.cwd(), 'data');
export const DOCUMENTS_DIR = join(DATA_DIR, 'documents');

const MIME_BY_EXT = {
  '.pdf': 'application/pdf',
  '.md': 'text/markdown; charset=utf-8',
  '.markdown': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.tex': 'text/plain; charset=utf-8',
  '.rst': 'text/plain; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.py': 'text/plain; charset=utf-8',
  '.cu': 'text/plain; charset=utf-8',
  '.cuh': 'text/plain; charset=utf-8',
  '.cpp': 'text/plain; charset=utf-8',
  '.cc': 'text/plain; charset=utf-8',
  '.c': 'text/plain; charset=utf-8',
  '.h': 'text/plain; charset=utf-8',
  '.ts': 'text/plain; charset=utf-8',
  '.tsx': 'text/plain; charset=utf-8',
  '.js': 'text/plain; charset=utf-8',
  '.mjs': 'text/plain; charset=utf-8',
  '.yml': 'text/plain; charset=utf-8',
  '.yaml': 'text/plain; charset=utf-8',
};

const CODE_EXTS = new Set(['.py', '.cu', '.cuh', '.cpp', '.cc', '.c', '.h', '.ts', '.tsx', '.js', '.mjs', '.json', '.yml', '.yaml', '.tex']);

export const ALLOWED_EXTENSIONS = Object.keys(MIME_BY_EXT);

const PYMUPDF_SCRIPT = `
import json, sys, warnings
warnings.filterwarnings("ignore")
try:
    import pymupdf as fitz
except ImportError:
    import fitz

path = sys.argv[1]
doc = fitz.open(path)
meta = doc.metadata or {}
toc_raw = doc.get_toc(simple=True) or []
toc = []
for item in toc_raw[:80]:
    if len(item) >= 3:
        level, title, page = item[0], str(item[1] or "").strip(), int(item[2] or 1)
        if title:
            toc.append({"level": max(1, min(4, int(level or 1))), "title": title[:120], "page": max(1, min(len(doc), page))})

pages = []
for i, page in enumerate(doc):
    text = page.get_text("text") or ""
    pages.append({"page": i + 1, "text": text})

print(json.dumps({
    "title": (meta.get("title") or "").strip(),
    "author": (meta.get("author") or "").strip(),
    "pageCount": len(doc),
    "toc": toc,
    "pages": pages,
}, ensure_ascii=False))
`;

export function sanitizeFilename(rawName) {
  const base = basename(String(rawName || 'document.txt').replace(/\\/g, '/'))
    .replace(/[\x00-\x1f\x7f]/g, '')
    .trim();
  if (!base || base === '.' || base === '..') return 'document.txt';
  return base.slice(0, 140);
}

export function detectKind(filename) {
  const ext = extname(filename).toLowerCase();
  if (ext === '.pdf') return 'pdf';
  if (ext === '.md' || ext === '.markdown') return 'markdown';
  if (CODE_EXTS.has(ext)) return 'code';
  return 'text';
}

export function mimeForFilename(filename) {
  const ext = extname(filename).toLowerCase();
  return MIME_BY_EXT[ext] || 'application/octet-stream';
}

export function isSupportedFilename(filename) {
  const ext = extname(String(filename || '')).toLowerCase();
  return Object.prototype.hasOwnProperty.call(MIME_BY_EXT, ext);
}

/**
 * Clean common PDF extraction artifacts (e.g., ICLR/arXiv review margin line numbers 000..999)
 * without corrupting real data tables or inline numeric values.
 */
export function cleanExtractedPageText(rawText) {
  const normalized = String(rawText || '').replace(/\r\n/g, '\n').replace(/\u0000/g, '');
  const lines = normalized.split('\n');
  const standaloneThreeDigitCount = lines.filter((l) => /^\s*\d{3}\s*$/.test(l)).length;
  const stripMarginNums = standaloneThreeDigitCount >= 12;

  const cleaned = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (stripMarginNums && /^\d{3}$/.test(trimmed)) continue;
    // Skip noisy repeating hyphenated line breaks when word continues on next line
    cleaned.push(line.replace(/\s+$/g, ''));
  }

  return cleaned
    .join('\n')
    // Rejoin words hyphenated across PDF line breaks (e.g. "OPTIMIZA-\nTION" or "opti-\nmization")
    .replace(/([A-Za-z])-\n([A-Za-z]{2,})/g, '$1$2')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function deriveDocumentTitle(filename, rawTitle, firstPageText) {
  const fallback = basename(filename, extname(filename)).replace(/[_]+/g, ' ').trim() || filename;
  if (rawTitle && rawTitle.trim().length >= 4 && !/^untitled$/i.test(rawTitle.trim())) {
    return rawTitle.trim().slice(0, 120);
  }
  const lines = String(firstPageText || '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const skipPattern = /^(under review|published as|preprint|anonymous authors?|paper under double-blind|\d{1,4}|arXiv:|proceedings of|iclr|neurips|icml|cvpr|acl|emnlp|abstract$)/i;
  const mdHeading = lines.find((l) => /^#{1,2}\s+\S/.test(l));
  if (mdHeading) return mdHeading.replace(/^#{1,2}\s+/, '').trim().slice(0, 120);

  const candidates = [];
  for (let i = 0; i < Math.min(lines.length, 14); i++) {
    const l = lines[i];
    if (skipPattern.test(l) || l.length < 6) {
      if (candidates.length > 0) break;
      continue;
    }
    if (/^(abstract|1\.?\s+introduction)/i.test(l)) break;
    candidates.push(l);
    if (candidates.join(' ').length >= 110 || candidates.length >= 3) break;
  }
  const joined = candidates.join(' ').replace(/\s+/g, ' ').trim();
  if (joined.length >= 8 && joined.length <= 160) return joined.slice(0, 120);
  return fallback.slice(0, 120);
}

export function deriveDocumentSummary(firstPageText) {
  const clean = String(firstPageText || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  const absMatch = clean.match(/\bABSTRACT\b[:\s]*([\s\S]{40,900}?)(?:\b1\.?\s+INTRODUCTION\b|\bINTRODUCTION\b|$)/i);
  if (absMatch && absMatch[1]) {
    return absMatch[1].trim().slice(0, 560);
  }
  return clean.slice(0, 480);
}

function extractMarkdownToc(text) {
  const lines = String(text || '').split('\n');
  const toc = [];
  for (const line of lines) {
    const m = line.match(/^(#{1,3})\s+(.+?)\s*$/);
    if (m) {
      toc.push({ level: m[1].length, title: m[2].trim().slice(0, 100), page: 1 });
      if (toc.length >= 40) break;
    }
  }
  return toc;
}

async function extractPdfWithPyMuPDF(filePath) {
  const pythonBins = ['/opt/anaconda3/bin/python3', '/opt/homebrew/bin/python3', 'python3'];
  for (const py of pythonBins) {
    if (py.startsWith('/') && !existsSync(py)) continue;
    try {
      const { stdout } = await execFileAsync(py, ['-c', PYMUPDF_SCRIPT, filePath], {
        timeout: 30000,
        maxBuffer: 40 * 1024 * 1024,
      });
      const parsed = JSON.parse(stdout);
      if (parsed && Array.isArray(parsed.pages)) {
        return { ...parsed, extractor: 'pymupdf' };
      }
    } catch {
      // try next python binary or fallback
    }
  }
  return null;
}

async function extractPdfWithPoppler(filePath) {
  const pdfinfoBins = ['/opt/homebrew/bin/pdfinfo', '/usr/local/bin/pdfinfo', 'pdfinfo'];
  const pdftotextBins = ['/opt/homebrew/bin/pdftotext', '/usr/local/bin/pdftotext', 'pdftotext'];
  const pdfinfo = pdfinfoBins.find((b) => !b.startsWith('/') || existsSync(b));
  const pdftotext = pdftotextBins.find((b) => !b.startsWith('/') || existsSync(b));
  if (!pdftotext) return null;

  let pageCount = 1;
  let title = '';
  if (pdfinfo) {
    try {
      const { stdout } = await execFileAsync(pdfinfo, [filePath], { timeout: 10000 });
      const pm = stdout.match(/^Pages:\s*(\d+)/m);
      if (pm) pageCount = Math.max(1, Number(pm[1]));
      const tm = stdout.match(/^Title:\s*(.+)$/m);
      if (tm) title = tm[1].trim();
    } catch {
      // proceed with single-shot pdftotext
    }
  }

  try {
    const { stdout } = await execFileAsync(pdftotext, ['-layout', filePath, '-'], {
      timeout: 30000,
      maxBuffer: 40 * 1024 * 1024,
    });
    const rawPages = stdout.split('\f');
    if (rawPages.length > 1 && rawPages[rawPages.length - 1].trim() === '') rawPages.pop();
    const pages = rawPages.map((txt, idx) => ({ page: idx + 1, text: txt }));
    return {
      title,
      pageCount: Math.max(pageCount, pages.length || 1),
      toc: [],
      pages: pages.length ? pages : [{ page: 1, text: '' }],
      extractor: 'pdftotext',
    };
  } catch {
    return null;
  }
}

export async function extractDocumentContent(filePath, filename, kind) {
  if (kind === 'pdf') {
    const extracted =
      (await extractPdfWithPyMuPDF(filePath)) ||
      (await extractPdfWithPoppler(filePath));
    if (!extracted) {
      return {
        title: deriveDocumentTitle(filename, '', ''),
        pageCount: 1,
        charCount: 0,
        hasText: false,
        extractor: 'none',
        toc: [],
        summary: '',
        pages: [],
      };
    }
    const pages = extracted.pages.map((p, idx) => {
      const text = cleanExtractedPageText(p.text);
      return { page: p.page || idx + 1, text, charCount: text.length };
    });
    const charCount = pages.reduce((acc, p) => acc + p.charCount, 0);
    const firstText = pages[0]?.text || '';
    const toc = Array.isArray(extracted.toc) ? extracted.toc : [];
    return {
      title: deriveDocumentTitle(filename, extracted.title, firstText),
      pageCount: extracted.pageCount || pages.length || 1,
      charCount,
      hasText: charCount > 20,
      extractor: extracted.extractor,
      toc,
      summary: deriveDocumentSummary(firstText),
      pages,
    };
  }

  // UTF-8 text / Markdown / code files: split into ~3500 char pseudo-pages for clean search & citation
  const raw = readFileSync(filePath, 'utf8').replace(/\r\n/g, '\n');
  const chunkSize = 3500;
  const pages = [];
  if (raw.length <= chunkSize) {
    pages.push({ page: 1, text: raw.trim(), charCount: raw.trim().length });
  } else {
    let cursor = 0;
    let pageNum = 1;
    while (cursor < raw.length) {
      let end = Math.min(raw.length, cursor + chunkSize);
      if (end < raw.length) {
        const nl = raw.lastIndexOf('\n', end);
        if (nl > cursor + chunkSize * 0.6) end = nl;
      }
      const chunk = raw.slice(cursor, end).trim();
      if (chunk) {
        pages.push({ page: pageNum++, text: chunk, charCount: chunk.length });
      }
      cursor = end;
    }
  }
  const charCount = pages.reduce((acc, p) => acc + p.charCount, 0);
  const toc = kind === 'markdown' ? extractMarkdownToc(raw) : [];
  return {
    title: deriveDocumentTitle(filename, '', pages[0]?.text || ''),
    pageCount: Math.max(1, pages.length),
    charCount,
    hasText: charCount > 0,
    extractor: 'utf8',
    toc,
    summary: deriveDocumentSummary(pages[0]?.text || ''),
    pages,
  };
}

export async function saveAndParseDocument({
  buffer,
  filename,
  mainlineId,
  baseDir = DOCUMENTS_DIR,
}) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error('文件内容为空');
  }
  if (buffer.length > MAX_UPLOAD_BYTES) {
    throw new Error(`文件超过大小上限（最大 ${Math.round(MAX_UPLOAD_BYTES / 1024 / 1024)}MB）`);
  }

  const safeName = sanitizeFilename(filename);
  if (!isSupportedFilename(safeName)) {
    throw new Error(`暂不支持该文件格式（支持 PDF、Markdown、TXT、LaTeX 与常见代码文件）`);
  }

  const kind = detectKind(safeName);
  const ext = extname(safeName).toLowerCase() || '.txt';
  if (kind === 'pdf') {
    const magic = buffer.subarray(0, 1024).toString('latin1');
    if (!magic.includes('%PDF-')) {
      throw new Error('上传的文件不是有效的 PDF 文档');
    }
  }

  const id = `doc-${randomUUID().slice(0, 8)}`;
  const dir = join(baseDir, id);
  mkdirSync(dir, { recursive: true });
  const storedFileName = `original${ext}`;
  const storedPath = join(dir, storedFileName);
  writeFileSync(storedPath, buffer);

  try {
    const extracted = await extractDocumentContent(storedPath, safeName, kind);
    const extractedAt = Date.now();
    const parsedData = {
      id,
      name: safeName,
      kind,
      pageCount: extracted.pageCount,
      charCount: extracted.charCount,
      extractor: extracted.extractor,
      toc: extracted.toc,
      pages: extracted.pages,
      extractedAt,
    };
    writeFileSync(join(dir, 'parsed.json'), JSON.stringify(parsedData), 'utf8');

    const meta = {
      id,
      name: safeName,
      title: extracted.title,
      kind,
      storedFileName,
      mimeType: mimeForFilename(safeName),
      sizeBytes: buffer.length,
      pageCount: extracted.pageCount,
      charCount: extracted.charCount,
      hasText: extracted.hasText,
      extractor: extracted.extractor,
      toc: extracted.toc,
      summary: extracted.summary,
      mainlineId: mainlineId || undefined,
      createdAt: extractedAt,
    };
    return { meta, parsed: parsedData };
  } catch (err) {
    rmSync(dir, { recursive: true, force: true });
    throw err;
  }
}

export function loadDocumentParsed(docId, baseDir = DOCUMENTS_DIR) {
  const safeId = basename(String(docId || ''));
  if (!safeId || safeId.startsWith('.')) return null;
  const parsedPath = join(baseDir, safeId, 'parsed.json');
  if (!existsSync(parsedPath)) return null;
  try {
    return JSON.parse(readFileSync(parsedPath, 'utf8'));
  } catch {
    return null;
  }
}

export function resolveDocumentFilePath(docMeta, baseDir = DOCUMENTS_DIR) {
  if (!docMeta || !docMeta.id || !docMeta.storedFileName) return null;
  const safeId = basename(String(docMeta.id));
  const safeFile = basename(String(docMeta.storedFileName));
  const full = join(baseDir, safeId, safeFile);
  if (!existsSync(full) || !statSync(full).isFile()) return null;
  return full;
}

const PYMUPDF_RENDER_SCRIPT = `
import sys, warnings
warnings.filterwarnings("ignore")
try:
    import pymupdf as fitz
except ImportError:
    import fitz

src, dst, page_num, dpi = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
doc = fitz.open(src)
idx = max(0, min(len(doc) - 1, page_num - 1))
pix = doc[idx].get_pixmap(dpi=dpi, alpha=False)
pix.save(dst)
`;

export async function renderPdfPageImage(docMeta, pageNum, { baseDir = DOCUMENTS_DIR, dpi = 144 } = {}) {
  if (!docMeta || docMeta.kind !== 'pdf') return null;
  const pdfPath = resolveDocumentFilePath(docMeta, baseDir);
  if (!pdfPath) return null;
  const safePage = Math.max(1, Math.min(docMeta.pageCount || 1, Math.round(Number(pageNum) || 1)));
  const safeDpi = Math.max(96, Math.min(200, Math.round(Number(dpi) || 144)));
  const safeId = basename(String(docMeta.id));
  const cacheDir = join(baseDir, safeId, 'pages');
  mkdirSync(cacheDir, { recursive: true });
  const cachePath = join(cacheDir, `p-${safePage}-${safeDpi}.png`);
  if (existsSync(cachePath) && statSync(cachePath).size > 0) return cachePath;

  const pythonBins = ['/opt/anaconda3/bin/python3', '/opt/homebrew/bin/python3', 'python3'];
  for (const py of pythonBins) {
    if (py.startsWith('/') && !existsSync(py)) continue;
    try {
      await execFileAsync(py, ['-c', PYMUPDF_RENDER_SCRIPT, pdfPath, cachePath, String(safePage), String(safeDpi)], {
        timeout: 15000,
      });
      if (existsSync(cachePath) && statSync(cachePath).size > 0) return cachePath;
    } catch {
      // try next python binary or pdftoppm fallback
    }
  }

  const pdftoppmBins = ['/opt/homebrew/bin/pdftoppm', '/usr/local/bin/pdftoppm', 'pdftoppm'];
  const pdftoppm = pdftoppmBins.find((b) => !b.startsWith('/') || existsSync(b));
  if (pdftoppm) {
    try {
      const prefix = join(cacheDir, `tmp-${safePage}-${safeDpi}`);
      await execFileAsync(pdftoppm, ['-png', '-r', String(safeDpi), '-f', String(safePage), '-l', String(safePage), '-singlefile', pdfPath, prefix], {
        timeout: 15000,
      });
      const out = `${prefix}.png`;
      if (existsSync(out) && statSync(out).size > 0) {
        writeFileSync(cachePath, readFileSync(out));
        rmSync(out, { force: true });
        return cachePath;
      }
    } catch {
      // no renderer available
    }
  }
  return null;
}

export function deleteDocumentFiles(docId, baseDir = DOCUMENTS_DIR) {
  const safeId = basename(String(docId || ''));
  if (!safeId || safeId.startsWith('.')) return;
  const dir = join(baseDir, safeId);
  if (existsSync(dir)) {
    rmSync(dir, { recursive: true, force: true });
  }
}

function tokenizeQuery(queryText) {
  const raw = String(queryText || '').toLowerCase();
  const words = raw
    .split(/[\s,，。.？?！!：:；;、（）()\[\]"'\/_<>-]+/)
    .filter((w) => w.length >= 2);
  const cjk = raw.replace(/[^\u4e00-\u9fa5]/g, '');
  for (let i = 0; i < cjk.length - 1; i++) {
    words.push(cjk.slice(i, i + 2));
  }
  const stop = new Set(['什么', '怎么', '如何', '为什么', '一个', '这个', '那个', '可以', '帮我', '请问', 'the', 'and', 'for', 'with', 'that', 'this', 'from', 'what', 'how']);
  return [...new Set(words.filter((w) => !stop.has(w)))];
}

function parseRequestedPages(queryText, maxPage) {
  const pages = new Set();
  const text = String(queryText || '');
  // Match ranges like "第5-7页", "p.5-7", "pages 5-8"
  for (const m of text.matchAll(/(?:第\s*|p\.?\s*|pages?\s*)(\d{1,3})\s*[-–~至到]\s*(\d{1,3})\s*(?:页)?/gi)) {
    const start = Math.max(1, Number(m[1]));
    const end = Math.min(maxPage, Number(m[2]));
    for (let p = start; p <= Math.min(end, start + 4); p++) pages.add(p);
  }
  // Match single page refs like "第5页", "p.5", "page 12"
  for (const m of text.matchAll(/(?:第\s*(\d{1,3})\s*页|\b(?:p\.?|page)\s*(\d{1,3})\b)/gi)) {
    const p = Number(m[1] || m[2]);
    if (p >= 1 && p <= maxPage) pages.add(p);
  }
  return [...pages];
}

export function searchDocumentPages(parsed, query, limit = 8) {
  if (!parsed || !Array.isArray(parsed.pages)) return [];
  const cleanQ = String(query || '').trim();
  if (!cleanQ) return [];
  const qLower = cleanQ.toLowerCase();
  const tokens = tokenizeQuery(cleanQ);
  const hits = [];

  for (const p of parsed.pages) {
    const text = p.text || '';
    const lower = text.toLowerCase();
    const exactIdx = lower.indexOf(qLower);
    let score = exactIdx !== -1 ? 25 : 0;
    let firstIdx = exactIdx;
    for (const tk of tokens) {
      const idx = lower.indexOf(tk);
      if (idx !== -1) {
        score += tk.length >= 4 ? 4 : 2;
        if (firstIdx === -1) firstIdx = idx;
      }
    }
    if (score > 0) {
      const start = Math.max(0, (firstIdx === -1 ? 0 : firstIdx) - 90);
      const end = Math.min(text.length, start + 260);
      const snippet = `${start > 0 ? '…' : ''}${text.slice(start, end).replace(/\s+/g, ' ').trim()}${end < text.length ? '…' : ''}`;
      hits.push({ page: p.page, score, snippet });
    }
  }

  hits.sort((a, b) => b.score - a.score || a.page - b.page);
  return hits.slice(0, limit);
}

/**
 * Retrieve structured, page-cited excerpts from attached documents to ground LLM prompts.
 */
export function buildDocumentContext(
  docMetas,
  queryText = '',
  { mode = 'query', maxChars = 6800, focusPage, baseDir = DOCUMENTS_DIR } = {},
) {
  const validDocs = (docMetas || []).filter(Boolean);
  if (validDocs.length === 0) return '';

  const sections = [];
  let budget = maxChars;
  const perDocBudget = Math.max(1800, Math.floor(maxChars / validDocs.length));

  for (const doc of validDocs.slice(0, 4)) {
    const parsed = loadDocumentParsed(doc.id, baseDir);
    const headerLines = [
      `### 文档：${doc.title || doc.name}`,
      `- 文件名：\`${doc.name}\` · ${doc.pageCount} 页 · ${doc.charCount.toLocaleString()} 字符`,
    ];
    if (doc.toc && doc.toc.length > 0) {
      const outline = doc.toc
        .filter((t) => t.level <= 2)
        .slice(0, 18)
        .map((t) => `p.${t.page} ${t.title}`)
        .join(' | ');
      headerLines.push(`- 目录大纲：${outline}`);
    }
    if (!parsed || !Array.isArray(parsed.pages) || parsed.pages.length === 0) {
      headerLines.push('- （该 PDF 暂未提取到可选中文本，可能是扫描图片版；请如实说明。）');
      sections.push(headerLines.join('\n'));
      continue;
    }

    const docLimit = Math.min(budget, perDocBudget);
    const pickedPages = new Map(); // page -> reason

    const addPage = (pageNum, reason) => {
      const pObj = parsed.pages.find((p) => p.page === pageNum);
      if (pObj && pObj.text && !pickedPages.has(pageNum)) {
        pickedPages.set(pageNum, reason);
      }
    };

    if (Number.isInteger(focusPage) && focusPage >= 1 && focusPage <= doc.pageCount) {
      addPage(focusPage, '当前阅读页');
    }

    // Always include page 1 (title + abstract + intro) when budget permits
    addPage(1, '首页/摘要');

    if (mode === 'overview') {
      // Sample key section openings from TOC (or evenly distributed pages)
      if (doc.toc && doc.toc.length > 0) {
        const majorPages = [...new Set(doc.toc.filter((t) => t.level === 1 && t.page <= Math.min(doc.pageCount, 12)).map((t) => t.page))];
        for (const mp of majorPages.slice(0, 5)) addPage(mp, '章节开头');
      }
      if (pickedPages.size < 4) {
        for (const pNum of [2, 4, 6, 8].filter((n) => n <= doc.pageCount)) {
          addPage(pNum, '核心内容');
        }
      }
    } else {
      // Explicit page citations in user query
      for (const pNum of parseRequestedPages(queryText, doc.pageCount)) {
        addPage(pNum, '用户指定页');
      }
      // Match TOC titles mentioned in query
      const tokens = tokenizeQuery(queryText);
      if (doc.toc && tokens.length > 0) {
        for (const t of doc.toc) {
          const tl = t.title.toLowerCase();
          if (tokens.some((tk) => tl.includes(tk))) {
            addPage(t.page, `匹配章节「${t.title}」`);
          }
        }
      }
      // Relevance-scored pages across the full paper
      const hits = searchDocumentPages(parsed, queryText, 6);
      for (const h of hits) {
        addPage(h.page, '关键词相关');
      }
      // If query was generic (no matches), grab pages 2-3 to provide intro/method grounding
      if (pickedPages.size <= 1) {
        addPage(2, '引言/动机');
        if (doc.pageCount >= 4) addPage(4, '方法概览');
      }
    }

    const headText = headerLines.join('\n');
    let used = headText.length;
    const excerptBlocks = [];
    const targetEntries = [...pickedPages.entries()].slice(0, 6);
    const maxPerPage = Math.max(520, Math.floor((docLimit - used - 200) / Math.max(1, targetEntries.length)));

    for (const [pageNum, reason] of targetEntries) {
      const pObj = parsed.pages.find((p) => p.page === pageNum);
      if (!pObj) continue;
      if (used >= docLimit - 180) break;
      const sliceLen = Math.min(maxPerPage, docLimit - used - 80);
      const text = pObj.text.slice(0, Math.max(260, sliceLen)).trim();
      const suffix = pObj.text.length > text.length ? '\n...(本页其余内容已截断)' : '';
      const block = `[来源: ${doc.name} · 第 ${pageNum} 页 · ${reason}]\n${text}${suffix}`;
      excerptBlocks.push(block);
      used += block.length + 2;
    }

    const docSection = [headText, ...excerptBlocks].join('\n\n');
    sections.push(docSection);
    budget = Math.max(0, budget - docSection.length);
    if (budget < 400) break;
  }

  return sections.join('\n\n');
}

export function resolveDocsForContext(state, { mainlineId, docIds } = {}) {
  const allDocs = state.documents || [];
  if (allDocs.length === 0) return [];
  const selectedIds = new Set();
  if (Array.isArray(docIds)) {
    for (const id of docIds) {
      if (typeof id === 'string' && id) selectedIds.add(id);
    }
  }
  const ml = mainlineId ? state.mainlines.find((m) => m.id === mainlineId) : null;
  if (ml && Array.isArray(ml.documentIds)) {
    for (const id of ml.documentIds) {
      if (typeof id === 'string' && id) selectedIds.add(id);
    }
  }
  for (const d of allDocs) {
    if (mainlineId && d.mainlineId === mainlineId) selectedIds.add(d.id);
  }
  return allDocs.filter((d) => selectedIds.has(d.id));
}
