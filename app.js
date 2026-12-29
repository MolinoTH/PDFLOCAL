'use strict';
/* PDF Local — herramientas PDF que funcionan 100 % en el navegador.
   Librerías (incluidas en /lib, sin CDN): pdf-lib (editar), pdf.js (renderizar), JSZip (empaquetar). */

const { PDFDocument, degrees, rgb, StandardFonts } = PDFLib;

/* ---------- utilidades ---------- */
const $ = (s, r = document) => r.querySelector(s);
let uidN = 0;
const uid = () => ++uidN;

function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'html') e.innerHTML = v;
    else if (k === 'style') e.style.cssText = v;
    else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k in e && typeof v !== 'string') e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) {
    if (c == null || c === false) continue;
    e.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return e;
}

const ICONS = {
  upload: 'M12 16V4M7 9l5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3',
  merge: 'M7 4v4a5 5 0 0 0 5 5 5 5 0 0 1 5 5v2M17 4v4a5 5 0 0 1-5 5M12 13v7',
  organize: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  split: 'M6 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM20 4 8.1 15.9M14.5 14.5 20 20M8.1 8.1 12 12',
  extract: 'M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8zM14 3v5h5M12 11v7M9 15l3 3 3-3',
  remove: 'M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8zM14 3v5h5M10 12l4 4M14 12l-4 4',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  rotcw: 'M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5',
  rotccw: 'M4 12a8 8 0 1 0 2.3-5.7M4 4v5h5',
  compress: 'M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9.5h.01',
  topdf: 'M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8zM14 3v5h5M9 17l2-2 2 2 2-3',
  hash: 'M5 9h14M5 15h14M10 3 8 21M16 3l-2 18',
  water: 'M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z',
  left: 'M15 18l-6-6 6-6',
  right: 'M9 18l6-6-6-6',
  plus: 'M12 5v14M5 12h14',
  copy: 'M8 8h12v12H8zM4 16V4h12',
  swap: 'M7 4v16M3 8l4-4 4 4M17 20V4M21 16l-4 4-4-4',
  lock: 'M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4M12 15v2',
  unlock: 'M6 11h12v10H6zM8 11V7a4 4 0 0 1 7.5-2M12 15v2',
};
function icon(name) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', ICONS[name] || '');
  s.append(p);
  return s;
}

const fmtSize = b => b < 1024 ? b + ' B' : b < 1048576 ? (b / 1024).toFixed(1) + ' KB' : (b / 1048576).toFixed(2) + ' MB';
const baseName = n => n.replace(/\.[^.]+$/, '');
const tick = () => new Promise(r => setTimeout(r, 0));
const isPdf = f => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
const isImage = f => f.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|bmp)$/i.test(f.name);
const PDF_ACCEPT = 'application/pdf,.pdf';
const IMG_ACCEPT = 'image/*';

function safeName(n, ext = '.pdf') {
  n = (n || '').trim().replace(/[\\/:*?"<>|]+/g, '_') || 'documento';
  return n.toLowerCase().endsWith(ext) ? n : n + ext;
}

function download(data, name, type = 'application/pdf') {
  const blob = data instanceof Blob ? data : new Blob([data], { type });
  const url = URL.createObjectURL(blob);
  const a = el('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

/** Descarga un archivo o, si hay varios, un ZIP. outputs: [{name, bytes}] */
async function deliver(outputs, zipName) {
  if (outputs.length === 1) {
    const o = outputs[0];
    download(o.bytes, o.name, o.type || 'application/pdf');
    return;
  }
  busy.set('Empaquetando ZIP…');
  const zip = new JSZip();
  const used = new Set();
  for (const o of outputs) {
    let n = o.name, k = 2;
    while (used.has(n)) n = o.name.replace(/(\.[^.]+)$/, `-${k++}$1`);
    used.add(n);
    zip.file(n, o.bytes);
  }
  download(await zip.generateAsync({ type: 'blob' }), safeName(zipName, '.zip'), 'application/zip');
}

async function readBytes(file) { return new Uint8Array(await file.arrayBuffer()); }

/* pdf.js: con http usa un Web Worker; con file:// (doble clic) carga el worker en el hilo principal */
let pdfjsReadyP = null;
function pdfjsReady() {
  if (!pdfjsReadyP) {
    pdfjsReadyP = location.protocol === 'file:'
      ? new Promise((res, rej) => document.head.append(el('script', { src: 'lib/pdf.worker.min.js', onload: res, onerror: () => rej(new Error('No se pudo cargar lib/pdf.worker.min.js')) })))
      : Promise.resolve(pdfjsLib.GlobalWorkerOptions.workerSrc = 'lib/pdf.worker.min.js');
  }
  return pdfjsReadyP;
}
async function openPdfjs(bytes) {
  await pdfjsReady();
  return pdfjsLib.getDocument({ data: bytes.slice(), isEvalSupported: false, disableFontFace: false }).promise;
}
const loadPdfLib = bytes => PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });

/** Renderiza una página a canvas. Devuelve canvas con .pt = tamaño en puntos (ya rotado). */
async function renderPage(doc, num, { width, scale } = {}) {
  const page = await doc.getPage(num);
  const vp1 = page.getViewport({ scale: 1 });
  const s = scale ?? (width / vp1.width);
  const vp = page.getViewport({ scale: s });
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(vp.width));
  c.height = Math.max(1, Math.round(vp.height));
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  await page.render({ canvasContext: ctx, viewport: vp }).promise;
  page.cleanup();
  c.pt = { w: vp1.width, h: vp1.height };
  return c;
}
const canvasBytes = (c, type, q) => new Promise((res, rej) => c.toBlob(b => b ? b.arrayBuffer().then(a => res(new Uint8Array(a))) : rej(new Error('No se pudo generar la imagen')), type, q));

/* Miniaturas perezosas: solo se dibujan cuando la tarjeta entra en pantalla */
const thumbObserver = new IntersectionObserver(entries => {
  for (const en of entries) if (en.isIntersecting) { thumbObserver.unobserve(en.target); en.target._req?.(); }
}, { rootMargin: '400px' });

class ThumbSource {
  constructor(doc) { this.doc = doc; this.cache = new Map(); this.waiting = new Map(); this.queue = []; this.running = false; }
  img(idx, rot = 0) {
    const img = el('img', { alt: '', draggable: 'false', style: rot ? `transform:rotate(${rot}deg)` : '' });
    const u = this.cache.get(idx);
    if (u) img.src = u;
    else {
      img.dataset.pending = '1';
      img._req = () => this.request(idx).then(src => { if (src) img.src = src; img.removeAttribute('data-pending'); });
      thumbObserver.observe(img);
    }
    return img;
  }
  request(idx) {
    if (this.cache.has(idx)) return Promise.resolve(this.cache.get(idx));
    if (!this.waiting.has(idx)) {
      this.waiting.set(idx, new Promise(res => this.queue.push({ idx, res })));
      this.pump();
    }
    return this.waiting.get(idx);
  }
  async pump() {
    if (this.running) return;
    this.running = true;
    while (this.queue.length && !this.destroyed) {
      const { idx, res } = this.queue.shift();
      try {
        const c = await renderPage(this.doc, idx + 1, { width: 240 });
        const u = c.toDataURL('image/jpeg', 0.78);
        c.width = 0;
        this.cache.set(idx, u);
        res(u);
      } catch { res(''); }
    }
    this.running = false;
  }
  destroy() { this.destroyed = true; this.doc.destroy(); }
}

/** Abre un PDF para mostrarlo (pdf.js) y guarda los bytes para editarlo (pdf-lib). */
async function openSource(file, ctx) {
  const bytes = await readBytes(file);
  const doc = await openPdfjs(bytes);
  const src = { id: uid(), name: file.name, size: file.size, bytes, n: doc.numPages, thumbs: new ThumbSource(doc) };
  ctx.cleanup(() => src.thumbs.destroy());
  return src;
}

/* Rangos de páginas "1-3, 5, 8-" → [[0,1,2],[4],[7..n-1]] (índices base 0) */
function parseRanges(str, total) {
  const groups = [];
  for (const part of str.split(/[,;]+/).map(s => s.trim()).filter(Boolean)) {
    let a, b;
    const m = part.match(/^(\d*)\s*-\s*(\d*)$/);
    if (m && (m[1] || m[2])) { a = m[1] ? +m[1] : 1; b = m[2] ? +m[2] : total; }
    else if (/^\d+$/.test(part)) a = b = +part;
    else throw new Error(`Rango no válido: “${part}”`);
    if (a < 1 || b > total || a > b) throw new Error(`“${part}” está fuera de 1–${total}`);
    const g = [];
    for (let i = a; i <= b; i++) g.push(i - 1);
    groups.push(g);
  }
  if (!groups.length) throw new Error('Escribe al menos una página o rango');
  return groups;
}
function toRanges(indices) {
  const s = [...new Set(indices)].sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i < s.length; i++) {
    let j = i;
    while (j + 1 < s.length && s[j + 1] === s[j] + 1) j++;
    out.push(i === j ? `${s[i] + 1}` : `${s[i] + 1}-${s[j] + 1}`);
    i = j;
  }
  return out.join(', ');
}

