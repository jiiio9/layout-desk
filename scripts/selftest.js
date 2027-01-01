/* 摆放助手 — 核心逻辑自测（纯 Node 运行：node scripts/selftest.js）
 * 覆盖：几何/边锚定语义、吸附算法、序列化往返、拖动流程（模拟指针事件）
 * 渲染层 mock：1 世界 cm = 5 屏幕像素（worldToClient 换算 → 吸附阈值 1.2cm）
 */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

global.window = globalThis;

const load = f => eval(fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'js', f), 'utf8'));

load('state.js');
load('shapes.js');

const S = App.state;
S.state.view.z = 5;

/* ---------- mock 渲染/编辑层 ---------- */
const listeners = { pointermove: [], pointerup: [], pointercancel: [] };
window.addEventListener = (t, fn) => { if (listeners[t]) listeners[t].push(fn); };
window.removeEventListener = (t, fn) => { listeners[t] = listeners[t].filter(f => f !== fn); };

const mock = {
  guides: [null, null],
  edgeOpened: null,
  outlineOpened: null,
  updated: [],
};
App.render = {
  svgToWorld: (cx, cy) => ({ x: cx / 5, y: cy / 5 }),
  worldToClient: (x, y) => ({ x: x * 5, y: y * 5 }),
  updateItem: it => mock.updated.push(it.id),
  renderGuides: (gx, gy) => { mock.guides = [gx, gy]; },
};
App.edgeEdit = {
  openEdge: (item, edgeId) => { mock.edgeOpened = { id: item.id, edge: edgeId }; },
  openOutline: item => { mock.outlineOpened = item.id; },
  updateLive: () => {},
  closeLive: () => {},
};

load('drag.js');

let pass = 0, fail = 0;
function t(name, fn) {
  try { fn(); pass++; console.log('  ✓ ' + name); }
  catch (err) { fail++; console.log('  ✗ ' + name + '\n    ' + err.message); }
}
function reset() { S.reset('desktop'); }

console.log('== 几何与状态 ==');
t('默认底板 120×60 桌面', () => {
  assert.deepStrictEqual(S.state.base, { type: 'desktop', w: 120, h: 60 });
});
t('添加物品居中并夹紧在底板内', () => {
  const it = S.addItem('rect', { w: 20, h: 10 }, '测试', '#3b82f6', { x: 110, y: 55 });
  assert.strictEqual(it.x, 100);
  assert.strictEqual(it.y, 50);
  const it2 = S.addItem('circle', { d: 10 }, '圆', '#10b981', { x: 2, y: 2 });
  assert.strictEqual(it2.x, 0);
  assert.strictEqual(it2.y, 0);
});
t('updateItem 拒绝超出底板的位置/尺寸且回滚', () => {
  const it = S.addItem('rect', { w: 10, h: 10 }, 'a', '#3b82f6', { x: 50, y: 25 }); // 居中后位于 (45,20)
  assert.strictEqual(S.updateItem(it.id, { x: 200 }), false);
  assert.strictEqual(it.x, 45);
  assert.strictEqual(S.updateItem(it.id, { w: 500 }), false);
  assert.strictEqual(it.w, 10);
});
t('setBase 缩小到容不下物品时被拒绝', () => {
  const it = S.addItem('rect', { w: 10, h: 10 }, 'a', '#3b82f6', { x: 115, y: 55 });
  assert.strictEqual(S.setBase({ w: 100 }), false);
  assert.strictEqual(S.state.base.w, 120);
  assert.strictEqual(S.setBase({ w: 130 }), true);
  assert.strictEqual(S.setBase({ type: 'floor' }), true);
  assert.strictEqual(S.state.base.type, 'floor');
});
t('叠层顺序：置顶/置底/上移/下移', () => {
  reset();
  const a = S.addItem('rect', { w: 5, h: 5 }, 'a', '#3b82f6', { x: 1, y: 1 });
  const b = S.addItem('rect', { w: 5, h: 5 }, 'b', '#10b981', { x: 10, y: 10 });
  const c = S.addItem('rect', { w: 5, h: 5 }, 'c', '#f59e0b', { x: 20, y: 20 });
  assert.deepStrictEqual(S.state.items.map(i => i.id), [a.id, b.id, c.id]);
  S.reorder(a.id, 'top');
  assert.deepStrictEqual(S.state.items.map(i => i.id), [b.id, c.id, a.id]);
  S.reorder(a.id, 'bottom');
  assert.deepStrictEqual(S.state.items.map(i => i.id), [a.id, b.id, c.id]);
  S.reorder(a.id, 'up');
  assert.deepStrictEqual(S.state.items.map(i => i.id), [b.id, a.id, c.id]);
  S.reorder(a.id, 'down');
  assert.deepStrictEqual(S.state.items.map(i => i.id), [a.id, b.id, c.id]);
});

