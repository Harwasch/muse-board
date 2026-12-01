// ===== Replicate as a second provider =====
// Replicate sends no CORS headers, so the browser talks to it through a small relay the user hosts
// (proxy/ in the repo). The token still lives only in this browser and is passed through per request.
const Rep = {
  base() { return (Settings.get('replicateProxy') || '').trim().replace(/\/+$/, ''); },
  hdr(json = true) { const h = { Authorization: 'Bearer ' + Settings.get('replicateKey') }; if (json) h['Content-Type'] = 'application/json'; return h; },
  err(msg, status) { const e = new Error(msg); e.rep = true; e.status = status; return e; },
  async api(path, init = {}) {
    if (!Settings.get('replicateKey')) throw this.err('Add your Replicate token in Settings');
    const b = this.base(); if (!b) throw this.err('Replicate needs a relay address in Settings');
    let r;
    try { r = await fetch(b + '/v1' + path, { ...init, headers: { ...this.hdr(!(init.body instanceof FormData)), ...(init.headers || {}) } }); }
    catch (e) { if (e?.name === 'AbortError') throw e; throw this.err('Could not reach the Replicate relay'); }
    if (!r.ok) {
      let m = r.status + ''; try { const j = await r.json(); m = j.detail || j.title || JSON.stringify(j); } catch {}
      throw this.err(r.status === 401 ? 'Replicate token was rejected' : 'Replicate: ' + String(m).slice(0, 200), r.status);
    }
    return r.json();
  },
  async schema(model) {
    const id = 'replicate:' + model, hit = ModelSchema.get(id); if (hit) return hit;
    const j = await this.api('/models/' + model.split(':')[0]);
    const sc = ModelSchema.fromOpenAPI(j.latest_version?.openapi_schema) || { p: {}, r: [] };
    ModelSchema.set(id, sc); return sc;
  },
  // big inputs go up as files: fal's CDN when there is a fal key, else Replicate's own file store
  async file(u, max = 350e3) {
    if (!u || !u.startsWith('data:') || u.length < max) return u;
    const blob = await dataURLToBlob(u);
    if (Settings.get('falKey')) { const f = await Fal.upload(blob, 'input'); if (!f.startsWith('data:')) return f; }
    const fd = new FormData(); fd.append('content', blob, 'input.' + ((blob.type.split('/')[1] || 'bin').split(';')[0]));
    const j = await this.api('/files', { method: 'POST', body: fd }); return j.urls?.get || u;
  },
  async run(model, input, opts = {}) {
    const [ref, ver] = model.split(':');
    const body = JSON.stringify(ver ? { version: ver, input } : { input });
    let p = await this.api(ver ? '/predictions' : '/models/' + ref + '/predictions', { method: 'POST', body, headers: { Prefer: 'wait=55' }, signal: opts.signal });
    let wait = 800; const t0 = Date.now();
    while (!['succeeded', 'failed', 'canceled'].includes(p.status)) {
      await sleep(wait); wait = Math.min(wait * 1.35, 3000);
      p = await this.api('/predictions/' + p.id, { signal: opts.signal });
      opts.onStatus?.({ status: p.status === 'processing' ? 'IN_PROGRESS' : 'IN_QUEUE' });
      if (Date.now() - t0 > 15 * 60e3) throw this.err('Replicate timed out');
    }
    if (p.status !== 'succeeded') throw this.err('Replicate: ' + String(p.error || p.status).slice(0, 200));
    return this.out(p.output);
  },
  // outputs are a URL, a list of them, or an object; hand back the same shape fal gives
  async out(o) {
    const urls = [], walk = v => { if (typeof v === 'string') urls.push(v); else if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object') Object.values(v).forEach(walk); };
    walk(o);
    const f = urls.find(u => /^https?:/.test(u));
    if (!f) return { text: typeof o === 'string' ? o : (o?.text || o?.transcription || urls.join(' ')) };
    const r = await fetch(this.base() + '/dl?u=' + encodeURIComponent(f), { headers: this.hdr(false) });
    if (!r.ok) throw this.err('Could not download the Replicate result');
    const blob = await r.blob(), data = await blobToDataURL(blob);
    if (/^video\//.test(blob.type) || /\.(mp4|webm|mov)(\?|$)/i.test(f)) return { video: { url: data } };
    if (/^audio\//.test(blob.type)) return { audio: { url: data } };
    return { images: [{ url: data }] };
  },
  async go(task, model, o, opts) {
    const sc = await this.schema(model), j = { ...o };
    for (const k of ['image', 'end', 'video', 'audio']) if (j[k]) j[k] = await this.file(j[k]);
    return this.run(model, mapInput(sc, task, j), opts);
  },
  // fal-style input from call sites that build their own (speech to text, live render, utilities)
  raw(model, input, opts) {
    return this.go('raw', model, { prompt: input.prompt, image: input.image_url || input.image_urls?.[0], video: input.video_url, audio: input.audio_url }, opts);
  }
};

// input schemas of models picked from search, so unknown models get the right field names
const ModelSchema = {
  all() { return LS.get('modelSchema', {}) || {}; },
  get(id) { return this.all()[id] || null; },
  set(id, sc) { const a = this.all(); delete a[id]; a[id] = sc; const k = Object.keys(a); if (k.length > 60) delete a[k[0]]; LS.set('modelSchema', a); },
  fromOpenAPI(doc) {
    const S = doc?.components?.schemas || {}; let inp = S.Input;
    if (!inp) for (const p of Object.values(doc?.paths || {})) { const ref = p?.post?.requestBody?.content?.['application/json']?.schema?.$ref; if (ref) { inp = S[ref.split('/').pop()]; break; } }
    if (!inp) inp = Object.entries(S).find(([k]) => /Input$/.test(k))?.[1];
    if (!inp?.properties) return null;
    const res = v => { const r = v?.$ref || v?.allOf?.find(x => x.$ref)?.$ref || v?.anyOf?.find(x => x.$ref)?.$ref; return r ? { ...S[r.split('/').pop()], ...v } : v; };
    const p = {}; for (const [k, v] of Object.entries(inp.properties)) { const x = res(v); p[k] = { type: x.type || x.anyOf?.find(y => y.type && y.type !== 'null')?.type, enum: x.enum, min: x.minimum, max: x.maximum, def: x.default }; }
    return { p, r: inp.required || [] };
  }
};

// map one description of a job onto whatever field names a model's schema uses
function mapInput(sc, task, o) {
  const P = sc?.p || {}, has = k => k in P, first = ks => ks.find(has), i = {};
  const put = (ks, v) => { const k = first(ks); if (!k || v == null || k in i) return; i[k] = P[k].type === 'array' ? [v] : v; };
  const nums = e => (e || []).filter(x => !isNaN(parseFloat(x)));
  put(['prompt', 'text', 'instruction', 'text_prompt', 'caption'], o.prompt || (task === 'vary' ? 'A fresh variation of this image: same subject, style and palette, with a different composition and details.' : null));
  if (task === 'v2v') {
    put(['video', 'video_url', 'input_video', 'source_video', 'video_path'], o.video);
    put(['reference_image', 'reference_images', 'reference_image_urls', 'ref_image', 'style_image', 'image_urls', 'image', 'image_url'], o.image);
  } else {
    put(['image', 'image_url', 'input_image', 'start_image', 'start_image_url', 'first_frame_image', 'first_frame', 'init_image', 'image_input', 'image_urls', 'input_images', 'images', 'img'], o.image);
    put(['video', 'video_url', 'input_video'], o.video);
  }
  put(['end_image', 'end_image_url', 'last_frame_image', 'last_frame', 'last_image', 'tail_image_url', 'end_frame'], o.end);
  put(['audio', 'audio_url', 'audio_file', 'input_audio', 'file'], o.audio);
  const w = o.w || 1024, h = o.h || 1024;
  if (has('aspect_ratio') && /^(gen|t2v)$/.test(task)) {
    const e = (P.aspect_ratio.enum || []).filter(x => /^\d+:\d+$/.test(x)), r = Math.log(w / h);
    i.aspect_ratio = e.length ? e.reduce((b, x) => { const [a, c] = x.split(':'), [d, f] = b.split(':'); return Math.abs(Math.log(a / c) - r) < Math.abs(Math.log(d / f) - r) ? x : b; }) : Fal.ar(w, h);
  } else if (task === 'gen' && has('width') && has('height') && P.width.type !== 'string') { const s = sz64(w, h); i.width = s.width; i.height = s.height; }
  if (o.seconds && /^(i2v|t2v|kf)$/.test(task)) {
    const k = first(['duration', 'seconds', 'duration_seconds', 'length']);
    if (k) {
      const d = P[k], n = nums(d.enum); let v = Math.round(o.seconds);
      if (n.length) v = n.reduce((b, x) => Math.abs(parseFloat(x) - v) < Math.abs(parseFloat(b) - v) ? x : b);
      else { if (d.min != null) v = Math.max(v, d.min); if (d.max != null) v = Math.min(v, d.max); if (d.type === 'string') v = String(v); }
      i[k] = v;
    }
  }
  if (has('num_outputs')) i.num_outputs = 1; if (has('num_images')) i.num_images = 1;
  return i;
}

// ===== find any fal or Replicate model and pin it to a task =====
const MS_CAT = { gen: 'text-to-image', edit: 'image-to-image', vary: 'image-to-image', i2v: 'image-to-video', kf: 'image-to-video', t2v: 'text-to-video', v2v: 'video-to-video', up: 'image-to-image', fill: 'image-to-image', cut: 'image-to-image', live: 'image-to-image', stt: 'speech-to-text' };
const MS_WORDS = { gen: 'text to image', edit: 'image editing', vary: 'image variation', i2v: 'image to video', kf: 'start end frame video', t2v: 'text to video', v2v: 'video editing', up: 'upscale', fill: 'inpainting', cut: 'background removal', live: 'image to image', stt: 'speech to text' };
const ModelSearch = {
  seq: 0,
  open(task, done) {
    const name = (FAL_TASKS.find(t => t[0] === task) || [task, task])[1];
    const rep = !!Rep.base(); let src = rep ? LS.get('msSrc', 'both') : 'fal'; // Replicate shows only once a relay is set
    UI.modal(`<h2>${esc(name)}</h2>
      <div class="msq"><input id="msq" autocomplete="off" placeholder="Search models"><div class="seg" id="mssrc" ${rep ? '' : 'hidden'}>${[['fal', 'fal'], ['rep', 'Replicate'], ['both', 'Both']].map(([k, t]) => `<button data-s="${k}" class="${src === k ? 'on' : ''}">${t}</button>`).join('')}</div></div>
      <div id="msl" class="mslist"></div>
      <div class="btns"><button class="btn" id="msback">Back</button></div>`, c => {
      const q = $('#msq', c), go = () => this.find(task, q.value.trim(), src, $('#msl', c), done);
      let t; q.oninput = () => { clearTimeout(t); t = setTimeout(go, 320); };
      q.onkeydown = e => { if (e.key === 'Enter') { clearTimeout(t); go(); } };
      c.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { src = b.dataset.s; LS.set('msSrc', src); c.querySelectorAll('[data-s]').forEach(x => x.classList.toggle('on', x === b)); go(); });
      $('#msback', c).onclick = () => done();
      go(); setTimeout(() => q.focus(), 30);
    });
  },
  async find(task, q, src, list, done) {
    const n = ++this.seq, cur = Settings.picks()[task] || '';
    list.innerHTML = `<div class="msnote">Searching…</div>`;
    const jobs = [];
    if (src !== 'rep') jobs.push(this.fal(task, q).catch(e => ({ err: 'fal: ' + (e.message || e) })));
    if (src !== 'fal') jobs.push(this.rep(task, q).catch(e => ({ err: e.rep ? e.message : 'Replicate: ' + (e.message || e) })));
    const res = await Promise.all(jobs); if (n !== this.seq) return;
    const rows = [], errs = [];
    if (/^[\w.-]+\/[\w./:-]+$/.test(q)) {
      if (src !== 'rep') rows.push({ id: q, name: 'Use this fal id', sub: q, pv: 'fal' });
      if (src !== 'fal') rows.push({ id: 'replicate:' + q, name: 'Use this Replicate id', sub: q, pv: 'R' });
    }
    for (const r of res) if (r.err) errs.push(r.err); else rows.push(...r);
    const seen = new Set(), uniq = rows.filter(r => !seen.has(r.id) && seen.add(r.id));
    list.innerHTML = uniq.map((r, k) => `<button class="msr ${r.id === cur ? 'on' : ''}" data-i="${k}">${r.img && /^https:/.test(r.img) ? `<img src="${esc(r.img)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">` : `<span class="msi"></span>`}<span class="mst"><b>${esc(r.name)}</b><span>${esc(r.sub)}</span></span><em>${r.pv}</em></button>`).join('')
      + errs.map(e => `<div class="msnote">${esc(e)}</div>`).join('') + (uniq.length || errs.length ? '' : `<div class="msnote">No models found</div>`);
    list.querySelectorAll('[data-i]').forEach(b => b.onclick = async () => {
      const r = uniq[+b.dataset.i], p = Settings.picks(); p[task] = r.id; LS.set('falPick', p);
      if (r.sc) ModelSchema.set(r.id, r.sc);
      else if (r.pv === 'fal' && !FAL_FAMILY.test(r.id)) this.falSchema(r.id).catch(() => {});
      else if (r.pv === 'R') Rep.schema(r.id.slice(10)).catch(() => {});
      UI.toast('Using ' + r.name + ' for ' + ((FAL_TASKS.find(t => t[0] === task) || [])[1] || task).toLowerCase());
      done();
    });
  },
  async falGet(qs) {
    const h = Settings.get('falKey') ? { Authorization: 'Key ' + Settings.get('falKey') } : {};
    let r = null; try { r = await fetch('https://api.fal.ai/v1/models?' + qs, { headers: h }); } catch {}
    if (!r) { const b = Rep.base(); if (!b) throw new Error('search is unreachable from this browser'); r = await fetch(b + '/fal/v1/models?' + qs, { headers: h }); }
    if (!r.ok) throw new Error('search failed (' + r.status + ')'); return r.json();
  },
  async fal(task, q) {
    const P = new URLSearchParams({ limit: '24' }); if (q) P.set('q', q); if (MS_CAT[task]) P.set('category', MS_CAT[task]);
    let j = await this.falGet(P.toString());
    if (q && !(j.models || []).length) { P.delete('category'); j = await this.falGet(P.toString()); }
    return (j.models || []).filter(m => m.endpoint_id && m.metadata?.status !== 'deprecated').map(m => ({ id: m.endpoint_id, name: m.metadata?.display_name || m.endpoint_id, sub: m.endpoint_id, img: m.metadata?.thumbnail_url, pv: 'fal' }));
  },
  async falSchema(id) {
    let j = await this.falGet(new URLSearchParams({ endpoint_id: id, expand: 'openapi-3.0' }).toString());
    let m = (j.models || []).find(x => x.endpoint_id === id);
    if (!m) { j = await this.falGet(new URLSearchParams({ q: id, limit: '5', expand: 'openapi-3.0' }).toString()); m = (j.models || []).find(x => x.endpoint_id === id); }
    const sc = m && ModelSchema.fromOpenAPI(m.openapi); if (sc) ModelSchema.set(id, sc); return sc;
  },
  async rep(task, q) {
    const j = await Rep.api('/search?' + new URLSearchParams({ query: q || MS_WORDS[task] || task, limit: '24' }));
    const ms = j.models || j.results || [];
    return ms.map(x => x.model || x).filter(m => m.owner && m.name).map(m => ({ id: 'replicate:' + m.owner + '/' + m.name, name: m.name, sub: m.owner + '/' + m.name + (m.run_count ? ' · ' + fmtRuns(m.run_count) + ' runs' : ''), img: m.cover_image_url, pv: 'R' }));
  }
};
const fmtRuns = n => n >= 1e6 ? (n / 1e6).toFixed(n >= 1e7 ? 0 : 1) + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'k' : String(n);
