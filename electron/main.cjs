'use strict';

const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const {
  app,
  BrowserWindow,
  Menu,
  Notification,
  Tray,
  dialog,
  ipcMain,
  nativeImage,
  screen,
  session,
  shell,
} = require('electron');
const {
  copyDataDirWithBackup,
  loadConfig,
  pushRecentDir,
  resolvePickedDataDir,
  saveConfig,
  validateDataDir,
} = require('./config.cjs');

app.setName('QuietSea');

const PREFERRED_PORT = 4310;
const HOST = '127.0.0.1';

const userDataDir = app.getPath('userData');
const defaultDataDir = path.join(userDataDir, 'data');
const logDir = path.join(userDataDir, 'logs');
const serverLogPath = path.join(logDir, 'server.log');

let config = loadConfig(userDataDir, defaultDataDir);
let mainWindow = null;
let tray = null;
let serverProc = null;
let serverPort = PREFERRED_PORT;
let serverUrl = `http://${HOST}:${PREFERRED_PORT}`;
let serverReady = false;
let serverLastError = null;
let isQuitting = false;
let isSwitchingData = false;
let cleanupComplete = false;
let sseRequest = null;
let sseReconnectTimer = null;
let boundsSaveTimer = null;
let logStream = null;
let liveStatus = {
  activeCount: 0,
  waitingCount: 0,
  questStatuses: new Map(),
};

function ensureSingleInstance() {
  const locked = app.requestSingleInstanceLock();
  if (!locked) {
    app.quit();
    return false;
  }
  app.on('second-instance', () => {
    showMainWindow();
  });
  return true;
}

function getServerPaths() {
  if (app.isPackaged) {
    return {
      serverEntry: path.join(process.resourcesPath, 'server', 'index.mjs'),
      distDir: path.join(process.resourcesPath, 'dist'),
    };
  }
  return {
    serverEntry: path.join(__dirname, '..', 'server', 'index.mjs'),
    distDir: path.join(__dirname, '..', 'dist'),
  };
}

function getLatestNvmBin() {
  const nvmDir = path.join(os.homedir(), '.nvm', 'versions', 'node');
  try {
    if (!fs.existsSync(nvmDir)) return [];
    const versions = fs.readdirSync(nvmDir).filter((v) => v.startsWith('v')).sort().reverse();
    return versions.slice(0, 2).map((v) => path.join(nvmDir, v, 'bin')).filter((p) => fs.existsSync(p));
  } catch {
    return [];
  }
}

function buildEnhancedPath() {
  const home = os.homedir();
  const candidates = [
    path.join(home, '.bun', 'bin'),
    path.join(home, '.local', 'bin'),
    path.join(home, '.volta', 'bin'),
    path.join(home, '.fnm', 'current', 'bin'),
    ...getLatestNvmBin(),
    '/opt/homebrew/bin',
    '/opt/homebrew/sbin',
    '/usr/local/bin',
    '/opt/anaconda3/bin',
    '/usr/bin',
    '/bin',
    '/usr/sbin',
    '/sbin',
  ];
  const existing = (process.env.PATH || '').split(':').filter(Boolean);
  return [...new Set([...candidates, ...existing])].join(':');
}

function resolveDefaultCwd(activeDataDir) {
  if (path.resolve(activeDataDir) !== path.resolve(defaultDataDir) && path.basename(activeDataDir) === 'data') {
    const parent = path.dirname(activeDataDir);
    if (fs.existsSync(parent)) return parent;
  }
  return os.homedir();
}

function probePortAvailable(port) {
  return new Promise((resolve) => {
    const tester = net.createServer();
    tester.once('error', () => resolve(false));
    tester.once('listening', () => {
      tester.close(() => resolve(true));
    });
    tester.listen(port, HOST);
  });
}

function findFreePort() {
  return new Promise((resolve, reject) => {
    const tester = net.createServer();
    tester.once('error', reject);
    tester.once('listening', () => {
      const addr = tester.address();
      const port = addr && typeof addr === 'object' ? addr.port : 0;
      tester.close(() => resolve(port));
    });
    tester.listen(0, HOST);
  });
}

