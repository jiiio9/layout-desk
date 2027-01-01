/* 摆放助手 — preload：向渲染进程暴露受控 API */
'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  saveDialog: (opts) => ipcRenderer.invoke('dialog:save', opts),
  openDialog: () => ipcRenderer.invoke('dialog:open'),
  writeFile: (opts) => ipcRenderer.invoke('file:write', opts),
  writeAutosave: (json) => ipcRenderer.send('autosave:write', json),
  readAutosave: () => ipcRenderer.invoke('autosave:read'),
  clearAutosave: () => ipcRenderer.invoke('autosave:clear'),
});
