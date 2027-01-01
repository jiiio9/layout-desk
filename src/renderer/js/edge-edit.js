/* 摆放助手 — 点击边弹出的浮动尺寸输入框（核心需求：每条边单独修改数据） */
window.App = window.App || {};

App.edgeEdit = (function () {
  'use strict';

  const S = App.state;

  let elRoot, labelEl, inputEl, hintEl;
  let mode = null; // { itemId, applyDim, live }

  function init() {
    elRoot = document.getElementById('floatInput');
    labelEl = elRoot.querySelector('.fl-label');
    inputEl = elRoot.querySelector('input');
    hintEl = elRoot.querySelector('.fl-hint');

    inputEl.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); confirm(); }
      else if (e.key === 'Escape') { e.preventDefault(); close(); }
      e.stopPropagation();
    });
    inputEl.addEventListener('blur', () => {
      if (mode && !mode.live) close();
    });
  }

  // 点击矩形/L 形的某条边
  function openEdge(item, edgeId) {
    const edge = App.shapes.edges(item).find(e => e.id === edgeId);
    if (!edge) return;
    const midWorld = App.shapes.localToWorld(item, [(edge.a[0] + edge.b[0]) / 2, (edge.a[1] + edge.b[1]) / 2]);
    open({ item, pos: midWorld, label: edge.label, value: edge.dim(item), applyDim: edge.applyDim, live: false });
  }

  // 点击圆形/椭圆轮廓：圆改直径；椭圆按点击方位改长轴或短轴（中心锚定）
  function openOutline(item, p) {
    if (item.type === 'circle') {
      const edge = App.shapes.edges(item)[0];
      open({ item, pos: S.center(item), label: '直径', value: item.d, applyDim: edge.applyDim, live: false });
    } else if (item.type === 'ellipse') {
      const c = S.center(item);
      const nx = (p.x - c.x) / item.rx, ny = (p.y - c.y) / item.ry;
      if (Math.abs(nx) >= Math.abs(ny)) {
        open({
          item, pos: p, label: '长轴', value: item.rx * 2, live: false,
          applyDim: (it, v) => { it.x += (it.rx - v / 2); it.rx = v / 2; },
        });
      } else {
        open({
          item, pos: p, label: '短轴', value: item.ry * 2, live: false,
          applyDim: (it, v) => { it.y += (it.ry - v / 2); it.ry = v / 2; },
        });
      }
    }
  }

  function open(cfg) {
    mode = { itemId: cfg.item.id, applyDim: cfg.applyDim, live: !!cfg.live };
    labelEl.textContent = cfg.label;
    inputEl.disabled = !!cfg.live;
    inputEl.value = String(S.round1(cfg.value));
    hintEl.textContent = cfg.live ? '拖动调整' : '回车确认 · Esc 取消';
    elRoot.hidden = false;
    positionAt(cfg.pos);
    if (!cfg.live) { inputEl.focus(); inputEl.select(); }
  }

  // 边拖拽缩放时的实时只读尺寸提示
  function updateLive(item, edge) {
    const midWorld = App.shapes.localToWorld(item, [(edge.a[0] + edge.b[0]) / 2, (edge.a[1] + edge.b[1]) / 2]);
    if (!mode || mode.itemId !== item.id || !mode.live) {
      open({ item, pos: midWorld, label: edge.label, value: edge.dim(item), applyDim: null, live: true });
    }
    inputEl.value = String(S.round1(edge.dim(item)));
    positionAt(midWorld);
  }
  function closeLive() { if (mode && mode.live) close(); }

  function confirm() {
    if (!mode || mode.live) return;
    const v = parseFloat(inputEl.value);
    if (!isFinite(v) || v <= 0) { App.ui.toast('请输入有效的正数尺寸', 'error'); return; }
    const item = S.state.items.find(it => it.id === mode.itemId);
    if (!item) { close(); return; }
    const prev = Object.assign({}, item);
    mode.applyDim(item, v);
    S.clampT(item);
    if (!S.geometryValid(item) || !S.fitsInBase(item)) {
      Object.assign(item, prev);
      App.ui.toast('尺寸无效或超出底板范围', 'error');
      S.commit();
      close();
      return;
    }
    S.commit();
    close();
  }

  function close() {
    mode = null;
    elRoot.hidden = true;
    if (document.activeElement === inputEl) inputEl.blur();
  }

  // 浮动框定位在边中点上方；靠顶部时翻转到下方
  function positionAt(world) {
    const c = App.render.worldToClient(world.x, world.y);
    const er = document.getElementById('editor').getBoundingClientRect();
    elRoot.style.left = (c.x - er.left) + 'px';
    elRoot.style.top = (c.y - er.top) + 'px';
    if (c.y - er.top < 56) elRoot.style.transform = 'translate(-50%, 14px)';
    else elRoot.style.transform = 'translate(-50%, -130%)';
  }

  return { init, openEdge, openOutline, updateLive, closeLive, close };
})();