/** Construye un PDF nuevo a partir de una lista de páginas [{src, idx, rot}] */
async function buildPdf(list, sources) {
  const out = await PDFDocument.create();
  const bySrc = new Map();
  list.forEach((p, i) => { if (!bySrc.has(p.src)) bySrc.set(p.src, []); bySrc.get(p.src).push(i); });
  const copied = new Array(list.length);
  for (const [s, idxs] of bySrc) {
    busy.set(`Copiando páginas de ${sources[s].name}…`);
    const doc = await loadPdfLib(sources[s].bytes);
    const pages = await out.copyPages(doc, idxs.map(i => list[i].idx));
    idxs.forEach((pi, k) => { copied[pi] = pages[k]; });
  }
  list.forEach((p, i) => {
    const pg = copied[i];
    if (p.rot) pg.setRotation(degrees((((pg.getRotation().angle + p.rot) % 360) + 360) % 360));
    out.addPage(pg);
  });
  busy.set('Guardando PDF…');
  return out.save({ useObjectStreams: true });
}

/* Coordenadas "visuales" (como se ve la página) → coordenadas reales, respetando /Rotate */
function visualFrame(page) {
  const box = page.getCropBox();
  const r = (((page.getRotation().angle) % 360) + 360) % 360;
  const W = box.width, H = box.height;
  const sw = r === 90 || r === 270;
  return {
    vw: sw ? H : W, vh: sw ? W : H, r,
    map(u, v) {
      let x, y;
      if (r === 90) { x = W - v; y = u; }
      else if (r === 180) { x = W - u; y = H - v; }
      else if (r === 270) { x = v; y = H - u; }
      else { x = u; y = v; }
      return { x: x + box.x, y: y + box.y };
    },
  };
}
function hexColor(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

/* ---------- ocupado, avisos y errores ---------- */
const busy = {
  show(m) { $('#busy').hidden = false; $('#busy-msg').textContent = m; },
  set(m) { $('#busy-msg').textContent = m; },
  hide() { $('#busy').hidden = true; },
};
function toast(msg, type = 'ok', ms = 5000) {
  const t = el('div', { class: 'toast ' + type, role: type === 'error' ? 'alert' : 'status' }, msg);
  $('#toasts').append(t);
  setTimeout(() => t.remove(), ms);
}
function friendlyError(e) {
  const m = String(e?.message || e);
  if (e?.name === 'UnlockError') return m;
  if (e?.name === 'PasswordException' || /encrypt|password/i.test(m)) return 'El PDF está protegido con contraseña. Quítasela primero con la herramienta “Desbloquear PDF”.';
  if (e?.name === 'InvalidPDFException' || /Invalid PDF|No PDF header|Failed to parse/i.test(m)) return 'El archivo no parece un PDF válido o está dañado.';
  if (/WinAnsi cannot encode/i.test(m)) return 'El texto tiene caracteres que la fuente no admite (por ejemplo emojis).';
  return m;
}
let isBusy = false;
async function run(msg, fn) {
  if (isBusy) return;
  isBusy = true;
  busy.show(msg);
  await tick();
  try { return await fn(); }
  catch (e) { console.error(e); toast(friendlyError(e), 'error', 8000); }
  finally { busy.hide(); isBusy = false; }
}

/* ---------- componentes ---------- */
function filePicker(accept, multiple, onFiles) {
  const input = el('input', { type: 'file', accept, hidden: true });
  input.multiple = multiple;
  input.addEventListener('change', () => { const f = [...input.files]; input.value = ''; if (f.length) onFiles(f); });
  document.body.append(input);
  return input;
}
function dropzone({ accept, multiple, label, onFiles }) {
  const input = filePicker(accept, multiple, onFiles);
  return el('div', {
    class: 'dropzone', tabindex: '0', role: 'button',
    onclick: () => input.click(),
    onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } },
  }, icon('upload'), el('strong', {}, label), el('span', {}, 'o arrástralos y suéltalos aquí'));
}
function addTile(accept, multiple, label, onFiles) {
  const input = filePicker(accept, multiple, onFiles);
  return el('button', { class: 'add-tile', onclick: () => input.click() }, icon('plus'), label);
}
function pickerButton(accept, multiple, label, onFiles, iconName = 'plus') {
  const input = filePicker(accept, multiple, onFiles);
  return el('button', { class: 'btn', onclick: () => input.click() }, icon(iconName), label);
}

function card({ idx, media, title, sub, actions = [], selected, badge, onClick, draggable }) {
  const c = el('div', {
    class: 'card' + (selected ? ' selected' : '') + (onClick ? ' clickable' : ''),
    'data-idx': String(idx), draggable: draggable ? 'true' : 'false',
    onclick: onClick || null,
  });
  c.append(el('div', { class: 'thumb' }, media));
  if (badge) c.append(el('span', { class: 'badge' }, badge));
  if (actions.length) {
    const bar = el('div', { class: 'card-actions' });
    for (const [ic, label, fn, disabled, danger] of actions) {
      bar.append(el('button', {
        class: 'icon-btn' + (danger ? ' danger' : ''), title: label, 'aria-label': label, disabled: !!disabled,
        onclick: e => { e.stopPropagation(); fn(); },
      }, icon(ic)));
    }
    c.append(bar);
  }
  c.append(el('div', { class: 'card-title', title }, title));
  if (sub) c.append(el('div', { class: 'card-sub', title: sub }, sub));
  return c;
}

