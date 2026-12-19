#!/usr/bin/env node
import { createInterface } from 'node:readline';
import { createTools } from './tools.mjs';

const { tools, call } = createTools();
const serverInfo = { name: 'quietsea', version: '0.1.0' };
const capabilities = { tools: {} };
const modernVersion = '2026-07-28';
const legacyVersions = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const cache = { ttlMs: 0, cacheScope: 'private' };
const pending = new Map();
let initialized = false;

function send(id, response) {
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, ...response }) + '\n');
}

function error(id, code, message, data) {
  send(id, { error: { code, message, data } });
}

async function handle(line) {
  let message;
  try {
    message = JSON.parse(line);
  } catch {
    return error(null, -32700, 'Parse error');
  }
  if (message?.jsonrpc !== '2.0' || typeof message.method !== 'string') {
    return error(null, -32600, 'Invalid Request');
  }
  const { method, id, params = {} } = message;
  if (id === undefined) {
    if (method === 'notifications/cancelled') pending.get(params?.requestId)?.abort();
    return;
  }
  if (typeof id !== 'string' && !Number.isSafeInteger(id)) return error(null, -32600, 'Invalid id');
  if (!params || typeof params !== 'object' || Array.isArray(params)) return error(id, -32602, 'Invalid params');

  // Codex negotiates with initialize. Recent DSH versions probe server/discover
  // in a separate process and send version metadata on every subsequent RPC.
  const version = params._meta?.['io.modelcontextprotocol/protocolVersion'];
  const modern = version !== undefined || method === 'server/discover';
  if (version !== undefined && version !== modernVersion) {
    return error(id, -32022, 'Unsupported protocol version', { supported: [modernVersion], requested: version });
  }
  const reply = result => send(id, { result: modern ? { resultType: 'complete', ...result } : result });
  switch (method) {
    case 'server/discover':
      return reply({
        supportedVersions: [modernVersion], capabilities, ...cache,
        _meta: { 'io.modelcontextprotocol/serverInfo': serverInfo },
      });
    case 'initialize': {
      if (typeof params.protocolVersion !== 'string') return error(id, -32602, 'Missing protocolVersion');
      const protocolVersion = legacyVersions.includes(params.protocolVersion)
        ? params.protocolVersion : legacyVersions[0];
      initialized = true;
      return reply({ protocolVersion, capabilities, serverInfo });
    }
    case 'ping':
      return reply({});
    case 'tools/list':
    case 'tools/call':
      if (!modern && !initialized) return error(id, -32600, 'Initialize first');
      break;
    default:
      return error(id, -32601, 'Method not found');
  }
  if (method === 'tools/list') return reply(modern ? { tools, ...cache } : { tools });
  if (!tools.some(t => t.name === params.name)) return error(id, -32602, 'Unknown tool');
  if (pending.has(id)) return error(id, -32600, 'Duplicate request id');
  const controller = new AbortController();
  pending.set(id, controller);
  try {
    const data = await call(params.name, params.arguments, controller.signal);
    if (!controller.signal.aborted) {
      reply({ content: [{ type: 'text', text: JSON.stringify(data) }], structuredContent: data });
    }
  } catch (err) {
    if (!controller.signal.aborted) {
      const text = err instanceof TypeError ? 'QuietSea 返回的数据格式不兼容' : err.message;
      reply({ content: [{ type: 'text', text }], isError: true });
    }
  } finally {
    pending.delete(id);
  }
}

const input = createInterface({ input: process.stdin, crlfDelay: Infinity });
input.on('line', line => {
  if (line.trim()) void handle(line).catch(() => error(null, -32603, 'Internal error'));
});
