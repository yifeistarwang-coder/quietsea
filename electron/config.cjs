'use strict';

const fs = require('node:fs');
const path = require('node:path');

const MAX_RECENT_DIRS = 6;

function createDefaultConfig(defaultDataDir) {
  return {
    dataDir: defaultDataDir,
    recentDataDirs: [],
    windowBounds: {
      width: 1360,
      height: 860,
    },
  };
}

function getConfigPath(userDataDir) {
  return path.join(userDataDir, 'desktop-config.json');
}

function loadConfig(userDataDir, defaultDataDir) {
  const fallback = createDefaultConfig(defaultDataDir);
  const cfgPath = getConfigPath(userDataDir);
  try {
    if (!fs.existsSync(cfgPath)) return fallback;
    const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    if (!raw || typeof raw !== 'object') return fallback;
    const dataDir =
      typeof raw.dataDir === 'string' && raw.dataDir.trim()
        ? path.resolve(raw.dataDir.trim())
        : defaultDataDir;
    const recentDataDirs = Array.isArray(raw.recentDataDirs)
      ? [...new Set(raw.recentDataDirs.filter((d) => typeof d === 'string' && d.trim()).map((d) => path.resolve(d.trim())))]
          .slice(0, MAX_RECENT_DIRS)
      : [];
    const bounds = raw.windowBounds && typeof raw.windowBounds === 'object' ? raw.windowBounds : {};
    const width = Number.isFinite(bounds.width) && bounds.width >= 900 ? Math.round(bounds.width) : fallback.windowBounds.width;
    const height = Number.isFinite(bounds.height) && bounds.height >= 620 ? Math.round(bounds.height) : fallback.windowBounds.height;
    const x = Number.isFinite(bounds.x) ? Math.round(bounds.x) : undefined;
    const y = Number.isFinite(bounds.y) ? Math.round(bounds.y) : undefined;

    return {
      dataDir,
      recentDataDirs,
      windowBounds: { width, height, ...(x !== undefined && y !== undefined ? { x, y } : {}) },
    };
  } catch {
    return fallback;
  }
}

function saveConfig(userDataDir, config) {
  const cfgPath = getConfigPath(userDataDir);
  fs.mkdirSync(userDataDir, { recursive: true });
  const tmp = `${cfgPath}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(config, null, 2), 'utf8');
  fs.renameSync(tmp, cfgPath);
}

/**
 * Accepts either a QuietSea `data/` directory or a project root containing `data/state.json`.
 */
function resolvePickedDataDir(pickedPath) {
  if (!pickedPath || typeof pickedPath !== 'string') return null;
  const resolved = path.resolve(pickedPath);
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) return null;

  const directState = path.join(resolved, 'state.json');
  if (fs.existsSync(directState) && fs.statSync(directState).isFile()) {
    return resolved;
  }

  const nestedData = path.join(resolved, 'data');
  const nestedState = path.join(nestedData, 'state.json');
  if (fs.existsSync(nestedState) && fs.statSync(nestedState).isFile()) {
    return nestedData;
  }

  return null;
}

function validateDataDir(dataDir) {
  const statePath = path.join(dataDir, 'state.json');
  if (!fs.existsSync(statePath)) {
    throw new Error('所选目录不包含有效的 QuietSea 数据（未找到 state.json）。');
  }
  const parsed = JSON.parse(fs.readFileSync(statePath, 'utf8'));
  if (!parsed || typeof parsed !== 'object' || !parsed.ocean || !Array.isArray(parsed.mainlines) || !Array.isArray(parsed.quests)) {
    throw new Error('state.json 结构无效，请确认选择的是 QuietSea 的 data/ 目录或项目根目录。');
  }
  return parsed;
}

function pushRecentDir(list, dir, defaultDataDir) {
  const normalized = path.resolve(dir);
  if (normalized === path.resolve(defaultDataDir)) {
    return list.filter((d) => path.resolve(d) !== normalized).slice(0, MAX_RECENT_DIRS);
  }
  return [normalized, ...list.filter((d) => path.resolve(d) !== normalized)].slice(0, MAX_RECENT_DIRS);
}

function formatShortTimestamp(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

function copyDataDirWithBackup(sourceDir, targetDir) {
  const src = path.resolve(sourceDir);
  const dst = path.resolve(targetDir);
  if (src === dst) {
    throw new Error('来源目录与当前应用数据目录相同，无需导入。');
  }
  validateDataDir(src);

  const parent = path.dirname(dst);
  fs.mkdirSync(parent, { recursive: true });

  let backupDir = null;
  if (fs.existsSync(dst) && fs.readdirSync(dst).length > 0) {
    backupDir = `${dst}.backup-${formatShortTimestamp()}`;
    fs.cpSync(dst, backupDir, { recursive: true, preserveTimestamps: true });
  }

  const stageDir = `${dst}.import-tmp-${Date.now()}`;
  try {
    fs.mkdirSync(stageDir, { recursive: true });
    fs.cpSync(src, stageDir, {
      recursive: true,
      preserveTimestamps: true,
      filter: (itemPath) => {
        const base = path.basename(itemPath);
        return base !== '.DS_Store' && !base.endsWith('.tmp');
      },
    });
    validateDataDir(stageDir);

    const oldDir = fs.existsSync(dst) ? `${dst}.old-${Date.now()}` : null;
    if (oldDir) fs.renameSync(dst, oldDir);
    fs.renameSync(stageDir, dst);
    if (oldDir) fs.rmSync(oldDir, { recursive: true, force: true });
  } catch (err) {
    fs.rmSync(stageDir, { recursive: true, force: true });
    throw err;
  }

  return { backupDir };
}

module.exports = {
  loadConfig,
  saveConfig,
  resolvePickedDataDir,
  validateDataDir,
  pushRecentDir,
  copyDataDirWithBackup,
};
