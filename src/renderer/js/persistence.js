/* 摆放助手 — 保存/打开/新建与自动保存 */
window.App = window.App || {};

App.persistence = (function () {
  'use strict';

  const S = App.state;
  const LS_KEY = 'layout-desk-autosave';
  let autosaveTimer = null;

  function init() {
    S.onChange(scheduleAutosave);
    window.addEventListener('beforeunload', flush);
  }

  function scheduleAutosave() {
    if (!S.state.dirty) return;
    clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(flush, 800);
  }

  function flush() {
    clearTimeout(autosaveTimer);
    if (!S.state.dirty) return;
    const json = S.serialize();
    if (window.api) window.api.writeAutosave(json);
    else { try { localStorage.setItem(LS_KEY, json); } catch (e) {} }
  }

  function basename(p) { return p ? p.split(/[\\/]/).pop() : null; }

  function stamp() {
    const d = new Date();
    const p = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
  }

  async function save() {
    const json = S.serialize();
    if (window.api) {
      const res = await window.api.saveDialog({
        defaultPath: S.state.filePath || undefined,
        suggestedName: '布局-' + stamp() + '.json',
      });
      if (!res || res.canceled) return;
      const w = await window.api.writeFile({ filePath: res.filePath, data: json });
      if (!w || !w.ok) { App.ui.toast('保存失败：' + ((w && w.error) || '未知错误'), 'error'); return; }
      S.state.filePath = res.filePath;
      S.state.fileName = basename(res.filePath);
      S.state.dirty = false;
      App.ui.updateTitle();
      App.ui.toast('已保存到 ' + S.state.fileName);
    } else {
      // 浏览器环境降级：直接下载文件
      const blob = new Blob([json], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = '布局-' + stamp() + '.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }
  }

  async function open() {
    if (window.api) {
      const res = await window.api.openDialog();
      if (!res || res.canceled) return;
      if (res.error) { App.ui.toast('无法读取该文件（' + res.error + '）', 'error'); return; }
      loadFromText(res.data, res.filePath);
    } else {
      const inp = document.createElement('input');
      inp.type = 'file';
      inp.accept = '.json,application/json';
      inp.onchange = () => {
        const f = inp.files && inp.files[0];
        if (!f) return;
        const reader = new FileReader();
        reader.onload = () => loadFromText(String(reader.result), f.name);
        reader.readAsText(f);
      };
      inp.click();
    }
  }

  function loadFromText(text, path) {
    try {
      S.deserialize(text);
    } catch (err) {
      App.ui.toast('文件格式错误：' + ((err && err.message) || '无法解析'), 'error');
      return;
    }
    S.state.filePath = typeof path === 'string' ? path : null;
    S.state.fileName = basename(path);
    S.state.dirty = false;
    App.ui.updateTitle();
    App.render.fitToWindow();
    App.ui.toast('已打开 ' + (S.state.fileName || '布局'));
  }

  async function newLayout() {
    if (S.state.dirty) {
      const ok = await App.ui.confirm('当前布局尚未保存，确定要新建吗？');
      if (!ok) return;
    }
    S.reset('desktop');
    clearAutosave();
    App.ui.updateTitle();
    App.render.fitToWindow();
    App.ui.toast('已新建空白桌面');
  }

  function clearAutosave() {
    if (window.api) window.api.clearAutosave();
    else { try { localStorage.removeItem(LS_KEY); } catch (e) {} }
  }

  // 启动时恢复上次的布局（自动保存）
  async function loadAutosave() {
    let text = null;
    try {
      text = window.api ? await window.api.readAutosave() : localStorage.getItem(LS_KEY);
    } catch (e) { text = null; }
    if (!text) return false;
    try {
      S.deserialize(text);
      S.state.dirty = true; // 恢复的会话视为未保存
      return true;
    } catch (e) {
      App.ui.toast('上次自动保存无法读取，已新建空白布局', 'error');
      return false;
    }
  }

  return { init, save, open, newLayout, loadAutosave, flush };
})();
