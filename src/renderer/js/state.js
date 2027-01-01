/* 摆放助手 — 全局状态与数据模型（最先加载，只依赖浏览器全局） */
window.App = window.App || {};

App.state = (function () {
  'use strict';

  const PALETTE = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4', '#ec4899', '#84cc16', '#f97316', '#64748b'];
  const TYPE_LABEL = { rect: '矩形', circle: '圆形', ellipse: '椭圆', lshape: 'L形' };
  const TYPES = ['rect', 'circle', 'ellipse', 'lshape'];

  const state = {
    base: { type: 'desktop', w: 120, h: 60 },   // 底板 = 桌面或地面，永远置底，不在 items 中
    items: [],                                   // 数组顺序即 z 序：前面在下、后面在上
    selectedId: null,
    dirty: false,                                // 是否有未保存到文件的修改
    fileName: null,
    filePath: null,
    snapFlags: { baseEdge: true, baseHalf: true, baseThird: true, itemEdge: true, itemCenter: true },
    showFractionLines: true,
    view: { z: 0.94, px: 0, py: 0, fitScale: 0.94 },  // z 为相对 viewBox 的无量纲倍率；fitScale 对应「适应窗口」
    nameCounters: {},
  };

  const listeners = [];

  /* ---------- 工具 ---------- */
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function round1(v) { return Math.round(v * 10) / 10; }
  function newId() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  }
  function hexToRgba(hex, alpha) {
    const m = /^#([0-9a-fA-F]{6})$/.exec(hex || '');
    if (!m) return 'rgba(100,116,139,' + alpha + ')';
    const n = parseInt(m[1], 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + alpha + ')';
  }

  /* ---------- 几何（所有坐标单位为 cm） ---------- */
  function bbox(item) {
    switch (item.type) {
      case 'rect': return { x: item.x, y: item.y, w: item.w, h: item.h };
      case 'circle': return { x: item.x, y: item.y, w: item.d, h: item.d };
      case 'ellipse': return { x: item.x, y: item.y, w: item.rx * 2, h: item.ry * 2 };
      case 'lshape': return { x: item.x, y: item.y, w: item.w, h: item.h };
    }
    return { x: 0, y: 0, w: 0, h: 0 };
  }
  function center(item) { const b = bbox(item); return { x: b.x + b.w / 2, y: b.y + b.h / 2 }; }

  function geometryValid(item) {
    switch (item.type) {
      case 'rect': return item.w >= 0.1 && item.h >= 0.1;
      case 'circle': return item.d >= 0.1;
      case 'ellipse': return item.rx >= 0.05 && item.ry >= 0.05;
      case 'lshape': return item.w >= 1 && item.h >= 1 && item.t >= 0.1 && item.t <= Math.min(item.w, item.h) - 0.1;
    }
    return false;
  }
  function fitsInBase(item) {
    const b = bbox(item);
    return b.x >= -1e-6 && b.y >= -1e-6 && b.x + b.w <= state.base.w + 1e-6 && b.y + b.h <= state.base.h + 1e-6;
  }
  function clampT(item) {
    if (item.type === 'lshape') item.t = clamp(item.t, 0.1, Math.min(item.w, item.h) - 0.1);
  }

  /* ---------- 变更通知 ---------- */
  function onChange(fn) { listeners.push(fn); }
  function emit() { for (const fn of listeners) fn(); }
  function commit() { state.dirty = true; emit(); }  // 内容变更：标记未保存并通知
  function notify() { emit(); }                      // 仅视图变化（如选中）

  /* ---------- CRUD ---------- */
  function nextName(type) {
    state.nameCounters[type] = (state.nameCounters[type] || 0) + 1;
    return TYPE_LABEL[type] + state.nameCounters[type];
  }

  function addItem(type, dims, name, color, at) {
    const item = Object.assign(
      { id: newId(), type, name: name || nextName(type), color: color || PALETTE[0], x: 0, y: 0 },
      dims
    );
    const b = bbox(item);
    item.x = clamp(round1(at.x - b.w / 2), 0, Math.max(0, state.base.w - b.w));
    item.y = clamp(round1(at.y - b.h / 2), 0, Math.max(0, state.base.h - b.h));
    state.items.push(item);
    state.selectedId = item.id;
    commit();
    return item;
  }

  function updateItem(id, patch) {
    const item = state.items.find(it => it.id === id);
    if (!item) return false;
    const prev = Object.assign({}, item);
    Object.assign(item, patch);
    clampT(item);
    if (!geometryValid(item) || !fitsInBase(item)) {
      Object.assign(item, prev);
      return false;
    }
    commit();
    return true;
  }

  function removeItem(id) {
    const i = state.items.findIndex(it => it.id === id);
    if (i < 0) return;
    state.items.splice(i, 1);
    if (state.selectedId === id) state.selectedId = null;
    commit();
  }

  function duplicateItem(id) {
    const i = state.items.findIndex(it => it.id === id);
    if (i < 0) return;
    const orig = state.items[i];
    const copy = Object.assign({}, orig, { id: newId(), name: orig.name + '副本' });
    const b = bbox(copy);
    copy.x = clamp(round1(copy.x + 2), 0, Math.max(0, state.base.w - b.w));
    copy.y = clamp(round1(copy.y + 2), 0, Math.max(0, state.base.h - b.h));
    state.items.splice(i + 1, 0, copy);
    state.selectedId = copy.id;
    commit();
  }

  function reorder(id, dir) {
    const i = state.items.findIndex(it => it.id === id);
    if (i < 0) return;
    const [it] = state.items.splice(i, 1);
    if (dir === 'up') state.items.splice(Math.min(i + 1, state.items.length), 0, it);
    else if (dir === 'down') state.items.splice(Math.max(i - 1, 0), 0, it);
    else if (dir === 'top') state.items.push(it);
    else if (dir === 'bottom') state.items.unshift(it);
    commit();
  }

  function select(id) {
    if (state.selectedId === id) return;
    state.selectedId = id;
    notify();
  }
  function selectedItem() {
    return state.items.find(it => it.id === state.selectedId) || null;
  }

  // 底板永远置底（结构上独立于 items），只允许改尺寸/类型
  function setBase(patch) {
    const prev = Object.assign({}, state.base);
    Object.assign(state.base, patch);
    if (state.base.w < 10 || state.base.h < 10 || state.base.w > 10000 || state.base.h > 10000 ||
        state.items.some(it => {
          const b = bbox(it);
          return b.x + b.w > state.base.w + 1e-6 || b.y + b.h > state.base.h + 1e-6;
        })) {
      Object.assign(state.base, prev);
      return false;
    }
    commit();
    return true;
  }

  /* ---------- 序列化 ---------- */
  function stripItem(it) {
    const o = { id: it.id, type: it.type, name: it.name, color: it.color, x: round1(it.x), y: round1(it.y) };
    switch (it.type) {
      case 'rect': o.w = round1(it.w); o.h = round1(it.h); break;
      case 'circle': o.d = round1(it.d); break;
      case 'ellipse': o.rx = round1(it.rx); o.ry = round1(it.ry); break;
      case 'lshape': o.w = round1(it.w); o.h = round1(it.h); o.t = round1(it.t); o.rot = it.rot || 0; break;
    }
    return o;
  }

  function serialize() {
    return JSON.stringify({
      version: 1,
      savedAt: new Date().toISOString(),
      base: { type: state.base.type, w: round1(state.base.w), h: round1(state.base.h) },
      items: state.items.map(stripItem),
    }, null, 2);
  }

  function num(v, fallback) { return (typeof v === 'number' && isFinite(v) && v > 0) ? v : fallback; }

  function deserialize(text) {
    const data = JSON.parse(text);
    if (!data || data.version !== 1) throw new Error('不支持的版本');

    const rawBase = data.base || {};
    const base = {
      type: rawBase.type === 'floor' ? 'floor' : 'desktop',
      w: clamp(num(rawBase.w, 120), 10, 10000),
      h: clamp(num(rawBase.h, 60), 10, 10000),
    };

    const items = [];
    if (Array.isArray(data.items)) {
      for (const raw of data.items) {
        if (!raw || typeof raw !== 'object' || !TYPES.includes(raw.type)) continue;
        const it = {
          id: (typeof raw.id === 'string' && raw.id) ? raw.id : newId(),
          type: raw.type,
          name: (typeof raw.name === 'string' && raw.name.trim()) ? raw.name.slice(0, 50) : '未命名',
          color: /^#[0-9a-fA-F]{6}$/.test(raw.color || '') ? raw.color : PALETTE[0],
          x: 0, y: 0,
        };
        switch (raw.type) {
          case 'rect': it.w = num(raw.w, 30); it.h = num(raw.h, 20); break;
          case 'circle': it.d = num(raw.d, 15); break;
          case 'ellipse': it.rx = num(raw.rx, 15); it.ry = num(raw.ry, 10); break;
          case 'lshape':
            it.w = num(raw.w, 40); it.h = num(raw.h, 30);
            it.t = clamp(num(raw.t, 10), 0.1, Math.min(it.w, it.h) - 0.1);
            it.rot = [0, 90, 180, 270].includes(raw.rot) ? raw.rot : 0;
            break;
        }
        const b = bbox(it);
        it.x = clamp(typeof raw.x === 'number' && isFinite(raw.x) ? raw.x : 0, 0, Math.max(0, base.w - b.w));
        it.y = clamp(typeof raw.y === 'number' && isFinite(raw.y) ? raw.y : 0, 0, Math.max(0, base.h - b.h));
        items.push(it);
      }
    }

    state.base = base;
    state.items = items;
    state.selectedId = null;
    state.dirty = false;
    notify();
  }

  function reset(type) {
    state.base = { type: type || 'desktop', w: 120, h: 60 };
    state.items = [];
    state.selectedId = null;
    state.dirty = false;
    state.fileName = null;
    state.filePath = null;
    notify();
  }

  return {
    state, PALETTE, TYPE_LABEL, TYPES,
    clamp, round1, newId, hexToRgba,
    bbox, center, geometryValid, fitsInBase, clampT,
    onChange, commit, notify, nextName,
    addItem, updateItem, removeItem, duplicateItem, reorder, select, selectedItem, setBase,
    serialize, deserialize, reset,
  };
})();
