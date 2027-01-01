/* 摆放助手 — Electron 主进程 */
'use strict';

let app, BrowserWindow, ipcMain, dialog, Menu;
try {
  ({ app, BrowserWindow, ipcMain, dialog, Menu } = require('electron'));
} catch (e) {
  // 打包应用在 ELECTRON_RUN_AS_NODE 模式下 require('electron') 会失败，由下方兜底处理
}
const fs = require('fs/promises');
const path = require('path');

// 兜底：若继承到 ELECTRON_RUN_AS_NODE（例如某些 IDE 终端；Electron 按「是否存在」判断，
// 设为空字符串也会触发），Electron 会以纯 Node 模式启动导致 ipcMain 不可用。
// 此时彻底删除该变量并重新启动自身，确保以完整 Electron 模式运行。
if (!ipcMain && 'ELECTRON_RUN_AS_NODE' in process.env) {
  const { spawn } = require('child_process');
  delete process.env.ELECTRON_RUN_AS_NODE;
  const child = spawn(process.execPath, process.argv.slice(1), {
    env: process.env, stdio: 'inherit', detached: true,
  });
  child.on('error', () => process.exit(1));
  child.unref();
  process.exit(0);
}

const MAX_OPEN_BYTES = 10 * 1024 * 1024; // 打开文件上限 10MB

let win = null;
let autosaveQueue = Promise.resolve();

const autosavePath = () => path.join(app.getPath('userData'), 'autosave.json');

// 原子写入：先写临时文件再改名，避免崩溃时损坏
async function atomicWrite(filePath, data) {
  const tmp = filePath + '.tmp';
  await fs.writeFile(tmp, data, 'utf8');
  await fs.rename(tmp, filePath);
}

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#f5f6f8',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));

  // F12 开关开发者工具
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'F12') {
      win.webContents.toggleDevTools();
      event.preventDefault();
    }
  });

  // 把渲染进程的警告/错误转发到终端，方便排查
  // Electron 30+：event.level 为字符串；旧版为位置参数 (level, message, ...)，两者都兼容
  win.webContents.on('console-message', (e, ...args) => {
    let level, message;
    if (e && typeof e.message === 'string') { level = e.level; message = e.message; }
    else { level = args[0]; message = args[1]; }
    const bad = level === 'error' || level === 'warning' || (typeof level === 'number' && level >= 2);
    if (bad && message) console.log('[renderer]', message);
  });
}

/* ---------- IPC ---------- */

ipcMain.handle('dialog:save', async (e, opts) => {
  const defaultPath = (opts && opts.defaultPath) ||
    path.join(app.getPath('documents'), (opts && opts.suggestedName) || '布局.json');
  const r = await dialog.showSaveDialog(win, {
    title: '保存布局',
    defaultPath,
    filters: [{ name: '布局文件 (*.json)', extensions: ['json'] }],
  });
  return (r.canceled || !r.filePath) ? { canceled: true } : { canceled: false, filePath: r.filePath };
});

ipcMain.handle('dialog:open', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: '打开布局',
    properties: ['openFile'],
    filters: [{ name: '布局文件 (*.json)', extensions: ['json'] }],
  });
  if (r.canceled || !r.filePaths.length) return { canceled: true };
  try {
    const st = await fs.stat(r.filePaths[0]);
    if (st.size > MAX_OPEN_BYTES) return { canceled: false, error: '文件过大' };
    const data = await fs.readFile(r.filePaths[0], 'utf8');
    return { canceled: false, filePath: r.filePaths[0], data };
  } catch (err) {
    return { canceled: false, error: String((err && err.message) || err) };
  }
});

ipcMain.handle('file:write', async (e, { filePath, data }) => {
  try {
    await fs.writeFile(filePath, data, 'utf8');
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
});

// 自动保存：串行队列 + 原子写入
ipcMain.on('autosave:write', (e, json) => {
  autosaveQueue = autosaveQueue
    .then(() => atomicWrite(autosavePath(), String(json)))
    .catch(() => {});
});

ipcMain.handle('autosave:read', async () => {
  try {
    return await fs.readFile(autosavePath(), 'utf8');
  } catch (e) {
    return null;
  }
});

ipcMain.handle('autosave:clear', async () => {
  try { await fs.unlink(autosavePath()); } catch (e) {}
  return null;
});

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  app.quit();
});