console.log('== 矩形边语义（对边锚定） ==');
t('矩形的边：top/bottom 改高、left/right 改宽，对边不动', () => {
  const it = S.addItem('rect', { w: 30, h: 20 }, 'r', '#3b82f6', { x: 40, y: 20 });
  const edges = App.shapes.edges(it);
  const byId = id => edges.find(e => e.id === id);
  const bbox = () => ({ x: it.x, y: it.y, w: it.w, h: it.h });
  const before = bbox();

  byId('top').set(it, it.y - 8);            // 顶边上移 8 → 高 +8，底边不动
  assert.strictEqual(it.h, before.h + 8);
  assert.strictEqual(it.y + it.h, before.y + before.h); // 底锚定
  assert.strictEqual(it.y, before.y - 8);

  byId('bottom').set(it, it.y + it.h + 5);  // 底边下移 5 → 高 +5，顶边不动
  assert.strictEqual(it.h, before.h + 13);
  assert.strictEqual(it.y, before.y - 8);

  byId('left').set(it, it.x - 6);           // 左边左移 6 → 宽 +6，右边不动
  assert.strictEqual(it.w, before.w + 6);
  assert.strictEqual(it.x + it.w, before.x + before.w);

  byId('right').set(it, it.x + it.w + 4);   // 右边右移 4 → 宽 +4，左边不动
  assert.strictEqual(it.w, before.w + 10);
  assert.strictEqual(it.x, before.x - 6);
});
t('矩形的边：applyDim 直接设置尺寸值（对边锚定）', () => {
  const it = S.addItem('rect', { w: 30, h: 20 }, 'r', '#3b82f6', { x: 40, y: 20 }); // 居中后位于 (25,10)
  const edges = App.shapes.edges(it);
  const right = edges.find(e => e.id === 'right');
  right.applyDim(it, 25);
  assert.strictEqual(it.w, 25);
  assert.strictEqual(it.x, 25); // 左边锚定
  const top = edges.find(e => e.id === 'top');
  const bot = it.y + it.h;
  top.applyDim(it, 12);
  assert.strictEqual(it.h, 12);
  assert.strictEqual(it.y + it.h, bot); // 底边锚定
});

console.log('== L 形边语义 ==');
t('L 形 6 条边：宽/高/厚度与各自锚点', () => {
  const it = S.addItem('lshape', { w: 40, h: 30, t: 10 }, 'L', '#8b5cf6', { x: 40, y: 15 });
  const edges = App.shapes.edges(it);
  const byId = id => edges.find(e => e.id === id);

  // notchHoriz（缺口横边）：改厚度 t，底边锚定
  const bot = it.y + it.h;
  byId('notchHoriz').set(it, it.y + it.h - it.t - 4); // 上移 4 → t +4
  assert.strictEqual(it.t, 14);
  assert.strictEqual(it.y + it.h, bot);

  // notchVert（缺口竖边）：改厚度 t，右边锚定
  const right = it.x + it.w;
  byId('notchVert').set(it, it.x + it.t + 2); // 右移 2 → t +2
  assert.strictEqual(it.t, 16);
  assert.strictEqual(it.x + it.w, right);

  // rightUpper：改宽 w，左边锚定
  const left = it.x;
  byId('rightUpper').set(it, it.x + it.w - 5); // 左移 5 → w -5
  assert.strictEqual(it.w, 35);
  assert.strictEqual(it.x, left);

  // top：改高 h，底边锚定
  const bot2 = it.y + it.h;
  byId('top').set(it, it.y + 6); // 下移 6 → h -6
  assert.strictEqual(it.h, 24);
  assert.strictEqual(it.y + it.h, bot2);
});
t('L 形厚度始终夹紧在 [0.1, min(w,h)-0.1]', () => {
  const it = S.addItem('lshape', { w: 40, h: 30, t: 10 }, 'L', '#8b5cf6', { x: 40, y: 15 });
  const edges = App.shapes.edges(it);
  const nh = edges.find(e => e.id === 'notchHoriz');
  nh.set(it, it.y); // 试图让 t = h → 被夹紧
  assert.strictEqual(it.t, Math.min(it.w, it.h) - 0.1);
  nh.set(it, it.y + it.h + 99); // 试图让 t 为负 → 夹紧到 0.1
  assert.strictEqual(it.t, 0.1);
});

