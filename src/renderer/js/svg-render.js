/* 摆放助手 — SVG 画布渲染、坐标变换、缩放平移 */
window.App = window.App || {};

App.render = (function () {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const S = App.state;

  let svg, editor, viewport, baseG, itemsG, guidesG;
  let rafPending = false;

  function init() {
    svg = document.getElementById('canvas');
    editor = document.getElementById('editor');
    viewport = document.getElementById('viewport');
    baseG = document.getElementById('base');
    itemsG = document.getElementById('items');
    guidesG = document.getElementById('guides');

    S.onChange(scheduleRenderAll);

    // 编辑器尺寸变化 → 更新「适应窗口」基准比例
    if (window.ResizeObserver) new ResizeObserver(updateFitScale).observe(editor);
    else window.addEventListener('resize', updateFitScale);
  }

  // 视图变换说明：SVG 的 viewBox 直接等于底板尺寸（世界 cm），view.z 是相对 viewBox 的缩放倍率。
  // 因此「适应窗口」= 1 倍基准缩放到 94% 并居中；缩放百分比也以它为 100%。
  // 之前把 fitScale 算成「屏幕像素 / cm」再乘到已经由 viewBox 归一化的坐标系上，会导致
  // 一打开/点适应窗口就放大约 10 倍，只剩左上角可见。这里统一为无量纲倍率。
  const FIT_RATIO = 0.94;
  function updateFitScale() {
    S.state.view.fitScale = FIT_RATIO;
    if (App.ui) App.ui.updateStatus();
  }

  function scheduleRenderAll() {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(() => { rafPending = false; renderAll(); });
  }

  function el(tag, attrs, parent) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const k in attrs) node.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(node);
    return node;
  }

  function renderAll() {
    renderBase();
    renderItems();
    updateTransform();
    if (App.ui) App.ui.updateStatus();
  }

  /* ---------- 底板（永远在最底层） ---------- */
  function renderBase() {
    const b = S.state.base;
    while (baseG.firstChild) baseG.removeChild(baseG.firstChild);
    svg.setAttribute('viewBox', `0 0 ${b.w} ${b.h}`);
    updateFitScale();

    el('rect', {
      x: 0, y: 0, width: b.w, height: b.h,
      fill: b.type === 'desktop' ? '#f8fafc' : '#f6f5ee',
      stroke: '#cbd5e1', 'stroke-width': 1.5, 'vector-effect': 'non-scaling-stroke',
    }, baseG);

    // 1/2、1/3 参考线（可开关）
    if (S.state.showFractionLines) {
      const frac = {
        stroke: '#dbe3ea', 'stroke-width': 1,
        'vector-effect': 'non-scaling-stroke', 'stroke-dasharray': '5 5', 'pointer-events': 'none',
      };
      [0.5, 1 / 3, 2 / 3].forEach(f => {
        el('line', Object.assign({ x1: b.w * f, y1: 0, x2: b.w * f, y2: b.h }, frac), baseG);
        el('line', Object.assign({ x1: 0, y1: b.h * f, x2: b.w, y2: b.h * f }, frac), baseG);
      });
    }

    const label = b.type === 'desktop' ? '桌面' : '地面';
    el('text', {
      x: b.w / 2, y: 3.6, 'font-size': 3, fill: '#94a3b8',
      'text-anchor': 'middle', 'pointer-events': 'none',
    }, baseG).textContent = `${label} · ${b.w} × ${b.h} cm`;
  }

  /* ---------- 物品 ---------- */
  function shapeNode(item) {
    const attrs = {
      fill: S.hexToRgba(item.color, 0.18),
      stroke: item.color, 'stroke-width': 2,
      'vector-effect': 'non-scaling-stroke', 'stroke-linejoin': 'round',
    };
    switch (item.type) {
      case 'rect': return el('rect', Object.assign({ x: 0, y: 0, width: item.w, height: item.h }, attrs));
      case 'circle': return el('circle', Object.assign({ cx: item.d / 2, cy: item.d / 2, r: item.d / 2 }, attrs));
      case 'ellipse': return el('ellipse', Object.assign({ cx: item.rx, cy: item.ry, rx: item.rx, ry: item.ry }, attrs));
      case 'lshape': return el('path', Object.assign({ d: App.shapes.lshapePath(item) }, attrs));
    }
  }

  function itemNode(item) {
    const b = S.bbox(item);
    const g = el('g', { 'data-id': item.id });

    // L 形旋转组（绕局部包围盒中心旋转，边命中区随之一同旋转）
    let rg = g;
    if (item.type === 'lshape' && item.rot) {
      rg = el('g', { transform: `rotate(${item.rot} ${b.w / 2} ${b.h / 2})` });
      g.appendChild(rg);
    }

    const shape = shapeNode(item);
    shape.addEventListener('pointerdown', e => App.drag.onBodyPointerDown(e, item));
    rg.appendChild(shape);

    const text = el('text', {
      x: b.w / 2, y: b.h / 2, 'font-size': 3.2, fill: '#475569',
      'text-anchor': 'middle', 'dominant-baseline': 'central', 'pointer-events': 'none',
    });
    text.textContent = item.name;
    rg.appendChild(text);

    // 边命中区（透明粗线，屏幕恒定 9px，任意缩放下都容易点中）
    for (const edge of App.shapes.edges(item)) {
      if (edge.id === 'outline') {
        // 圆形/椭圆：加宽的透明描边轮廓，点击弹出直径/轴编辑
        const s = item.type === 'circle'
          ? el('circle', { cx: item.d / 2, cy: item.d / 2, r: item.d / 2 })
          : el('ellipse', { cx: item.rx, cy: item.ry, rx: item.rx, ry: item.ry });
        s.setAttribute('fill', 'none');
        s.setAttribute('stroke', 'transparent');
        s.setAttribute('stroke-width', 9);
        s.setAttribute('vector-effect', 'non-scaling-stroke');
        s.setAttribute('pointer-events', 'stroke');
        s.setAttribute('class', 'edge-outline');
        s.addEventListener('pointerdown', e => App.drag.onOutlinePointerDown(e, item));
        rg.appendChild(s);
      } else {
        const line = el('line', {
          x1: edge.a[0], y1: edge.a[1], x2: edge.b[0], y2: edge.b[1],
          stroke: 'transparent', 'stroke-width': 9,
          'vector-effect': 'non-scaling-stroke', 'pointer-events': 'stroke',
          cursor: edge.cursor,
        });
        line.dataset.edge = edge.id;
        line.addEventListener('pointerdown', e => App.drag.onEdgePointerDown(e, item, edge.id));
        rg.appendChild(line);
      }
    }

    // 选中框（不旋转，套在包围盒上）
    if (S.state.selectedId === item.id) {
      el('rect', {
        x: 0, y: 0, width: b.w, height: b.h,
        fill: 'none', stroke: '#2563eb', 'stroke-width': 1.5,
        'stroke-dasharray': '5 4', 'vector-effect': 'non-scaling-stroke', 'pointer-events': 'none',
      }, g);
    }

    g.setAttribute('transform', `translate(${b.x} ${b.y})`);
    return g;
  }

  function renderItems() {
    while (itemsG.firstChild) itemsG.removeChild(itemsG.firstChild);
    for (const item of S.state.items) itemsG.appendChild(itemNode(item));
  }

  // 拖动过程中局部刷新单个物品（避免整棵树重建）
  function updateItem(item) {
    const old = itemsG.querySelector(`g[data-id="${item.id}"]`);
    const node = itemNode(item);
    if (old) old.replaceWith(node);
    else itemsG.appendChild(node);
  }

  /* ---------- 吸附参考线 ---------- */
  function renderGuides(gx, gy) {
    while (guidesG.firstChild) guidesG.removeChild(guidesG.firstChild);
    const b = S.state.base;
    if (gx) el('line', { x1: gx.v, y1: 0, x2: gx.v, y2: b.h, class: 'guide guide-' + gx.tag }, guidesG);
    if (gy) el('line', { x1: 0, y1: gy.v, x2: b.w, y2: gy.v, class: 'guide guide-' + gy.tag }, guidesG);
  }

  /* ---------- 坐标变换 ---------- */
  function svgToWorld(clientX, clientY) {
    const p = new DOMPoint(clientX, clientY).matrixTransform(svg.getScreenCTM().inverse());
    return { x: p.x, y: p.y };
  }
  function worldToClient(wx, wy) {
    const p = new DOMPoint(wx, wy).matrixTransform(svg.getScreenCTM());
    return { x: p.x, y: p.y };
  }

  function updateTransform() {
    const v = S.state.view;
    viewport.setAttribute('transform', `translate(${v.px} ${v.py}) scale(${v.z})`);
  }

  function zoomAt(clientX, clientY, factor) {
    if (App.edgeEdit) App.edgeEdit.close();
    const v = S.state.view;
    const before = svgToWorld(clientX, clientY);
    v.z = S.clamp(v.z * factor, 0.05, 10);
    updateTransform();
    const after = svgToWorld(clientX, clientY);
    v.px += before.x - after.x;
    v.py += before.y - after.y;
    updateTransform();
    if (App.ui) App.ui.updateStatus();
  }

  function panBy(dxClient, dyClient) {
    if (App.edgeEdit) App.edgeEdit.close();
    const v = S.state.view;
    const p0 = svgToWorld(0, 0), p1 = svgToWorld(dxClient, dyClient);
    v.px += p0.x - p1.x;
    v.py += p0.y - p1.y;
    updateTransform();
    if (App.ui) App.ui.updateStatus();
  }

  function fitToWindow() {
    const v = S.state.view;
    updateFitScale();
    const b = S.state.base;
    v.z = Math.max(0.05, v.fitScale);
    // 平移量在世界坐标（viewBox 单位）下生效：translate(px,py) scale(z)
    v.px = (b.w * (1 - v.z)) / 2;
    v.py = (b.h * (1 - v.z)) / 2;
    updateTransform();
    if (App.ui) App.ui.updateStatus();
  }

  function zoomPercent() {
    const v = S.state.view;
    if (!v.fitScale) return 100;
    return Math.round(v.z / v.fitScale * 100);
  }

  // 编辑器视口中心对应的世界坐标（新物品插入点）
  function viewportCenterWorld() {
    const r = editor.getBoundingClientRect();
    return svgToWorld(r.left + r.width / 2, r.top + r.height / 2);
  }

  return {
    init, renderAll, updateItem, renderGuides,
    svgToWorld, worldToClient, zoomAt, panBy, fitToWindow, zoomPercent, viewportCenterWorld,
    updateFitScale,
  };
})();
