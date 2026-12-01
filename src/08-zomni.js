// ===== Claude can do anything a person can do on the canvas =====
['duplicate', 'lock', 'unlock', 'arrange', 'camera', 'default_style', 'ui', 'export', 'clear_page', 'meeting', 'live_render', 'inpaint', 'rename_page', 'delete_page', 'move_page', 'script'].forEach(o => OPS.add(o));

// update takes many ids, plus lock, frame membership and freehand points
{
  const upd = Act.update;
  Act.update = function (a, ctx) {
    if (a.id == null && a.ids != null) { const ids = this.ids(ctx, a); if (!ids.length) throw new Error('no shapes ' + JSON.stringify(a.ids)); for (const id of ids) this.update({ ...a, id, ids: undefined }, ctx); return; }
    upd.call(this, a, ctx);
    const s = D.get(this.rid(ctx, a.id)); if (!s) return;
    if (a.locked != null) s.locked = !!a.locked;
    if (a.parent !== undefined) { const f = this.rid(ctx, a.parent); s.parent = f && D.get(f)?.type === 'frame' && f !== s.id ? f : undefined; }
    if (s.type === 'draw' && Array.isArray(a.points)) {
      const pts = a.points.map(p => Array.isArray(p) ? { x: +p[0], y: +p[1] } : { x: +p.x, y: +p.y }).filter(p => isFinite(p.x) && isFinite(p.y));
      if (pts.length > 1) { const b = bboxOf(pts); Object.assign(s, { x: b.x, y: b.y, w: b.w, h: b.h, pts: pts.map(p => ({ x: p.x - b.x, y: p.y - b.y, p: .5 })) }); }
    }
    if (s.type === 'sticky' && a.color && STICKY[a.color]) s.style = { ...s.style, sticky: a.color };
    s._v++; D.changed([s.id]);
  };
}
Object.assign(Act, {
  duplicate(a, ctx) {
    const list = this.ids(ctx, a).map(i => D.get(i)); if (!list.length) throw new Error('nothing to duplicate');
    const out = duplicate(list, { x: this.num(a.dx) ?? 40, y: this.num(a.dy) ?? 40 });
    [].concat(a.refs || a.ref || []).forEach((r, i) => out[i] && ctx.refs.set(String(r), out[i].id));
    out.forEach(s => { ctx.created.push(s.id); ctx.flash.add(s.id); if (ctx.draft) s.draft = ctx.draft; });
  },
  lock(a, ctx) { this.ids(ctx, a).forEach(i => D.get(i).locked = true); D.changed([]); },
  unlock(a, ctx) { this.ids(ctx, a).forEach(i => D.get(i).locked = false); D.changed([]); },
  order(a, ctx) { // front | back | forward | backward
    const keep = new Set(D.sel), ids = this.ids(ctx, a); if (!ids.length) return;
    D.sel = new Set(ids); const c = H.commit; H.commit = () => {}; try { order(['front', 'back', 'forward', 'backward'].includes(a.to) ? a.to : 'front'); } finally { H.commit = c; D.sel = new Set([...keep].filter(i => D.get(i))); }
  },
  // lay shapes out as a grid, row, column or circle
  arrange(a, ctx) {
    const list = this.ids(ctx, a).map(i => D.get(i)).filter(s => s && !isLinear(s)); if (!list.length) return;
    const gap = this.num(a.gap) ?? 40, b0 = unionB(list.map(bounds)), x0 = this.num(a.x) ?? b0.x, y0 = this.num(a.y) ?? b0.y;
    const L = a.layout || 'grid', cols = L === 'row' ? list.length : L === 'column' ? 1 : (this.num(a.cols) || Math.ceil(Math.sqrt(list.length)));
    const move = (s, x, y) => { const dx = x - s.x, dy = y - s.y; [s, ...(s.type === 'frame' ? childrenOf(s) : [])].forEach(m => { m.x += dx; m.y += dy; m._v++; }); ctx.flash.add(s.id); };
    if (L === 'circle') {
      const r = this.num(a.radius) ?? Math.max(160, list.reduce((t, s) => t + Math.max(s.w, s.h) + gap, 0) / (2 * Math.PI)), cx = (this.num(a.cx) ?? b0.x + b0.w / 2), cy = (this.num(a.cy) ?? b0.y + b0.h / 2);
      list.forEach((s, i) => { const t = -Math.PI / 2 + i * 2 * Math.PI / list.length; move(s, cx + r * Math.cos(t) - s.w / 2, cy + r * Math.sin(t) - s.h / 2); });
    } else {
      const cw = Math.max(...list.map(s => s.w)), rows = [];
      list.forEach((s, i) => (rows[Math.floor(i / cols)] ||= []).push(s));
      let y = y0; rows.forEach(row => { const rh = Math.max(...row.map(s => s.h)); row.forEach((s, j) => move(s, x0 + j * (L === 'row' ? 0 : cw + gap) + (L === 'row' ? row.slice(0, j).reduce((t, q) => t + q.w + gap, 0) : 0), y)); y += rh + gap; });
    }
    D.changed([]);
  },
  // move the view: {ids} | {x,y,w,h} | {cx,cy,zoom}
  camera(a, ctx) {
    const ids = this.ids(ctx, a); if (ids.length) { ctx.zoom = { ids }; return; }
    const n = this.num;
    if (n(a.w) != null) { ctx.zoom = { x: n(a.x) ?? 0, y: n(a.y) ?? 0, w: n(a.w), h: n(a.h) ?? n(a.w) }; return; }
    const v = R.view(), z = clamp(n(a.zoom) ?? D.cam.z, .04, 8), cx = n(a.cx) ?? n(a.x) ?? v.x + v.w / 2, cy = n(a.cy) ?? n(a.y) ?? v.y + v.h / 2;
    ctx.after = () => zoomTo({ x: cx - R.W / z / 2, y: cy - R.H / z / 2, w: R.W / z, h: R.H / z }, 0, z);
  },
  default_style(a) {
    const st = this.style(a, 'geo'); if (a.color && STICKY[a.color]) st.sticky = a.color; if (a.geo) D.style.geo = a.geo;
    Object.assign(D.style, st); LS.set('style', D.style); UI.stylePanel();
  },
  ui(a) {
    if (a.theme && ['dark', 'light', 'system'].includes(a.theme)) { LS.set('theme', a.theme); themeInit(); }
    if (a.grid != null) { R.grid = !!a.grid; LS.set('grid', R.grid); R.dirty(); }
    if (a.pages_panel != null) Pages.toggle(!!a.pages_panel);
    if (a.quality && FAL_TIERS[a.quality]) Tiers.set(a.quality);
    if (a.tool && TOOLS.some(t => t.id === a.tool)) Tools.set(a.tool);
  },
  export(a, ctx) {
    const ids = this.ids(ctx, a), keep = [...D.sel]; if (ids.length) D.select(ids);
    const f = a.format === 'svg' ? 'svg' : a.format === 'file' || a.format === 'json' ? 'json' : a.format === 'copy' ? 'copy' : 'png';
    try { Exporter[f](); } finally { if (ids.length) D.select(keep.filter(i => D.get(i))); }
  },
  clear_page() { D.shapes = []; D.index(); D.sel.clear(); Embeds.sync(); D.changed([]); },
  meeting(a) { const w = a.action || 'start'; if (w === 'start' && !Meeting.on) setTimeout(() => Meeting.start(), 300); else if (w === 'stop' && Meeting.on) Meeting.end(); else if (w === 'pause' && Meeting.on) Meeting.pause(); },
  live_render(a) { const on = a.on !== false; if (LiveRender.on !== on) LiveRender.toggle(); },
  // repaint part of an image: region in world units, rect or ellipse
  inpaint(a, ctx) {
    const id = this.rid(ctx, a.id), s = id && D.get(id); if (!s || s.type !== 'image') throw new Error('inpaint needs an image id');
    const r = a.region || a; if (!a.prompt) throw new Error('inpaint needs a prompt');
    const src = shapeImageData(s, 1024), k = src.w / s.w;
    const mc = document.createElement('canvas'); mc.width = src.w; mc.height = src.h; const m = mc.getContext('2d'); m.fillStyle = '#000'; m.fillRect(0, 0, src.w, src.h); m.fillStyle = '#fff';
    const rx = ((this.num(r.x) ?? s.x) - s.x) * k, ry = ((this.num(r.y) ?? s.y) - s.y) * k, rw = (this.num(r.w) ?? s.w) * k, rh = (this.num(r.h) ?? s.h) * k;
    if (r.shape === 'ellipse') { m.beginPath(); m.ellipse(rx + rw / 2, ry + rh / 2, rw / 2, rh / 2, 0, 0, Math.PI * 2); m.fill(); } else m.fillRect(rx, ry, rw, rh);
    const mask = mc.toDataURL('image/png'), prompt = String(a.prompt);
    Media.job(s, 'Repainting', async () => { const out = await Fal.run(Settings.fal('fill'), { prompt, image_url: src.url, mask_url: mask }); await Media.setImage(s, Fal.url(out)); D.update(s.id, { prompt: (s.prompt ? s.prompt + ' · ' : '') + prompt }); });
  },
  page_of(a) { const p = Pages.get(a.id) || Pages.list.find(x => x.name.toLowerCase() === String(a.name || '').toLowerCase()); if (!p) throw new Error('no such page'); return p; },
  rename_page(a) { const p = this.page_of(a); Pages.rename(p.id, String(a.to || a.new_name || '').slice(0, 80) || p.name); },
  delete_page(a) { Pages.remove(this.page_of(a).id); }, // the person confirms in a dialog
  move_page(a) {
    const p = this.page_of(a);
    if (a.into === 'top' || a.into === null) Pages.move(p.id, Pages.list.filter(x => !x.parent).at(-1).id, 'after');
    else if (a.into) Pages.move(p.id, this.page_of({ id: a.into, name: a.into }).id, 'inside');
    else if (a.after) Pages.move(p.id, this.page_of({ id: a.after, name: a.after }).id, 'after');
  },
  // run JavaScript in a locked-down sandbox; it returns more actions to apply
  script(a, ctx) {
    const code = String(a.code || ''); if (!code) throw new Error('script needs code');
    const board = { view: R.view(), selection: [...D.sel], shapes: D.shapes.map(Inspect.full) };
    ctx.pending.push(Sandbox.run(code, { board, args: a.args ?? null }).then(out => {
      const acts = Array.isArray(out) ? out : Array.isArray(out?.actions) ? out.actions : null;
      if (!acts) throw new Error('script must return an array of actions');
      TT.withLive(() => { for (const x of acts.slice(0, 2000)) { if (x?.op === 'script') { ctx.errors.push('scripts cannot run scripts'); continue; } Act.run(x, ctx); } });
      if (ctx.created.length || ctx.count) H.commit();
    }).catch(e => ctx.errors.push('script: ' + (e.message || e))));
  }
});