async function pickServerPort() {
  if (await probePortAvailable(PREFERRED_PORT)) {
    return PREFERRED_PORT;
  }
  return findFreePort();
}

function checkHealth(port) {
  return new Promise((resolve) => {
    const req = http.get(
      {
        host: HOST,
        port,
        path: '/api/health',
        timeout: 1200,
      },
      (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          body += chunk;
        });
        res.on('end', () => {
          if (res.statusCode !== 200) return resolve(null);
          try {
            const parsed = JSON.parse(body);
            resolve(parsed && parsed.ok ? parsed : null);
          } catch {
            resolve(null);
          }
        });
      },
    );
    req.on('error', () => resolve(null));
    req.on('timeout', () => {
      req.destroy();
      resolve(null);
    });
  });
}

async function waitForServerHealth(port, expectedDataDir, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  const resolvedExpected = path.resolve(expectedDataDir);
  while (Date.now() < deadline) {
    if (!serverProc) {
      throw new Error(serverLastError || '本地服务启动后意外退出。');
    }
    const health = await checkHealth(port);
    if (health) {
      if (!health.dataDir || path.resolve(health.dataDir) === resolvedExpected) {
        return health;
      }
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('等待本地服务就绪超时。');
}

function openServerLog() {
  try {
    fs.mkdirSync(logDir, { recursive: true });
    if (logStream) {
      logStream.end();
      logStream = null;
    }
    logStream = fs.createWriteStream(serverLogPath, { flags: 'a' });
    logStream.write(`\n--- [${new Date().toISOString()}] Starting QuietSea server ---\n`);
  } catch {
    logStream = null;
  }
}

function writeServerLog(chunk) {
  try {
    logStream?.write(chunk);
  } catch {
    // ignore log write errors
  }
}

function stopSseWatcher() {
  if (sseReconnectTimer) {
    clearTimeout(sseReconnectTimer);
    sseReconnectTimer = null;
  }
  if (sseRequest) {
    try {
      sseRequest.destroy();
    } catch {}
    sseRequest = null;
  }
}

function isQuestRunning(status) {
  return status === 'queued' || status === 'working' || status === 'tool_use';
}

function recomputeLiveCounts() {
  let active = 0;
  let waiting = 0;
  for (const st of liveStatus.questStatuses.values()) {
    if (isQuestRunning(st)) active += 1;
    else if (st === 'waiting_challenge') waiting += 1;
  }
  liveStatus.activeCount = active;
  liveStatus.waitingCount = waiting;
  updateTrayUi();
}

function maybeNotifyQuestTransition(quest, prevStatus) {
  if (!quest || !prevStatus || !isQuestRunning(prevStatus)) return;
  if (quest.status !== 'waiting_challenge' && quest.status !== 'error') return;
  if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible() && mainWindow.isFocused()) {
    return;
  }
  if (!Notification.isSupported()) return;

  const isDone = quest.status === 'waiting_challenge';
  const note = new Notification({
    title: isDone ? 'QuietSea · 探索已完成' : 'QuietSea · 探索遇到问题',
    body: isDone
      ? `「${String(quest.question || '').slice(0, 60)}」等待你的验收`
      : `「${String(quest.question || '').slice(0, 60)}」需要查看或重试`,
    silent: false,
  });
  note.on('click', () => {
    showMainWindow();
  });
  note.show();
}

function handleSseEvent(frame) {
  if (!frame || !frame.type) return;
  if (frame.type === 'snapshot') {
    const quests = Array.isArray(frame.payload?.state?.quests) ? frame.payload.state.quests : [];
    liveStatus.questStatuses.clear();
    for (const q of quests) {
      if (q && q.id) liveStatus.questStatuses.set(q.id, q.status);
    }
    recomputeLiveCounts();
    return;
  }
  if (frame.type === 'quest_updated' && frame.payload?.id) {
    const q = frame.payload;
    const prev = liveStatus.questStatuses.get(q.id);
    liveStatus.questStatuses.set(q.id, q.status);
    recomputeLiveCounts();
    maybeNotifyQuestTransition(q, prev);
    return;
  }
  if (frame.type === 'quest_deleted' && frame.payload?.id) {
    liveStatus.questStatuses.delete(frame.payload.id);
    recomputeLiveCounts();
  }
}

function startSseWatcher() {
  stopSseWatcher();
  if (!serverReady || isQuitting) return;

  let buffer = '';
  const req = http.get(
    {
      host: HOST,
      port: serverPort,
      path: '/api/stream',
      headers: { Accept: 'text/event-stream' },
    },
    (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        scheduleSseReconnect();
        return;
      }
      res.setEncoding('utf8');
      res.on('data', (chunk) => {
        buffer += chunk;
        const parts = buffer.split('\n\n');
        buffer = parts.pop() || '';
        for (const block of parts) {
          const dataLines = block
            .split('\n')
            .filter((l) => l.startsWith('data:'))
            .map((l) => l.slice(5).trim());
          if (!dataLines.length) continue;
          try {
            handleSseEvent(JSON.parse(dataLines.join('\n')));
          } catch {
            // ignore malformed frame
          }
        }
      });
      res.on('end', () => {
        sseRequest = null;
        scheduleSseReconnect();
      });
    },
  );
  req.on('error', () => {
    sseRequest = null;
    scheduleSseReconnect();
  });
  sseRequest = req;
}

