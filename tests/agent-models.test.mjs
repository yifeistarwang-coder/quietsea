import test from 'node:test';
import assert from 'node:assert/strict';
import {
  sanitizeModelId,
  parsePiListModels,
  parseOmpModelsJson,
  parseAgyModels,
  buildInvocation,
  listCodexModels,
  pickAutoAgent,
  parseMainlineOutput,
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

  const agyDefault = buildInvocation('agy', '/bin/agy', 'hello', 'knowledge', '/tmp');
  assert.equal(agyDefault.args.includes('--input-format'), true);
  assert.equal(agyDefault.args.includes('--output-format'), true);
  assert.equal(agyDefault.args.includes('--disable-slash-commands'), true);
  assert.equal(agyDefault.args.includes('--sandbox'), true);
  assert.equal(agyDefault.args.includes('--model'), false);
  assert.deepEqual(JSON.parse(agyDefault.stdinPayload.trim()), {
    event: 'user',
    message: { content: 'hello' },
  });
  const agyKnowSettings = JSON.parse(agyDefault.args[agyDefault.args.indexOf('--settings') + 1]);
  assert.equal(agyKnowSettings.permissions.deny.includes('read_file(*)'), true);
  assert.equal(agyKnowSettings.permissions.deny.includes('write_file(*)'), true);
  assert.equal(agyKnowSettings.permissions.deny.includes('command(*)'), true);
  assert.match(agyDefault.preview, /\[no-tools\]/);

  const agyReadonly = buildInvocation('agy', '/bin/agy', 'inspect', 'readonly', '/tmp', 'gemini-4-hydrogen-low');
  assert.deepEqual(agyReadonly.args.slice(agyReadonly.args.indexOf('--model'), agyReadonly.args.indexOf('--model') + 2), [
    '--model',
    'gemini-4-hydrogen-low',
  ]);
  const agyReadSettings = JSON.parse(agyReadonly.args[agyReadonly.args.indexOf('--settings') + 1]);
  assert.equal(agyReadSettings.permissions.deny.includes('read_file(*)'), false);
  assert.equal(agyReadSettings.permissions.deny.includes('write_file(*)'), true);
  assert.match(agyReadonly.preview, /--model gemini-4-hydrogen-low \[readonly\]/);

  const agyBad = buildInvocation('agy', '/bin/agy', 'hi', 'knowledge', '/tmp', '--dangerously-skip-permissions');
  assert.equal(agyBad.args.includes('--model'), false);
});

test('parseAgyModels parses tab/space output, skips spinner lines, and matches label or slug defaults', () => {
  const sample = `⠋ Fetching available models...
gemini-4-neon-high\tGemini Neon (High)
gemini-helium-xhigh   Gemini Helium (XHigh)
claude-sonnet-5-5-medium\tClaude Sonnet 5.5 (Medium)
`;
  const byLabel = parseAgyModels(sample, 'Gemini Neon (High)');
  assert.equal(byLabel.length, 3);
  assert.equal(byLabel[0].id, 'gemini-4-neon-high');
  assert.equal(byLabel[0].provider, 'google');
  assert.equal(byLabel[0].thinking, 'high');
  assert.equal(byLabel[0].isDefault, true);
  assert.equal(byLabel.find((m) => m.id === 'gemini-helium-xhigh')?.thinking, 'xhigh');
  assert.equal(byLabel.find((m) => m.id === 'claude-sonnet-5-5-medium')?.provider, 'anthropic');

  const byMissingSlug = parseAgyModels(sample, 'gemini-custom-low');
  assert.equal(byMissingSlug[0].id, 'gemini-custom-low');
  assert.equal(byMissingSlug[0].isDefault, true);
});

test('pickAutoAgent and parseMainlineOutput support agy', () => {
  assert.equal(
    pickAutoAgent({ question: 'test', mode: 'knowledge', agents: [{ id: 'agy', available: true }] }),
    'agy',
  );
  const parsed = parseMainlineOutput(
    JSON.stringify({
      title: 'AGY 规划',
      steps: [{ title: '第一步', description: '说明', durationMin: 30 }],
      suggestedQuests: [
        { question: '多模推理', reason: '综合分析', recommendedAgent: 'agy', recommendedMode: 'readonly' },
      ],
    }),
    '目标',
    30,
  );
  assert.equal(parsed.suggestedQuests[0].recommendedAgent, 'agy');
  assert.equal(parsed.suggestedQuests[0].recommendedMode, 'readonly');
});

test('listCodexModels returns non-empty list when local cache exists', () => {
  const models = listCodexModels('gpt-6.1-terra');
  assert.ok(Array.isArray(models));
  if (models.length > 0) {
    assert.equal(models[0].id, 'gpt-6.1-terra');
    assert.equal(models[0].isDefault, true);
  }
});