console.log('== 圆形/椭圆 ==');
t('圆形直径修改保持圆心不动', () => {
  const it = S.addItem('circle', { d: 10 }, 'c', '#f59e0b', { x: 50, y: 25 });
  const c = S.center(it);
  const edge = App.shapes.edges(it)[0];
  edge.applyDim && edge.applyDim(it, 20);
  const c2 = S.center(it);
  assert.ok(Math.abs(c2.x - c.x) < 1e-9 && Math.abs(c2.y - c.y) < 1e-9);
  assert.strictEqual(it.d, 20);
});
t('L 形旋转后中心不变', () => {
  const it = S.addItem('lshape', { w: 40, h: 30, t: 10, rot: 90 }, 'L', '#8b5cf6', { x: 40, y: 15 });
  const c = S.center(it);
  const p = App.shapes.localToWorld(it, [20, 15]); // 局部中心
  assert.ok(Math.abs(p.x - c.x) < 1e-9 && Math.abs(p.y - c.y) < 1e-9);
});

console.log('== 序列化 ==');
t('保存→加载 完全一致（含中文名与 L 形）', () => {
  reset();
  S.addItem('rect', { w: 30, h: 20 }, '显示器', '#3b82f6', { x: 10, y: 8 });
  S.addItem('lshape', { w: 60, h: 40, t: 12, rot: 270 }, '书架', '#8b5cf6', { x: 0, y: 0 });
  const json = S.serialize();
  reset();
  S.deserialize(json);
  assert.strictEqual(S.state.items.length, 2);
  const [r, l] = S.state.items;
  assert.strictEqual(r.name, '显示器');
  assert.strictEqual(r.w, 30);
  assert.strictEqual(l.rot, 270);
  assert.strictEqual(l.t, 12);
});
t('加载校验：错误版本报错、非法物品跳过、非法朝向归 0', () => {
  reset();
  assert.throws(() => S.deserialize(JSON.stringify({ version: 2, base: { w: 100, h: 50 }, items: [] })));
  S.deserialize(JSON.stringify({
    version: 1,
    base: { w: 100, h: 50 },
    items: [
      { id: 'x1', type: 'rect', name: 'ok', color: '#3b82f6', x: 0, y: 0, w: 10, h: 10 },
      { id: 'x2', type: 'triangle', x: 0, y: 0 },   // 非法类型 → 跳过
      { id: 'x3', type: 'lshape', name: 'L', color: '#3b82f6', x: 0, y: 0, w: 30, h: 20, t: 5, rot: 45 }, // 非法朝向 → 0
      { id: 'x4', type: 'rect', name: 'bad', color: 'red', x: -50, y: 9999, w: 10, h: 10 }, // 坐标夹紧进底板
    ],
  }));
  assert.strictEqual(S.state.items.length, 3);
  assert.strictEqual(S.state.items[1].rot, 0);
  assert.strictEqual(S.state.items[2].x, 0);
  assert.strictEqual(S.state.items[2].y, 40);
});