function scheduleSseReconnect() {
  if (isQuitting || isSwitchingData || !serverReady || sseReconnectTimer) return;
  sseReconnectTimer = setTimeout(() => {
    sseReconnectTimer = null;
    startSseWatcher();
  }, 2500);
}

async function stopServer() {
  stopSseWatcher();
  serverReady = false;
  const proc = serverProc;
  serverProc = null;
  if (!proc) return;

  await new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      clearTimeout(killTimer);
      resolve();
    };
    proc.once('exit', done);
    const killTimer = setTimeout(() => {
      try {
        proc.kill('SIGKILL');
      } catch {}
      done();
    }, 2500);
    try {
      proc.kill('SIGTERM');
    } catch {
      done();
    }
  });
}

async function startServer() {
  await stopServer();
  serverLastError = null;
  liveStatus.questStatuses.clear();
  liveStatus.activeCount = 0;
  liveStatus.waitingCount = 0;

  fs.mkdirSync(config.dataDir, { recursive: true });
  const { serverEntry, distDir } = getServerPaths();
  if (!fs.existsSync(serverEntry)) {
    throw new Error(`未找到服务入口文件：${serverEntry}`);
  }
  if (!fs.existsSync(path.join(distDir, 'index.html'))) {
    throw new Error(`未找到前端构建产物：${distDir}，请先运行 pnpm run build。`);
  }

  serverPort = await pickServerPort();
  serverUrl = `http://${HOST}:${serverPort}`;
  const defaultCwd = resolveDefaultCwd(config.dataDir);
  openServerLog();

  const child = spawn(process.execPath, [serverEntry], {
    cwd: defaultCwd,
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      HOST,
      PORT: String(serverPort),
      QUIETSEA_DATA_DIR: config.dataDir,
      QUIETSEA_DIST_DIR: distDir,
      QUIETSEA_DEFAULT_CWD: defaultCwd,
      PATH: buildEnhancedPath(),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  serverProc = child;

  let stderrTail = '';
  child.stdout.on('data', (chunk) => writeServerLog(chunk));
  child.stderr.on('data', (chunk) => {
    const text = chunk.toString('utf8');
    stderrTail = (stderrTail + text).slice(-1200);
    writeServerLog(chunk);
  });

  child.once('exit', (code, signal) => {
    if (serverProc !== child) return;
    serverProc = null;
    serverReady = false;
    stopSseWatcher();
    if (!isQuitting && !isSwitchingData) {
      serverLastError = stderrTail.trim() || `服务已退出 (code=${code}, signal=${signal})`;
      updateTrayUi();
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('desktop:info-updated', getDesktopInfo());
      }
      void dialog
        .showMessageBox({
          type: 'error',
          title: 'QuietSea 本地服务已停止',
          message: '后台服务意外退出。',
          detail: serverLastError.slice(0, 500),
          buttons: ['重启服务', '查看日志', '忽略'],
          defaultId: 0,
        })
        .then(({ response }) => {
          if (response === 0) {
            void restartServerAndReload();
          } else if (response === 1) {
            void shell.openPath(serverLogPath);
          }
        });
    }
  });

  await waitForServerHealth(serverPort, config.dataDir);
  serverReady = true;
  updateTrayUi();
  startSseWatcher();
  broadcastDesktopInfo();
}

function getDataDirDisplayName(dir = config.dataDir) {
  const resolved = path.resolve(dir);
  if (resolved === path.resolve(defaultDataDir)) {
    return '应用独立目录 (默认)';
  }
  const parent = path.basename(path.dirname(resolved));
  const leaf = path.basename(resolved);
  return parent ? `${parent}/${leaf}` : leaf;
}

function getDesktopInfo() {
  return {
    isDesktop: true,
    platform: process.platform,
    dataDir: config.dataDir,
    defaultDataDir,
    isDefaultDataDir: path.resolve(config.dataDir) === path.resolve(defaultDataDir),
    dataDirLabel: getDataDirDisplayName(config.dataDir),
    recentDataDirs: config.recentDataDirs,
    port: serverPort,
    serverUrl,
    serverReady,
    serverLastError,
    logPath: serverLogPath,
    activeCount: liveStatus.activeCount,
    waitingCount: liveStatus.waitingCount,
  };
}

function broadcastDesktopInfo() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('desktop:info-updated', getDesktopInfo());
  }
}

