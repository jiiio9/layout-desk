/* 摆放助手 — 各形状的几何与边定义（正确性核心） */
window.App = window.App || {};

App.shapes = (function () {
  'use strict';

  const S = App.state;

  /* 边定义。坐标一律为物品局部坐标（相对包围盒左上角，随 L 形一起旋转）。
   *   axis  : 该边法向（'x' 改宽 / 'y' 改高），用于拖拽缩放
   *   label : 该边对应的尺寸名称（浮动输入框显示）
   *   get/set: 以「该边在轴上的世界坐标」读写尺寸（对边锚定不动）
   *   dim    : 该边对应的当前尺寸值
   *   applyDim: 把尺寸设为给定值（对边锚定不动），用于点击边后输入新值
   * L 形缺口恒在局部右上角（rot 旋转整个局部坐标系）。
   */
  function edges(item) {
    switch (item.type) {
      case 'rect': {
        const w = item.w, h = item.h;
        return [
          { id: 'top', axis: 'y', cursor: 'ns-resize', label: '高', a: [0, 0], b: [w, 0],
            get: it => it.y, set: (it, v) => { const bot = it.y + it.h; it.h = Math.max(0.1, bot - v); it.y = bot - it.h; },
            dim: it => it.h, applyDim: (it, d) => { const bot = it.y + it.h; it.h = d; it.y = bot - d; } },
          { id: 'bottom', axis: 'y', cursor: 'ns-resize', label: '高', a: [0, h], b: [w, h],
            get: it => it.y + it.h, set: (it, v) => { it.h = Math.max(0.1, v - it.y); },
            dim: it => it.h, applyDim: (it, d) => { it.h = d; } },
          { id: 'left', axis: 'x', cursor: 'ew-resize', label: '宽', a: [0, 0], b: [0, h],
            get: it => it.x, set: (it, v) => { const right = it.x + it.w; it.w = Math.max(0.1, right - v); it.x = right - it.w; },
            dim: it => it.w, applyDim: (it, d) => { const right = it.x + it.w; it.w = d; it.x = right - d; } },
          { id: 'right', axis: 'x', cursor: 'ew-resize', label: '宽', a: [w, 0], b: [w, h],
            get: it => it.x + it.w, set: (it, v) => { it.w = Math.max(0.1, v - it.x); },
            dim: it => it.w, applyDim: (it, d) => { it.w = d; } },
        ];
      }
      case 'lshape': {
        const w = item.w, h = item.h, t = item.t;
        return [
          { id: 'top', axis: 'y', cursor: 'ns-resize', label: '高', a: [0, 0], b: [w, 0],
            get: it => it.y, set: (it, v) => { const bot = it.y + it.h; it.h = Math.max(1, bot - v); it.y = bot - it.h; S.clampT(it); },
            dim: it => it.h, applyDim: (it, d) => { const bot = it.y + it.h; it.h = d; it.y = bot - d; S.clampT(it); } },
          { id: 'bottom', axis: 'y', cursor: 'ns-resize', label: '高', a: [0, h], b: [t, h],
            get: it => it.y + it.h, set: (it, v) => { it.h = Math.max(1, v - it.y); S.clampT(it); },
            dim: it => it.h, applyDim: (it, d) => { it.h = d; S.clampT(it); } },
          { id: 'left', axis: 'x', cursor: 'ew-resize', label: '宽', a: [0, 0], b: [0, h],
            get: it => it.x, set: (it, v) => { const right = it.x + it.w; it.w = Math.max(1, right - v); it.x = right - it.w; S.clampT(it); },
            dim: it => it.w, applyDim: (it, d) => { const right = it.x + it.w; it.w = d; it.x = right - d; S.clampT(it); } },
          { id: 'rightUpper', axis: 'x', cursor: 'ew-resize', label: '宽', a: [w, 0], b: [w, h - t],
            get: it => it.x + it.w, set: (it, v) => { it.w = Math.max(1, v - it.x); S.clampT(it); },
            dim: it => it.w, applyDim: (it, d) => { it.w = d; S.clampT(it); } },
          { id: 'notchHoriz', axis: 'y', cursor: 'ns-resize', label: '厚度', a: [w, h - t], b: [t, h - t],
            get: it => it.y + it.h - it.t, set: (it, v) => { it.t = S.clamp(it.y + it.h - v, 0.1, Math.min(it.w, it.h) - 0.1); },
            dim: it => it.t, applyDim: (it, d) => { it.t = S.clamp(d, 0.1, Math.min(it.w, it.h) - 0.1); } },
          { id: 'notchVert', axis: 'x', cursor: 'ew-resize', label: '厚度', a: [t, h - t], b: [t, h],
            get: it => it.x + it.t, set: (it, v) => { it.t = S.clamp(v - it.x, 0.1, Math.min(it.w, it.h) - 0.1); },
            dim: it => it.t, applyDim: (it, d) => { it.t = S.clamp(d, 0.1, Math.min(it.w, it.h) - 0.1); } },
        ];
      }
      case 'circle':
        return [{ id: 'outline', axis: null, cursor: 'pointer', label: '直径', dim: it => it.d,
          applyDim: (it, v) => { it.x += (it.d - v) / 2; it.y += (it.d - v) / 2; it.d = v; } }];
      case 'ellipse':
        return [{ id: 'outline', axis: null, cursor: 'pointer', label: '长轴', dim: it => it.rx * 2 }];
    }
    return [];
  }

  // 局部坐标 ↔ 世界坐标（含 L 形绕包围盒中心的旋转）
  function localToWorld(item, p) {
    const b = S.bbox(item);
    const rot = item.type === 'lshape' ? (item.rot || 0) : 0;
    let x = p[0] - b.w / 2, y = p[1] - b.h / 2;
    if (rot) {
      const a = rot * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
      const nx = x * c - y * s, ny = x * s + y * c;
      x = nx; y = ny;
    }
    return { x: x + b.w / 2 + b.x, y: y + b.h / 2 + b.y };
  }

  // L 形路径（局部坐标，缺口在右上角）
  function lshapePath(item) {
    const w = item.w, h = item.h, t = item.t;
    return `M0,0 H${w} V${h - t} H${t} V${h} H0 Z`;
  }

  return { edges, localToWorld, lshapePath };
})();