/** Reordenar arrastrando dentro de un contenedor */
function sortable(container, getArr, onChange) {
  let from = null;
  const clear = () => container.querySelectorAll('.drop-before,.drop-after,.dragging').forEach(n => n.classList.remove('drop-before', 'drop-after', 'dragging'));
  const side = (it, e) => { const r = it.getBoundingClientRect(); return e.clientX < r.left + r.width / 2; };
  container.addEventListener('dragstart', e => {
    const it = e.target.closest?.('[data-idx]');
    if (!it) return;
    from = +it.dataset.idx;
    it.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('application/x-pdflocal', String(from));
  });
  container.addEventListener('dragover', e => {
    if (from === null) return;
    e.preventDefault();
    e.stopPropagation();
    container.querySelectorAll('.drop-before,.drop-after').forEach(n => n.classList.remove('drop-before', 'drop-after'));
    const it = e.target.closest?.('[data-idx]');
    if (it && +it.dataset.idx !== from) it.classList.add(side(it, e) ? 'drop-before' : 'drop-after');
  });
  container.addEventListener('drop', e => {
    if (from === null) return;
    e.preventDefault();
    e.stopPropagation();
    const it = e.target.closest?.('[data-idx]');
    if (it) {
      let to = +it.dataset.idx + (side(it, e) ? 0 : 1);
      const arr = getArr();
      const [m] = arr.splice(from, 1);
      if (to > from) to--;
      arr.splice(to, 0, m);
    }
    from = null;
    clear();
    onChange();
  });
  container.addEventListener('dragend', () => { from = null; clear(); });
}

function panel(title, children, actionLabel, onAction) {
  return el('aside', { class: 'panel' },
    el('h2', {}, title),
    ...children,
    actionLabel ? el('button', { class: 'btn primary big', onclick: onAction }, actionLabel) : null);
}
function field(label, input, hint) {
  return el('label', { class: 'field' }, el('span', { class: 'field-label' }, label), input, hint ? el('small', { class: 'hint' }, hint) : null);
}
function textInput(value, onInput, placeholder = '') {
  const i = el('input', { type: 'text', placeholder, spellcheck: 'false' });
  i.value = value;
  i.addEventListener('input', () => onInput(i.value, i));
  return i;
}
function numberInput(value, onInput, min = 1, max = 9999) {
  const i = el('input', { type: 'number', min: String(min), max: String(max) });
  i.value = value;
  i.addEventListener('input', () => onInput(+i.value, i));
  return i;
}
function selectInput(options, value, onChange) {
  const s = el('select', {}, options.map(([v, l]) => { const o = el('option', { value: v }, l); if (v === value) o.selected = true; return o; }));
  s.addEventListener('change', () => onChange(s.value));
  return s;
}
function optionGroup(name, options, value, onChange) {
  return el('div', { class: 'options', role: 'radiogroup' }, options.map(([v, label, desc]) => {
    const r = el('input', { type: 'radio', name });
    r.checked = v === value;
    r.addEventListener('change', () => r.checked && onChange(v));
    return el('label', { class: 'option' }, r, el('div', {}, el('b', {}, label), desc ? el('small', {}, desc) : null));
  }));
}
function checkbox(label, checked, onChange) {
  const c = el('input', { type: 'checkbox' });
  c.checked = checked;
  c.addEventListener('change', () => onChange(c.checked));
  return el('label', { class: 'check' }, c, label);
}
function fileChip(src, onChange) {
  return el('div', { class: 'file-chip' },
    el('div', {}, el('b', { title: src.name }, src.name), el('small', {}, `${src.n} páginas · ${fmtSize(src.size)}`)),
    pickerButton(PDF_ACCEPT, false, 'Cambiar', onChange, 'swap'));
}

/** Herramientas de un solo PDF: zona de carga hasta que se elija el archivo */
function singlePdfTool(root, ctx, { label = 'Selecciona un PDF', view }) {
  const st = { src: null };
  async function load(list) {
    const f = list.find(isPdf);
    if (!f) return toast('Selecciona un archivo PDF', 'error');
    await run(`Abriendo ${f.name}…`, async () => {
      const src = await openSource(f, ctx);
      st.src?.thumbs.destroy();
      st.src = src;
    });
    draw();
  }
  function draw() {
    root.replaceChildren();
    if (!st.src) root.append(dropzone({ accept: PDF_ACCEPT, multiple: false, label, onFiles: load }));
    else view(st.src, load, draw);
  }
  ctx.onFiles = load;
  draw();
}

/* ========== HERRAMIENTAS ========== */

/* --- Unir --- */
function mountMerge(root, ctx) {
  const files = [];
  let name = 'unido.pdf';
  async function add(list) {
    const pdfs = list.filter(isPdf);
    if (!pdfs.length) return toast('Selecciona archivos PDF', 'error');
    await run('Leyendo archivos…', async () => {
      for (const f of pdfs) {
        busy.set(`Leyendo ${f.name}…`);
        try { files.push(await openSource(f, ctx)); }
        catch (e) { toast(`${f.name}: ${friendlyError(e)}`, 'error', 8000); }
      }
    });
    draw();
  }
  ctx.onFiles = add;
  function draw() {
    root.replaceChildren();
    if (!files.length) {
      root.append(dropzone({ accept: PDF_ACCEPT, multiple: true, label: 'Selecciona los PDF que quieres unir', onFiles: add }));
      return;
    }
    const grid = el('div', { class: 'grid' });
    files.forEach((f, i) => grid.append(card({
      idx: i, media: f.thumbs.img(0), title: f.name, sub: `${f.n} pág. · ${fmtSize(f.size)}`, draggable: true, badge: String(i + 1),
      actions: [
        ['left', 'Mover antes', () => { [files[i - 1], files[i]] = [files[i], files[i - 1]]; draw(); }, i === 0],
        ['right', 'Mover después', () => { [files[i + 1], files[i]] = [files[i], files[i + 1]]; draw(); }, i === files.length - 1],
        ['trash', 'Quitar', () => { files.splice(i, 1)[0].thumbs.destroy(); draw(); }, false, true],
      ],
    })));
    grid.append(addTile(PDF_ACCEPT, true, 'Añadir PDF', add));
    sortable(grid, () => files, draw);
    const total = files.reduce((a, f) => a + f.n, 0);
    root.append(el('div', { class: 'workspace' }, grid, panel('Unir PDF', [
      el('p', { class: 'hint' }, `${files.length} archivo${files.length === 1 ? '' : 's'} · ${total} páginas en total. Arrastra las tarjetas para cambiar el orden.`),
      field('Nombre del archivo final', textInput(name, v => { name = v; })),
      el('p', { class: 'hint' }, '¿Quieres mover páginas sueltas entre archivos? Usa “Organizar páginas”.'),
    ], 'Unir PDF', () => {
      if (files.length < 2) return toast('Añade al menos dos PDF', 'error');
      run('Uniendo…', async () => {
        const list = [];
        files.forEach((f, s) => { for (let i = 0; i < f.n; i++) list.push({ src: s, idx: i }); });
        const bytes = await buildPdf(list, files);
        download(bytes, safeName(name));
        toast(`Listo: ${total} páginas unidas (${fmtSize(bytes.length)})`);
      });
    })));
  }
  draw();
}