async function restartServerAndReload() {
  isSwitchingData = true;
  try {
    await startServer();
    if (mainWindow && !mainWindow.isDestroyed()) {
      await mainWindow.loadURL(serverUrl);
    }
  } finally {
    isSwitchingData = false;
    updateTrayUi();
    broadcastDesktopInfo();
  }
}

async function applyDataDir(nextDir, { skipValidate = false } = {}) {
  const resolved = path.resolve(nextDir);
  if (!skipValidate) {
    validateDataDir(resolved);
  }
  if (resolved === path.resolve(config.dataDir)) {
    return { ok: true, changed: false, info: getDesktopInfo() };
  }
  const prevDir = config.dataDir;
  let recent = pushRecentDir(config.recentDataDirs, prevDir, defaultDataDir);
  recent = pushRecentDir(recent, resolved, defaultDataDir);

  const prevConfig = config;
  config = { ...config, dataDir: resolved, recentDataDirs: recent };
  isSwitchingData = true;
  try {
    await startServer();
    saveConfig(userDataDir, config);
    if (mainWindow && !mainWindow.isDestroyed()) {
      await mainWindow.loadURL(serverUrl);
    }
    return { ok: true, changed: true, info: getDesktopInfo() };
  } catch (err) {
    config = prevConfig;
    try {
      await startServer();
    } catch {
      // keep error visible
    }
    throw err;
  } finally {
    isSwitchingData = false;
    installAppMenu();
    updateTrayUi();
    broadcastDesktopInfo();
  }
}