console.log('== 拖动与吸附（1 世界 cm = 5 px，阈值 1.2cm） ==');
function dragFlow(kind, item, edgeId, fromClient, toClient, altKey) {
  const ev = (cx, cy) => ({ clientX: cx, clientY: cy, altKey: !!altKey, stopPropagation() {} });
  if (kind === 'body') App.drag.onBodyPointerDown(ev(fromClient[0], fromClient[1]), item);
  else App.drag.onEdgePointerDown(ev(fromClient[0], fromClient[1]), item, edgeId);
  for (const fn of listeners.pointermove.slice()) fn(ev(toClient[0], toClient[1]));
  // onUp 会清空参考线，因此先捕获移动阶段的 guides 再结束拖动
  const guidesAtMove = [mock.guides[0], mock.guides[1]];
  for (const fn of listeners.pointerup.slice()) fn(ev(toClient[0], toClient[1]));
  return guidesAtMove;
}
t('移动到 1/2 等分线：中心自动吸附', () => {
  reset();
  const it = S.addItem('rect', { w: 10, h: 10 }, 'A', '#3b82f6', { x: 0, y: 0 });
  const g = dragFlow('body', it, null, [0, 0], [270, 0]); // 目标 x=54，中心 59 距 1/2 线 1cm → 吸附
  assert.strictEqual(it.x, 55);
  assert.strictEqual(g[0].tag, 'half');
  assert.strictEqual(g[0].v, 60);
});
t('物品中心吸附优先于 1/2 线（同距时）', () => {
  reset();
  const a = S.addItem('rect', { w: 10, h: 10 }, 'A', '#3b82f6', { x: 0, y: 0 });
  S.addItem('rect', { w: 20, h: 20 }, 'B', '#10b981', { x: 60, y: 10 }); // B 位于 (50,0)，中心 x=60
  const g = dragFlow('body', a, null, [0, 0], [271, 0]); // x=54.2 → 中心 59.2，距 60 为 0.8
  assert.strictEqual(a.x, 55);
  assert.strictEqual(g[0].tag, 'item-center');
});
t('按住 Alt 拖动不吸附', () => {
  reset();
  const it = S.addItem('rect', { w: 10, h: 10 }, 'A', '#3b82f6', { x: 0, y: 0 });
  const g = dragFlow('body', it, null, [0, 0], [270, 0], true);
  assert.strictEqual(it.x, 54);
  assert.strictEqual(g[0], null);
});
t('拖动夹紧：物品不能移出底板', () => {
  const it = S.addItem('rect', { w: 10, h: 10 }, 'A', '#3b82f6', { x: 0, y: 0 });
  dragFlow('body', it, null, [0, 0], [-9999, 9999]);
  assert.strictEqual(it.x, 0);
  assert.strictEqual(it.y, 50); // 60-10
});
t('边拖拽缩放：右边缘吸附到底板边缘', () => {
  reset();
  const it = S.addItem('rect', { w: 20, h: 10 }, 'A', '#3b82f6', { x: 20, y: 5 }); // 位于 (10,0)
  const g = dragFlow('edge', it, 'right', [150, 0], [595, 0]); // 右边缘 30 → 119，距 120 为 1 → 吸附
  assert.strictEqual(it.w, 110);
  assert.strictEqual(it.x + it.w, 120);
  assert.strictEqual(g[0].tag, 'base-edge');
});
t('边拖拽缩放不超出底板（夹紧）', () => {
  reset();
  const it = S.addItem('rect', { w: 20, h: 10 }, 'A', '#3b82f6', { x: 20, y: 5 }); // 位于 (10,0)
  dragFlow('edge', it, 'right', [150, 0], [9999, 0]);
  assert.strictEqual(it.x + it.w, 120);
});
t('点击边（未拖动）弹出该边的编辑', () => {
  const it = S.addItem('rect', { w: 20, h: 10 }, 'A', '#3b82f6', { x: 10, y: 0 });
  dragFlow('edge', it, 'bottom', [150, 50], [150, 50]);
  assert.deepStrictEqual(mock.edgeOpened, { id: it.id, edge: 'bottom' });
});
t('点击圆形轮廓弹出直径编辑', () => {
  const it = S.addItem('circle', { d: 10 }, 'C', '#f59e0b', { x: 20, y: 20 });
  App.drag.onOutlinePointerDown({ clientX: 110, clientY: 110, altKey: false, stopPropagation() {} }, it);
  for (const fn of listeners.pointerup.slice()) fn({ clientX: 110, clientY: 110, altKey: false });
  assert.strictEqual(mock.outlineOpened, it.id);
});

console.log('');
console.log(fail === 0 ? `全部通过：${pass} 项 ✓` : `失败 ${fail} 项，通过 ${pass} 项 ✗`);
process.exit(fail === 0 ? 0 : 1);