/* --- Organizar (mover, rotar, eliminar, duplicar, combinar) --- */
function mountOrganize(root, ctx) {
  const sources = [];
  let pages = [];
  const sel = new Set();
  let last = null;
  let name = '';
  async function add(list) {
    const pdfs = list.filter(isPdf);
    if (!pdfs.length) return toast('Selecciona archivos PDF', 'error');
    await run('Abriendo…', async () => {
      for (const f of pdfs) {
        busy.set(`Abriendo ${f.name}…`);
        try {
          const src = await openSource(f, ctx);
          const s = sources.push(src) - 1;
          for (let i = 0; i < src.n; i++) pages.push({ id: uid(), src: s, idx: i, rot: 0 });
          if (!name) name = baseName(f.name) + '-organizado.pdf';
        } catch (e) { toast(`${f.name}: ${friendlyError(e)}`, 'error', 8000); }
      }
    });
    draw();
  }
  ctx.onFiles = add;
  const targets = () => sel.size ? pages.filter(p => sel.has(p.id)) : pages;
  const rotate = (list, d) => { list.forEach(p => { p.rot = (p.rot + d + 360) % 360; }); draw(); };
  function removeSel() {
    if (!sel.size) return toast('Selecciona primero las páginas a eliminar (clic sobre ellas)', 'warn');
    if (sel.size === pages.length) return toast('No puedes eliminar todas las páginas', 'error');
    pages = pages.filter(p => !sel.has(p.id));
    sel.clear();
    draw();
  }
  ctx.on(document, 'keydown', e => {
    if ((e.key === 'Delete' || e.key === 'Backspace') && sel.size && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName)) { e.preventDefault(); removeSel(); }
  });
  function click(i, e) {
    const id = pages[i].id;
    if (e.shiftKey && last !== null) {
      const a = Math.min(last, i), b = Math.max(last, i);
      for (let k = a; k <= b; k++) sel.add(pages[k].id);
    } else if (sel.has(id)) sel.delete(id);
    else sel.add(id);
    last = i;
    draw();
  }
  function draw() {
    root.replaceChildren();
    if (!pages.length) {
      root.append(dropzone({ accept: PDF_ACCEPT, multiple: true, label: 'Selecciona uno o varios PDF', onFiles: add }));
      return;
    }
    const multi = sources.length > 1;
    const grid = el('div', { class: 'grid' });
    pages.forEach((p, i) => {
      const src = sources[p.src];
      grid.append(card({
        idx: i, media: src.thumbs.img(p.idx, p.rot), title: `${i + 1}`, draggable: true,
        sub: multi ? `${src.name} · p. ${p.idx + 1}` : (p.idx !== i ? `original p. ${p.idx + 1}` : ''),
        selected: sel.has(p.id), onClick: e => click(i, e),
        actions: [
          ['rotccw', 'Girar a la izquierda', () => rotate([p], -90)],
          ['rotcw', 'Girar a la derecha', () => rotate([p], 90)],
          ['copy', 'Duplicar', () => { pages.splice(i + 1, 0, { ...p, id: uid() }); draw(); }],
          ['trash', 'Eliminar', () => { if (pages.length === 1) return toast('Debe quedar al menos una página', 'error'); sel.delete(p.id); pages.splice(i, 1); draw(); }, false, true],
        ],
      }));
    });
    sortable(grid, () => pages, draw);
    const scope = sel.size ? `selección (${sel.size})` : 'todas';
    root.append(el('div', { class: 'workspace' }, grid, panel('Organizar páginas', [
      el('p', { class: 'hint' }, `${pages.length} páginas. Arrastra para mover · clic para seleccionar (Mayús + clic para un rango) · Supr para eliminar.`),
      el('h3', {}, sel.size ? `Selección: ${sel.size}` : 'Todas las páginas'),
      el('div', { class: 'row' },
        el('button', { class: 'btn', onclick: () => { pages.forEach(p => sel.add(p.id)); draw(); } }, 'Seleccionar todo'),
        el('button', { class: 'btn', disabled: !sel.size, onclick: () => { sel.clear(); draw(); } }, 'Quitar selección')),
      el('div', { class: 'row' },
        el('button', { class: 'btn', onclick: () => rotate(targets(), -90) }, icon('rotccw'), 'Girar'),
        el('button', { class: 'btn', onclick: () => rotate(targets(), 90) }, icon('rotcw'), 'Girar')),
      el('div', { class: 'row' },
        el('button', { class: 'btn danger', disabled: !sel.size, onclick: removeSel }, icon('trash'), 'Eliminar selección')),
      el('div', { class: 'row' },
        el('button', { class: 'btn', onclick: () => { pages.reverse(); draw(); } }, icon('swap'), 'Invertir orden')),
      el('h3', {}, 'Archivo'),
      pickerButton(PDF_ACCEPT, true, 'Añadir otro PDF', add),
      field('Nombre del archivo final', textInput(name, v => { name = v; })),
      el('p', { class: 'hint' }, `Los giros se aplican a: ${scope}.`),
    ], 'Guardar PDF', () => run('Generando PDF…', async () => {
      const bytes = await buildPdf(pages, sources);
      download(bytes, safeName(name));
      toast(`Listo: ${pages.length} páginas (${fmtSize(bytes.length)})`);
    }))));
  }
  draw();
}

/* --- Dividir --- */
function mountSplit(root, ctx) {
  let mode = 'ranges', ranges = '', every = 1;
  singlePdfTool(root, ctx, {
    label: 'Selecciona el PDF que quieres dividir',
    view(src, load, redraw) {
      if (!ranges) ranges = src.n > 1 ? `1-${Math.ceil(src.n / 2)}, ${Math.ceil(src.n / 2) + 1}-${src.n}` : '1';
      const groups = () => {
        if (mode === 'ranges') return parseRanges(ranges, src.n);
        const n = mode === 'each' ? 1 : Math.max(1, Math.floor(every) || 1);
        const g = [];
        for (let i = 0; i < src.n; i += n) g.push(Array.from({ length: Math.min(n, src.n - i) }, (_, k) => i + k));
        return g;
      };
      const gridWrap = el('div');
      const info = el('p', { class: 'hint' });
      let rangeInput;
      function drawGrid() {
        let gs = [], err = null;
        try { gs = groups(); } catch (e) { err = e.message; }
        rangeInput?.classList.toggle('invalid', !!err);
        info.textContent = err || `Se crearán ${gs.length} archivo${gs.length === 1 ? '' : 's'}${gs.length > 1 ? ' (en un ZIP)' : ''}.`;
        const label = new Map();
        gs.forEach((g, k) => g.forEach(i => { if (!label.has(i)) label.set(i, String(k + 1)); }));
        const grid = el('div', { class: 'grid' });
        for (let i = 0; i < src.n; i++) {
          grid.append(card({ idx: i, media: src.thumbs.img(i), title: `Página ${i + 1}`, selected: label.has(i), badge: label.has(i) ? `Archivo ${label.get(i)}` : null }));
        }
        gridWrap.replaceChildren(grid);
      }
      rangeInput = textInput(ranges, v => { ranges = v; drawGrid(); }, 'ej. 1-3, 4-7, 8');
      const opts = [];
      if (mode === 'ranges') opts.push(field('Rangos (cada uno será un PDF)', rangeInput, 'Separa con comas. “5-” significa de la 5 al final.'));
      if (mode === 'every') opts.push(field('Páginas por archivo', numberInput(every, v => { every = v; drawGrid(); }, 1, src.n)));
      root.append(el('div', { class: 'workspace' }, gridWrap, panel('Dividir PDF', [
        fileChip(src, load),
        optionGroup('split-mode', [
          ['ranges', 'Por rangos', 'Tú decides qué páginas va en cada archivo'],
          ['every', 'Cada N páginas', 'Bloques fijos del mismo tamaño'],
          ['each', 'Una página por archivo', 'Separa todas las páginas'],
        ], mode, v => { mode = v; redraw(); }),
        ...opts,
        info,
      ], 'Dividir PDF', () => {
        let gs;
        try { gs = groups(); } catch (e) { return toast(e.message, 'error'); }
        run('Dividiendo…', async () => {
          const doc = await loadPdfLib(src.bytes);
          const base = baseName(src.name);
          const outs = [];
          for (const [k, g] of gs.entries()) {
            busy.set(`Creando archivo ${k + 1} de ${gs.length}…`);
            const out = await PDFDocument.create();
            (await out.copyPages(doc, g)).forEach(p => out.addPage(p));
            outs.push({ name: `${base}-${toRanges(g).replace(/, /g, '_')}.pdf`, bytes: await out.save({ useObjectStreams: true }) });
            await tick();
          }
          await deliver(outs, base + '-dividido');
          toast(`Listo: ${outs.length} archivo${outs.length === 1 ? '' : 's'}`);
        });
      })));
      drawGrid();
    },
  });
}