// full shape data for the inspect tool and scripts (big binary data left out)
const Inspect = {
  full(s) { const o = strip(s); if (o.html) o.html = o.html.length > 40000 ? o.html.slice(0, 40000) + '…' : o.html; if (o.transcript) o.transcript = o.transcript.slice(-200); if (s.rot) o.rot_deg = Math.round(s.rot * 180 / Math.PI); return o; },
  tool: {
    name: 'inspect', description: 'Every stored field of some shapes (style, points, applet html, transcript, prompts). Use before precise edits.',
    input_schema: { type: 'object', properties: { ids: { type: 'array', items: { type: 'string' } } }, required: ['ids'] }
  }
};
AI.extraTools.push(Inspect.tool);
AI.tools.inspect = async i => JSON.stringify([].concat(i.ids || []).map(id => D.get(String(id))).filter(Boolean).map(Inspect.full)).slice(0, 120000) || '[]';

// a null-origin iframe with no network; the code runs in a worker inside it so a runaway loop can be stopped
const Sandbox = {
  run(code, data, ms = 4000) {
    return new Promise((res, rej) => {
      const f = document.createElement('iframe'); f.setAttribute('sandbox', 'allow-scripts'); f.style.display = 'none';
      const worker = `onmessage=e=>{try{const r=(new Function('board','args',e.data.code))(e.data.board,e.data.args);Promise.resolve(r).then(v=>postMessage({out:JSON.parse(JSON.stringify(v??null))}),x=>postMessage({err:String(x&&x.message||x)}))}catch(x){postMessage({err:String(x&&x.message||x)})}}`;
      f.srcdoc = `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; worker-src blob:"><script>
        addEventListener('message', e => {
          const reply = m => parent.postMessage(m, '*');
          let w; try { w = new Worker(URL.createObjectURL(new Blob([${JSON.stringify(worker)}], { type: 'text/javascript' }))); }
          catch (x) { reply({ err: 'no worker: ' + x.message }); return; }
          w.onmessage = m => { reply(m.data); w.terminate(); }; w.onerror = x => { reply({ err: x.message || 'error' }); w.terminate(); };
          w.postMessage(e.data);
        }, { once: true });
        parent.postMessage({ ready: 1 }, '*');
      <\/script>`;
      let done = false;
      const end = () => { done = true; clearTimeout(t); removeEventListener('message', on); f.remove(); };
      const on = e => {
        if (e.source !== f.contentWindow) return;
        if (e.data?.ready) { f.contentWindow.postMessage({ code, ...data }, '*'); return; }
        end(); e.data?.err ? rej(new Error(e.data.err)) : res(e.data?.out);
      };
      const t = setTimeout(() => { if (!done) { end(); rej(new Error('script took too long')); } }, ms);
      addEventListener('message', on); document.body.appendChild(f);
    });
  }
};

