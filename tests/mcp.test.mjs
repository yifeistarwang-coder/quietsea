import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTools } from '../mcp/tools.mjs';
import { appendWorkspaceEntry, focusContext, taskSummary } from '../server/bot-workspace.mjs';
import { createSeedState } from '../server/seed-data.mjs';

const target = { mainlineId: 'ml-seed-db-index', stepId: 'step-seed-1' };
const entry = { ...target, text: '核对叶子链表' };

test('生成五份客户端配置，支持带空格的路径、自定义端口和只读模式，不写入令牌', t => {
  const root = mkdtempSync(join(tmpdir(), 'QuietSea 测试-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  cpSync(new URL('../mcp/', import.meta.url), join(root, 'mcp'), { recursive: true });
  const env = { QUIETSEA_PORT: '54408', QUIETSEA_READ_ONLY: '1' };
  const proc = spawnSync(process.execPath, [join(root, 'mcp/configure.mjs')], {
    env: { ...env, HOME: root, QUIETSEA_BOT_TOKEN: 'fixture-private-value' }, encoding: 'utf8',
  });
  assert.equal(proc.status, 0, proc.stderr);
  const read = name => readFileSync(join(root, 'release/mcp', name), 'utf8');
  const serverPath = realpathSync(join(root, 'mcp/server.mjs'));
  for (const [name, options] of [
    ['agy/mcp_config.json', { disabled: false }],
    ['omp/mcp.json', { type: 'stdio' }],
    ['pi/mcp.json', { exposure: 'direct' }],
  ]) {
    const config = JSON.parse(read(name));
    assert.deepEqual(config, { mcpServers: { quietsea: {
      command: process.execPath, args: [serverPath], env, ...options,
    } } });
  }
  for (const name of ['codex.toml', 'cordis.patch.yml']) {
    const config = read(name);
    assert.ok(config.includes(JSON.stringify(serverPath)));
    assert.match(config, /QUIETSEA_PORT[ :=]+"54408"/);
    assert.match(config, /QUIETSEA_READ_ONLY[ :=]+"1"/);
    assert.doesNotMatch(config, /fixture-private-value/);
  }
});

function stdio(messages, readOnly = false) {
  const proc = spawnSync(process.execPath, [fileURLToPath(new URL('../mcp/server.mjs', import.meta.url))], {
    input: messages.map(m => typeof m === 'string' ? m : JSON.stringify({ jsonrpc: '2.0', ...m })).join('\n') + '\n',
    env: { QUIETSEA_READ_ONLY: readOnly ? '1' : '0' },
    encoding: 'utf8', timeout: 4000,
  });
  assert.equal(proc.status, 0, proc.stderr);
  return proc.stdout.trim().split('\n').map(line => JSON.parse(line));
}

test('MCP stdio 可离线握手、列出工具并处理错误，通知不产生回包', () => {
  const messages = stdio([
    'not-json',
    { id: 0, method: 'initialize', params: { protocolVersion: '2025-06-18' } },
    { method: 'notifications/initialized' },
    { id: 'list', method: 'tools/list' },
    { id: 3, method: 'tools/call', params: { name: 'append_note', arguments: target } },
    { id: 4, method: 'ping' },
    { id: 5, method: 'unknown' },
  ]);
  assert.equal(messages.length, 6);
  const response = new Map(messages.map(m => [m.id, m]));
  assert.equal(response.get(null).error.code, -32700);
  assert.equal(response.get(0).result.protocolVersion, '2025-06-18');
  assert.deepEqual(response.get('list').result.tools.map(t => t.name),
    ['get_context', 'list_tasks', 'get_task', 'capture_idea', 'append_note']);
  assert.equal(response.get(3).result.isError, true);
  assert.deepEqual(response.get(4).result, {});
  assert.equal(response.get(5).error.code, -32601);
});

test('新版 MCP 可独立探测，只读模式禁止直接调用写工具', () => {
  const _meta = { 'io.modelcontextprotocol/protocolVersion': '2026-07-28' };
  const [probe] = stdio([{ id: 1, method: 'server/discover', params: { _meta } }]);
  assert.deepEqual(probe.result.supportedVersions, ['2026-07-28']);
  const [list, blocked, unsupported] = stdio([
    { id: 2, method: 'tools/list', params: { _meta } },
    { id: 3, method: 'tools/call', params: { _meta, name: 'capture_idea', arguments: entry } },
    { id: 4, method: 'server/discover', params: { _meta: { 'io.modelcontextprotocol/protocolVersion': 'unknown' } } },
  ], true);
  assert.equal(list.result.resultType, 'complete');
  assert.equal(list.result.tools.length, 3);
  assert.ok(list.result.tools.every(t => t.annotations.readOnlyHint));
  assert.equal(blocked.error.code, -32602);
  assert.equal(unsupported.error.code, -32022);
});

test('读取限定字段，旧版 API 的配置、记忆、日志、验收答案不会进入模型上下文', async t => {
  const state = createSeedState('.');
  const task = state.quests[0];
  task.markdownResult = 'a'.repeat(6000) + '第二页';
  const oldContext = { ...focusContext(state), bot: state.personalAgent, recentMemories: state.memories };
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(init.headers.Authorization, 'Bearer fixture');
    assert.equal(init.redirect, 'error');
    requests.push(url);
    if (url.includes('context?')) return Response.json(oldContext);
    if (url.includes('tasks?')) return Response.json({ tasks: [task, { ...task, mainlineId: 'unrelated' }] });
    return Response.json({ task });
  });
  const { call } = createTools({ QUIETSEA_PORT: '54321', QUIETSEA_BOT_TOKEN: 'fixture' });
  const context = await call('get_context');
  assert.deepEqual(Object.keys(context), ['activeMainline']);
  assert.equal(context.activeMainline.currentStepId, target.stepId);
  assert.equal(requests[0], 'http://127.0.0.1:54321/api/bot/context?view=focus');
  const result = await call('list_tasks', { mainlineId: target.mainlineId, limit: 1 });
  assert.deepEqual(result.tasks, [taskSummary(task)]);
  const page = await call('get_task', { taskId: task.id });
  assert.equal(page.nextOffset, 6000);
  assert.equal(page.report.length, 6000);
  assert.equal('events' in page || 'challenge' in page, false);
  const last = await call('get_task', { taskId: task.id, offset: page.nextOffset });
  assert.equal(last.report, '第二页');
  assert.equal(last.nextOffset, null);
});