/* --- Extraer / Eliminar páginas (selección visual) --- */
function mountPick(root, ctx, mode) {
  const extract = mode === 'extract';
  let separate = false;
  singlePdfTool(root, ctx, {
    label: extract ? 'Selecciona el PDF del que quieres extraer páginas' : 'Selecciona el PDF del que quieres eliminar páginas',
    view(src, load) {
      const sel = new Set();
      let last = null;
      const info = el('p', { class: 'hint' });
      const grid = el('div', { class: 'grid' + (extract ? '' : ' mode-remove') });
      const input = textInput('', v => {
        sel.clear();
        try { if (v.trim()) parseRanges(v, src.n).flat().forEach(i => sel.add(i)); input.classList.remove('invalid'); }
        catch { input.classList.add('invalid'); }
        sync(false);
      }, 'ej. 1, 3, 5-8');
      function sync(updateText = true) {
        [...grid.children].forEach((c, i) => c.classList.toggle('selected', sel.has(i)));
        if (updateText) { input.value = toRanges([...sel]); input.classList.remove('invalid'); }
        info.textContent = sel.size
          ? (extract ? `${sel.size} página(s) a extraer.` : `${sel.size} página(s) a eliminar · quedan ${src.n - sel.size}.`)
          : 'Haz clic en las páginas o escribe los números.';
      }
      for (let i = 0; i < src.n; i++) {
        grid.append(card({
          idx: i, media: src.thumbs.img(i), title: `Página ${i + 1}`,
          onClick: e => {
            if (e.shiftKey && last !== null) { for (let k = Math.min(last, i); k <= Math.max(last, i); k++) sel.add(k); }
            else sel.has(i) ? sel.delete(i) : sel.add(i);
            last = i;
            sync();
          },
        }));
      }
      root.append(el('div', { class: 'workspace' }, grid, panel(extract ? 'Extraer páginas' : 'Eliminar páginas', [
        fileChip(src, load),
        field(extract ? 'Páginas a extraer' : 'Páginas a eliminar', input),
        el('div', { class: 'row' },
          el('button', { class: 'btn', onclick: () => { for (let i = 0; i < src.n; i++) sel.add(i); sync(); } }, 'Todas'),
          el('button', { class: 'btn', onclick: () => { const all = new Set(sel); sel.clear(); for (let i = 0; i < src.n; i++) if (!all.has(i)) sel.add(i); sync(); } }, 'Invertir'),
          el('button', { class: 'btn', onclick: () => { sel.clear(); sync(); } }, 'Ninguna')),
        extract ? checkbox('Guardar cada página como un PDF aparte', separate, v => { separate = v; }) : null,
        info,
      ], extract ? 'Extraer páginas' : 'Eliminar páginas', () => {
        if (!sel.size) return toast('No has seleccionado páginas', 'error');
        const keep = extract ? [...sel].sort((a, b) => a - b) : [...Array(src.n).keys()].filter(i => !sel.has(i));
        if (!keep.length) return toast('No puedes eliminar todas las páginas', 'error');
        run('Procesando…', async () => {
          const base = baseName(src.name);
          if (extract && separate) {
            const doc = await loadPdfLib(src.bytes);
            const outs = [];
            for (const i of keep) {
              busy.set(`Página ${i + 1}…`);
              const out = await PDFDocument.create();
              out.addPage((await out.copyPages(doc, [i]))[0]);
              outs.push({ name: `${base}-p${i + 1}.pdf`, bytes: await out.save() });
            }
            await deliver(outs, base + '-paginas');
          } else {
            const bytes = await buildPdf(keep.map(i => ({ src: 0, idx: i })), [src]);
            download(bytes, `${base}-${extract ? 'extraido' : 'editado'}.pdf`);
          }
          toast(extract ? `Listo: ${keep.length} página(s) extraídas` : `Listo: quedan ${keep.length} páginas`);
        });
      })));
      sync();
    },
  });
}

/* --- Rotar --- */
function mountRotate(root, ctx) {
  const files = [];
  let angle = 90;
  async function add(list) {
    const pdfs = list.filter(isPdf);
    if (!pdfs.length) return toast('Selecciona archivos PDF', 'error');
    await run('Leyendo archivos…', async () => {
      for (const f of pdfs) {
        try { files.push(await openSource(f, ctx)); } catch (e) { toast(`${f.name}: ${friendlyError(e)}`, 'error', 8000); }
      }
    });
    draw();
  }
  ctx.onFiles = add;
  function draw() {
    root.replaceChildren();
    if (!files.length) {
      root.append(dropzone({ accept: PDF_ACCEPT, multiple: true, label: 'Selecciona los PDF que quieres girar', onFiles: add }));
      return;
    }
    const grid = el('div', { class: 'grid' });
    files.forEach((f, i) => grid.append(card({
      idx: i, media: f.thumbs.img(0, angle), title: f.name, sub: `${f.n} pág.`,
      actions: [['trash', 'Quitar', () => { files.splice(i, 1)[0].thumbs.destroy(); draw(); }, false, true]],
    })));
    grid.append(addTile(PDF_ACCEPT, true, 'Añadir PDF', add));
    const turn = d => { angle = (angle + d + 360) % 360; draw(); };
    root.append(el('div', { class: 'workspace' }, grid, panel('Rotar PDF', [
      el('p', { class: 'hint' }, 'Gira todas las páginas de cada archivo. Para girar páginas sueltas usa “Organizar páginas”.'),
      el('div', { class: 'row' },
        el('button', { class: 'btn', onclick: () => turn(-90) }, icon('rotccw'), 'Izquierda'),
        el('button', { class: 'btn', onclick: () => turn(90) }, icon('rotcw'), 'Derecha')),
      el('p', { class: 'hint' }, `Giro actual: ${angle}°`),
    ], 'Rotar PDF', () => {
      if (!angle) return toast('Elige un giro distinto de 0°', 'error');
      run('Rotando…', async () => {
        const outs = [];
        for (const f of files) {
          busy.set(`Rotando ${f.name}…`);
          const doc = await loadPdfLib(f.bytes);
          doc.getPages().forEach(p => p.setRotation(degrees((p.getRotation().angle + angle) % 360)));
          outs.push({ name: `${baseName(f.name)}-rotado.pdf`, bytes: await doc.save() });
        }
        await deliver(outs, 'pdf-rotados');
        toast('Listo');
      });
    })));
  }
  draw();
}

