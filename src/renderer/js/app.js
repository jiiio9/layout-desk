/* 摆放助手 — 启动与全局交互（最后加载） */
window.App = window.App || {};

App.app = (function () {
  'use strict';

  const S = App.state;

  let spaceHeld = false;
  let pan = null;

  function isTyping() {
    const t = document.activeElement && document.activeElement.tagName;
    return t === 'INPUT' || t === 'TEXTAREA' || t === 'SELECT';
  }

  function init() {
    App.render.init();
    App.ui.init();
    App.edgeEdit.init();
    App.persistence.init();

    const svg = document.getElementById('canvas');

    // 滚轮：以光标为中心缩放
    svg.addEventListener('wheel', e => {
      e.preventDefault();
      App.render.zoomAt(e.clientX, e.clientY, Math.pow(1.0015, -e.deltaY));
    }, { passive: false });

    // 画布背景点击 → 取消选中；中键/右键/空格+左键 → 平移
    svg.addEventListener('pointerdown', e => {
      if (e.button === 1 || e.button === 2 || (e.button === 0 && spaceHeld)) {
        e.preventDefault();
        pan = { x: e.clientX, y: e.clientY };
        window.addEventListener('pointermove', onPanMove);
        window.addEventListener('pointerup', onPanUp);
        return;
      }
      if (e.button === 0) S.select(null);
    });
    window.addEventListener('auxclick', e => {
      if (e.target.closest('#editor')) e.preventDefault(); // 关闭中键自动滚动
    });
    window.addEventListener('contextmenu', e => {
      if (e.target.closest('#editor')) e.preventDefault();
    });

    // 空格按住 = 临时平移模式
    window.addEventListener('keydown', e => {
      if (e.code === 'Space' && !isTyping()) { spaceHeld = true; e.preventDefault(); }
    });
    window.addEventListener('keyup', e => { if (e.code === 'Space') spaceHeld = false; });

    // 快捷键
    window.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        App.edgeEdit.close();
        App.ui.closeModals();
        return;
      }
      if (isTyping()) return;
      if (e.ctrlKey || e.metaKey) {
        switch (e.key.toLowerCase()) {
          case 's': e.preventDefault(); App.persistence.save(); break;
          case 'o': e.preventDefault(); App.persistence.open(); break;
          case 'n': e.preventDefault(); App.persistence.newLayout(); break;
          case 'd': e.preventDefault(); App.ui.duplicateSelected(); break;
          case '0': e.preventDefault(); App.render.fitToWindow(); break;
          case '=': case '+': e.preventDefault(); zoomBy(1.25); break;
          case '-': e.preventDefault(); zoomBy(1 / 1.25); break;
        }
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); App.ui.deleteSelected(); }
      else if (e.key.startsWith('Arrow')) nudge(e.key, e.shiftKey);
    });

    // 启动：恢复自动保存 → 适应窗口 → 渲染
    App.persistence.loadAutosave().then(() => {
      App.render.fitToWindow();
      S.notify();
    });
  }

  function onPanMove(e) {
    if (!pan) return;
    App.render.panBy(e.clientX - pan.x, e.clientY - pan.y);
    pan = { x: e.clientX, y: e.clientY };
  }
  function onPanUp() {
    pan = null;
    window.removeEventListener('pointermove', onPanMove);
    window.removeEventListener('pointerup', onPanUp);
  }

  function zoomBy(factor) {
    const r = document.getElementById('editor').getBoundingClientRect();
    App.render.zoomAt(r.left + r.width / 2, r.top + r.height / 2, factor);
  }

  // 方向键微调位置：1cm 一步，按住 Shift 为 0.5cm
  function nudge(key, fine) {
    const it = S.selectedItem();
    if (!it) return;
    const step = fine ? 0.5 : 1;
    let dx = 0, dy = 0;
    if (key === 'ArrowLeft') dx = -step;
    else if (key === 'ArrowRight') dx = step;
    else if (key === 'ArrowUp') dy = -step;
    else if (key === 'ArrowDown') dy = step;
    const b = S.bbox(it);
    const nx = S.clamp(S.round1(it.x + dx), 0, Math.max(0, S.state.base.w - b.w));
    const ny = S.clamp(S.round1(it.y + dy), 0, Math.max(0, S.state.base.h - b.h));
    if (nx !== it.x || ny !== it.y) S.updateItem(it.id, { x: nx, y: ny });
  }

  return { init };
})();

window.addEventListener('DOMContentLoaded', () => App.app.init());
