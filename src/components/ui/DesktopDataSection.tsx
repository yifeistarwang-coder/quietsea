import React, { useEffect, useState } from 'react';
import { FolderOpen, Download, RotateCcw, ExternalLink, RefreshCw } from 'lucide-react';

export interface DesktopInfo {
  isDesktop: boolean;
  platform: string;
  dataDir: string;
  defaultDataDir: string;
  isDefaultDataDir: boolean;
  dataDirLabel: string;
  recentDataDirs: string[];
  port: number;
  serverUrl: string;
  serverReady: boolean;
  serverLastError?: string | null;
  logPath?: string;
  activeCount: number;
  waitingCount: number;
}

export interface DesktopBridge {
  isDesktop: boolean;
  platform: string;
  getInfo: () => Promise<DesktopInfo>;
  importDataDir: () => Promise<{ ok: boolean; canceled?: boolean; error?: string; info?: DesktopInfo }>;
  openDataDir: () => Promise<{ ok: boolean; canceled?: boolean; error?: string; info?: DesktopInfo }>;
  switchToDefaultDataDir: () => Promise<{ ok: boolean; error?: string; info?: DesktopInfo }>;
  switchDataDir: (dir: string) => Promise<{ ok: boolean; error?: string; info?: DesktopInfo }>;
  revealDataDir: () => Promise<{ ok: boolean }>;
  openExternal: (url: string) => Promise<{ ok: boolean }>;
  restartServer: () => Promise<{ ok: boolean; error?: string; info?: DesktopInfo }>;
  onInfoUpdated: (callback: (info: DesktopInfo) => void) => () => void;
}

declare global {
  interface Window {
    quietseaDesktop?: DesktopBridge;
  }
}

export const DesktopDataSection: React.FC = () => {
  const bridge = typeof window !== 'undefined' ? window.quietseaDesktop : undefined;
  const [info, setInfo] = useState<DesktopInfo | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!bridge) return;
    let mounted = true;
    void bridge.getInfo().then((next) => {
      if (mounted) setInfo(next);
    });
    const unsubscribe = bridge.onInfoUpdated((next) => {
      if (mounted) setInfo(next);
    });
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [bridge]);

  if (!bridge || !info) return null;

  const runAction = async (fn: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
      const refreshed = await bridge.getInfo();
      setInfo(refreshed);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="sc-field">
      <div className="scb-title-row">
        <span>桌面端数据目录</span>
        <span className="scli-ver">:{info.port}</span>
      </div>
      <div className="scli-row desktop-data-card">
        <div className="scli-row-head">
          <span className="scli-name">{info.dataDirLabel}</span>
          <button
            type="button"
            className="ghost-btn-xs"
            disabled={busy}
            onClick={() => void runAction(() => bridge.revealDataDir())}
          >
            <ExternalLink size={11} />
            <span>在 Finder 打开</span>
          </button>
        </div>
        <div className="desktop-data-path" title={info.dataDir}>
          {info.dataDir}
        </div>
        <div className="desktop-data-actions">
          <button
            type="button"
            className="ghost-btn-xs"
            disabled={busy}
            onClick={() => void runAction(() => bridge.importDataDir())}
          >
            <Download size={11} />
            <span>导入项目 data/</span>
          </button>
          <button
            type="button"
            className="ghost-btn-xs"
            disabled={busy}
            onClick={() => void runAction(() => bridge.openDataDir())}
          >
            <FolderOpen size={11} />
            <span>打开项目 data/</span>
          </button>
          {!info.isDefaultDataDir && (
            <button
              type="button"
              className="ghost-btn-xs"
              disabled={busy}
              onClick={() => void runAction(() => bridge.switchToDefaultDataDir())}
            >
              <RotateCcw size={11} />
              <span>切回默认目录</span>
            </button>
          )}
          <button
            type="button"
            className="ghost-btn-xs"
            disabled={busy}
            onClick={() => void runAction(() => bridge.restartServer())}
          >
            <RefreshCw size={11} />
            <span>重启服务</span>
          </button>
        </div>
      </div>
    </div>
  );
};