/* --- Comprimir --- */
function mountCompress(root, ctx) {
  let level = 'medium';
  const LEVELS = {
    lossless: null,
    low: { dpi: 150, q: 0.8 },
    medium: { dpi: 110, q: 0.65 },
    high: { dpi: 80, q: 0.5 },
  };
  singlePdfTool(root, ctx, {
    label: 'Selecciona el PDF que quieres comprimir',
    view(src, load) {
      root.append(el('div', { class: 'workspace' },
        el('div', { class: 'grid' }, card({ idx: 0, media: src.thumbs.img(0), title: src.name, sub: `${src.n} pág. · ${fmtSize(src.size)}` })),
        panel('Comprimir PDF', [
          fileChip(src, load),
          optionGroup('level', [
            ['lossless', 'Sin pérdida', 'Optimiza la estructura. Conserva texto seleccionable; reduce poco.'],
            ['low', 'Compresión baja', '150 ppp · buena calidad'],
            ['medium', 'Compresión recomendada', '110 ppp · equilibrio calidad/tamaño'],
            ['high', 'Compresión alta', '80 ppp · archivo mínimo'],
          ], level, v => { level = v; }),
          el('p', { class: 'hint' }, 'Los niveles baja/recomendada/alta convierten cada página en imagen: el texto deja de ser seleccionable. Ideal para escaneos.'),
        ], 'Comprimir PDF', () => run('Comprimiendo…', async () => {
          let bytes;
          const cfg = LEVELS[level];
          if (!cfg) {
            const doc = await loadPdfLib(src.bytes);
            bytes = await doc.save({ useObjectStreams: true });
          } else {
            const out = await PDFDocument.create();
            for (let n = 1; n <= src.n; n++) {
              busy.set(`Comprimiendo página ${n} de ${src.n}…`);
              const c = await renderPage(src.thumbs.doc, n, { scale: cfg.dpi / 72 });
              const img = await out.embedJpg(await canvasBytes(c, 'image/jpeg', cfg.q));
              const page = out.addPage([c.pt.w, c.pt.h]);
              page.drawImage(img, { x: 0, y: 0, width: c.pt.w, height: c.pt.h });
              c.width = 0;
              await tick();
            }
            bytes = await out.save({ useObjectStreams: true });
          }
          const pct = Math.round((1 - bytes.length / src.size) * 100);
          if (bytes.length >= src.size) {
            toast(`No se pudo reducir (resultado ${fmtSize(bytes.length)} vs. original ${fmtSize(src.size)}). Prueba un nivel más alto; tu archivo ya está bastante optimizado.`, 'warn', 9000);
            return;
          }
          download(bytes, `${baseName(src.name)}-comprimido.pdf`);
          toast(`Listo: ${fmtSize(src.size)} → ${fmtSize(bytes.length)} (−${pct} %)`);
        }))));
    },
  });
}

/* --- PDF a imagen --- */
function mountToImage(root, ctx) {
  let fmt = 'jpg', dpi = '150', range = '';
  singlePdfTool(root, ctx, {
    label: 'Selecciona el PDF que quieres convertir a imágenes',
    view(src, load) {
      const rInput = textInput(range, v => { range = v; }, `todas (1-${src.n})`);
      const grid = el('div', { class: 'grid' });
      for (let i = 0; i < src.n; i++) grid.append(card({ idx: i, media: src.thumbs.img(i), title: `Página ${i + 1}` }));
      root.append(el('div', { class: 'workspace' }, grid, panel('PDF a imagen', [
        fileChip(src, load),
        field('Formato', selectInput([['jpg', 'JPG (más liviano)'], ['png', 'PNG (sin pérdida)']], fmt, v => { fmt = v; })),
        field('Resolución', selectInput([['72', '72 ppp · pantalla'], ['150', '150 ppp · normal'], ['200', '200 ppp · alta'], ['300', '300 ppp · impresión']], dpi, v => { dpi = v; })),
        field('Páginas', rInput, 'Vacío = todas. Ej. 1-3, 7'),
      ], 'Convertir', () => {
        let idx;
        try { idx = range.trim() ? [...new Set(parseRanges(range, src.n).flat())] : [...Array(src.n).keys()]; }
        catch (e) { return toast(e.message, 'error'); }
        run('Convirtiendo…', async () => {
          const base = baseName(src.name);
          const type = fmt === 'png' ? 'image/png' : 'image/jpeg';
          const outs = [];
          for (const [k, i] of idx.entries()) {
            busy.set(`Página ${i + 1} (${k + 1} de ${idx.length})…`);
            const c = await renderPage(src.thumbs.doc, i + 1, { scale: +dpi / 72 });
            outs.push({ name: `${base}-${String(i + 1).padStart(String(src.n).length, '0')}.${fmt}`, bytes: await canvasBytes(c, type, 0.9), type });
            c.width = 0;
            await tick();
          }
          await deliver(outs, base + '-imagenes');
          toast(`Listo: ${outs.length} imagen(es)`);
        });
      })));
    },
  });
}

/* --- Imagen a PDF --- */
function mountFromImages(root, ctx) {
  const imgs = [];
  let size = 'fit', orient = 'auto', margin = '0', name = 'imagenes.pdf';
  ctx.cleanup(() => imgs.forEach(i => URL.revokeObjectURL(i.url)));
  function add(list) {
    const files = list.filter(isImage);
    if (!files.length) return toast('Selecciona imágenes (JPG, PNG, WEBP…)', 'error');
    for (const f of files) imgs.push({ file: f, url: URL.createObjectURL(f) });
    draw();
  }
  ctx.onFiles = add;
  async function decode(file) {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const c = document.createElement('canvas');
    c.width = bmp.width; c.height = bmp.height;
    const g = c.getContext('2d');
    if (file.type !== 'image/png') { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); }
    g.drawImage(bmp, 0, 0);
    bmp.close?.();
    return c;
  }
  function draw() {
    root.replaceChildren();
    if (!imgs.length) {
      root.append(dropzone({ accept: IMG_ACCEPT, multiple: true, label: 'Selecciona las imágenes', onFiles: add }));
      return;
    }
    const grid = el('div', { class: 'grid' });
    imgs.forEach((im, i) => grid.append(card({
      idx: i, media: el('img', { src: im.url, alt: '', draggable: 'false' }), title: im.file.name, sub: fmtSize(im.file.size), draggable: true, badge: String(i + 1),
      actions: [['trash', 'Quitar', () => { URL.revokeObjectURL(im.url); imgs.splice(i, 1); draw(); }, false, true]],
    })));
    grid.append(addTile(IMG_ACCEPT, true, 'Añadir imágenes', add));
    sortable(grid, () => imgs, draw);
    root.append(el('div', { class: 'workspace' }, grid, panel('Imagen a PDF', [
      el('p', { class: 'hint' }, `${imgs.length} imagen(es). Arrastra para ordenar.`),
      field('Tamaño de página', selectInput([['fit', 'Igual a la imagen'], ['a4', 'A4'], ['letter', 'Carta'], ['legal', 'Oficio (Legal)']], size, v => { size = v; })),
      field('Orientación', selectInput([['auto', 'Automática'], ['portrait', 'Vertical'], ['landscape', 'Horizontal']], orient, v => { orient = v; })),
      field('Margen', selectInput([['0', 'Sin margen'], ['20', 'Pequeño'], ['40', 'Grande']], margin, v => { margin = v; })),
      field('Nombre del archivo', textInput(name, v => { name = v; })),
    ], 'Crear PDF', () => run('Creando PDF…', async () => {
      const SIZES = { a4: [595.28, 841.89], letter: [612, 792], legal: [612, 1008] };
      const out = await PDFDocument.create();
      for (const [k, im] of imgs.entries()) {
        busy.set(`Imagen ${k + 1} de ${imgs.length}…`);
        const c = await decode(im.file);
        const png = im.file.type === 'image/png';
        const emb = png ? await out.embedPng(await canvasBytes(c, 'image/png')) : await out.embedJpg(await canvasBytes(c, 'image/jpeg', 0.92));
        const iw = c.width * 0.75, ih = c.height * 0.75; // px → pt (96 ppp)
        c.width = 0;
        const m = +margin;
        let pw, ph;
        if (size === 'fit') { pw = iw + 2 * m; ph = ih + 2 * m; }
        else {
          [pw, ph] = SIZES[size];
          const land = orient === 'landscape' || (orient === 'auto' && iw > ih);
          if (land) [pw, ph] = [ph, pw];
        }
        if (size === 'fit' && orient !== 'auto' && (orient === 'landscape') !== (pw > ph)) [pw, ph] = [ph, pw];
        const s = Math.min((pw - 2 * m) / iw, (ph - 2 * m) / ih, size === 'fit' ? 1 : Infinity);
        const w = iw * s, h = ih * s;
        out.addPage([pw, ph]).drawImage(emb, { x: (pw - w) / 2, y: (ph - h) / 2, width: w, height: h });
        await tick();
      }
      const bytes = await out.save({ useObjectStreams: true });
      download(bytes, safeName(name));
      toast(`Listo: ${imgs.length} página(s) (${fmtSize(bytes.length)})`);
    }))));
  }
  draw();
}

