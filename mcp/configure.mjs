import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { settings } from './tools.mjs';

// Generate snippets only. Never read or change a host's configuration or credentials.
const target = new URL('../release/mcp/', import.meta.url);
const { port, readOnly } = settings(process.env);
const serverPath = fileURLToPath(new URL('server.mjs', import.meta.url));
const command = JSON.stringify(process.execPath);
const entry = JSON.stringify(serverPath);
const env = { QUIETSEA_PORT: port, QUIETSEA_READ_ONLY: readOnly ? '1' : '0' };

function jsonConfig(options) {
  const quietsea = { command: process.execPath, args: [serverPath], env, ...options };
  return JSON.stringify({ mcpServers: { quietsea } }, null, 2);
}

const files = {
  'agy/mcp_config.json': jsonConfig({ disabled: false }),
  'omp/mcp.json': jsonConfig({ type: 'stdio' }),
  'pi/mcp.json': jsonConfig({ exposure: 'direct' }),
  'codex.toml': [
    '[mcp_servers.quietsea]',
    'command = ' + command,
    'args = [' + entry + ']',
    'env_vars = ["QUIETSEA_BOT_TOKEN"]',
    '',
    '[mcp_servers.quietsea.env]',
    ...Object.entries(env).map(([key, value]) => key + ' = ' + JSON.stringify(value)),
  ].join('\n'),
  'cordis.patch.yml': [
    '- insert:',
    '    - id: mcp-quietsea',
    "      name: '@deepseek-ai/dsh-mcp-client'",
    '      config:',
    '        serverName: quietsea',
    '        transport: stdio',
    '        command: ' + command,
    '        args: [' + entry + ']',
    '        env:',
    ...Object.entries(env).map(([key, value]) => '          ' + key + ': ' + JSON.stringify(value)),
  ].join('\n'),
};
for (const [name, content] of Object.entries(files)) {
  const url = new URL(name, target);
  mkdirSync(new URL('.', url), { recursive: true });
  writeFileSync(url, content + '\n');
  console.log(fileURLToPath(url));
}