test('参数校验在 HTTP 前完成，鉴权错误不回显服务端原文或令牌', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ error: 'fixture' }, { status: 401 }));
  const { call } = createTools({ QUIETSEA_BOT_TOKEN: 'fixture' });
  assert.throws(() => createTools({ QUIETSEA_PORT: '70000' }), /端口/);
  assert.throws(() => createTools({ QUIETSEA_READ_ONLY: 'yes' }), /QUIETSEA_READ_ONLY/);
  assert.equal(createTools({ QUIETSEA_READ_ONLY: 'true' }).tools.length, 3);
  await assert.rejects(call('get_task', { taskId: '../other' }), /taskId/);
  await assert.rejects(call('list_tasks', { limit: 21 }), /limit/);
  await assert.rejects(call('append_note', { ...entry, text: '   ' }), /2000/);
  await assert.rejects(call('capture_idea', { ...entry, text: '字'.repeat(2001) }), /2000/);
  await assert.rejects(call('capture_idea', { ...entry, removeId: 'old' }), /不支持/);
  await assert.rejects(createTools({ QUIETSEA_READ_ONLY: '1' }).call('append_note', entry), /未开放/);
  assert.equal(fetch.mock.callCount(), 0);
  await assert.rejects(call('get_context'), err => /鉴权/.test(err.message) && !err.message.includes('fixture'));
});

test('MCP 写入仅访问受鉴权的追加接口，使用服务端确认的步骤 ID', async t => {
  const state = createSeedState('.');
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const { pathname } = new URL(url);
    assert.ok(['/api/bot/ideas', '/api/bot/notes'].includes(pathname));
    assert.equal(init.method, 'POST');
    assert.equal(init.headers.Authorization, 'Bearer fixture');
    const { status, data } = appendWorkspaceEntry(state, pathname.split('/').at(-1), JSON.parse(init.body), {
      saveState() {}, broadcast() {},
    });
    return Response.json(data, { status });
  });
  const { call } = createTools({ QUIETSEA_BOT_TOKEN: 'fixture' });
  const idea = await call('capture_idea', entry);
  assert.equal(idea.ideaId, state.mainlines[0].ideas[0].id);
  assert.equal((await call('append_note', entry)).added, true);
  assert.equal(focusContext(state).activeMainline.currentNote, entry.text);
  await assert.rejects(call('append_note', { ...entry, stepId: 'gone' }), /get_context/);
});

test('主线切换后仍追加到原步骤，保留原文和完成状态，连续重试不重复保存或广播', () => {
  const state = createSeedState('.');
  const plan = state.mainlines[0];
  const step = plan.steps[1];
  step.note = '已有笔记\n';
  state.mainlines.unshift({ id: 'new', steps: [{ id: 'other' }] });
  state.activeMainlineId = 'new';
  const events = [], saved = [];
  const deps = { saveState: s => saved.push(structuredClone(s)), broadcast: (...args) => events.push(args) };
  for (const kind of ['ideas', 'notes']) {
    const first = appendWorkspaceEntry(state, kind, entry, deps);
    const retry = appendWorkspaceEntry(state, kind, entry, deps);
    assert.equal(first.status, 201);
    assert.equal(retry.data.added, false);
    assert.equal(first.data.ideaId, retry.data.ideaId);
    assert.equal(appendWorkspaceEntry(state, kind, { ...entry, stepId: 'other' }, deps).status, 404);
    assert.equal(appendWorkspaceEntry(state, kind, { ...entry, text: '  ' }, deps).status, 400);
  }
  assert.equal(events.length, 2);
  assert.equal(saved.length, 2);
  assert.deepEqual(events[1], ['mainline_updated', { mainline: plan, activeMainlineId: 'new' }]);
  assert.equal(plan.ideas.length, 1);
  assert.equal(step.note, '已有笔记\n\n\n核对叶子链表');
  assert.equal(step.done, false);
  assert.equal(saved[1].mainlines[1].steps[1].note, step.note);
});

test('保存失败回滚并禁止广播，重试仍能成功', () => {
  const state = createSeedState('.');
  const original = structuredClone(state);
  for (const kind of ['ideas', 'notes']) {
    assert.throws(() => appendWorkspaceEntry(state, kind, entry, {
      saveState() { throw new Error('disk full'); }, broadcast: assert.fail,
    }), /disk full/);
    assert.deepEqual(state, original);
  }
  assert.equal(appendWorkspaceEntry(state, 'notes', entry, { saveState() {}, broadcast() {} }).status, 201);
});