/* --- Numerar páginas --- */
function mountNumbers(root, ctx) {
  let pos = 'bc', fmt = 'n', start = 1, size = 11, skipFirst = false, color = '#000000';
  singlePdfTool(root, ctx, {
    label: 'Selecciona el PDF al que quieres numerar las páginas',
    view(src, load) {
      root.append(el('div', { class: 'workspace' },
        el('div', { class: 'grid' }, card({ idx: 0, media: src.thumbs.img(0), title: src.name, sub: `${src.n} pág.` })),
        panel('Numerar páginas', [
          fileChip(src, load),
          field('Posición', selectInput([
            ['bc', 'Abajo · centro'], ['br', 'Abajo · derecha'], ['bl', 'Abajo · izquierda'],
            ['tc', 'Arriba · centro'], ['tr', 'Arriba · derecha'], ['tl', 'Arriba · izquierda'],
          ], pos, v => { pos = v; })),
          field('Formato', selectInput([['n', '1'], ['n/t', '1 / 10'], ['pag', 'Página 1'], ['pagde', 'Página 1 de 10']], fmt, v => { fmt = v; })),
          el('div', { class: 'row' },
            field('Empezar en', numberInput(start, v => { start = v; }, 0)),
            field('Tamaño', numberInput(size, v => { size = v; }, 4, 72))),
          field('Color', (() => { const c = el('input', { type: 'color' }); c.value = color; c.addEventListener('input', () => { color = c.value; }); return c; })()),
          checkbox('No numerar la primera página (portada)', skipFirst, v => { skipFirst = v; }),
        ], 'Numerar', () => run('Numerando…', async () => {
          const doc = await loadPdfLib(src.bytes);
          const font = await doc.embedFont(StandardFonts.Helvetica);
          const pagesAll = doc.getPages();
          const first = skipFirst ? 1 : 0;
          const total = (pagesAll.length - first) + (Math.floor(start) || 0) - 1;
          const col = hexColor(color);
          const fs = Math.max(4, Math.min(72, size || 11));
          pagesAll.forEach((page, i) => {
            if (i < first) return;
            const n = (Math.floor(start) || 0) + (i - first);
            const text = fmt === 'n' ? `${n}` : fmt === 'n/t' ? `${n} / ${total}` : fmt === 'pag' ? `Página ${n}` : `Página ${n} de ${total}`;
            const f = visualFrame(page);
            const w = font.widthOfTextAtSize(text, fs);
            const mg = Math.max(18, fs * 2);
            const u = pos[1] === 'c' ? (f.vw - w) / 2 : pos[1] === 'r' ? f.vw - mg - w : mg;
            const v = pos[0] === 'b' ? mg - fs * 0.3 : f.vh - mg - fs * 0.7;
            page.drawText(text, { ...f.map(u, v), size: fs, font, color: col, rotate: degrees(f.r) });
          });
          download(await doc.save(), `${baseName(src.name)}-numerado.pdf`);
          toast('Listo: páginas numeradas');
        }))));
    },
  });
}

/* --- Marca de agua --- */
function mountWatermark(root, ctx) {
  let text = 'CONFIDENCIAL', size = 60, opacity = 25, angle = 45, color = '#d12b2b', range = '';
  singlePdfTool(root, ctx, {
    label: 'Selecciona el PDF al que quieres poner marca de agua',
    view(src, load) {
      const opLabel = el('span', {}, `${opacity} %`);
      const op = el('input', { type: 'range', min: '5', max: '100' });
      op.value = opacity;
      op.addEventListener('input', () => { opacity = +op.value; opLabel.textContent = `${opacity} %`; });
      const col = el('input', { type: 'color' });
      col.value = color;
      col.addEventListener('input', () => { color = col.value; });
      root.append(el('div', { class: 'workspace' },
        el('div', { class: 'grid' }, card({ idx: 0, media: src.thumbs.img(0), title: src.name, sub: `${src.n} pág.` })),
        panel('Marca de agua', [
          fileChip(src, load),
          field('Texto', textInput(text, v => { text = v; })),
          el('div', { class: 'row' },
            field('Tamaño', numberInput(size, v => { size = v; }, 8, 300)),
            field('Ángulo', selectInput([['45', '45°'], ['0', 'Horizontal'], ['-45', '−45°'], ['90', 'Vertical']], String(angle), v => { angle = +v; }))),
          field('Color', col),
          el('label', { class: 'field' }, el('span', { class: 'field-label' }, 'Opacidad ', opLabel), op),
          field('Páginas', textInput(range, v => { range = v; }, `todas (1-${src.n})`), 'Vacío = todas'),
        ], 'Aplicar marca de agua', () => {
          if (!text.trim()) return toast('Escribe el texto de la marca de agua', 'error');
          let only;
          try { only = range.trim() ? new Set(parseRanges(range, src.n).flat()) : null; } catch (e) { return toast(e.message, 'error'); }
          run('Aplicando…', async () => {
            const doc = await loadPdfLib(src.bytes);
            const font = await doc.embedFont(StandardFonts.HelveticaBold);
            const fs = Math.max(8, Math.min(300, size || 60));
            const w = font.widthOfTextAtSize(text, fs), h = fs * 0.7;
            const th = angle * Math.PI / 180;
            doc.getPages().forEach((page, i) => {
              if (only && !only.has(i)) return;
              const f = visualFrame(page);
              const u = f.vw / 2 - (w / 2) * Math.cos(th) + (h / 2) * Math.sin(th);
              const v = f.vh / 2 - (w / 2) * Math.sin(th) - (h / 2) * Math.cos(th);
              page.drawText(text, { ...f.map(u, v), size: fs, font, color: hexColor(color), opacity: opacity / 100, rotate: degrees(f.r + angle) });
            });
            download(await doc.save(), `${baseName(src.name)}-marca.pdf`);
            toast('Listo: marca de agua aplicada');
          });
        })));
    },
  });
}

