'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('quietseaDesktop', {
  isDesktop: true,
  platform: process.platform,
  getInfo: () => ipcRenderer.invoke('desktop:get-info'),
  importDataDir: () => ipcRenderer.invoke('desktop:import-data-dir'),
  openDataDir: () => ipcRenderer.invoke('desktop:open-data-dir'),
  switchToDefaultDataDir: () => ipcRenderer.invoke('desktop:use-default-data-dir'),
  switchDataDir: (dir) => ipcRenderer.invoke('desktop:switch-data-dir', dir),
  revealDataDir: () => ipcRenderer.invoke('desktop:reveal-data-dir'),
  openExternal: (url) => ipcRenderer.invoke('desktop:open-external', url),
  restartServer: () => ipcRenderer.invoke('desktop:restart-server'),
  onInfoUpdated: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, info) => callback(info);
    ipcRenderer.on('desktop:info-updated', handler);
    return () => ipcRenderer.removeListener('desktop:info-updated', handler);
  },
});