AI_SYSTEM = AI_SYSTEM.replace('\n\nDrafts:', `
- update also takes {ids: [...]} to change many shapes the same way, plus locked, parent (a frame id, or null), points (freehand)
- duplicate {ids, dx, dy, refs} · lock {ids} · unlock {ids} · order {ids, to: front|back|forward|backward}
- arrange {ids, layout: grid|row|column|circle, cols, gap, x, y} (tidy shapes in reading order)
- camera {ids} | {x,y,w,h} | {cx, cy, zoom} (move the view)
- default_style {...style, geo} (style for shapes the user draws next)
- ui {theme: dark|light|system, grid: bool, pages_panel: bool, quality: fast|standard|best, tool}
- export {format: png|svg|file|copy, ids} (downloads; the whole page when no ids)
- clear_page (only when the user clearly asks to wipe this page; it can be undone)
- meeting {action: start|stop|pause} · live_render {on}
- inpaint {id, prompt, region: {x,y,w,h, shape: rect|ellipse}} (repaint part of an image; region in world units)
- rename_page {id or name, to} · move_page {id or name, into: page | "top", after: page} · delete_page {id or name} (asks the user first)
- script {code, args} (JavaScript run in a sandbox with no network or page access: the body of function(board, args) where board = {view, selection, shapes: full shape data}; return an array of actions. Use it for big or computed work: many shapes, charts, grids, math-placed layouts, bulk restyles.)
Tools: inspect {ids} returns every stored field of shapes. You can do anything a person can do here; when an action fails, the error comes back and you can fix it.

Drafts:`);
