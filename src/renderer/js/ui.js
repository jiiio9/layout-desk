/* 摆放助手 — 界面：工具栏/侧边栏/弹窗/toast */
window.App = window.App || {};

App.ui = (function () {
  'use strict';

  const S = App.state;

  // 由侧边栏输入框触发的更新不回刷侧边栏（避免输入框被重建而失焦）
  let suppressRefresh = false;

  function byId(id) { return document.getElementById(id); }

  function init() {
    // 工具栏
    byId('btnNew').addEventListener('click', () => App.persistence.newLayout());
    byId('btnOpen').addEventListener('click', () => App.persistence.open());
    byId('btnSave').addEventListener('click', () => App.persistence.save());
    document.querySelectorAll('[data-add]').forEach(btn => {
      btn.addEventListener('click', () => openAddModal(btn.dataset.add));
    });
    byId('btnDuplicate').addEventListener('click', duplicateSelected);
    byId('btnDelete').addEventListener('click', deleteSelected);
    byId('btnFit').addEventListener('click', () => App.render.fitToWindow());

    // 吸附开关
    wireFlag('snapBaseEdge', 'baseEdge');
    wireFlag('snapBaseHalf', 'baseHalf');
    wireFlag('snapBaseThird', 'baseThird');
    wireFlag('snapItemEdge', 'itemEdge');
    wireFlag('snapItemCenter', 'itemCenter');
    byId('showFractions').addEventListener('change', e => {
      S.state.showFractionLines = e.target.checked;
      S.notify();
    });

    S.onChange(refresh);
    refresh();
    updateTitle();
  }

  function wireFlag(elId, key) {
    const el = byId(elId);
    el.checked = !!S.state.snapFlags[key];
    el.addEventListener('change', () => { S.state.snapFlags[key] = el.checked; });
  }

  function withSuppress(fn) {
    suppressRefresh = true;
    try { return fn(); } finally { suppressRefresh = false; }
  }

  function refresh() {
    if (suppressRefresh) return;
    renderItemProps();
    renderBaseProps();
    byId('btnDuplicate').disabled = !S.selectedItem();
    byId('btnDelete').disabled = !S.selectedItem();
  }

  /* ---------- 侧边栏 ---------- */
  function fieldRow(label, input) {
    const row = document.createElement('div');
    row.className = 'field';
    const lab = document.createElement('label');
    lab.textContent = label;
    row.appendChild(lab);
    row.appendChild(input);
    return row;
  }

  function numInput(value, step) {
    const inp = document.createElement('input');
    inp.type = 'number';
    inp.step = String(step == null ? 0.5 : step);
    inp.min = '0.1';
    inp.value = String(S.round1(value));
    return inp;
  }

  // 数值输入：输入即提交（内部抑制回刷），被拒绝时回滚显示并提示
  function wireNum(root, label, get, apply) {
    const inp = numInput(get());
    inp.addEventListener('input', () => {
      const v = parseFloat(inp.value);
      if (!isFinite(v) || v <= 0) return;
      const ok = withSuppress(apply(v));
      if (!ok) {
        refresh();
        toast('数值无效或超出底板范围', 'error');
      }
    });
    inp.addEventListener('blur', () => {
      inp.value = String(S.round1(get()));
    });
    root.appendChild(fieldRow(label, inp));
  }

  function mkBtn(parent, label, enabled, onClick, kind) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.disabled = !enabled;
    if (kind) b.classList.add(kind);
    b.addEventListener('click', e => { onClick(e); b.blur(); });
    parent.appendChild(b);
    return b;
  }

  function renderItemProps() {
    const root = byId('itemProps');
    while (root.firstChild) root.removeChild(root.firstChild);
    const item = S.selectedItem();
    if (!item) {
      const p = document.createElement('p');
      p.className = 'muted';
      p.textContent = '点击画布中的物品进行编辑';
      root.appendChild(p);
      return;
    }

    // 名称
    const nameInp = document.createElement('input');
    nameInp.type = 'text';
    nameInp.maxLength = 50;
    nameInp.value = item.name;
    nameInp.addEventListener('input', () => {
      if (nameInp.value.trim()) withSuppress(() => S.updateItem(item.id, { name: nameInp.value }));
    });
    root.appendChild(fieldRow('名称', nameInp));

    // 颜色
    const colors = document.createElement('div');
    colors.className = 'swatches';
    S.PALETTE.forEach(c => {
      const sw = document.createElement('button');
      sw.type = 'button';
      sw.className = 'swatch' + (item.color === c ? ' sel' : '');
      sw.style.background = c;
      sw.title = c;
      sw.addEventListener('mousedown', e => {
        e.preventDefault(); // 保持输入框焦点
        withSuppress(() => S.updateItem(item.id, { color: c }));
      });
      colors.appendChild(sw);
    });
    root.appendChild(fieldRow('颜色', colors));

    // 位置
    wireNum(root, '位置 X', () => S.selectedItem().x, v => S.updateItem(item.id, { x: v }));
    wireNum(root, '位置 Y', () => S.selectedItem().y, v => S.updateItem(item.id, { y: v }));

    // 尺寸（按类型）
    switch (item.type) {
      case 'rect':
        wireNum(root, '宽', () => S.selectedItem().w, v => S.updateItem(item.id, { w: v }));
        wireNum(root, '高', () => S.selectedItem().h, v => S.updateItem(item.id, { h: v }));
        break;
      case 'circle':
        wireNum(root, '直径', () => S.selectedItem().d, v => S.updateItem(item.id, { x: item.x + (item.d - v) / 2, y: item.y + (item.d - v) / 2, d: v }));
        break;
      case 'ellipse':
        wireNum(root, '长轴', () => S.selectedItem().rx * 2, v => S.updateItem(item.id, { x: item.x + (item.rx - v / 2), rx: v / 2 }));
        wireNum(root, '短轴', () => S.selectedItem().ry * 2, v => S.updateItem(item.id, { y: item.y + (item.ry - v / 2), ry: v / 2 }));
        break;
      case 'lshape':
        wireNum(root, '宽', () => S.selectedItem().w, v => S.updateItem(item.id, { w: v }));
        wireNum(root, '高', () => S.selectedItem().h, v => S.updateItem(item.id, { h: v }));
        wireNum(root, '厚度', () => S.selectedItem().t, v => S.updateItem(item.id, { t: v }));
        root.appendChild(fieldRow('朝向', rotSelect(item)));
        break;
    }

    // 层级（底板永远在最底层，不在可操作范围内）
    const layers = document.createElement('div');
    layers.className = 'layer-btns';
    const idx = S.state.items.indexOf(item);
    const last = S.state.items.length - 1;
    mkBtn(layers, '上移', idx < last, () => S.reorder(item.id, 'up'));
    mkBtn(layers, '下移', idx > 0, () => S.reorder(item.id, 'down'));
    mkBtn(layers, '置顶', idx < last, () => S.reorder(item.id, 'top'));
    mkBtn(layers, '置底', idx > 0, () => S.reorder(item.id, 'bottom'));
    root.appendChild(fieldRow('层级', layers));

    // 复制 / 删除
    const ops = document.createElement('div');
    ops.className = 'layer-btns';
    mkBtn(ops, '复制', true, duplicateSelected, 'primary');
    mkBtn(ops, '删除', true, deleteSelected, 'danger');
    root.appendChild(ops);
  }

  function rotSelect(item) {
    const sel = document.createElement('select');
    [[0, '缺口在右上'], [90, '缺口在右下'], [180, '缺口在左下'], [270, '缺口在左上']].forEach(([rv, lab]) => {
      const opt = document.createElement('option');
      opt.value = String(rv);
      opt.textContent = lab;
      sel.appendChild(opt);
    });
    sel.value = String(item.rot || 0);
    sel.addEventListener('change', () => withSuppress(() => S.updateItem(item.id, { rot: parseInt(sel.value, 10) })));
    return sel;
  }

  function renderBaseProps() {
    const root = byId('baseProps');
    while (root.firstChild) root.removeChild(root.firstChild);
    const b = S.state.base;

    const typeRow = document.createElement('div');
    typeRow.className = 'radio-row';
    [['desktop', '桌面'], ['floor', '地面']].forEach(([v, lab]) => {
      const labEl = document.createElement('label');
      labEl.className = 'radio';
      const r = document.createElement('input');
      r.type = 'radio';
      r.name = 'baseType';
      r.value = v;
      r.checked = b.type === v;
      r.addEventListener('change', () => { if (r.checked) withSuppress(() => S.setBase({ type: v })); });
      labEl.appendChild(r);
      labEl.appendChild(document.createTextNode(lab));
      typeRow.appendChild(labEl);
    });
    root.appendChild(typeRow);

    wireNum(root, '底板宽', () => S.state.base.w, v => S.setBase({ w: v }));
    wireNum(root, '底板高', () => S.state.base.h, v => S.setBase({ h: v }));
  }

  /* ---------- 添加物品弹窗 ---------- */
  function openAddModal(type) {
    const label = S.TYPE_LABEL[type];
    const defName = S.TYPE_LABEL[type] + ((S.state.nameCounters[type] || 0) + 1);

    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    const panel = document.createElement('div');
    panel.className = 'modal';
    modal.appendChild(panel);

    const h2 = document.createElement('h2');
    h2.textContent = '添加' + label;
    panel.appendChild(h2);

    const fieldWrap = document.createElement('div');
    fieldWrap.className = 'm-fields';

    const nameInp = document.createElement('input');
    nameInp.type = 'text';
    nameInp.maxLength = 50;
    nameInp.value = defName;
    fieldWrap.appendChild(fieldRow('名称', nameInp));

    // 颜色（默认按添加顺序轮换）
    let color = S.PALETTE[S.state.items.length % S.PALETTE.length];
    const swRow = document.createElement('div');
    swRow.className = 'swatches';
    S.PALETTE.forEach(c => {
      const sw = document.createElement('button');
      sw.type = 'button';
      sw.className = 'swatch' + (c === color ? ' sel' : '');
      sw.style.background = c;
      sw.addEventListener('mousedown', e => {
        e.preventDefault();
        color = c;
        swRow.querySelectorAll('.swatch').forEach(s => s.classList.remove('sel'));
        sw.classList.add('sel');
      });
      swRow.appendChild(sw);
    });
    fieldWrap.appendChild(fieldRow('颜色', swRow));

    const dimInputs = [];
    function addDim(key, labelText, def) {
      const inp = numInput(def);
      dimInputs.push({ key, inp });
      fieldWrap.appendChild(fieldRow(labelText, inp));
    }
    switch (type) {
      case 'rect': addDim('w', '宽', 30); addDim('h', '高', 20); break;
      case 'circle': addDim('d', '直径', 15); break;
      case 'ellipse': addDim('rx', '长轴', 30); addDim('ry', '短轴', 20); break;
      case 'lshape': addDim('w', '宽', 40); addDim('h', '高', 30); addDim('t', '厚度', 10); break;
    }
    if (type === 'lshape') {
      const rotSel = document.createElement('select');
      [['0', '缺口在右上'], ['90', '缺口在右下'], ['180', '缺口在左下'], ['270', '缺口在左上']].forEach(([rv, lab]) => {
        const opt = document.createElement('option');
        opt.value = rv;
        opt.textContent = lab;
        rotSel.appendChild(opt);
      });
      dimInputs.push({ key: 'rot', inp: rotSel });
      fieldWrap.appendChild(fieldRow('朝向', rotSel));
    }
    panel.appendChild(fieldWrap);

    const actions = document.createElement('div');
    actions.className = 'm-actions';
    mkBtn(actions, '取消', true, () => modal.remove());
    mkBtn(actions, '添加', true, doAdd, 'primary');
    panel.appendChild(actions);

    document.body.appendChild(modal);

    function doAdd() {
      const dims = {};
      for (const d of dimInputs) {
        if (d.key === 'rot') { dims.rot = parseInt(d.inp.value, 10); continue; }
        const v = parseFloat(d.inp.value);
        if (!isFinite(v) || v <= 0) { toast('请输入有效的尺寸（正数）', 'error'); return; }
        dims[d.key] = v;
      }
      if (type === 'ellipse') { dims.rx = dims.rx / 2; dims.ry = dims.ry / 2; }
      const w = type === 'circle' ? dims.d : (type === 'ellipse' ? dims.rx * 2 : dims.w);
      const h = type === 'circle' ? dims.d : (type === 'ellipse' ? dims.ry * 2 : dims.h);
      if (w > S.state.base.w || h > S.state.base.h) {
        toast('物品尺寸超出底板范围（底板 ' + S.state.base.w + ' × ' + S.state.base.h + ' cm）', 'error');
        return;
      }
      S.nextName(type); // 消费默认名称计数
      const name = nameInp.value.trim() || defName;
      const at = App.render.viewportCenterWorld();
      S.addItem(type, dims, name, color, at);
      modal.remove();
      toast('已添加' + label + '「' + name + '」');
    }

    nameInp.focus();
    nameInp.select();
    panel.addEventListener('keydown', e => {
      if (e.key === 'Enter' && e.target.tagName !== 'SELECT') { e.preventDefault(); doAdd(); }
      else if (e.key === 'Escape') modal.remove();
    });
    modal.addEventListener('mousedown', e => { if (e.target === modal) modal.remove(); });
  }

  /* ---------- 确认弹窗 ---------- */
  function confirm(text) {
    return new Promise(resolve => {
      const modal = document.createElement('div');
      modal.className = 'modal-overlay';
      const panel = document.createElement('div');
      panel.className = 'modal confirm-modal';
      const p = document.createElement('p');
      p.textContent = text;
      panel.appendChild(p);
      const actions = document.createElement('div');
      actions.className = 'm-actions';
      mkBtn(actions, '取消', true, () => { modal.remove(); resolve(false); });
      mkBtn(actions, '确定', true, () => { modal.remove(); resolve(true); }, 'primary');
      panel.appendChild(actions);
      modal.appendChild(panel);
      document.body.appendChild(modal);

      const onKey = e => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          e.preventDefault();
          modal.remove();
          resolve(false);
          window.removeEventListener('keydown', onKey, true);
        }
      };
      window.addEventListener('keydown', onKey, true);
      modal.addEventListener('mousedown', e => {
        if (e.target === modal) { modal.remove(); resolve(false); window.removeEventListener('keydown', onKey, true); }
      });
    });
  }

  /* ---------- toast ---------- */
  function toast(msg, kind) {
    const box = byId('toasts');
    const t = document.createElement('div');
    t.className = 'toast' + (kind === 'error' ? ' error' : '');
    t.textContent = msg;
    box.appendChild(t);
    while (box.children.length > 3) box.removeChild(box.firstChild);
    setTimeout(() => t.remove(), 2600);
  }

  /* ---------- 状态栏 / 标题 ---------- */
  function updateStatus() {
    const b = S.state.base;
    const z = App.render.zoomPercent();
    byId('zoomLabel').textContent = z + '%';
    byId('statusLeft').textContent =
      `缩放 ${z}% · 画布 ${b.w} × ${b.h} cm · ${b.type === 'desktop' ? '桌面' : '地面'}`;
  }

  function updateTitle() {
    document.title = S.state.fileName ? `摆放助手 — ${S.state.fileName}` : '摆放助手';
  }

  function closeModals() {
    document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
  }

  /* ---------- 选中物品操作 ---------- */
  function duplicateSelected() {
    const it = S.selectedItem();
    if (!it) { toast('请先选中一个物品'); return; }
    S.duplicateItem(it.id);
  }
  function deleteSelected() {
    const it = S.selectedItem();
    if (!it) { toast('请先选中一个物品'); return; }
    S.removeItem(it.id);
  }

  return {
    init, refresh, toast, confirm, updateStatus, updateTitle, closeModals,
    duplicateSelected, deleteSelected,
  };
})();
