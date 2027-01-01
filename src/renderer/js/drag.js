/* 摆放助手 — 拖动（移动/缩放）与吸附算法 */
window.App = window.App || {};

App.drag = (function () {
  'use strict';

  const S = App.state;

  const THRESHOLD_PX = 6;  // 吸附阈值（屏幕像素，恒定）
  const MIN_DRAG_PX = 3;   // 超过该像素才算拖动，否则视为点击
  const PRIO = { 'item-edge': 0, 'base-edge': 1, 'item-center': 2, half: 3, third: 4 };

  let drag = null;

  function svgPoint(e) { return App.render.svgToWorld(e.clientX, e.clientY); }

  function onBodyPointerDown(e, item) {
    e.stopPropagation();
    S.select(item.id);
    start(e, { mode: 'move', item });
  }
  function onEdgePointerDown(e, item, edgeId) {
    e.stopPropagation();
    S.select(item.id);
    start(e, { mode: 'resize', item, edgeId });
  }
  function onOutlinePointerDown(e, item) {
    e.stopPropagation();
    S.select(item.id);
    start(e, { mode: 'outline', item });
  }

  function start(e, cfg) {
    drag = Object.assign({
      startClient: { x: e.clientX, y: e.clientY },
      startWorld: svgPoint(e),
      moved: false,
      snapOff: e.altKey,          // Alt 拖动 = 临时关闭吸附
      orig: Object.assign({}, cfg.item),
    }, cfg);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  }

  function onMove(e) {
    if (!drag) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.startClient.x, e.clientY - drag.startClient.y) < MIN_DRAG_PX) return;
    drag.moved = true;
    const w = svgPoint(e);
    if (drag.mode === 'move') moveUpdate(e, w);
    else if (drag.mode === 'resize') resizeUpdate(e, w);
  }

  /* ---------- 吸附候选线（世界坐标，cm） ---------- */
  function candidatesX(item) {
    const arr = [];
    const f = S.state.snapFlags, B = S.state.base;
    if (f.baseEdge) { arr.push({ v: 0, tag: 'base-edge' }, { v: B.w, tag: 'base-edge' }); }
    if (f.baseHalf) arr.push({ v: B.w / 2, tag: 'half' });
    if (f.baseThird) arr.push({ v: B.w / 3, tag: 'third' }, { v: 2 * B.w / 3, tag: 'third' });
    for (const o of S.state.items) {
      if (o.id === item.id) continue;
      const b = S.bbox(o);
      if (f.itemEdge) arr.push({ v: b.x, tag: 'item-edge' }, { v: b.x + b.w, tag: 'item-edge' });
      if (f.itemCenter) arr.push({ v: b.x + b.w / 2, tag: 'item-center' });
    }
    return arr;
  }
  function candidatesY(item) {
    const arr = [];
    const f = S.state.snapFlags, B = S.state.base;
    if (f.baseEdge) { arr.push({ v: 0, tag: 'base-edge' }, { v: B.h, tag: 'base-edge' }); }
    if (f.baseHalf) arr.push({ v: B.h / 2, tag: 'half' });
    if (f.baseThird) arr.push({ v: B.h / 3, tag: 'third' }, { v: 2 * B.h / 3, tag: 'third' });
    for (const o of S.state.items) {
      if (o.id === item.id) continue;
      const b = S.bbox(o);
      if (f.itemEdge) arr.push({ v: b.y, tag: 'item-edge' }, { v: b.y + b.h, tag: 'item-edge' });
      if (f.itemCenter) arr.push({ v: b.y + b.h / 2, tag: 'item-center' });
    }
    return arr;
  }

  // 控制点（被拖物品的边/中心）与候选线匹配：取最小距离，距离相同时按优先级
  function bestMatch(controls, cands, thr) {
    let best = null; // { d(增量), v, tag }
    for (const ctrl of controls) {
      for (const c of cands) {
        const d = c.v - ctrl;
        const ad = Math.abs(d);
        if (ad > thr) continue;
        const prio = PRIO[c.tag] || 9;
        if (!best || ad < best.d - 1e-9 || (Math.abs(ad - best.d) <= 1e-9 && prio < best.prio)) {
          best = { d, v: c.v, tag: c.tag, prio };
        }
      }
    }
    return best;
  }

  // 屏幕像素阈值换算为世界 cm，并设上限防止缩小太多时磁力过强
  function thrWorld() {
    // 用当前真实屏幕像素/世界坐标换算阈值：viewBox 归一化与缩放都会影响像素密度
    const a = App.render.worldToClient(0, 0);
    const b = App.render.worldToClient(1, 0);
    const pxPerCm = Math.abs(b.x - a.x);
    if (!pxPerCm) return 2;
    return Math.min(THRESHOLD_PX / pxPerCm, 2);
  }

  /* ---------- 移动 ---------- */
  function moveUpdate(e, w) {
    const item = drag.item;
    const b = S.bbox(item);
    let nx = drag.orig.x + (w.x - drag.startWorld.x);
    let ny = drag.orig.y + (w.y - drag.startWorld.y);
    let gx = null, gy = null;
    if (!drag.snapOff && !e.altKey) {
      const thr = thrWorld();
      const bx = bestMatch([nx, nx + b.w, nx + b.w / 2], candidatesX(item), thr);
      const by = bestMatch([ny, ny + b.h, ny + b.h / 2], candidatesY(item), thr);
      if (bx) { nx += bx.d; gx = { v: bx.v, tag: bx.tag }; }
      if (by) { ny += by.d; gy = { v: by.v, tag: by.tag }; }
    }
    nx = S.clamp(nx, 0, Math.max(0, S.state.base.w - b.w));
    ny = S.clamp(ny, 0, Math.max(0, S.state.base.h - b.h));
    item.x = nx;
    item.y = ny;
    App.render.updateItem(item);
    App.render.renderGuides(gx, gy);
  }

  /* ---------- 边拖拽缩放 ---------- */
  function resizeUpdate(e, w) {
    const item = drag.item;
    const edge = App.shapes.edges(item).find(ed => ed.id === drag.edgeId);
    if (!edge) return;
    const delta = edge.axis === 'x' ? (w.x - drag.startWorld.x) : (w.y - drag.startWorld.y);
    let v = edge.get(drag.orig) + delta;
    let g = null;
    if (!drag.snapOff && !e.altKey) {
      const thr = thrWorld();
      const cands = edge.axis === 'x' ? candidatesX(item) : candidatesY(item);
      const m = bestMatch([v], cands, thr);
      if (m) { v += m.d; g = { v: m.v, tag: m.tag }; }
    }
    const limit = edge.axis === 'x' ? S.state.base.w : S.state.base.h;
    v = S.clamp(v, 0, limit);
    edge.set(item, v);
    App.render.updateItem(item);
    App.render.renderGuides(edge.axis === 'x' ? g : null, edge.axis === 'y' ? g : null);
    App.edgeEdit.updateLive(item, edge);
  }

  /* ---------- 结束 ---------- */
  function onUp(e) {
    if (!drag) return;
    const d = drag;
    if (d.mode === 'outline' && !d.moved) {
      // 圆形/椭圆：点击轮廓弹出尺寸编辑
      App.edgeEdit.openOutline(d.item, svgPoint(e));
    } else if (d.mode === 'resize' && !d.moved) {
      // 点击边（未拖动）：弹出该边的尺寸编辑
      App.edgeEdit.openEdge(d.item, d.edgeId);
    }
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onUp);
    App.render.renderGuides(null, null);
    App.edgeEdit.closeLive();
    drag = null;
    if (d.moved) S.commit();
  }

  return { onBodyPointerDown, onEdgePointerDown, onOutlinePointerDown };
})();
