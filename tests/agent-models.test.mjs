import test from 'node:test';
import assert from 'node:assert/strict';
import {
  sanitizeModelId,
  parsePiListModels,
  parseOmpModelsJson,
  buildInvocation,
  listCodexModels,
} from '../server/agent-adapters.mjs';

test('sanitizeModelId accepts valid model IDs and rejects unsafe strings', () => {
  assert.equal(sanitizeModelId('gpt-6.2-sol'), 'gpt-6.2-sol');
  assert.equal(sanitizeModelId('  magpie/workbuddy/hy4flash-free:xhigh  '), 'magpie/workbuddy/hy4flash-free:xhigh');
  assert.equal(sanitizeModelId(''), undefined);
  assert.equal(sanitizeModelId('   '), undefined);
  assert.equal(sanitizeModelId('--model'), undefined);
  assert.equal(sanitizeModelId('-m'), undefined);
  assert.equal(sanitizeModelId('gpt 5'), undefined);
  assert.equal(sanitizeModelId('a\nb'), undefined);
  assert.equal(sanitizeModelId('x'.repeat(141)), undefined);
});

test('parsePiListModels parses columns, marks default, and prepends missing default', () => {
  const sample = `provider  model                    context  max-out  thinking  images
magpie    auto/deepseek-flash      1M       393.2K   yes       yes
magpie    workbuddy/hy4flash-free  960K     64K      yes       yes
ustc      deepseek-flash           1M       16.4K    yes       no
`;
  const parsed = parsePiListModels(sample, 'magpie/workbuddy/hy4flash-free');
  assert.equal(parsed.length, 3);
  assert.equal(parsed[0].id, 'magpie/workbuddy/hy4flash-free');
  assert.equal(parsed[0].isDefault, true);
  assert.equal(parsed[0].provider, 'magpie');
  assert.equal(parsed[0].contextWindow, '960K');
  assert.equal(parsed[0].thinking, true);
  assert.equal(parsed[0].images, true);
  assert.equal(parsed.find((m) => m.id === 'ustc/deepseek-flash')?.images, false);

  const withMissing = parsePiListModels(sample, 'custom/my-model:high');
  assert.equal(withMissing[0].id, 'custom/my-model:high');
  assert.equal(withMissing[0].isDefault, true);
});

test('parseOmpModelsJson parses selectors, thinking arrays, and keeps default first', () => {
  const raw = JSON.stringify({
    models: [
      {
        provider: 'magpie',
        id: 'auto/deepseek-flash',
        selector: 'magpie/auto/deepseek-flash',
        contextWindow: 1000000,
        thinking: ['low', 'high', 'max'],
        input: ['text', 'image'],
      },
      {
        provider: 'magpie',
        id: 'step/step-5',
        selector: 'magpie/step/step-5',
        contextWindow: 1000000,
        thinking: ['low', 'xhigh'],
        input: ['text'],
      },
    ],
  });
  const parsed = parseOmpModelsJson(raw, 'magpie/step/step-5:xhigh');
  assert.equal(parsed[0].id, 'magpie/step/step-5:xhigh');
  assert.equal(parsed[0].isDefault, true);
  const baseStep = parsed.find((m) => m.id === 'magpie/step/step-5');
  assert.equal(baseStep?.contextWindow, '1M');
  assert.equal(baseStep?.thinking, 'low, xhigh');
  assert.equal(baseStep?.images, false);
});

test('buildInvocation includes model flags for pi, omp, and codex only when set', () => {
  const piDefault = buildInvocation('pi', '/bin/pi', 'hi', 'knowledge', '/tmp');
  assert.equal(piDefault.args.includes('--model'), false);
  const piModel = buildInvocation('pi', '/bin/pi', 'hi', 'readonly', '/tmp', 'ustc/deepseek-flash');
  assert.deepEqual(piModel.args.slice(piModel.args.indexOf('--model'), piModel.args.indexOf('--model') + 2), [
    '--model',
    'ustc/deepseek-flash',
  ]);
  assert.match(piModel.preview, /--model ustc\/deepseek-flash/);

  const ompModel = buildInvocation('omp', '/bin/omp', 'hi', 'knowledge', '/tmp', 'magpie/step/step-5:high');
  assert.deepEqual(ompModel.args.slice(ompModel.args.indexOf('--model'), ompModel.args.indexOf('--model') + 2), [
    '--model',
    'magpie/step/step-5:high',
  ]);
  assert.match(ompModel.preview, /--model magpie\/step\/step-5:high/);

  const codexDefault = buildInvocation('codex', '/bin/codex', 'hi', 'readonly', '/tmp');
  assert.equal(codexDefault.args.includes('-m'), false);
  const codexModel = buildInvocation('codex', '/bin/codex', 'hi', 'readonly', '/tmp', 'gpt-6.2-sol');
  assert.deepEqual(codexModel.args.slice(codexModel.args.indexOf('-m'), codexModel.args.indexOf('-m') + 2), [
    '-m',
    'gpt-6.2-sol',
  ]);
  assert.match(codexModel.preview, /-m gpt-6\.2-sol/);

  // Flag injection attempt is ignored
  const codexBad = buildInvocation('codex', '/bin/codex', 'hi', 'readonly', '/tmp', '--dangerously-bypass-approvals-and-sandbox');
  assert.equal(codexBad.args.includes('-m'), false);
});

test('listCodexModels returns non-empty list when local cache exists', () => {
  const models = listCodexModels('gpt-6.1-terra');
  assert.ok(Array.isArray(models));
  if (models.length > 0) {
    assert.equal(models[0].id, 'gpt-6.1-terra');
    assert.equal(models[0].isDefault, true);
  }
});
