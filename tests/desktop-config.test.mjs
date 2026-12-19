import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  copyDataDirWithBackup,
  loadConfig,
  pushRecentDir,
  resolvePickedDataDir,
  saveConfig,
  validateDataDir,
} = require('../electron/config.cjs');

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeValidState(dir, extra = {}) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, 'state.json'),
    JSON.stringify({
      ocean: { xp: 10 },
      mainlines: [{ id: 'ml-1', title: 'Test', steps: [] }],
      quests: [],
      ...extra,
    }),
    'utf8',
  );
}

test('resolvePickedDataDir accepts either data/ dir or project root containing data/state.json', () => {
  const root = makeTempDir('qs-desktop-pick-');
  try {
    const dataDir = path.join(root, 'data');
    writeValidState(dataDir);
    assert.equal(resolvePickedDataDir(dataDir), dataDir);
    assert.equal(resolvePickedDataDir(root), dataDir);
    assert.equal(resolvePickedDataDir(makeTempDir('qs-empty-')), null);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('validateDataDir rejects missing or malformed state.json', () => {
  const root = makeTempDir('qs-desktop-val-');
  try {
    assert.throws(() => validateDataDir(root), /state\.json/);
    fs.writeFileSync(path.join(root, 'state.json'), '{"hello":"world"}', 'utf8');
    assert.throws(() => validateDataDir(root), /结构无效/);
    writeValidState(root);
    const parsed = validateDataDir(root);
    assert.equal(parsed.ocean.xp, 10);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('copyDataDirWithBackup backs up existing data and skips temp/DS_Store files', () => {
  const base = makeTempDir('qs-desktop-copy-');
  try {
    const src = path.join(base, 'src-data');
    const dst = path.join(base, 'app-data');
    writeValidState(src, { ocean: { xp: 99 } });
    fs.writeFileSync(path.join(src, '.DS_Store'), 'junk');
    fs.writeFileSync(path.join(src, 'state.json.tmp'), 'partial');
    fs.mkdirSync(path.join(src, 'memory'), { recursive: true });
    fs.writeFileSync(path.join(src, 'memory', 'MEMORY.md'), '# imported');

    writeValidState(dst, { ocean: { xp: 12 } });
    const { backupDir } = copyDataDirWithBackup(src, dst);
    assert.ok(backupDir && fs.existsSync(backupDir));
    assert.equal(JSON.parse(fs.readFileSync(path.join(backupDir, 'state.json'), 'utf8')).ocean.xp, 12);
    assert.equal(JSON.parse(fs.readFileSync(path.join(dst, 'state.json'), 'utf8')).ocean.xp, 99);
    assert.equal(fs.readFileSync(path.join(dst, 'memory', 'MEMORY.md'), 'utf8'), '# imported');
    assert.equal(fs.existsSync(path.join(dst, '.DS_Store')), false);
    assert.equal(fs.existsSync(path.join(dst, 'state.json.tmp')), false);
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test('loadConfig/saveConfig round-trips and pushRecentDir excludes defaultDataDir', () => {
  const userData = makeTempDir('qs-desktop-cfg-');
  try {
    const defaultData = path.join(userData, 'data');
    const customA = path.join(userData, 'custom-a');
    const customB = path.join(userData, 'custom-b');
    const initial = loadConfig(userData, defaultData);
    assert.equal(initial.dataDir, defaultData);
    let recent = pushRecentDir([], customA, defaultData);
    recent = pushRecentDir(recent, defaultData, defaultData);
    recent = pushRecentDir(recent, customB, defaultData);
    saveConfig(userData, { ...initial, dataDir: customB, recentDataDirs: recent });
    const loaded = loadConfig(userData, defaultData);
    assert.equal(loaded.dataDir, customB);
    assert.deepEqual(loaded.recentDataDirs, [customB, customA]);
  } finally {
    fs.rmSync(userData, { recursive: true, force: true });
  }
});