async function runImportDataDialog() {
  const opts = {
    title: '导入 QuietSea 项目数据（复制到应用目录）',
    message: '选择包含 state.json 的 data/ 目录，或直接选择 QuietSea 项目根目录',
    buttonLabel: '选择并导入',
    properties: ['openDirectory'],
  };
  const result = mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible()
    ? await dialog.showOpenDialog(mainWindow, opts)
    : await dialog.showOpenDialog(opts);
  if (result.canceled || !result.filePaths[0]) {
    return { ok: false, canceled: true };
  }

  const picked = resolvePickedDataDir(result.filePaths[0]);
  if (!picked) {
    const msg = '未在所选目录中找到 data/state.json 或 state.json，请重新选择。';
    await dialog.showMessageBox({ type: 'warning', title: '无法导入', message: msg });
    return { ok: false, error: msg };
  }

  if (path.resolve(picked) === path.resolve(defaultDataDir)) {
    const msg = '所选目录就是当前的应用默认数据目录，无需导入。';
    await dialog.showMessageBox({ type: 'info', title: '无需导入', message: msg });
    return { ok: false, error: msg };
  }

  try {
    validateDataDir(picked);
  } catch (err) {
    await dialog.showMessageBox({ type: 'warning', title: '数据格式无效', message: err.message });
    return { ok: false, error: err.message };
  }

  const confirm = await dialog.showMessageBox({
    type: 'question',
    title: '确认导入项目数据',
    message: '将所选数据复制到应用独立数据目录？',
    detail: `来源：${picked}\n目标：${defaultDataDir}\n\n若目标目录已有数据，系统会自动创建带时间戳的备份副本后再导入。`,
    buttons: ['取消', '确认导入'],
    defaultId: 1,
    cancelId: 0,
  });
  if (confirm.response !== 1) return { ok: false, canceled: true };

  isSwitchingData = true;
  try {
    await stopServer();
    const { backupDir } = copyDataDirWithBackup(picked, defaultDataDir);
    let recent = pushRecentDir(config.recentDataDirs, picked, defaultDataDir);
    config = { ...config, dataDir: defaultDataDir, recentDataDirs: recent };
    saveConfig(userDataDir, config);
    await startServer();
    if (mainWindow && !mainWindow.isDestroyed()) {
      await mainWindow.loadURL(serverUrl);
    }
    showMainWindow();
    const detail = backupDir
      ? `已导入至应用独立目录。\n原数据已备份到：${backupDir}`
      : '已导入至应用独立目录。';
    void dialog.showMessageBox({
      type: 'info',
      title: '导入完成',
      message: 'QuietSea 数据已成功导入',
      detail,
    });
    return { ok: true, backupDir, info: getDesktopInfo() };
  } catch (err) {
    try {
      await startServer();
    } catch {
      // ignore fallback error
    }
    await dialog.showMessageBox({ type: 'error', title: '导入失败', message: err.message || '导入数据时出错。' });
    return { ok: false, error: err.message };
  } finally {
    isSwitchingData = false;
    installAppMenu();
    updateTrayUi();
    broadcastDesktopInfo();
  }
}

async function runOpenDataDialog() {
  const opts = {
    title: '打开 QuietSea 项目 data/ 目录（实时读写）',
    message: '选择包含 state.json 的 data/ 目录，或 QuietSea 项目根目录',
    buttonLabel: '打开目录',
    properties: ['openDirectory'],
  };
  const result = mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible()
    ? await dialog.showOpenDialog(mainWindow, opts)
    : await dialog.showOpenDialog(opts);
  if (result.canceled || !result.filePaths[0]) {
    return { ok: false, canceled: true };
  }

  const picked = resolvePickedDataDir(result.filePaths[0]);
  if (!picked) {
    const msg = '未在所选目录中找到 data/state.json 或 state.json，请重新选择。';
    await dialog.showMessageBox({ type: 'warning', title: '无法打开', message: msg });
    return { ok: false, error: msg };
  }

  try {
    const outcome = await applyDataDir(picked);
    showMainWindow();
    return outcome;
  } catch (err) {
    await dialog.showMessageBox({ type: 'error', title: '切换失败', message: err.message || '切换数据目录失败。' });
    return { ok: false, error: err.message };
  }
}

function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createMainWindow();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function clampBoundsToDisplay(bounds) {
  const width = Math.max(900, bounds.width || 1360);
  const height = Math.max(620, bounds.height || 860);
  if (bounds.x === undefined || bounds.y === undefined) {
    return { width, height };
  }
  const displays = screen.getAllDisplays();
  const visible = displays.some((d) => {
    const a = d.workArea;
    return (
      bounds.x + 120 > a.x &&
      bounds.x < a.x + a.width - 120 &&
      bounds.y + 80 > a.y &&
      bounds.y < a.y + a.height - 80
    );
  });
  return visible ? { x: bounds.x, y: bounds.y, width, height } : { width, height };
}

function scheduleSaveBounds() {
  if (!mainWindow || mainWindow.isDestroyed() || mainWindow.isMaximized() || mainWindow.isFullScreen()) return;
  if (boundsSaveTimer) clearTimeout(boundsSaveTimer);
  boundsSaveTimer = setTimeout(() => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    config = { ...config, windowBounds: mainWindow.getBounds() };
    saveConfig(userDataDir, config);
  }, 400);
}

