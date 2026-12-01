// ---------- pages: a tree of boards, each with its own canvas, view, undo and history ----------
// Storage: 'pages' = { list: [{id, name, parent, open}], cur }; a page's board lives at 'doc' (the first
// page, kept from before pages existed) or 'page:<id>'. Time-travel snapshots are kept per page.
Object.assign(IC, {
  pages: '<path d="M9 3h7l4 4v10a2 2 0 01-2 2H9a2 2 0 01-2-2V5a2 2 0 012-2z"/><path d="M16 3v4h4"/><path d="M4 8v11a2 2 0 002 2h9"/>',
  doc: '<path d="M7 3h7l5 5v11a2 2 0 01-2 2H7a2 2 0 01-2-2V5a2 2 0 012-2z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>',
  dots: '<g fill="currentColor" stroke="none"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></g>',
  chev: '<path d="M9 6l6 6-6 6"/>', link: '<path d="M10 14a4 4 0 006 0l3-3a4 4 0 00-6-6l-1 1"/><path d="M14 10a4 4 0 00-6 0l-3 3a4 4 0 006 6l1-1"/>'
});
const Pages = {
  list: [], cur: 'main', show: LS.get('pagesOpen', false), busy: false,
  key(id = this.cur) { return id === 'main' ? 'doc' : 'page:' + id; },
  ttKey(k, id = this.cur) { return id === 'main' ? 'tt:' + k : `tt:${id}:${k}`; },
  get(id) { return this.list.find(p => p.id === id); },
  kids(id) { return this.list.filter(p => (p.parent || null) === (id || null)); },
  desc(id) { const out = []; const walk = i => this.kids(i).forEach(k => { out.push(k); walk(k.id); }); walk(id); return out; },
  path(id = this.cur) { const out = []; let p = this.get(id); while (p) { out.unshift(p); p = this.get(p.parent); } return out; },
  name(id) { return this.get(id)?.name || 'Deleted page'; },
  saveIndex() { return Save.put('pages', { list: this.list, cur: this.cur }); },
  // called at boot before the board loads
  async init() {
    const ix = await Save.getK('pages');
    this._ready ||= () => {};
    if (ix?.list?.length) { this.list = ix.list; this.cur = this.get(ix.cur) ? ix.cur : this.list[0].id; }
    else { const doc = await Save.getK('doc'); this.list = [{ id: 'main', name: doc?.name || 'Untitled board', parent: null, open: true }]; this.cur = 'main'; }
    const h = /[#&]p=([\w-]+)/.exec(location.hash)?.[1]; if (h && this.get(h)) this.cur = h;
    history.replaceState(null, '', '#p=' + this.cur);
    this._ready();
    addEventListener('popstate', () => { const id = /[#&]p=([\w-]+)/.exec(location.hash)?.[1]; if (id && this.get(id) && id !== this.cur) this.go(id, { pop: true }); });
  },
  // after the board has loaded
  ui() {
    $('#bmenu').insertAdjacentHTML('afterend', `<button class="ib" id="bpages" title="Pages">${icon('pages')}</button><span id="crumbs"></span>`);
    $('#bpages').onclick = e => { e.stopPropagation(); this.toggle(); };
    const bn = $('#bname'); bn.onchange = () => this.rename(this.cur, bn.value);
    const p = this.get(this.cur); if (p) { D.name = p.name; bn.value = p.name; }
    this.render();
  },
  toggle(on = !this.show) { this.show = on; LS.set('pagesOpen', on); this.render(); },
  title() { document.title = (this.get(this.cur)?.name || 'Untitled') + ' · Muse Board'; },
  render() {
    this.title();
    const cr = $('#crumbs'); if (cr) cr.innerHTML = this.path().slice(0, -1).map(p => `<button class="crumb" data-id="${p.id}">${esc(p.name)}</button><span class="csep">›</span>`).join('');
    cr?.querySelectorAll('.crumb').forEach(b => b.onclick = () => this.go(b.dataset.id));
    $('#bpages')?.classList.toggle('on', this.show);
    const el = $('#pages'); el.hidden = !this.show; if (!this.show) return;
    const rows = [], walk = (pid, depth) => this.kids(pid).forEach(p => {
      const kids = this.kids(p.id).length, open = p.open !== false;
      rows.push(`<div class="pr${p.id === this.cur ? ' on' : ''}" draggable="true" data-id="${p.id}" style="padding-left:${4 + depth * 14}px">
        <button class="pc${kids ? '' : ' none'}${open ? ' open' : ''}" data-a="fold">${kids ? icon('chev') : ''}</button>
        <span class="pn">${esc(p.name)}</span>
        <button class="ib pa" data-a="child" title="Add a page inside">${icon('plus')}</button><button class="ib pa" data-a="more" title="More">${icon('dots')}</button></div>`);
      if (kids && open) walk(p.id, depth + 1);
    });
    walk(null, 0);
    el.innerHTML = `<div id="ptree">${rows.join('')}</div><button class="pnew" id="pnew">${icon('plus')}<span>New page</span></button>`;
    $('#pnew').onclick = () => this.add({ parent: null });
    el.querySelectorAll('.pr').forEach(r => {
      const id = r.dataset.id;
      r.onclick = e => {
        const a = e.target.closest('[data-a]')?.dataset.a;
        if (a === 'fold') { const p = this.get(id); p.open = p.open === false; this.saveIndex(); this.render(); }
        else if (a === 'child') this.add({ parent: id });
        else if (a === 'more') this.more(id, e.target.closest('[data-a]'));
        else if (!r.querySelector('input')) this.go(id);
      };
      r.querySelector('.pn').ondblclick = e => { e.stopPropagation(); this.editName(id); };
      r.ondragstart = e => { e.dataTransfer.setData('application/x-muse-page', id); e.dataTransfer.effectAllowed = 'copyMove'; this.drag = id; };
      r.ondragend = () => { this.drag = null; el.querySelectorAll('.pr').forEach(x => x.classList.remove('dzb', 'dza', 'dzi')); };
      r.ondragover = e => {
        if (!this.drag || this.drag === id || this.desc(this.drag).some(p => p.id === id)) return;
        e.preventDefault(); e.stopPropagation(); const z = this.zone(r, e);
        el.querySelectorAll('.pr').forEach(x => x.classList.remove('dzb', 'dza', 'dzi')); r.classList.add({ before: 'dzb', after: 'dza', inside: 'dzi' }[z]);
      };
      r.ondrop = e => { if (!this.drag || this.drag === id) return; e.preventDefault(); e.stopPropagation(); this.move(this.drag, id, this.zone(r, e)); this.drag = null; };
    });
  },
  zone(r, e) { const b = r.getBoundingClientRect(), f = (e.clientY - b.top) / b.height; return f < .28 ? 'before' : f > .72 ? 'after' : 'inside'; },
  editName(id) {
    const r = $(`#pages .pr[data-id="${id}"] .pn`); if (!r) return;
    const inp = document.createElement('input'); inp.value = this.get(id).name; inp.className = 'pin'; r.replaceWith(inp); inp.focus(); inp.select();
    const done = ok => { if (inp._d) return; inp._d = 1; if (ok) this.rename(id, inp.value); else this.render(); };
    inp.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') done(true); if (e.key === 'Escape') done(false); };
    inp.onblur = () => done(true); inp.onclick = e => e.stopPropagation();
  },
  more(id, btn) {
    const m = $('#menu'), p = this.get(id);
    const items = [['type', 'Rename', () => { this.toggle(true); this.editName(id); }], ['plus', 'Add a page inside', () => this.add({ parent: id })],
      ['copy', 'Duplicate', () => this.duplicate(id)], ['link', 'Add link on this page', () => this.link(id)], 'div', ['trash', 'Delete', () => this.remove(id)]];
    m.innerHTML = items.map((it, i) => it === 'div' ? '<div class="mdiv"></div>' : `<button class="mi" data-i="${i}">${icon(it[0])}<span>${esc(it[1])}</span><span class="sc"></span></button>`).join('');
    m.querySelectorAll('[data-i]').forEach(b => b.onclick = () => { m.hidden = true; items[+b.dataset.i][2](); });
    const r = btn.getBoundingClientRect(); Object.assign(m.style, { left: Math.min(r.left, innerWidth - 230) + 'px', top: r.bottom + 4 + 'px' }); m.hidden = false;
    void p;
  },
  // ---- changes ----
  insertAt(p, parent, after) { // after = id of a sibling (or its subtree) to follow; default: end of the parent's children
    p.parent = parent || null;
    const sib = this.kids(parent).filter(x => x.id !== p.id), ref = after ? this.get(after) : sib.at(-1);
    let i = this.list.length;
    if (ref) { const last = [ref, ...this.desc(ref.id)].at(-1); i = this.list.indexOf(last) + 1; }
    else if (parent) { const pp = this.get(parent); i = this.list.indexOf(pp) + 1; }
    this.list.splice(i, 0, p);
  },
  addSync({ name = 'Untitled page', parent = null, after = null } = {}) {
    const p = { id: uid(), name: String(name).slice(0, 120) || 'Untitled page', parent, open: true };
    if (parent) { const pp = this.get(parent); if (pp) pp.open = true; else parent = null; }
    this.insertAt(p, parent, after); this.saveIndex(); this.render(); return p;
  },
  async add(o = {}) {
    const p = this.addSync(o);
    if (o.open !== false) { await this.go(p.id); this.toggle(true); this.editName(p.id); }
    return p;
  },
  rename(id, name) {
    const p = this.get(id); if (!p) return; p.name = String(name || '').trim().slice(0, 120) || 'Untitled page';
    if (id === this.cur) { D.name = p.name; $('#bname').value = p.name; Save.soon(); }
    this.saveIndex(); this.render(); R.dirty();
  },
  move(id, target, where) {
    const p = this.get(id), t = this.get(target); if (!p || !t || id === target || this.desc(id).some(x => x.id === target)) return;
    const block = [p, ...this.desc(id)]; this.list = this.list.filter(x => !block.includes(x));
    if (where === 'inside') { t.open = true; this.insertAt(p, t.id); }
    else if (where === 'after') this.insertAt(p, t.parent, t.id);
    else { p.parent = t.parent || null; this.list.splice(this.list.indexOf(t), 0, p); }
    const at = this.list.indexOf(p); this.list.splice(at + 1, 0, ...block.slice(1));
    this.saveIndex(); this.render();
  },
  async duplicate(id) {
    if (id === this.cur) { clearTimeout(Save.t); await Save.now(); }
    const src = this.get(id), doc = await Save.getK(this.key(id));
    const p = { id: uid(), name: src.name + ' copy', parent: src.parent, open: true }; this.insertAt(p, src.parent, src.id);
    if (doc) await Save.put(this.key(p.id), { ...doc, name: p.name });
    await this.saveIndex(); this.render(); UI.toast('Duplicated'); return p;
  },
  remove(id) {
    const p = this.get(id); if (!p) return;
    const gone = [p, ...this.desc(id)];
    if (gone.length >= this.list.length) { UI.toast("This is the only page; add another before deleting it", true); return; }
    const q = gone.length > 1 ? `Delete "${p.name}" and the ${gone.length - 1} page${gone.length > 2 ? 's' : ''} inside it?` : `Delete "${p.name}"?`;
    UI.confirm(q, 'Delete', async () => {
      if (gone.some(x => x.id === this.cur)) {
        const sibs = this.list.filter(x => !gone.includes(x)), i = this.list.indexOf(p);
        const next = this.get(p.parent) || this.list.slice(0, i).reverse().find(x => !gone.includes(x)) || sibs[0];
        await this.go(next.id);
      }
      this.list = this.list.filter(x => !gone.includes(x)); await this.saveIndex(); this.render(); R.dirty();
      for (const g of gone) { // the boards and their history
        await Save.del(this.key(g.id));
        const idx = (await Save.getK(this.ttKey('index', g.id))) || []; for (const e of idx) await Save.del(this.ttKey(e.t, g.id)); await Save.del(this.ttKey('index', g.id));
      }
    });
  },
  link(id, at) { // a card on this board that opens page id
    const c = at || center(R.view()), s = TT.withLive(() => D.add({ type: 'page', page: id, x: c.x - 130, y: c.y - 32, w: 260, h: 64 }));
    TT.withLive(() => H.commit()); D.select([s.id]); return s;
  },
  // ---- switching ----
  async go(id, { pop = false } = {}) {
    if (id === this.cur || !this.get(id) || this.busy) return;
    if (Meeting.on) { UI.toast('End the meeting before switching pages', true); return; }
    this.busy = true;
    try {
      for (let i = 0; TT.busy && i < 50; i++) await sleep(40);
      if (TT.on) TT.close(); if (Tools.editing) Tools.endEdit();
      clearTimeout(Save.t); await Save.now();
      this.cur = id; await this.saveIndex();
      const doc = await Save.getK(this.key());
      Drafts.groups.clear();
      if (doc?.shapes) loadDoc(doc);
      else { D.shapes = []; D.index(); D.sel.clear(); D.cam = { x: R.W / 2, y: R.H / 2, z: 1 }; Embeds.sync(); H.reset(); D.changed([]); UI.onSel(); }
      const p = this.get(id); D.name = p.name; $('#bname').value = p.name;
      await TT.reload();
      if (!pop) history.pushState(null, '', '#p=' + id);
      this.render(); R.dirty();
    } finally { this.busy = false; }
  },
  // ---- files: a .muse file holds every page ----
  async exportDoc() {
    if (Tools.editing) Tools.endEdit(); clearTimeout(Save.t); await Save.now();
    const docs = {};
    for (const p of this.list) { const d = await Save.getK(this.key(p.id)); if (d) docs[p.id] = d; }
    return { v: 2, kind: 'muse-board', pages: { list: this.list, cur: this.cur }, docs };
  },
  async importDoc(d) { // adds the file's pages at the top level, keeping their tree; never overwrites
    const ids = new Map();
    if (d.pages?.list?.length) {
      const list = d.pages.list.map(p => { const n = { ...p, id: uid() }; ids.set(p.id, n.id); return n; });
      list.forEach(p => { p.parent = p.parent ? ids.get(p.parent) || null : null; });
      for (const p of list) { const src = d.docs?.[[...ids].find(([, v]) => v === p.id)[0]]; if (src) await Save.put(this.key(p.id), { ...src, name: p.name }); }
      this.list.push(...list); await this.saveIndex(); await this.go(ids.get(d.pages.cur) || list[0].id);
      UI.toast(`Added ${list.length} page${list.length > 1 ? 's' : ''}`); return;
    }
    if (d.shapes) { const p = this.addSync({ name: d.name || 'Imported board' }); await Save.put(this.key(p.id), { ...d, name: p.name }); await this.go(p.id); zoomFit(); UI.toast('Added as a new page'); }
  },
  // for Claude
  context() {
    return { current: this.cur, path: this.path().map(p => p.name), pages: this.list.slice(0, 80).map(p => ({ id: p.id, name: p.name, parent: p.parent || undefined })) };
  }
};

Pages.ready = new Promise(r => { Pages._ready = r; });

// ---- the page link card ----
{
  const docPath = new Path2D('M7 3h7l5 5v11a2 2 0 01-2 2H7a2 2 0 01-2-2V5a2 2 0 012-2z M14 3v5h5 M9 13h6 M9 17h4');
  DRAW.page = (ctx, s) => {
    const ok = !!Pages.get(s.page), r = Math.min(14, s.h * .25);
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.28)'; ctx.shadowBlur = 12; ctx.shadowOffsetY = 3;
    ctx.fillStyle = DARK ? '#23252b' : '#ffffff'; rr(ctx, s.x, s.y, s.w, s.h, r); ctx.fill(); ctx.restore();
    ctx.strokeStyle = DARK ? 'rgba(255,255,255,.12)' : 'rgba(0,0,0,.12)'; ctx.lineWidth = 1; rr(ctx, s.x, s.y, s.w, s.h, r); ctx.stroke();
    const k = Math.min(s.h * .5, 34) / 24, ix = s.x + s.h * .3, iy = s.y + s.h / 2 - 12 * k;
    ctx.save(); ctx.translate(ix, iy); ctx.scale(k, k); ctx.strokeStyle = ok ? (cssVar('--acc') || '#7aa2ff') : '#888'; ctx.lineWidth = 1.8; ctx.lineJoin = ctx.lineCap = 'round'; ctx.stroke(docPath); ctx.restore();
    const fs = Math.max(12, Math.min(26, s.h * .32)), tx = ix + 24 * k + s.h * .22, maxW = s.x + s.w - tx - s.h * .45;
    ctx.font = `600 ${fs}px Inter, system-ui, sans-serif`; ctx.fillStyle = ok ? (DARK ? '#ececef' : '#1d1d20') : '#888'; ctx.textBaseline = 'middle';
    let t = ok ? Pages.name(s.page) : 'Deleted page'; if (ctx.measureText(t).width > maxW) { while (t.length > 1 && ctx.measureText(t + '…').width > maxW) t = t.slice(0, -1); t += '…'; }
    ctx.fillText(t, tx, s.y + s.h / 2);
    const n = ok ? Pages.kids(s.page).length : 0;
    ctx.font = `${fs * .8}px Inter, system-ui, sans-serif`; ctx.fillStyle = DARK ? '#8b8d96' : '#777'; ctx.textAlign = 'right';
    ctx.fillText((n ? n + '  ' : '') + '›', s.x + s.w - s.h * .3, s.y + s.h / 2); ctx.textAlign = 'left';
  };
  // double-click or Enter opens the page
  const startEdit = Tools.startEdit;
  Tools.startEdit = function (id) { const s = D.get(id); if (s?.type === 'page') { if (Pages.get(s.page)) Pages.go(s.page); else UI.toast('That page was deleted', true); return; } return startEdit.call(this, id); };
  const render = SelBar.render;
  SelBar.render = function (sel) {
    render.call(this, sel);
    if (sel.length !== 1 || sel[0].type !== 'page' || !Pages.get(sel[0].page)) return;
    const el = $('#selbar'); el.insertAdjacentHTML('afterbegin', `<button class="sb" data-pg="open" title="Open page (double-click)">${icon('doc')}<span>Open</span></button><span class="sep"></span>`);
    el.querySelector('[data-pg]').onclick = e => { e.stopPropagation(); Pages.go(sel[0].page); };
  };
  const brief = shapeBrief;
  shapeBrief = function (s) { const o = brief(s); if (s.type === 'page') { o.page = s.page; o.page_name = Pages.name(s.page); } return o; };
  const bc = boardContext;
  boardContext = function (opts) { const c = bc(opts); c.pages = Pages.context(); return c; };
}

// ---- time travel keeps its snapshots per page ----
TT.reload = async function () { this.idx = (await Save.getK(Pages.ttKey('index'))) || []; };

// ---- Claude: make and open pages ----
OPS.add('page'); OPS.add('open_page');
Act.page = function (a) {
  const parent = a.under === 'top' ? null : (a.parent && Pages.get(a.parent) ? a.parent : Pages.cur);
  const p = Pages.addSync({ name: a.name || 'Untitled page', parent });
  if (a.link !== false) { const b = this.box(a, 260, 64); TT.withLive(() => D.add({ type: 'page', page: p.id, ...b, w: 260, h: 64 })); }
  if (a.open) setTimeout(() => Pages.go(p.id), 400);
};
Act.open_page = function (a) {
  const p = Pages.get(a.id) || Pages.list.find(x => x.name.toLowerCase() === String(a.name || '').toLowerCase()); if (!p) throw new Error('no such page');
  setTimeout(() => Pages.go(p.id), 400);
};
AI_SYSTEM = AI_SYSTEM.replace('\n\nDrafts:', `
- page {name, under: "current"|"top", x, y, link: true, open: false} (a new page; by default inside the current page with a link card on this board; open:true switches to it)
- open_page {id or name} (switch to another page)

Pages: the board has a tree of pages (context.pages; context.pages.current is the one on screen). Page link cards (type "page") open their page. Only the current page's shapes are in context.

Drafts:`);
