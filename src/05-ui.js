// ===== icons =====
const IC = {
  cursor: '<path d="M5 3l14 7-6 2-2 6z"/>', hand: '<path d="M8 13V5.5a1.5 1.5 0 013 0V12m0-6.5v-1a1.5 1.5 0 013 0V12m0-5.5a1.5 1.5 0 013 0V14a7 7 0 01-7 7h-1a6 6 0 01-5-2.7L3.3 14a1.6 1.6 0 012.6-1.8L8 15"/>',
  pen: '<path d="M4 20l4-1 11-11-3-3L5 16z"/><path d="M14 6l3 3"/>', marker: '<path d="M9 15l-4 4h5l2-2"/><path d="M8 13l7-9 5 5-9 7z"/>', eraser: '<path d="M7 21h10"/><path d="M5 16l9-9 5 5-6 6H8z"/>',
  square: '<rect x="4" y="5" width="16" height="14" rx="2"/>', ellipse: '<ellipse cx="12" cy="12" rx="8.5" ry="7"/>', diamond: '<path d="M12 3l9 9-9 9-9-9z"/>', triangle: '<path d="M12 4l9 16H3z"/>', hexagon: '<path d="M7 4h10l5 8-5 8H7l-5-8z"/>', star: '<path d="M12 3l2.7 5.8 6.3.7-4.7 4.3 1.3 6.2L12 17l-5.6 3 1.3-6.2L3 9.5l6.3-.7z"/>',
  arrow: '<path d="M5 19L19 5M10 5h9v9"/>', line: '<path d="M5 19L19 5"/>', type: '<path d="M5 6V4h14v2M12 4v16M9 20h6"/>', sticky: '<path d="M5 4h14v10l-6 6H5z"/><path d="M13 20v-6h6"/>', frame: '<path d="M7 3v18M17 3v18M3 7h18M3 17h18"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/>', laser: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 010 10h-3"/>', redo: '<path d="M15 14l5-5-5-5"/><path d="M20 9H9a5 5 0 000 10h3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>', fit: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>', menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0014 0M12 18v3"/>', eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>', gesture: '<path d="M18 11V6a2 2 0 00-4 0v5M14 10V4a2 2 0 00-4 0v6M10 10.5V6a2 2 0 00-4 0v8a8 8 0 0016 0v-2a2 2 0 00-4 0"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 01-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 010-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 014 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 010 4h-.1a1.7 1.7 0 00-1.5 1z"/>',
  spark: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>', send: '<path d="M5 12h14M13 6l6 6-6 6"/>', search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  wand: '<path d="M15 4V2M15 16v-2M8 9h2M20 9h2M17.8 11.8L19 13M15 9h0M17.8 6.2L19 5M3 21l9-9M12.2 6.2L11 5"/>', live: '<path d="M4 17l4-4 3 3 5-6 4 4"/><circle cx="18" cy="6" r="2"/>',
  video: '<rect x="3" y="6" width="13" height="12" rx="2"/><path d="M16 10l5-3v10l-5-3z"/>', app: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M8 14l-2 2 2 2M12 18l2-4"/>', expand: '<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>', copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 00-1-1H5a1 1 0 00-1 1v10a1 1 0 001 1h3"/>', lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 018 0v4"/>',
  download: '<path d="M12 4v12M6 10l6 6 6-6M4 20h16"/>', upload: '<path d="M12 20V8M6 14l6-6 6 6M4 4h16"/>', sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  grid: '<circle cx="6" cy="6" r=".8"/><circle cx="12" cy="6" r=".8"/><circle cx="18" cy="6" r=".8"/><circle cx="6" cy="12" r=".8"/><circle cx="12" cy="12" r=".8"/><circle cx="18" cy="12" r=".8"/><circle cx="6" cy="18" r=".8"/><circle cx="12" cy="18" r=".8"/><circle cx="18" cy="18" r=".8"/>',
  front: '<rect x="8" y="8" width="12" height="12" rx="1"/><path d="M4 16V4h12"/>', back: '<rect x="4" y="4" width="12" height="12" rx="1"/><path d="M20 8v12H8"/>', group: '<rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="13" width="8" height="8" rx="1"/><path d="M11 7h4v4M13 17H9v-4"/>',
  speaker: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16 9a3 3 0 010 6M18.5 6.5a7 7 0 010 11"/>', stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>', check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', brush: '<path d="M9.5 14.5L4 20M14 4l6 6-7 7-6-6z"/>',
  scissors: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4L8.1 15.9M14.5 14.5L20 20M8.1 8.1L12 12"/>', up4: '<path d="M4 14V4h10M20 10v10H10M4 4l7 7M20 20l-7-7"/>'
};
const icon = (n, cls = '') => `<svg viewBox="0 0 24 24" class="${cls}">${IC[n] || ''}</svg>`;