function createMainWindow() {
  const winBounds = clampBoundsToDisplay(config.windowBounds || {});
  const appIconPath = path.join(__dirname, 'assets', 'icon.png');
  const icon = fs.existsSync(appIconPath) ? nativeImage.createFromPath(appIconPath) : undefined;

  const win = new BrowserWindow({
    ...winBounds,
    minWidth: 900,
    minHeight: 620,
    title: '静界 QuietSea',
    backgroundColor: '#0e1b2a',
    show: false,
    ...(icon && !icon.isEmpty() ? { icon } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  win.once('ready-to-show', () => {
    win.show();
    win.focus();
  });

  win.on('resize', scheduleSaveBounds);
  win.on('move', scheduleSaveBounds);
  win.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      win.hide();
    }
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(serverUrl)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 1024,
          height: 780,
          title: '静界 QuietSea · 文档预览',
          backgroundColor: '#0e1b2a',
          webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
          },
        },
      };
    }
    if (/^https?:\/\//i.test(url)) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  win.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith(serverUrl)) {
      event.preventDefault();
      if (/^https?:\/\//i.test(url)) {
        void shell.openExternal(url);
      }
    }
  });

  mainWindow = win;
  if (serverReady) {
    void win.loadURL(serverUrl);
  }
}

function buildDataSubmenu() {
  const isDefault = path.resolve(config.dataDir) === path.resolve(defaultDataDir);
  const items = [
    {
      label: `当前：${getDataDirDisplayName()}`,
      enabled: false,
    },
    { type: 'separator' },
    {
      label: '导入项目 data/（复制到应用目录）…',
      click: () => void runImportDataDialog(),
    },
    {
      label: '打开项目 data/（实时读写）…',
      click: () => void runOpenDataDialog(),
    },
    {
      label: '切回应用独立目录（默认）',
      enabled: !isDefault,
      click: () => {
        void applyDataDir(defaultDataDir, { skipValidate: true }).catch((err) => {
          void dialog.showMessageBox({ type: 'error', title: '切换失败', message: err.message });
        });
      },
    },
  ];

  const availableRecent = config.recentDataDirs.filter((d) => fs.existsSync(path.join(d, 'state.json')));
  if (availableRecent.length > 0) {
    items.push({ type: 'separator' }, { label: '最近打开', enabled: false });
    for (const dir of availableRecent) {
      items.push({
        label: getDataDirDisplayName(dir),
        sublabel: dir,
        type: 'radio',
        checked: path.resolve(dir) === path.resolve(config.dataDir),
        click: () => {
          void applyDataDir(dir).catch((err) => {
            void dialog.showMessageBox({ type: 'error', title: '切换失败', message: err.message });
          });
        },
      });
    }
  }

  items.push(
    { type: 'separator' },
    {
      label: '在 Finder 中打开当前数据目录',
      click: () => {
        fs.mkdirSync(config.dataDir, { recursive: true });
        void shell.openPath(config.dataDir);
      },
    },
  );
  return items;
}

