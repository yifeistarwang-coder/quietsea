import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  cleanExtractedPageText,
  deriveDocumentTitle,
  saveAndParseDocument,
  loadDocumentParsed,
  searchDocumentPages,
  buildDocumentContext,
  deleteDocumentFiles,
  renderPdfPageImage,
} from '../server/documents.mjs';
import { buildMainlinePrompt, parseMainlineOutput } from '../server/agent-adapters.mjs';

test('cleanExtractedPageText strips ICLR review margin numbers without breaking prose', () => {
  const raw = [
    ...Array.from({ length: 14 }, (_, i) => String(i).padStart(3, '0')),
    'CUDACOACH: GUIDING CUDA KERNEL OPTIMIZA-',
    'TION WITH DIVERSE STRATEGIES',
    'We evaluate on 250 KernelBench tasks with 19.2% speedup.',
  ].join('\n');
  const cleaned = cleanExtractedPageText(raw);
  assert.doesNotMatch(cleaned, /^000$/m);
  assert.doesNotMatch(cleaned, /^013$/m);
  assert.match(cleaned, /OPTIMIZATION WITH DIVERSE STRATEGIES/);
  assert.match(cleaned, /250 KernelBench tasks/);
  assert.match(cleaned, /19\.2%/);
});

test('deriveDocumentTitle skips conference review boilerplate', () => {
  const p1 = `Under review as a conference paper at ICLR 2027
CUDACoach: Guiding CUDA Kernel Optimization
Anonymous authors
Paper under double-blind review
ABSTRACT
Optimizing CUDA kernels is critical.`;
  const title = deriveDocumentTitle('28138_CUDACoach.pdf', '', p1);
  assert.match(title, /CUDACoach: Guiding CUDA Kernel Optimization/);
});

test('saveAndParseDocument handles markdown upload, search, context, and cleanup', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'qs-doc-test-'));
  try {
    const md = `# Kernel Optimization Notes\n\n## Verified Strategy Mining\nReconstruct strategies from verified edits.\n\n## Diversity Reward\nDownweight frequently used optimization techniques.`;
    const { meta, parsed } = await saveAndParseDocument({
      buffer: Buffer.from(md, 'utf8'),
      filename: 'notes.md',
      mainlineId: 'ml-test',
      baseDir: dir,
    });
    assert.equal(meta.kind, 'markdown');
    assert.equal(meta.title, 'Kernel Optimization Notes');
    assert.ok(meta.hasText);
    assert.ok(meta.toc.length >= 2);
    assert.equal(parsed.pages.length, 1);

    const loaded = loadDocumentParsed(meta.id, dir);
    assert.ok(loaded);
    const hits = searchDocumentPages(loaded, 'Diversity Reward');
    assert.equal(hits.length, 1);
    assert.equal(hits[0].page, 1);

    const ctx = buildDocumentContext([meta], 'Diversity Reward', { mode: 'query', baseDir: dir });
    assert.match(ctx, /第 1 页/);
    assert.match(ctx, /Downweight frequently used/);

    deleteDocumentFiles(meta.id, dir);
    assert.equal(existsSync(join(dir, meta.id)), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('saveAndParseDocument rejects invalid PDF magic bytes', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'qs-doc-bad-'));
  try {
    await assert.rejects(
      () => saveAndParseDocument({ buffer: Buffer.from('not a pdf'), filename: 'fake.pdf', baseDir: dir }),
      /不是有效的 PDF/,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('saveAndParseDocument parses real CUDACoach PDF when present', async (t) => {
  const pdfPath = '/Users/yifeiwang/Downloads/28138_CUDACoach_Guiding_CUDA_K.pdf';
  if (!existsSync(pdfPath)) {
    t.skip('CUDACoach PDF not present');
    return;
  }
  const dir = mkdtempSync(join(tmpdir(), 'qs-doc-pdf-'));
  try {
    const buf = readFileSync(pdfPath);
    const { meta, parsed } = await saveAndParseDocument({
      buffer: buf,
      filename: '28138_CUDACoach_Guiding_CUDA_K.pdf',
      baseDir: dir,
    });
    assert.equal(meta.kind, 'pdf');
    assert.equal(meta.pageCount, 28);
    assert.ok(meta.hasText);
    assert.ok(meta.charCount > 50000);
    assert.ok(meta.toc.length >= 10);
    assert.match(meta.title, /CUDACOACH/i);

    const hits = searchDocumentPages(parsed, 'verified strategy mining', 5);
    assert.ok(hits.length >= 1);

    const pngPath = await renderPdfPageImage(meta, 1, { baseDir: dir, dpi: 120 });
    assert.ok(pngPath && existsSync(pngPath));
    const pngHeader = readFileSync(pngPath).subarray(0, 8);
    assert.equal(pngHeader[0], 0x89);
    assert.equal(pngHeader[1], 0x50);
    assert.equal(pngHeader[2], 0x4e);
    assert.equal(pngHeader[3], 0x47);

    const overviewCtx = buildDocumentContext([meta], '精读论文', { mode: 'overview', maxChars: 6000, baseDir: dir });
    assert.match(overviewCtx, /目录大纲/);
    assert.match(overviewCtx, /第 1 页/);
    assert.match(overviewCtx, /KernelBench/i);

    const prompt = buildMainlinePrompt({
      goal: '精读 CUDACoach',
      totalMinutes: 120,
      track: 'research',
      docContext: overviewCtx,
    });
    assert.match(prompt, /pageRef/);
    assert.match(prompt, /KernelBench/i);

    const plan = parseMainlineOutput(
      JSON.stringify({
        title: 'CUDACoach 论文精读',
        steps: [
          { title: '问题与动机', description: '读第 1-3 页', durationMin: 20, pageRef: 'p.1-3' },
          { title: '方法与奖励', description: '读第 4-6 页', durationMin: 40, pageRef: 'p.4-6' },
        ],
        suggestedQuests: [],
      }),
      '精读',
      60,
    );
    assert.equal(plan.steps[0].pageRef, 'p.1-3');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