// ===== UI =====
const UI = {
  init() {
    // left top
    $('#bmenu').innerHTML = icon('menu'); $('#bmenu').onclick = e => { e.stopPropagation(); this.menu(); };
    const bn = $('#bname'); bn.onchange = () => { D.name = bn.value.trim() || 'Untitled board'; Save.soon(); document.title = D.name + ' · Muse Board'; };
    // history
    $('#histc').innerHTML = `<button class="ib" id="bundo" title="Undo (Ctrl+Z)">${icon('undo')}</button><button class="ib" id="bredo" title="Redo (Ctrl+Shift+Z)">${icon('redo')}</button>`;
    $('#bundo').onclick = () => H.undo(); $('#bredo').onclick = () => H.redo();
    // zoom
    $('#zoomc').innerHTML = `<button class="ib hide-s" id="bzo" title="Zoom out">${icon('minus')}</button><button id="zlabel" title="Reset to 100%"></button><button class="ib hide-s" id="bzi" title="Zoom in">${icon('plus')}</button><button class="ib" id="bfit" title="Zoom to fit (Shift+1)">${icon('fit')}</button>`;
    $('#bzo').onclick = () => zoomAt({ x: R.W / 2, y: R.H / 2 }, D.cam.z / 1.25); $('#bzi').onclick = () => zoomAt({ x: R.W / 2, y: R.H / 2 }, D.cam.z * 1.25);
    $('#zlabel').onclick = () => zoomAt({ x: R.W / 2, y: R.H / 2 }, 1); $('#bfit').onclick = () => zoomFit();
    // AI cluster
    $('#topr').innerHTML = `
      <button class="ib ai" id="bai" title="Ask Claude (Ctrl+K) · or hold right-click and speak">${icon('spark')}</button>
      <button class="ib ai" id="bmic" title="Always-on voice">${icon('mic')}</button>
      <button class="ib ai" id="beye" title="Eye tracking">${icon('eye')}</button>
      <button class="ib ai" id="bges" title="Hand gestures">${icon('gesture')}</button>
      <button class="ib ai" id="blive" title="Live render">${icon('live')}</button>
      <button class="ib ai" id="bsearch" title="Image search">${icon('search')}</button>
      <button class="ib" id="bset" title="Settings">${icon('gear')}</button>`;
    $('#bai').onclick = () => AI.openBar(); $('#bmic').onclick = () => Voice.toggleAlways(); $('#beye').onclick = () => Vision.toggle('gaze');
    $('#bges').onclick = () => Vision.toggle('hands'); $('#blive').onclick = () => LiveRender.toggle(); $('#bsearch').onclick = () => Search.toggle(); $('#bset').onclick = () => Settings.open();
    this.toolbar(); this.hist();
    // AI bar
    $('#aimic').innerHTML = icon('mic'); $('#aigo').innerHTML = icon('send');
    const q = $('#aiq');
    q.addEventListener('input', () => { q.style.height = 'auto'; q.style.height = Math.min(160, q.scrollHeight) + 'px'; });
    q.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); AI.submitBar(); } if (e.key === 'Escape') AI.closeBar(); });
    $('#aigo').onclick = () => AI.submitBar(); $('#aimic').onclick = () => Voice.dictateInto(q);
    document.addEventListener('pointerdown', e => { if (!e.target.closest('#menu,#ctx,#bmenu')) this.closeMenus(); }, true);
    // file input & drops
    $('#filein').onchange = async e => { const at = R.toWorld({ x: R.W / 2, y: R.H / 2 }); for (const f of e.target.files) await addFile(f, at); e.target.value = ''; };
    let dragN = 0;
    const pageDrag = e => e.dataTransfer?.types?.includes('application/x-muse-page');
    addEventListener('dragenter', e => { e.preventDefault(); if (pageDrag(e)) return; dragN++; $('#drop').hidden = false; });
    addEventListener('dragleave', e => { if (pageDrag(e)) return; if (--dragN <= 0) { dragN = 0; $('#drop').hidden = true; } });
    addEventListener('dragover', e => e.preventDefault());
    addEventListener('drop', async e => {
      e.preventDefault(); dragN = 0; $('#drop').hidden = true;
      const at = R.toWorld(Tools.pt(e));
      const pg = e.dataTransfer.getData('application/x-muse-page');
      if (pg) { if (!e.target.closest?.('#pages')) Pages.link(pg, at); return; }
      const src = e.dataTransfer.getData('application/x-muse-img');
      if (src) { const meta = JSON.parse(src); await Search.place(meta, at); return; }
      const files = [...e.dataTransfer.files]; for (const f of files) await addFile(f, at);
      if (!files.length) { const u = e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain'); if (u && /^https?:/.test(u)) await addImageURL(u.trim(), at); }
    });
    addEventListener('paste', e => Clip.onPaste(e));
  },
  toolbar() {
    const t = Tools.tool;
    $('#tools').innerHTML = TOOLS.map(x => x.sep ? '<span class="sep"></span>' : `<button class="ib ${t === x.id ? 'on' : ''}" data-t="${x.id}" title="${x.t} (${x.k.toUpperCase()})">${icon(x.id === 'geo' ? (D.style.geo === 'rect' ? 'square' : D.style.geo) : x.icon)}<span class="k">${x.k === 'r' ? '' : ''}</span></button>`).join('')
      + `<span class="sep"></span><button class="ib ai" id="tgen" title="Generate image">${icon('wand')}</button><button class="ib ai" id="tapp" title="Make an applet">${icon('app')}</button>`;
    $$('#tools [data-t]').forEach(b => b.onclick = () => Tools.set(b.dataset.t));
    $('#tgen').onclick = () => Media.promptGenerate(); $('#tapp').onclick = () => Applets.prompt();
  },
  hist() { const u = $('#bundo'), r = $('#bredo'); if (!u) return; u.disabled = H.i <= 0; r.disabled = H.i >= H.stack.length - 1; },
  zoomLabel() { const l = $('#zlabel'); if (l) l.textContent = Math.round(D.cam.z * 100) + '%'; },
  onSel() { this.stylePanel(); SelBar.key = null; R.dirty(); },
  // style panel
  stylePanel() {
    const p = $('#style'); const sel = D.selected();
    const drawing = ['draw', 'marker', 'geo', 'arrow', 'line', 'text', 'sticky'].includes(Tools.tool);
    const types = new Set(sel.map(s => s.type)); if (!sel.length) types.add({ draw: 'draw', marker: 'draw', geo: 'geo', arrow: 'arrow', line: 'line', text: 'text', sticky: 'sticky' }[Tools.tool]);
    const styleable = [...types].some(t => ['geo', 'draw', 'arrow', 'line', 'text', 'sticky', 'frame'].includes(t));
    if ((!sel.length && !drawing) || !styleable) { p.hidden = true; return; }
    p.hidden = false;
    const st = sel.length ? { ...D.style, ...sel[0].style } : D.style;
    const has = (...k) => k.some(x => types.has(x));
    let h = '';
    if (has('sticky')) h += `<div class="row">${Object.keys(STICKY).filter(k => k !== 'ink').map(c => `<button class="sw ${st.sticky === c ? 'on' : ''}" data-k="sticky" data-v="${c}" style="background:${STICKY[c]}" title="${c}"></button>`).join('')}</div>`;
    if (has('geo', 'draw', 'arrow', 'line', 'text', 'frame')) h += `<div class="row">${COLOR_NAMES.map(c => `<button class="sw ${st.color === c ? 'on' : ''}" data-k="color" data-v="${c}" style="background:${col(c)}" title="${c}"></button>`).join('')}</div>`;
    if (has('geo', 'draw', 'frame')) h += seg('fill', st.fill, [['none', 'None'], ['semi', 'Tint'], ['solid', 'Solid'], ['pattern', 'Hatch']]);
    if (has('geo', 'draw', 'arrow', 'line')) h += seg('sw', st.sw, [['s', 'S'], ['m', 'M'], ['l', 'L'], ['xl', 'XL']]) + seg('dash', st.dash, [['solid', '—'], ['dashed', '- -'], ['dotted', '···']]);
    if (has('geo')) h += `<div class="row">${['rect', 'ellipse', 'diamond', 'triangle', 'hexagon', 'star'].map(g => `<button class="ib ${(sel[0]?.geo || D.style.geo) === g ? 'on' : ''}" data-k="geo" data-v="${g}" title="${g}">${icon(g === 'rect' ? 'square' : g)}</button>`).join('')}</div>`;
    if (has('geo', 'text', 'sticky', 'arrow', 'line')) h += seg('font', st.font, [['hand', 'Hand'], ['sans', 'Sans'], ['serif', 'Serif'], ['mono', 'Mono']]) + seg('fs', st.fs, [['s', 'S'], ['m', 'M'], ['l', 'L'], ['xl', 'XL']]) + seg('align', st.align, [['start', 'Left'], ['middle', 'Center'], ['end', 'Right']]);
    if (has('arrow')) h += seg('arrowStart', st.arrowStart, [['none', '—'], ['arrow', '←'], ['triangle', '◀'], ['dot', '●']]) + seg('arrowEnd', st.arrowEnd, [['none', '—'], ['arrow', '→'], ['triangle', '▶'], ['dot', '●']]);
    if (has('geo', 'arrow', 'line')) h += seg('sketch', String(!!st.sketch), [['false', 'Clean'], ['true', 'Sketchy']]);
    h += `<input type="range" min="0.1" max="1" step="0.05" value="${st.opacity ?? 1}" data-k="opacity" title="Opacity">`;
    p.innerHTML = h;
    p.querySelectorAll('[data-k]').forEach(el => {
      const k = el.dataset.k;
      const fn = () => { let v = el.dataset.v ?? el.value; if (k === 'opacity') v = +v; if (k === 'sketch') v = v === 'true'; applyStyle(k, v); };
      if (el.tagName === 'INPUT') { el.oninput = fn; el.onchange = () => H.commit(); } else el.onclick = fn;
    });
    p.querySelectorAll('[data-a]').forEach(el => el.onclick = () => runAction(el.dataset.a));
    function seg(k, v, opts) { return `<div class="seg">${opts.map(([val, lbl]) => `<button class="${String(v) === val ? 'on' : ''}" data-k="${k}" data-v="${val}">${lbl}</button>`).join('')}</div>`; }
  },
  // main menu
  menu() {
    const m = $('#menu');
    if (!m.hidden) { m.hidden = true; return; }
    const items = [
      ['upload', 'Open board file…', () => $('#filein').click(), ''], ['download', 'Save all pages to a file', () => Exporter.json(), ''],
      ['image', 'Export PNG', () => Exporter.png(), 'Ctrl+E'], ['copy', 'Copy as image', () => Exporter.copy(), ''], ['image', 'Export SVG', () => Exporter.svg(), ''], 'div',
      ['plus', 'New page', () => Pages.add({ parent: null }), ''], ['pages', Pages.show ? 'Hide pages' : 'Show pages', () => Pages.toggle(), ''],
      ['trash', 'Clear this page', () => this.confirm('Clear everything on this page?', 'Clear', () => { D.shapes = []; D.index(); D.sel.clear(); Embeds.sync(); H.commit(); D.changed([]); }), ''],
      ['grid', R.grid ? 'Hide grid' : 'Show grid', () => { R.grid = !R.grid; LS.set('grid', R.grid); R.dirty(); }, 'G'],
      ['sun', 'Theme: ' + LS.get('theme', 'dark'), () => { const o = ['dark', 'light', 'system']; LS.set('theme', o[(o.indexOf(LS.get('theme', 'dark')) + 1) % 3]); themeInit(); }, ''], 'div',
      ['spark', 'Ask Claude…', () => AI.openBar(), 'Ctrl+K'], ['gear', 'Settings & keys', () => Settings.open(), ''], ['type', 'Shortcuts', () => Help.open(), '?'],
    ];
    m.innerHTML = items.map((it, i) => it === 'div' ? '<div class="mdiv"></div>' : `<button class="mi" data-i="${i}">${icon(it[0])}<span>${esc(it[1])}</span><span class="sc">${it[3]}</span></button>`).join('');
    m.querySelectorAll('[data-i]').forEach(b => b.onclick = () => { m.hidden = true; items[+b.dataset.i][2](); });
    const r = $('#topl').getBoundingClientRect(); Object.assign(m.style, { left: r.left + 'px', top: r.bottom + 6 + 'px' }); m.hidden = false;
  },
  // context menu
  ctx(sp, wp) {
    const m = $('#ctx'); const s = shapeAt(wp);
    if (s && !D.sel.has(s.id)) D.select(groupOf(s).map(x => x.id));
    const sel = D.selected(); const one = sel.length === 1 ? sel[0] : null;
    const items = [];
    items.push(['spark', 'Ask Claude here…', () => AI.openBar({ point: wp }), 'Ctrl+K', 1]);
    items.push(['wand', 'Generate image here…', () => Media.promptGenerate(wp), '', 1]);
    items.push(['app', 'Make applet here…', () => Applets.prompt(wp), '', 1]);
    items.push(['search', 'Find web image…', () => Search.open(), '', 1]);
    if (one?.type === 'image') items.push('div', ['brush', 'Edit image…', () => runAction('img-edit'), '', 1], ['expand', 'Expand image…', () => runAction('img-expand'), '', 1], ['scissors', 'Remove background', () => runAction('img-cut'), '', 1], ['up4', 'Upscale', () => runAction('img-up'), '', 1], ['video', 'Animate to video…', () => runAction('img-vid'), '', 1]);
    if (sel.length && !(one?.type === 'image')) items.push(['image', 'Render selection as image…', () => Media.renderSelection(), '', 1]);
    if (sel.length) items.push('div', ['copy', 'Copy', () => Clip.copy(), 'Ctrl+C'], ['copy', 'Duplicate', () => runAction('dup'), 'Ctrl+D'], ['front', 'Bring to front', () => order('front'), 'Ctrl+⇧+]'], ['back', 'Send to back', () => order('back'), 'Ctrl+⇧+['], ['group', sel.some(x => x.group) ? 'Ungroup' : 'Group', () => sel.some(x => x.group) ? ungroup() : group(), 'Ctrl+G'], ['lock', 'Lock / unlock', () => toggleLock(), 'Ctrl+L'], ['trash', 'Delete', () => runAction('del'), 'Del']);
    else items.push('div', ['copy', 'Paste', () => Clip.buf && Clip.pasteShapes(Clip.buf, wp), 'Ctrl+V'], ['fit', 'Zoom to fit', () => zoomFit(), '⇧1'], ['cursor', 'Select all', () => D.select(D.shapes.map(x => x.id)), 'Ctrl+A']);
    m.innerHTML = items.map((it, i) => it === 'div' ? '<div class="mdiv"></div>' : `<button class="mi ${it[4] ? 'ai' : ''}" data-i="${i}">${icon(it[0])}<span>${esc(it[1])}</span><span class="sc">${it[3]}</span></button>`).join('');
    m.querySelectorAll('[data-i]').forEach(b => b.onclick = () => { m.hidden = true; items[+b.dataset.i][2](); R.dirty(); });
    m.hidden = false; const mw = m.offsetWidth, mh = m.offsetHeight;
    Object.assign(m.style, { left: Math.min(sp.x, R.W - mw - 8) + 'px', top: Math.min(sp.y, R.H - mh - 8) + 'px' });
  },
  closeMenus() { $('#menu').hidden = true; $('#ctx').hidden = true; R.dirty(); },
  toast(msg, bad = false, ms = 2600) {
    const t = $('#toast'); if (!msg) { t.hidden = true; return; }
    t.textContent = msg; t.classList.toggle('bad', bad); t.hidden = false; clearTimeout(this._tt); this._tt = setTimeout(() => t.hidden = true, bad ? ms * 2 : ms);
  },
  status(msg) { const s = $('#status'); if (!msg) { s.hidden = true; return; } $('#stxt').textContent = msg; s.hidden = false; },
  modal(html, onMount) { $('#mcard').innerHTML = html; $('#modal').hidden = false; $('#modal').onclick = e => { if (e.target.id === 'modal') this.closeModal(); }; onMount?.($('#mcard')); },
  closeModal() { $('#modal').hidden = true; $('#mcard').innerHTML = ''; R.dirty(); },
  confirm(q, yes, fn) { this.modal(`<h2>${esc(q)}</h2><div class="btns"><button class="btn" id="cno">Cancel</button><button class="btn pri" id="cyes">${esc(yes)}</button></div>`, c => { $('#cno', c).onclick = () => this.closeModal(); $('#cyes', c).onclick = () => { this.closeModal(); fn(); }; }); },
  // a prompt dialog that returns text (and optional extras)
  ask({ title, placeholder = '', value = '', ok = 'Go', extra = '' }) {
    return new Promise(res => {
      this.modal(`<h2>${esc(title)}</h2><textarea id="askq" rows="3" placeholder="${esc(placeholder)}">${esc(value)}</textarea>${extra}<div class="btns"><button class="btn" id="askno">Cancel</button><button class="btn aib" id="askok">${esc(ok)}</button></div>`, c => {
        const q = $('#askq', c); q.focus(); q.select();
        const done = v => { const ex = {}; c.querySelectorAll('[data-x]').forEach(el => ex[el.dataset.x] = el.type === 'checkbox' ? el.checked : el.value); this.closeModal(); res(v == null ? null : { text: v, ...ex }); };
        $('#askno', c).onclick = () => done(null); $('#askok', c).onclick = () => done(q.value.trim());
        q.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); done(q.value.trim()); } if (e.key === 'Escape') done(null); };
      });
    });
  }
};
// contextual actions, floating on the canvas just above (or below) the selection
const SelBar = {
  key: null,
  render(sel) {
    const el = $('#selbar'), one = sel.length === 1 ? sel[0] : null;
    const L = (a, ic, t, lbl, ai) => `<button class="sb${ai ? ' ai' : ''}" data-a="${a}" title="${t}">${icon(ic)}<span>${lbl}</span></button>`;
    const I = (a, ic, t) => `<button class="ib" data-a="${a}" title="${t}">${icon(ic)}</button>`;
    const T = (a, txt, t) => `<button class="sb tx" data-a="${a}" title="${t}">${txt}</button>`;
    let h = '';
    if (one?.type === 'image') h += [['img-edit', 'brush', 'Edit with words', 'Edit'], ['img-expand', 'expand', 'Extend the edges', 'Expand'], ['img-paint', 'wand', 'Paint an area to redo', 'Inpaint'], ['img-vary', 'spark', 'Variations', 'Vary'], ['img-up', 'up4', 'Upscale', 'Upscale'], ['img-cut', 'scissors', 'Remove background', 'Cutout'], ['img-vid', 'video', 'Animate to video', 'Animate']].map(x => L(...x, 1)).join('') + '<span class="sep"></span>';
    else if (one?.type === 'applet') h += L('app-run', 'app', 'Use it', 'Use') + L('app-edit', 'spark', 'Change it with words', 'Change', 1) + L('app-code', 'type', 'Edit code', 'Code') + '<span class="sep"></span>';
    else h += L('render', 'image', 'Render the selection as an image', 'Render', 1);
    h += I('ask', 'spark', 'Ask Claude about this (Ctrl+K)');
    if (sel.length > 1) h += '<span class="sep"></span>' + [['al-left', '⇤', 'Align left'], ['al-cx', '↔', 'Align centers'], ['al-right', '⇥', 'Align right'], ['al-top', '⤒', 'Align top'], ['al-cy', '↕', 'Align middles'], ['al-bottom', '⤓', 'Align bottom']].map(x => T(...x)).join('') + I('grp', 'group', 'Group (Ctrl+G)');
    h += '<span class="sep"></span>' + I('dup', 'copy', 'Duplicate (Ctrl+D)') + I('front', 'front', 'Bring to front') + I('back', 'back', 'Send to back') + I('lock', 'lock', sel.some(x => x.locked) ? 'Unlock (Ctrl+L)' : 'Lock (Ctrl+L)') + I('del', 'trash', 'Delete') + I('more', 'menu', 'More');
    el.innerHTML = h;
    el.querySelectorAll('[data-a]').forEach(b => b.onclick = e => {
      const a = b.dataset.a, bb = unionB(D.selected().map(bounds));
      if (a === 'ask') AI.openBar({ point: { x: bb.x + bb.w / 2, y: bb.y + bb.h / 2 } });
      else if (a === 'render') Media.renderSelection();
      else if (a === 'more') { const r = b.getBoundingClientRect(); UI.ctx({ x: r.left, y: r.bottom + 6 }, { x: bb.x + bb.w / 2, y: bb.y + bb.h / 2 }); }
      else runAction(a);
      this.key = null; R.dirty(); e.stopPropagation();
    });
  },
  place() {
    const el = $('#selbar'); if (!el) return;
    const sel = D.selected(), paint = $('#paintui');
    if (!sel.length || Tools.editing || Tools.st || Vision.h || !$('#modal').hidden || (paint && !paint.hidden) || !$('#ctx').hidden) { el.hidden = true; return; }
    const key = sel.map(x => x.id + (x.locked ? 'L' : '')).join() + '|' + sel.some(x => x.group);
    if (key !== this.key) { this.key = key; this.render(sel); }
    const bb = unionB(sel.map(bounds)), a = R.toScreen({ x: bb.x, y: bb.y }), c = R.toScreen({ x: bb.x + bb.w, y: bb.y + bb.h });
    el.hidden = false; const w = el.offsetWidth, h = el.offsetHeight, top = 64, bot = R.H - 72;
    const above = a.y - h - 38, below = c.y + 14;
    const y = above >= top ? above : below + h <= bot ? below : top;
    const x = clamp((a.x + c.x) / 2 - w / 2, 12, R.W - w - 12);
    el.style.left = x + 'px'; el.style.top = y + 'px';
  }
};
function applyStyle(k, v) {
  if (k === 'geo') { D.style.geo = v; D.selected().forEach(s => { if (s.type === 'geo') { s.geo = v; s._v++; } }); }
  else { D.style[k] = v; D.selected().forEach(s => { s.style = { ...s.style, [k]: v }; s._v++; }); }
  LS.set('style', D.style); D.changed([]); if (k !== 'opacity') H.commit(); UI.stylePanel(); UI.toolbar();
}
function runAction(a) {
  const sel = D.selected(), one = sel[0];
  ({
    back: () => order('back'), front: () => order('front'), lock: toggleLock, grp: group,
    dup: () => { const d = duplicate(sel, { x: 24, y: 24 }); D.select(d.map(s => s.id)); H.commit(); },
    del: () => { D.remove([...D.sel]); H.commit(); },
    'al-left': () => align('left'), 'al-cx': () => align('cx'), 'al-right': () => align('right'), 'al-top': () => align('top'), 'al-cy': () => align('cy'), 'al-bottom': () => align('bottom'),
    'dist-h': () => distribute('h'), 'dist-v': () => distribute('v'),
    'img-edit': () => Media.editImage(one), 'img-expand': () => Media.expandImage(one), 'img-paint': () => Media.inpaint(one), 'img-vary': () => Media.vary(one),
    'img-up': () => Media.upscale(one), 'img-cut': () => Media.cutout(one), 'img-vid': () => Media.animate(one),
    'app-run': () => Embeds.interact(one.id), 'app-edit': () => Applets.prompt(null, one), 'app-code': () => Applets.code(one),
  })[a]?.();
}
const Help = {
  open() {
    const rows = [['V', 'Select'], ['H / Space', 'Pan'], ['P', 'Draw'], ['M', 'Highlighter'], ['E', 'Eraser'], ['R O D', 'Rectangle, ellipse, diamond'], ['A / L', 'Arrow / line'], ['T', 'Text'], ['S', 'Sticky'], ['F', 'Frame'], ['K', 'Laser'], ['Q', 'Keep tool'],
      ['Hold right-click', 'Talk to Claude about that spot'], ['Ctrl+K or /', 'Type to Claude'], ['Ctrl+Z / Ctrl+Shift+Z', 'Undo / redo'], ['Ctrl+D', 'Duplicate'], ['Alt+drag', 'Duplicate'], ['Ctrl+G', 'Group'], ['Ctrl+L', 'Lock'], ['Ctrl+[ ]', 'Layer order'],
      ['Shift+1 / Shift+2', 'Fit all / selection'], ['Ctrl+0', '100%'], ['Ctrl+E', 'Export PNG'], ['G', 'Grid'], ['Double-click', 'Edit text / use applet'], ['Enter', 'Edit selected']];
    UI.modal(`<h2>Shortcuts</h2><div style="display:grid;grid-template-columns:max-content 1fr;gap:6px 16px">${rows.map(r => `<span class="kbd">${r[0]}</span><span>${r[1]}</span>`).join('')}</div><h3>Gestures</h3><div style="display:grid;grid-template-columns:max-content 1fr;gap:6px 16px"><span class="kbd">Point</span><span>Move cursor</span><span class="kbd">Pinch + move</span><span>Drag object or pan empty space</span><span class="kbd">Two-hand pinch</span><span>Zoom</span><span class="kbd">Wave open hand</span><span>Undo</span><span class="kbd">Thumbs up</span><span>Redo</span><span class="kbd">Pinch hold</span><span>Talk to Claude there</span><span class="kbd">Fist</span><span>Stop / deselect</span></div><div class="btns"><button class="btn" onclick="UI.closeModal()">Close</button></div>`);
  }
};
addEventListener('keydown', e => { if (e.key === '?' && !e.target.closest?.('input,textarea,[contenteditable=true]')) Help.open(); });