function buildTrayMenu() {
  const statusLine = !serverReady
    ? '状态：本地服务未就绪'
    : liveStatus.activeCount > 0
      ? `状态：${liveStatus.activeCount} 个探索任务进行中`
      : liveStatus.waitingCount > 0
        ? `状态：${liveStatus.waitingCount} 个任务待验收`
        : `状态：运行中 · 端口 ${serverPort}`;

  const isVisible = Boolean(mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible());

  return Menu.buildFromTemplate([
    {
      label: isVisible ? '显示静界主窗口' : '打开静界 QuietSea',
      click: () => showMainWindow(),
    },
    {
      label: statusLine,
      enabled: false,
    },
    { type: 'separator' },
    {
      label: '数据目录',
      submenu: buildDataSubmenu(),
    },
    {
      label: '在浏览器中打开',
      enabled: serverReady,
      click: () => void shell.openExternal(serverUrl),
    },
    {
      label: '重启本地服务',
      click: () => void restartServerAndReload(),
    },
    {
      label: '查看服务日志',
      click: () => {
        fs.mkdirSync(logDir, { recursive: true });
        void shell.openPath(serverLogPath);
      },
    },
    { type: 'separator' },
    {
      label: '退出 QuietSea',
      accelerator: 'CommandOrControl+Q',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
}

function updateTrayUi() {
  if (!tray || tray.isDestroyed()) return;
  const label =
    liveStatus.activeCount > 0
      ? `${liveStatus.activeCount}`
      : '';
  if (process.platform === 'darwin') {
    tray.setTitle(label);
  }
  const tooltip = !serverReady
    ? '静界 QuietSea — 服务未就绪'
    : liveStatus.activeCount > 0
      ? `静界 QuietSea — ${liveStatus.activeCount} 个后台任务运行中`
      : liveStatus.waitingCount > 0
        ? `静界 QuietSea — ${liveStatus.waitingCount} 个任务待验收`
        : `静界 QuietSea — 运行中 (:${serverPort})`;
  tray.setToolTip(tooltip);
  tray.setContextMenu(buildTrayMenu());
}

function createTray() {
  const tplPath = path.join(__dirname, 'assets', 'trayTemplate.png');
  const image = fs.existsSync(tplPath) ? nativeImage.createFromPath(tplPath) : nativeImage.createEmpty();
  if (process.platform === 'darwin' && !image.isEmpty()) {
    image.setTemplateImage(true);
  }
  tray = new Tray(image);
  tray.on('double-click', () => showMainWindow());
  updateTrayUi();
}

function installAppMenu() {
  const template = [
    {
      label: 'QuietSea',
      submenu: [
        { role: 'about', label: '关于 静界 QuietSea' },
        { type: 'separator' },
        {
          label: '数据目录',
          submenu: buildDataSubmenu(),
        },
        {
          label: '重启本地服务',
          click: () => void restartServerAndReload(),
        },
        { type: 'separator' },
        { role: 'hide', label: '隐藏 QuietSea' },
        { role: 'hideOthers', label: '隐藏其他' },
        { role: 'unhide', label: '全部显示' },
        { type: 'separator' },
        { role: 'quit', label: '退出 QuietSea' },
      ],
    },
    {
      label: '编辑',
      submenu: [
        { role: 'undo', label: '撤销' },
        { role: 'redo', label: '重做' },
        { type: 'separator' },
        { role: 'cut', label: '剪切' },
        { role: 'copy', label: '拷贝' },
        { role: 'paste', label: '粘贴' },
        { role: 'selectAll', label: '全选' },
      ],
    },
    {
      label: '视图',
      submenu: [
        { role: 'reload', label: '重新加载' },
        { role: 'forceReload', label: '强制重新加载' },
        { role: 'toggleDevTools', label: '切换开发者工具' },
        { type: 'separator' },
        { role: 'resetZoom', label: '实际大小' },
        { role: 'zoomIn', label: '放大' },
        { role: 'zoomOut', label: '缩小' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: '切换全屏' },
      ],
    },
    {
      label: '窗口',
      submenu: [
        { role: 'minimize', label: '最小化' },
        { role: 'zoom', label: '缩放' },
        {
          label: '关闭到菜单栏',
          accelerator: 'CommandOrControl+W',
          click: () => mainWindow?.hide(),
        },
        { type: 'separator' },
        { role: 'front', label: '前置全部窗口' },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function registerPermissions() {
  const isLocalOrigin = (url) => typeof url === 'string' && url.startsWith(serverUrl);
  session.defaultSession.setPermissionCheckHandler((_wc, permission, requestingOrigin) => {
    if (!isLocalOrigin(requestingOrigin)) return false;
    return permission === 'media' || permission === 'clipboard-sanitized-write';
  });
  session.defaultSession.setPermissionRequestHandler((wc, permission, callback) => {
    if (!isLocalOrigin(wc.getURL())) {
      callback(false);
      return;
    }
    callback(permission === 'media' || permission === 'clipboard-sanitized-write' || permission === 'fullscreen');
  });
}

function registerIpc() {
  ipcMain.handle('desktop:get-info', () => getDesktopInfo());
  ipcMain.handle('desktop:import-data-dir', () => runImportDataDialog());
  ipcMain.handle('desktop:open-data-dir', () => runOpenDataDialog());
  ipcMain.handle('desktop:use-default-data-dir', async () => {
    try {
      const outcome = await applyDataDir(defaultDataDir, { skipValidate: true });
      installAppMenu();
      return outcome;
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });
  ipcMain.handle('desktop:switch-data-dir', async (_event, dir) => {
    if (typeof dir !== 'string' || !dir.trim()) {
      return { ok: false, error: '无效的目录路径' };
    }
    try {
      const isDef = path.resolve(dir) === path.resolve(defaultDataDir);
      const outcome = await applyDataDir(dir, { skipValidate: isDef });
      installAppMenu();
      return outcome;
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });
  ipcMain.handle('desktop:reveal-data-dir', async () => {
    fs.mkdirSync(config.dataDir, { recursive: true });
    await shell.openPath(config.dataDir);
    return { ok: true };
  });
  ipcMain.handle('desktop:open-external', async (_event, url) => {
    if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
      await shell.openExternal(url);
      return { ok: true };
    }
    return { ok: false };
  });
  ipcMain.handle('desktop:restart-server', async () => {
    try {
      await restartServerAndReload();
      return { ok: true, info: getDesktopInfo() };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });
}

async function verifyConfiguredDataDirOnStartup() {
  const isDefault = path.resolve(config.dataDir) === path.resolve(defaultDataDir);
  if (isDefault) return;
  const statePath = path.join(config.dataDir, 'state.json');
  if (fs.existsSync(statePath)) return;

  const { response } = await dialog.showMessageBox({
    type: 'warning',
    title: '未找到上次打开的数据目录',
    message: `上次挂载的目录中未找到 state.json：\n${config.dataDir}`,
    detail: '你可以切回应用默认独立目录，或重新选择项目 data/ 目录。',
    buttons: ['切回默认目录', '重新选择…', '退出'],
    defaultId: 0,
    cancelId: 2,
  });

  if (response === 0) {
    config = { ...config, dataDir: defaultDataDir };
    saveConfig(userDataDir, config);
  } else if (response === 1) {
    const res = await dialog.showOpenDialog({
      title: '重新选择 QuietSea data/ 目录',
      properties: ['openDirectory'],
    });
    const picked = !res.canceled && res.filePaths[0] ? resolvePickedDataDir(res.filePaths[0]) : null;
    if (picked) {
      config = {
        ...config,
        dataDir: picked,
        recentDataDirs: pushRecentDir(config.recentDataDirs, picked, defaultDataDir),
      };
      saveConfig(userDataDir, config);
    } else {
      config = { ...config, dataDir: defaultDataDir };
      saveConfig(userDataDir, config);
    }
  } else {
    isQuitting = true;
    app.quit();
  }
}

if (ensureSingleInstance()) {
  app.on('activate', () => {
    showMainWindow();
  });

  app.on('window-all-closed', () => {
    // Keep server & scheduler running in the menu bar tray on macOS
  });

  app.on('before-quit', (event) => {
    if (cleanupComplete) return;
    isQuitting = true;
    event.preventDefault();
    void stopServer().finally(() => {
      try {
        tray?.destroy();
      } catch {}
      try {
        logStream?.end();
      } catch {}
      cleanupComplete = true;
      app.quit();
    });
  });

  app.whenReady().then(async () => {
    registerPermissions();
    registerIpc();
    installAppMenu();
    createTray();
    await verifyConfiguredDataDirOnStartup();
    if (isQuitting) return;

    try {
      await startServer();
      installAppMenu();
      createMainWindow();
    } catch (err) {
      await dialog.showMessageBox({
        type: 'error',
        title: 'QuietSea 启动失败',
        message: '未能启动本地后台服务。',
        detail: `${err?.message || err}\n\n日志文件：${serverLogPath}`,
        buttons: ['打开日志', '退出'],
      }).then(({ response }) => {
        if (response === 0) void shell.openPath(serverLogPath);
      });
      isQuitting = true;
      app.quit();
    }
  });
}