/* --- Desbloquear (quitar contraseña) --- */
function mountUnlock(root, ctx) {
  const files = [];
  let password = '', show = false;
  const STATUS = {
    locked: 'Pide contraseña para abrirse',
    restricted: 'Sin contraseña de apertura · con restricciones',
  };
  async function add(list) {
    const pdfs = list.filter(isPdf);
    if (!pdfs.length) return toast('Selecciona archivos PDF', 'error');
    await run('Revisando archivos…', async () => {
      for (const f of pdfs) {
        try {
          const bytes = await readBytes(f);
          const info = await PdfUnlock.inspect(bytes);
          if (info.status === 'plain') { toast(`${f.name} no está protegido: ya puedes usarlo en las demás herramientas.`, 'warn', 7000); continue; }
          files.push({ name: f.name, size: f.size, bytes, info });
        } catch (e) { toast(`${f.name}: ${friendlyError(e)}`, 'error', 8000); }
      }
    });
    draw();
  }
  ctx.onFiles = add;

  async function unlockAll() {
    const needsPw = files.some(f => f.info.status === 'locked');
    if (needsPw && !password) { toast('Escribe la contraseña del PDF', 'error'); $('#unlock-pw')?.focus(); return; }
    await run('Desbloqueando…', async () => {
      const outs = [];
      let wrong = 0;
      for (const f of files) {
        busy.set(`Desbloqueando ${f.name}…`);
        try {
          const r = await PdfUnlock.unlock(f.bytes, password);
          const check = await openPdfjs(r.bytes); // confirma que el resultado abre sin contraseña
          check.destroy();
          outs.push({ name: `${baseName(f.name)}-desbloqueado.pdf`, bytes: r.bytes });
        } catch (e) {
          if (e.code === 'password') wrong++;
          console.error(e);
          toast(`${f.name}: ${friendlyError(e)}`, 'error', 8000);
        }
      }
      if (!outs.length) {
        if (wrong) { $('#unlock-pw')?.classList.add('invalid'); $('#unlock-pw')?.select(); }
        return;
      }
      await deliver(outs, 'pdf-desbloqueados');
      toast(outs.length === files.length ? 'Listo: el PDF ya no tiene contraseña' : `Listo: ${outs.length} de ${files.length} archivos desbloqueados`);
    });
  }

  function draw() {
    root.replaceChildren();
    if (!files.length) {
      root.append(dropzone({ accept: PDF_ACCEPT, multiple: true, label: 'Selecciona el PDF protegido', onFiles: add }));
      return;
    }
    const grid = el('div', { class: 'grid' });
    files.forEach((f, i) => grid.append(card({
      idx: i, media: el('span', { class: 'thumb-icon' }, icon(f.info.status === 'locked' ? 'lock' : 'unlock')),
      title: f.name, sub: `${STATUS[f.info.status]} · ${f.info.cipher}`,
      actions: [['trash', 'Quitar', () => { files.splice(i, 1); draw(); }, false, true]],
    })));
    grid.append(addTile(PDF_ACCEPT, true, 'Añadir PDF', add));

    const needsPw = files.some(f => f.info.status === 'locked');
    const pw = el('input', { type: show ? 'text' : 'password', id: 'unlock-pw', autocomplete: 'off', spellcheck: 'false', placeholder: needsPw ? 'Contraseña del PDF' : 'Opcional' });
    pw.value = password;
    pw.addEventListener('input', () => { password = pw.value; pw.classList.remove('invalid'); });
    pw.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); unlockAll(); } });

    root.append(el('div', { class: 'workspace' }, grid, panel('Desbloquear PDF', [
      field('Contraseña', pw, needsPw
        ? 'Sirve la contraseña para abrir el archivo o la del propietario. Si son varios PDF, se usa la misma para todos.'
        : 'Este PDF abre sin contraseña; solo tiene restricciones (impresión, copia o edición). No hace falta escribir nada.'),
      checkbox('Mostrar contraseña', show, v => { show = v; pw.type = v ? 'text' : 'password'; }),
      el('p', { class: 'hint' }, 'Se guarda una copia sin contraseña ni restricciones. El original no cambia. La contraseña no se guarda en ningún lado.'),
    ], 'Desbloquear PDF', unlockAll)));
    if (needsPw && !password) pw.focus();
  }
  draw();
}

/* ---------- catálogo y navegación ---------- */
const TOOLS = [
  { id: 'unir', name: 'Unir PDF', desc: 'Combina varios PDF en uno, en el orden que elijas.', icon: 'merge', mount: mountMerge },
  { id: 'organizar', name: 'Organizar páginas', desc: 'Mueve, gira, duplica o elimina páginas arrastrándolas. También mezcla páginas de varios PDF.', icon: 'organize', mount: mountOrganize },
  { id: 'dividir', name: 'Dividir PDF', desc: 'Separa un PDF por rangos, cada N páginas o página por página.', icon: 'split', mount: mountSplit },
  { id: 'extraer', name: 'Extraer páginas', desc: 'Elige páginas y guárdalas en un PDF nuevo.', icon: 'extract', mount: (r, c) => mountPick(r, c, 'extract') },
  { id: 'eliminar', name: 'Eliminar páginas', desc: 'Quita las páginas que no necesitas.', icon: 'remove', mount: (r, c) => mountPick(r, c, 'remove') },
  { id: 'rotar', name: 'Rotar PDF', desc: 'Gira todas las páginas de uno o varios PDF.', icon: 'rotcw', mount: mountRotate },
  { id: 'comprimir', name: 'Comprimir PDF', desc: 'Reduce el tamaño del archivo eligiendo la calidad.', icon: 'compress', mount: mountCompress },
  { id: 'pdf-a-imagen', name: 'PDF a JPG / PNG', desc: 'Convierte cada página en una imagen.', icon: 'image', mount: mountToImage },
  { id: 'imagen-a-pdf', name: 'Imagen a PDF', desc: 'Convierte fotos y escaneos JPG, PNG o WEBP en un PDF.', icon: 'topdf', mount: mountFromImages },
  { id: 'numerar', name: 'Numerar páginas', desc: 'Añade números de página con la posición y formato que quieras.', icon: 'hash', mount: mountNumbers },
  { id: 'desbloquear', name: 'Desbloquear PDF', desc: 'Quita la contraseña de un PDF protegido (necesitas conocerla) o sus restricciones de impresión y copia.', icon: 'unlock', mount: mountUnlock },
  { id: 'marca-agua', name: 'Marca de agua', desc: 'Estampa un texto como “CONFIDENCIAL” sobre las páginas.', icon: 'water', mount: mountWatermark },
];

let current = null;
function makeCtx() {
  const fns = [];
  return {
    onFiles: null,
    cleanup(fn) { fns.push(fn); },
    on(t, ev, fn) { t.addEventListener(ev, fn); fns.push(() => t.removeEventListener(ev, fn)); },
    dispose() { fns.splice(0).forEach(f => { try { f(); } catch { /* nada */ } }); },
  };
}
function route() {
  current?.dispose();
  current = null;
  document.querySelectorAll('body > input[type=file]').forEach(i => i.remove());
  const id = decodeURIComponent(location.hash.slice(1));
  const tool = TOOLS.find(t => t.id === id);
  $('#home').hidden = !!tool;
  $('#tool').hidden = !tool;
  if (!tool) { document.title = 'PDF Local'; return; }
  document.title = `${tool.name} · PDF Local`;
  $('#tool-title').textContent = tool.name;
  $('#tool-desc').textContent = tool.desc;
  const body = $('#tool-body');
  body.replaceChildren();
  current = makeCtx();
  tool.mount(body, current);
  window.scrollTo(0, 0);
}

$('#tool-grid').append(...TOOLS.map(t => el('a', { class: 'tool-card', href: '#' + t.id },
  el('span', { class: 'ic' }, icon(t.icon)), el('h3', {}, t.name), el('p', {}, t.desc))));

/* Soltar archivos en cualquier parte de la ventana */
let dragDepth = 0;
const hasFiles = e => [...(e.dataTransfer?.types || [])].includes('Files');
window.addEventListener('dragenter', e => { if (!hasFiles(e)) return; dragDepth++; if (current?.onFiles) $('#drop-hint').hidden = false; });
window.addEventListener('dragleave', e => { if (!hasFiles(e)) return; if (--dragDepth <= 0) { dragDepth = 0; $('#drop-hint').hidden = true; } });
window.addEventListener('dragover', e => { if (hasFiles(e)) e.preventDefault(); });
window.addEventListener('drop', e => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  dragDepth = 0;
  $('#drop-hint').hidden = true;
  if (current?.onFiles && !isBusy) current.onFiles([...e.dataTransfer.files]);
  else if (!current) toast('Primero elige una herramienta', 'warn');
});

window.addEventListener('hashchange', route);
route();
