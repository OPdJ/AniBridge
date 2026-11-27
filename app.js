'use strict';

/* =========================================================
   AniBridge — listas do AniList + busca no Youcine
   ========================================================= */

const VERSION = '1.2.0';

/* ---------------- storage ---------------- */
const LS = {
  get(k, d) {
    try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); }
    catch { return d; }
  },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} }
};

/* ---------------- constants ---------------- */
const F_MEDIA = `
  id idMal
  title{romaji english native}
  synonyms
  coverImage{large extraLarge}
  bannerImage
  format seasonYear season episodes duration
  averageScore popularity genres isAdult status
  description(asHtml:false)
  studios(isMain:true){nodes{name}}
`;

const STATUS_TABS = [
  ['CURRENT', 'Assistindo'],
  ['REPEATING', 'Reassistindo'],
  ['PLANNING', 'Planejado'],
  ['COMPLETED', 'Concluído'],
  ['PAUSED', 'Pausado'],
  ['DROPPED', 'Dropado']
];

const GENRES = ['Action', 'Adventure', 'Comedy', 'Drama', 'Ecchi', 'Fantasy', 'Horror',
  'Mahou Shoujo', 'Mecha', 'Music', 'Mystery', 'Psychological', 'Romance', 'Sci-Fi',
  'Slice of Life', 'Sports', 'Supernatural', 'Thriller'];

const FORMATS = ['TV', 'TV_SHORT', 'MOVIE', 'SPECIAL', 'OVA', 'ONA', 'MUSIC'];
const SEASONS = [['WINTER', 'Inverno'], ['SPRING', 'Primavera'], ['SUMMER', 'Verão'], ['FALL', 'Outono']];
const DISC_SORTS = [
  ['POPULARITY_DESC', 'Popularidade'],
  ['SCORE_DESC', 'Nota'],
  ['TRENDING_DESC', 'Em alta'],
  ['START_DATE_DESC', 'Mais recentes'],
  ['TITLE_ROMAJI', 'Título (A-Z)']
];

const YOUNE_PKG = 'com.world.youcinemobile';
const INTENT_URL = 'intent://#Intent;package=' + YOUNE_PKG + ';end';

/* ---------------- state ---------------- */
const S = {
  view: 'lists',
  token: LS.get('token', null),
  clientId: LS.get('clientId', ''),
  settings: Object.assign({
    deviceId: '',
    trigger: 'yc',
    titlePref: 'english',
    suffixClean: true,
    x: '',
    y: ''
  }, LS.get('settings', {})),
  viewer: LS.get('viewer', null),
  lists: null,
  listsAt: 0,
  loading: false,
  error: '',
  tab: 'ALL',
  filter: { q: '', genre: '', year: '', sort: 'score' },
  favs: null,
  favsAt: 0,
  favsLoading: false,
  favsError: '',
  ffilter: { q: '', genre: '', year: '', format: '', inList: '', sort: 'fav' },
  disc: {
    q: '', genres: [], year: '', season: '', format: '', status: '', minScore: '',
    sort: 'POPULARITY_DESC', page: 1, hasNext: true, items: [], loading: false, open: false
  },
  index: new Map(),
  sheet: null
};

/* ---------------- utils ---------------- */
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let toastTimer;
function toast(msg, ms = 2400) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, ms);
}

function saveSettings() { LS.set('settings', S.settings); }

/* ---------------- AniList API ---------------- */
async function api(query, variables) {
  const headers = { 'Content-Type': 'application/json' };
  if (S.token) headers.Authorization = 'Bearer ' + S.token;
  const r = await fetch('https://graphql.anilist.co', {
    method: 'POST', headers, body: JSON.stringify({ query, variables })
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.errors) {
    if (r.status === 401) { logout(true); throw new Error('Sessão expirada. Entre de novo.'); }
    if (r.status === 429) throw new Error('Muitas buscas em pouco tempo. Espere ~1 minuto.');
    const m = (j.errors && j.errors[0] && j.errors[0].message) || ('HTTP ' + r.status);
    throw new Error(m);
  }
  return j.data;
}

async function loadViewer() {
  const d = await api('query{Viewer{id name avatar{large}}}');
  S.viewer = d.Viewer;
  LS.set('viewer', S.viewer);
}

async function loadLists(force) {
  if (!S.viewer) return;
  if (!force && S.lists && Date.now() - S.listsAt < 60 * 60 * 1000) return;
  S.loading = true; S.error = '';
  if (S.view === 'lists') render();
  try {
    const d = await api(
      `query($u:Int){MediaListCollection(userId:$u,type:ANIME){
        lists{name status entries{id status score progress updatedAt media{${F_MEDIA}}}}
      }}`, { u: S.viewer.id });
    const lists = {};
    let total = 0;
    for (const l of d.MediaListCollection.lists) {
      if (!l.status) continue;
      const arr = (l.entries || []).filter(e => e.media);
      if (!arr.length) continue;
      lists[l.status] = arr;
      total += arr.length;
      for (const e of arr) S.index.set(e.media.id, e.media);
    }
    S.lists = lists;
    S.listsAt = Date.now();
    LS.set('lists:' + S.viewer.id, { at: S.listsAt, lists });
    if (!total) toast('Sua lista de animes está vazia.');
  } catch (e) {
    S.error = e.message;
  }
  S.loading = false;
  if (S.view === 'lists') render();
}

// Favoritos (coração no AniList). A API não filtra favoritos, então baixa tudo
// (páginas de 50) e filtra no aparelho.
async function loadFavs(force) {
  if (!S.viewer) return;
  if (!force && S.favs && Date.now() - S.favsAt < 60 * 60 * 1000) return;
  S.favsLoading = true; S.favsError = '';
  if (S.view === 'favs') render();
  try {
    let page = 1, more = true;
    const out = [];
    while (more && page <= 20) {
      const d = await api(
        `query($p:Int){Viewer{favourites{anime(page:$p,perPage:50){
          pageInfo{hasNextPage} nodes{${F_MEDIA}}
        }}}}`, { p: page });
      const a = d.Viewer.favourites.anime;
      out.push(...(a.nodes || []));
      more = a.pageInfo.hasNextPage;
      page++;
    }
    S.favs = out;
    S.favsAt = Date.now();
    for (const m of out) S.index.set(m.id, m);
    LS.set('favs:' + S.viewer.id, { at: S.favsAt, favs: out });
  } catch (e) {
    S.favsError = e.message;
  }
  S.favsLoading = false;
  if (S.view === 'favs') render();
}

function listEntryById() {
  const map = new Map();
  for (const e of allEntries()) map.set(e.media.id, e);
  return map;
}

function logout(silent) {
  const uid = S.viewer && S.viewer.id;
  S.token = null; S.viewer = null; S.lists = null; S.listsAt = 0; S.index.clear();
  LS.del('token'); LS.del('viewer');
  if (uid) LS.del('lists:' + uid);
  if (!silent) toast('Desconectado.');
  S.view = 'lists';
  render();
}

/* ---------------- títulos ---------------- */
function cleanTitle(t) {
  return String(t || '')
    .replace(/\s*[:\-–]\s*(season|temporada|part|parte)\s*\d+.*$/i, '')
    .replace(/\s+\d+(st|nd|rd|th)\s+season.*$/i, '')
    .replace(/\s+(season|temporada)\s+\d+.*$/i, '')
    .replace(/\s+(part|parte)\s+\d+.*$/i, '')
    .replace(/\s*\((tv|ona|ova|movie|special|filme)\)\s*$/i, '')
    .replace(/\s+(the\s+)?(final\s+season|last\s+season)\s*$/i, '')
    .replace(/[\s:–-]+$/, '')
    .trim();
}

// Nome escolhido manualmente por anime ("Buscar como…"), lembrado no aparelho.
const ALIAS = LS.get('alias', {});

function baseTitle(m) {
  if (!m) return '';
  const p = S.settings.titlePref;
  let t = (m.title && (m.title[p] || m.title.english || m.title.romaji || m.title.native)) || '';
  if (S.settings.suffixClean) t = cleanTitle(t);
  return t;
}

function titleOf(m) {
  if (!m) return '';
  return ALIAS[m.id] || baseTitle(m);
}

function setAlias(m, t) {
  if (!m) return;
  if (!t || t === baseTitle(m)) delete ALIAS[m.id];
  else ALIAS[m.id] = t;
  LS.set('alias', ALIAS);
}

// Todos os nomes plausíveis para a busca do Youcine: inglês, romaji, sinônimos
// em alfabeto latino e recortes (antes/depois de ":" e " - "). Ex.: o romaji
// "Tsuyokute New Saga" não acha nada, mas o inglês "New Saga" acha.
function titleVariants(m) {
  if (!m) return [];
  const t = m.title || {};
  const raw = [t.english, t.romaji, ...(m.synonyms || [])]
    .filter(s => s && /^[\x20-\x7EÀ-ɏ‘-”…]+$/.test(s));
  const out = [];
  const seen = new Set();
  const add = (s) => {
    s = cleanTitle(s).replace(/\s+/g, ' ').trim();
    const k = s.toLowerCase();
    if (s.length < 2 || seen.has(k)) return;
    seen.add(k); out.push(s);
  };
  for (const s of raw) add(s);
  // Recortes: parte antes/depois de ":" ou " - ", ignorando pedaços genéricos
  // ("The", "Final Season", "Part 2", "Arc"...) que não identificam o anime.
  const GENERIC = /^(the|a|an|final|last|season|part|parte|temporada|cour|arc|hen|movie|film|filme|special|ova|ona|tv|chapter|\d+(st|nd|rd|th)?|[ivx]+)$/i;
  const isGeneric = (p) => p.split(/\s+/).every(w => GENERIC.test(w));
  for (const s of raw) {
    const parts = cleanTitle(s).split(/\s*[:：]\s+|\s+[-–—]\s+/).map(p => p.trim()).filter(Boolean);
    if (parts.length > 1) parts.filter(p => !isGeneric(p)).forEach(add);
  }
  return out.slice(0, 8);
}

/* ---------------- Youcine ---------------- */
function triggerUrl(title) {
  const s = S.settings;
  return 'https://trigger.macrodroid.com/' +
    encodeURIComponent(s.deviceId.trim()) + '/' +
    encodeURIComponent(s.trigger.trim() || 'yc') +
    '?title=' + encodeURIComponent(title) +
    (s.x && s.y ? '&x=' + parseInt(s.x, 10) + '&y=' + parseInt(s.y, 10) : '');
}

// Estimativa da lupa do Youcine em pixels físicos. Medido num Redmi Note 10
// (1080x2400, 440 dpi): lupa em (1010,126) = 25,5 dp da borda direita e ~46 dp
// do topo. Em dp a posição é estável entre aparelhos; só a barra de status varia.
function suggestXY() {
  const dpr = window.devicePixelRatio || 1;
  const w = Math.round(Math.min(screen.width, screen.height) * dpr);
  return { x: Math.round(w - 25.5 * dpr), y: Math.round(46 * dpr), w, dpr };
}

async function sendToYoucine(title) {
  const s = S.settings;
  if (!s.deviceId.trim()) {
    toast('Falta o Device ID do MacroDroid. Abrindo Config.');
    S.view = 'config';
    render();
    return;
  }
  const t = String(title || '').trim();
  if (!t) return;
  // A macro cola {lv=title}: o webhook do MacroDroid grava o ?title= da URL na
  // variável local `title`. O clipboard fica só como reserva (colar à mão se a
  // macro falhar) — no Android 10+ app em segundo plano não lê o clipboard.
  try { await navigator.clipboard.writeText(t); } catch {}
  toast('Enviando para o Youcine…', 1500);
  try {
    await fetch(triggerUrl(t), { mode: 'no-cors', cache: 'no-store' });
    toast('Enviado: ' + t);
  } catch (e) {
    await fallbackYoucine(t);
  }
}

async function fallbackYoucine(title) {
  try { await navigator.clipboard.writeText(title); } catch {}
  if (/Android/i.test(navigator.userAgent)) {
    toast('Título copiado. Abrindo Youcine…', 2200);
    setTimeout(() => { location.href = INTENT_URL; }, 500);
  } else {
    toast('Título copiado: ' + title, 2600);
  }
}

function openYoucine() {
  if (/Android/i.test(navigator.userAgent)) location.href = INTENT_URL;
  else toast('Esse atalho só funciona no celular.');
}

async function copyText(text, okMsg) {
  try { await navigator.clipboard.writeText(text); toast(okMsg || 'Copiado.'); }
  catch { toast('Não consegui copiar.'); }
}

/* ---------------- render: shared ---------------- */
function header() {
  const v = S.viewer;
  return `<header class="hdr">
    <div class="brand">Ani<span>Bridge</span></div>
    <div class="who">
      ${v && v.avatar ? `<img class="ava" src="${esc(v.avatar.large)}" alt="">` : ''}
      <button class="icon" data-act="refresh" title="Atualizar listas">⟳</button>
    </div>
  </header>`;
}

function nav() {
  const items = [['lists', 'Listas', '▤'], ['favs', 'Favoritos', '♥'], ['discover', 'Descobrir', '⌕'], ['config', 'Config', '⚙']];
  return `<nav class="nav">${items.map(([k, l, i]) =>
    `<button data-nav="${k}" class="${S.view === k ? 'on' : ''}"><span>${i}</span>${l}</button>`
  ).join('')}</nav>`;
}

function cardHtml(m, entry) {
  const img = (m.coverImage && (m.coverImage.extraLarge || m.coverImage.large)) || '';
  const sc = m.averageScore ? (m.averageScore / 10).toFixed(1) : '—';
  const prog = entry && entry.progress ? `${entry.progress}${m.episodes ? '/' + m.episodes : ''}` : '';
  const meta = [m.seasonYear, m.episodes ? m.episodes + ' eps' : '', m.format ? m.format.replace('_', ' ') : '']
    .filter(Boolean).join(' · ');
  return `<article class="card" data-mid="${m.id}">
    <div class="cover" data-act="detail">
      <img loading="lazy" src="${esc(img)}" alt="">
      <span class="badge score">${sc}</span>
      ${m.format ? `<span class="badge fmt">${esc(m.format.replace('_', ' '))}</span>` : ''}
      ${prog ? `<span class="badge prog">${esc(prog)}</span>` : ''}
    </div>
    <h3 data-act="detail">${esc(titleOf(m))}</h3>
    <p class="meta">${esc(meta)}</p>
    <div class="row">
      <button class="btn sm warm" data-act="yc">Youcine</button>
      <button class="btn sm ghost" data-act="copy">Copiar</button>
    </div>
  </article>`;
}

/* ---------------- render: setup ---------------- */
function renderSetup() {
  const redirect = location.origin + location.pathname;
  return `${header()}
  <main class="main">
    <section class="panel">
      <h2>Conectar ao AniList</h2>
      <p class="muted">Crie um client de API (leva 1 minuto):</p>
      <p class="muted">1. Abra <a href="https://anilist.co/settings/developer" target="_blank" rel="noopener">anilist.co/settings/developer</a> → <b>Create New Client</b>.</p>
      <p class="muted">2. Em <b>Redirect URL</b> cole exatamente:<br>
        <code>${esc(redirect)}</code>
        <button class="mini" data-act="copy-redirect">copiar</button>
      </p>
      <p class="muted">3. Copie o <b>Client ID</b> e cole abaixo.</p>
      <input id="clientId" class="inp" inputmode="numeric" placeholder="Client ID (ex.: 12345)" value="${esc(S.clientId)}">
      <div style="height:10px"></div>
      <button class="btn primary block" data-act="login">Entrar com AniList</button>
    </section>

    <details class="panel">
      <summary class="muted">Já tenho um token de acesso</summary>
      <p class="muted">Cole o <code>access_token</code> do AniList.</p>
      <textarea id="manualToken" class="inp" rows="3" placeholder="access_token"></textarea>
      <div style="height:10px"></div>
      <button class="btn block" data-act="save-token">Salvar token</button>
    </details>

    <p class="muted" style="text-align:center;font-size:12px">AniBridge ${VERSION} · dados ficam no seu aparelho</p>
  </main>`;
}

/* ---------------- render: lists ---------------- */
function allEntries() {
  if (!S.lists) return [];
  return STATUS_TABS.flatMap(([k]) => S.lists[k] || []);
}

function filteredEntries() {
  const arr = S.tab === 'ALL' ? allEntries() : ((S.lists && S.lists[S.tab]) || []);
  const f = S.filter;
  const q = f.q.trim().toLowerCase();
  let out = arr.filter(e => {
    const m = e.media;
    if (q) {
      const hay = [titleOf(m), m.title && m.title.romaji, m.title && m.title.english, m.title && m.title.native]
        .filter(Boolean).join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (f.genre && !(m.genres || []).includes(f.genre)) return false;
    if (f.year && String(m.seasonYear) !== String(f.year)) return false;
    return true;
  });
  const s = f.sort;
  out = out.slice().sort((a, b) => {
    if (s === 'title') return titleOf(a.media).localeCompare(titleOf(b.media));
    if (s === 'year') return (b.media.seasonYear || 0) - (a.media.seasonYear || 0);
    if (s === 'progress') return (b.progress || 0) - (a.progress || 0);
    if (s === 'updated') return (b.updatedAt || 0) - (a.updatedAt || 0);
    return (b.media.averageScore || 0) - (a.media.averageScore || 0);
  });
  return out;
}

function renderLists() {
  if (!S.viewer) return renderSetup();

  const counts = {};
  for (const [k] of STATUS_TABS) counts[k] = (S.lists && S.lists[k] ? S.lists[k].length : 0);
  const total = STATUS_TABS.reduce((n, [k]) => n + counts[k], 0);

  if (S.loading && !S.lists) {
    return `${header()}<main class="main">
      <div class="grid">${Array(8).fill('<div class="skel"></div>').join('')}</div>
    </main>${nav()}`;
  }

  const entries = allEntries();
  const genres = [...new Set(entries.flatMap(e => e.media.genres || []))].sort();
  const years = [...new Set(entries.map(e => e.media.seasonYear).filter(Boolean))].sort((a, b) => b - a);

  counts.ALL = total;
  const tabs = [['ALL', 'Todos'], ...STATUS_TABS].map(([k, l]) =>
    `<button class="tab ${S.tab === k ? 'on' : ''}" data-tab="${k}">${l}<small>${counts[k] || ''}</small></button>`
  ).join('');

  return `${header()}
  <main class="main">
    ${S.error ? `<div class="note">Erro ao carregar: ${esc(S.error)}</div><div style="height:10px"></div>` : ''}
    ${!total && !S.loading ? `<div class="panel"><p class="muted">Nenhum anime na sua lista ainda. Use <b>Descobrir</b> para achar algo.</p></div>` : ''}

    <div class="tabs">${tabs}</div>

    <div class="filters">
      <input id="filterQ" class="inp wide" placeholder="Filtrar por título…" value="${esc(S.filter.q)}">
      <select id="filterSort" class="inp">
        ${[['score', 'Nota'], ['title', 'Título'], ['year', 'Ano'], ['progress', 'Progresso'], ['updated', 'Atualizado']]
          .map(([v, l]) => `<option value="${v}" ${S.filter.sort === v ? 'selected' : ''}>${l}</option>`).join('')}
      </select>
      <select id="filterGenre" class="inp">
        <option value="">Gênero</option>
        ${genres.map(g => `<option value="${esc(g)}" ${S.filter.genre === g ? 'selected' : ''}>${esc(g)}</option>`).join('')}
      </select>
      <select id="filterYear" class="inp">
        <option value="">Ano</option>
        ${years.map(y => `<option value="${y}" ${String(S.filter.year) === String(y) ? 'selected' : ''}>${y}</option>`).join('')}
      </select>
      <button class="btn sm ghost" data-act="copy-all">Copiar títulos</button>
    </div>

    <div id="grid" class="grid">${gridHtml()}</div>
  </main>${nav()}`;
}

function gridHtml() {
  const list = filteredEntries();
  if (!list.length) return `<div class="empty" style="grid-column:1/-1">Nada aqui com esses filtros.</div>`;
  return list.map(e => cardHtml(e.media, e)).join('');
}

/* ---------------- render: favoritos ---------------- */
function filteredFavs() {
  const f = S.ffilter;
  const inList = listEntryById();
  const q = f.q.trim().toLowerCase();
  let out = (S.favs || []).map((m, i) => ({ media: m, order: i, entry: inList.get(m.id) || null }))
    .filter(x => {
      const m = x.media;
      if (q) {
        const hay = [titleOf(m), m.title && m.title.romaji, m.title && m.title.english]
          .filter(Boolean).join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (f.genre && !(m.genres || []).includes(f.genre)) return false;
      if (f.year && String(m.seasonYear) !== String(f.year)) return false;
      if (f.format && m.format !== f.format) return false;
      if (f.inList === 'out' && x.entry) return false;
      if (f.inList === 'in' && !x.entry) return false;
      return true;
    });
  const s = f.sort;
  out.sort((a, b) => {
    if (s === 'title') return titleOf(a.media).localeCompare(titleOf(b.media));
    if (s === 'year') return (b.media.seasonYear || 0) - (a.media.seasonYear || 0);
    if (s === 'score') return (b.media.averageScore || 0) - (a.media.averageScore || 0);
    return a.order - b.order;
  });
  return out;
}

function favGridHtml() {
  const list = filteredFavs();
  if (!list.length) return `<div class="empty" style="grid-column:1/-1">Nada aqui com esses filtros.</div>`;
  return list.map(x => cardHtml(x.media, x.entry)).join('');
}

function renderFavs() {
  if (S.favsLoading && !S.favs) {
    return `${header()}<main class="main">
      <div class="grid">${Array(8).fill('<div class="skel"></div>').join('')}</div>
    </main>${nav()}`;
  }
  const favs = S.favs || [];
  const f = S.ffilter;
  const inList = listEntryById();
  const outCount = favs.filter(m => !inList.has(m.id)).length;
  const genres = [...new Set(favs.flatMap(m => m.genres || []))].sort();
  const years = [...new Set(favs.map(m => m.seasonYear).filter(Boolean))].sort((a, b) => b - a);
  const formats = [...new Set(favs.map(m => m.format).filter(Boolean))];
  const opt = (v, l, cur) => `<option value="${esc(v)}" ${String(cur) === String(v) ? 'selected' : ''}>${esc(l)}</option>`;
  const seg = [['', 'Todos', favs.length], ['out', 'Fora da lista', outCount], ['in', 'Na lista', favs.length - outCount]]
    .map(([k, l, n]) => `<button class="tab ${f.inList === k ? 'on' : ''}" data-fin="${k}">${l}<small>${n || ''}</small></button>`).join('');

  return `${header()}
  <main class="main">
    ${S.favsError ? `<div class="note">Erro ao carregar: ${esc(S.favsError)}</div><div style="height:10px"></div>` : ''}
    ${!favs.length && !S.favsLoading ? `<div class="panel"><p class="muted">Nenhum favorito. No AniList, toque no <b>♥</b> de um anime para ele aparecer aqui.</p></div>` : ''}
    <div class="tabs">${seg}</div>
    <div class="filters">
      <input id="favQ" class="inp wide" placeholder="Filtrar favoritos…" value="${esc(f.q)}">
      <select id="favSort" class="inp">
        ${[['fav', 'Ordem do AniList'], ['score', 'Nota'], ['title', 'Título'], ['year', 'Ano']].map(([v, l]) => opt(v, l, f.sort)).join('')}
      </select>
      <select id="favGenre" class="inp"><option value="">Gênero</option>${genres.map(g => opt(g, g, f.genre)).join('')}</select>
      <select id="favYear" class="inp"><option value="">Ano</option>${years.map(y => opt(y, y, f.year)).join('')}</select>
      <select id="favFormat" class="inp"><option value="">Formato</option>${formats.map(x => opt(x, x.replace('_', ' '), f.format)).join('')}</select>
      <button class="btn sm ghost" data-act="copy-favs">Copiar títulos</button>
    </div>
    <div id="grid" class="grid">${favGridHtml()}</div>
  </main>${nav()}`;
}

/* ---------------- render: discover ---------------- */
function renderDiscover() {
  const d = S.disc;
  const chip = (g) => `<button class="chip ${d.genres.includes(g) ? 'on' : ''}" data-act="chip" data-genre="${esc(g)}">${esc(g)}</button>`;

  return `${header()}
  <main class="main">
    <div class="panel">
      <div class="row" style="gap:8px;flex-wrap:nowrap">
        <input id="discQ" class="inp" placeholder="Buscar anime…" value="${esc(d.q)}">
        <button class="btn primary" data-act="disc-search">Buscar</button>
      </div>
      <button class="btn sm ghost" data-act="toggle-filters" style="margin-top:8px">
        ${d.open ? 'Ocultar filtros' : 'Filtros avançados'}
      </button>

      ${d.open ? `
      <div style="margin-top:10px">
        <p class="muted" style="margin:0 0 6px">Gêneros</p>
        <div class="chips">${GENRES.map(chip).join('')}</div>

        <div class="filters" style="margin-top:10px">
          <select id="discYear" class="inp">
            <option value="">Ano</option>
            ${Array.from({ length: 40 }, (_, i) => 2026 - i).map(y =>
              `<option value="${y}" ${String(d.year) === String(y) ? 'selected' : ''}>${y}</option>`).join('')}
          </select>
          <select id="discSeason" class="inp">
            <option value="">Temporada</option>
            ${SEASONS.map(([v, l]) => `<option value="${v}" ${d.season === v ? 'selected' : ''}>${l}</option>`).join('')}
          </select>
          <select id="discFormat" class="inp">
            <option value="">Formato</option>
            ${FORMATS.map(f => `<option value="${f}" ${d.format === f ? 'selected' : ''}>${f.replace('_', ' ')}</option>`).join('')}
          </select>
          <select id="discStatus" class="inp">
            <option value="">Situação</option>
            ${[['FINISHED', 'Finalizado'], ['RELEASING', 'Em exibição'], ['NOT_YET_RELEASED', 'Não lançado']]
              .map(([v, l]) => `<option value="${v}" ${d.status === v ? 'selected' : ''}>${l}</option>`).join('')}
          </select>
          <select id="discScore" class="inp">
            <option value="">Nota mínima</option>
            ${[60, 70, 75, 80, 85, 90].map(v => `<option value="${v}" ${String(d.minScore) === String(v) ? 'selected' : ''}>${v}+</option>`).join('')}
          </select>
          <select id="discSort" class="inp">
            ${DISC_SORTS.map(([v, l]) => `<option value="${v}" ${d.sort === v ? 'selected' : ''}>${l}</option>`).join('')}
          </select>
        </div>
        <button class="btn sm ghost" data-act="disc-reset">Limpar filtros</button>
      </div>` : ''}
    </div>

    ${d.loading && !d.items.length
      ? `<div class="grid">${Array(6).fill('<div class="skel"></div>').join('')}</div>`
      : d.items.length
        ? `<div class="grid">${d.items.map(m => cardHtml(m, null)).join('')}</div>
           <div style="height:14px"></div>
           ${d.hasNext ? `<button class="btn block" data-act="disc-more" ${d.loading ? 'disabled' : ''}>${d.loading ? 'Carregando…' : 'Carregar mais'}</button>` : `<p class="muted" style="text-align:center">Fim dos resultados</p>`}`
        : `<div class="empty">Busque um título ou use os filtros.</div>`}
  </main>${nav()}`;
}

/* ---------------- render: config ---------------- */
function renderConfig() {
  const s = S.settings;
  const redirect = location.origin + location.pathname;
  const pref = (v, l) => `<option value="${v}" ${s.titlePref === v ? 'selected' : ''}>${l}</option>`;
  const sxy = suggestXY();

  return `${header()}
  <main class="main">
    <section class="panel">
      <h2>MacroDroid</h2>
      <p class="muted">O MacroDroid recebe o título e digita na busca do Youcine.</p>

      <p class="muted" style="margin-bottom:4px">Cole a <b>URL do webhook</b> (gatilho da macro → copiar URL) ou só o Device ID</p>
      <input id="cfgDevice" class="inp" placeholder="https://trigger.macrodroid.com/…/yc" value="${esc(s.deviceId)}">

      <p class="muted" style="margin:10px 0 4px">Identificador do trigger (o que você criar na macro)</p>
      <input id="cfgTrigger" class="inp" placeholder="yc" value="${esc(s.trigger)}">

      <div class="row" style="margin-top:10px">
        <button class="btn primary" data-act="save-config">Salvar</button>
        <button class="btn ghost" data-act="test-hook">Testar envio</button>
      </div>
      ${s.deviceId ? `<p class="muted" style="margin-top:10px;word-break:break-all">${esc(triggerUrl('Naruto'))}</p>` : ''}
    </section>

    <section class="panel">
      <h2>Posição da lupa do Youcine</h2>
      <p class="muted">Cada celular tem a lupa num lugar diferente. O app manda X e Y junto com o título, então a macro é a mesma em qualquer aparelho.</p>
      <div class="row" style="margin-top:8px">
        <input id="cfgX" class="inp" inputmode="numeric" placeholder="X" value="${esc(s.x)}" style="flex:1">
        <input id="cfgY" class="inp" inputmode="numeric" placeholder="Y" value="${esc(s.y)}" style="flex:1">
      </div>
      <div class="row" style="margin-top:10px">
        <button class="btn ghost" data-act="suggest-xy">Usar sugestão (${sxy.x}, ${sxy.y})</button>
        <button class="btn primary" data-act="save-config">Salvar</button>
      </div>
      <details style="margin-top:10px">
        <summary class="muted">A busca não abriu? Medir a posição exata</summary>
        <ol class="muted" style="padding-left:18px;margin:8px 0 0">
          <li>Configurações → Sobre o telefone → toque 7× em <b>Versão</b> (MIUI: <b>Versão do MIUI</b>) para liberar as Opções do desenvolvedor.</li>
          <li>Opções do desenvolvedor → ative <b>Localização do ponteiro</b>.</li>
          <li>Abra o Youcine e encoste o dedo na <b>lupa</b>. Leia <b>X</b> e <b>Y</b> na faixa do topo da tela.</li>
          <li>Digite os números aqui, salve e desative a Localização do ponteiro.</li>
        </ol>
      </details>
    </section>

    <section class="panel">
      <h2>Títulos</h2>
      <p class="muted" style="margin-bottom:4px">Qual título enviar para a busca</p>
      <select id="cfgPref" class="inp">
        ${pref('english', 'Inglês')}${pref('romaji', 'Romaji')}${pref('native', 'Nativo (japonês)')}
      </select>
      <label class="listline" style="margin-top:8px">
        <div>
          <div class="lbl">Limpar sufixos</div>
          <div class="sub">Remove "Season 2", "Parte 1", "(TV)" do título</div>
        </div>
        <input type="checkbox" id="cfgClean" ${s.suffixClean ? 'checked' : ''} style="width:20px;height:20px;accent-color:#3db4f2">
      </label>
      <button class="btn ghost" data-act="save-config" style="margin-top:8px">Salvar preferências</button>
    </section>

    <section class="panel">
      <h2>Atalhos</h2>
      <div class="row">
        <button class="btn" data-act="open-youcine">Abrir Youcine</button>
        <button class="btn ghost" data-act="copy-redirect">Copiar Redirect URL</button>
      </div>
      <p class="muted" style="margin-top:10px">Redirect URL do AniList:<br><code>${esc(redirect)}</code></p>
    </section>

    <section class="panel">
      <h2>Conta</h2>
      <div class="listline">
        <div>
          <div class="lbl">${esc(S.viewer ? S.viewer.name : 'Desconectado')}</div>
          <div class="sub">AniList${S.viewer ? ' · ' + S.viewer.id : ''}</div>
        </div>
        <button class="btn sm ghost" data-act="logout">Sair</button>
      </div>
      <div class="listline">
        <div>
          <div class="lbl">Recarregar listas</div>
          <div class="sub">Cache de 1 hora</div>
        </div>
        <button class="btn sm ghost" data-act="refresh">Atualizar</button>
      </div>
      <div class="listline">
        <div>
          <div class="lbl">Instalar como app</div>
          <div class="sub">${matchMedia('(display-mode: standalone)').matches ? 'Já instalado' : 'Ícone na tela inicial'}</div>
        </div>
        <button class="btn sm ghost" data-act="install">Instalar</button>
      </div>
    </section>

    <p class="muted" style="text-align:center;font-size:12px">AniBridge ${VERSION}</p>
  </main>${nav()}`;
}

/* ---------------- render: sheet ---------------- */
function openSheet(m) {
  S.sheet = m.id;
  const desc = (m.description || 'Sem sinopse.').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').trim();
  const studios = (m.studios && m.studios.nodes || []).map(s => s.name).join(', ');
  const img = (m.coverImage && (m.coverImage.extraLarge || m.coverImage.large)) || '';
  const el = $('#sheet');
  el.innerHTML = `<div class="inner">
    <div class="grab"></div>
    <div class="head">
      <img src="${esc(img)}" alt="">
      <div>
        <h2 style="margin-top:0">${esc(titleOf(m))}</h2>
        <div class="kv">${esc([m.seasonYear, m.format && m.format.replace('_', ' '), m.episodes ? m.episodes + ' eps' : ''].filter(Boolean).join(' · '))}</div>
        <div class="kv">${m.averageScore ? 'Nota ' + (m.averageScore / 10).toFixed(1) : ''} ${studios ? ' · ' + esc(studios) : ''}</div>
        <div class="kv">${esc((m.genres || []).join(', '))}</div>
      </div>
    </div>
    <p class="desc">${esc(desc)}</p>
    ${variantsHtml(m)}
    <div class="row" style="margin-top:14px">
      <button class="btn warm" data-act="yc" data-mid="${m.id}">Buscar no Youcine</button>
      <button class="btn ghost" data-act="copy" data-mid="${m.id}">Copiar título</button>
      <a class="btn ghost" href="https://anilist.co/anime/${m.id}" target="_blank" rel="noopener">AniList</a>
      <button class="btn ghost" data-act="close-sheet">Fechar</button>
    </div>
  </div>`;
  el.hidden = false;
}

function variantsHtml(m) {
  const cur = titleOf(m);
  const vs = titleVariants(m);
  if (!vs.some(v => v.toLowerCase() === cur.toLowerCase())) vs.unshift(cur);
  if (vs.length < 2) return '';
  return `<div style="margin-top:12px">
    <p class="muted" style="margin:0 0 6px">O Youcine não achou? Buscar como:</p>
    <div class="chips">${vs.map((v, i) =>
      `<button class="chip ${v === cur ? 'on' : ''}" data-act="yc-as" data-mid="${m.id}" data-v="${i}">${esc(v)}</button>`
    ).join('')}</div>
    <p class="muted" style="margin:6px 0 0;font-size:12px">O nome tocado é enviado e fica salvo para este anime.</p>
  </div>`;
}

function closeSheet() { S.sheet = null; const el = $('#sheet'); el.hidden = true; el.innerHTML = ''; }

/* ---------------- render root ---------------- */
function render() {
  const app = $('#app');
  if (!S.token) { app.innerHTML = renderSetup(); return; }
  if (S.view === 'discover') app.innerHTML = renderDiscover();
  else if (S.view === 'config') app.innerHTML = renderConfig();
  else if (S.view === 'favs') app.innerHTML = renderFavs();
  else app.innerHTML = renderLists();
}

function renderGrid() {
  const g = $('#grid');
  if (g) g.innerHTML = S.view === 'favs' ? favGridHtml() : gridHtml();
}

// Aceita o Device ID puro ou a URL inteira do webhook copiada do MacroDroid
// (https://trigger.macrodroid.com/<deviceId>/<trigger>).
function parseDevice(raw) {
  const v = (raw || '').trim();
  const m = v.match(/trigger\.macrodroid\.com\/([^/?#\s]+)(?:\/([^/?#\s]+))?/i);
  return m ? { deviceId: m[1], trigger: m[2] || '' } : { deviceId: v, trigger: '' };
}

/* ---------------- discover logic ---------------- */
async function runDiscover(reset) {
  const d = S.disc;
  if (d.loading) return;
  d.loading = true;
  if (reset) { d.page = 1; d.items = []; d.hasNext = true; }
  if (S.view === 'discover') render();

  try {
    // A API do AniList devolve 500 quando um argumento de lista (format_in,
    // status_in, genre_in) recebe null. Só envia os filtros realmente usados.
    const decl = ['$page:Int', '$perPage:Int'];
    const args = ['type:ANIME', 'isAdult:false'];
    const v = { page: d.page, perPage: 30 };
    const add = (name, type, argName, val) => {
      decl.push(`$${name}:${type}`);
      args.push(`${argName}:$${name}`);
      v[name] = val;
    };

    add('sort', '[MediaSort]', 'sort', [d.sort]);
    if (d.q.trim()) add('search', 'String', 'search', d.q.trim());
    if (d.genres.length) add('genre', '[String]', 'genre_in', d.genres);
    if (d.year) add('year', 'Int', 'seasonYear', +d.year);
    if (d.year && d.season) add('season', 'MediaSeason', 'season', d.season);
    if (d.format) add('format', '[MediaFormat]', 'format_in', [d.format]);
    if (d.status) add('status', '[MediaStatus]', 'status_in', [d.status]);
    if (d.minScore) add('minScore', 'Int', 'averageScore_greater', +d.minScore);

    const data = await api(
      `query(${decl.join(',')}){
        Page(page:$page,perPage:$perPage){
          pageInfo{hasNextPage}
          media(${args.join(',')}){${F_MEDIA}}
        }
      }`, v);

    const items = (data.Page && data.Page.media) || [];
    d.items = reset ? items : d.items.concat(items);
    d.hasNext = !!(data.Page && data.Page.pageInfo.hasNextPage);
    d.page++;
    for (const m of items) S.index.set(m.id, m);
    if (!items.length && reset) toast('Nada encontrado.');
  } catch (e) {
    toast('Erro: ' + e.message, 3000);
  }
  d.loading = false;
  if (S.view === 'discover') render();
}

/* ---------------- events ---------------- */
document.addEventListener('click', async (ev) => {
  if (ev.target.id === 'sheet') { closeSheet(); return; }

  const navEl = ev.target.closest('[data-nav]');
  if (navEl) {
    S.view = navEl.dataset.nav;
    render();
    if (S.view === 'lists' && S.token && !S.lists) loadLists(false);
    if (S.view === 'favs' && S.token) loadFavs(false);
    window.scrollTo(0, 0);
    return;
  }

  const tabEl = ev.target.closest('[data-tab]');
  if (tabEl) { S.tab = tabEl.dataset.tab; render(); return; }
  const finEl = ev.target.closest('[data-fin]');
  if (finEl) { S.ffilter.inList = finEl.dataset.fin; render(); return; }

  const el = ev.target.closest('[data-act]');
  if (!el) return;
  const act = el.dataset.act;
  const owner = el.closest('[data-mid]');
  const mid = el.dataset.mid ? +el.dataset.mid : (owner ? +owner.dataset.mid : null);
  const media = mid ? S.index.get(mid) : null;

  switch (act) {
    case 'copy-redirect':
      copyText(location.origin + location.pathname, 'Redirect URL copiada.');
      break;

    case 'login': {
      const input = $('#clientId');
      const id = (input ? input.value : S.clientId).trim();
      if (!/^\d+$/.test(id)) { toast('Client ID deve ser numérico.'); return; }
      S.clientId = id; LS.set('clientId', id);
      const u = 'https://anilist.co/api/v2/oauth/authorize?client_id=' + encodeURIComponent(id) +
        '&response_type=token';
      location.href = u;
      break;
    }

    case 'save-token': {
      const ta = $('#manualToken');
      const t = ta ? ta.value.trim() : '';
      if (t.length < 20) { toast('Token inválido.'); return; }
      S.token = t; LS.set('token', t);
      await bootSession();
      break;
    }

    case 'install':
      if (window.__bip) {
        window.__bip.prompt();
        window.__bip.userChoice.finally(() => { window.__bip = null; });
      } else {
        toast('Menu ⋮ do Chrome → "Instalar app" ou "Adicionar à tela inicial". Xiaomi: libere "Atalhos na tela inicial" nas permissões do Chrome.', 6000);
      }
      break;

    case 'refresh':
      if (!S.token) { render(); return; }
      toast('Atualizando…', 1200);
      try { await loadViewer(); } catch (e) { toast('Erro: ' + e.message); }
      await loadLists(true);
      if (S.view === 'favs' || S.favs) await loadFavs(true);
      break;

    case 'copy-favs': {
      const list = filteredFavs();
      if (!list.length) { toast('Nada para copiar.'); return; }
      await copyText(list.map(x => titleOf(x.media)).join('\n'), list.length + ' títulos copiados.');
      break;
    }

    case 'yc':
      await sendToYoucine(titleOf(media));
      break;

    case 'yc-as': {
      if (!media) return;
      const cur = titleOf(media);
      const vs = titleVariants(media);
      if (!vs.some(v => v.toLowerCase() === cur.toLowerCase())) vs.unshift(cur);
      const v = vs[+el.dataset.v];
      if (!v) return;
      setAlias(media, v);
      openSheet(media);
      renderGrid();
      await sendToYoucine(v);
      break;
    }

    case 'copy':
      await copyText(titleOf(media), 'Título copiado.');
      break;

    case 'copy-all': {
      const list = filteredEntries();
      if (!list.length) { toast('Nada para copiar.'); return; }
      await copyText(list.map(e => titleOf(e.media)).join('\n'), list.length + ' títulos copiados.');
      break;
    }

    case 'detail':
      if (media) openSheet(media);
      break;

    case 'close-sheet':
      closeSheet();
      break;

    case 'disc-search':
      S.disc.q = ($('#discQ') || {}).value || '';
      runDiscover(true);
      break;

    case 'disc-more':
      runDiscover(false);
      break;

    case 'disc-reset':
      S.disc.genres = []; S.disc.year = ''; S.disc.season = ''; S.disc.format = '';
      S.disc.status = ''; S.disc.minScore = ''; S.disc.sort = 'POPULARITY_DESC'; S.disc.q = '';
      runDiscover(true);
      break;

    case 'toggle-filters':
      S.disc.open = !S.disc.open;
      render();
      break;

    case 'chip': {
      const g = el.dataset.genre;
      const i = S.disc.genres.indexOf(g);
      if (i >= 0) S.disc.genres.splice(i, 1); else S.disc.genres.push(g);
      runDiscover(true);
      break;
    }

    case 'save-config': {
      const dev = $('#cfgDevice');
      const trg = $('#cfgTrigger');
      if (trg) S.settings.trigger = trg.value.trim() || 'yc';
      if (dev) {
        const p = parseDevice(dev.value);
        S.settings.deviceId = p.deviceId;
        if (p.trigger) S.settings.trigger = p.trigger;
      }
      const cx = $('#cfgX'), cy = $('#cfgY');
      if (cx) S.settings.x = cx.value.replace(/\D/g, '');
      if (cy) S.settings.y = cy.value.replace(/\D/g, '');
      const pref = $('#cfgPref');
      if (pref) S.settings.titlePref = pref.value;
      const cl = $('#cfgClean');
      if (cl) S.settings.suffixClean = cl.checked;
      saveSettings();
      toast('Configuração salva.');
      render();
      break;
    }

    case 'suggest-xy': {
      const g = suggestXY();
      const cx = $('#cfgX'), cy = $('#cfgY');
      if (cx) cx.value = g.x;
      if (cy) cy.value = g.y;
      toast('Sugestão preenchida. Toque em Salvar e teste.');
      break;
    }

    case 'test-hook':
      await sendToYoucine('Naruto');
      break;

    case 'open-youcine':
      openYoucine();
      break;

    case 'logout':
      logout();
      break;
  }
});

document.addEventListener('input', (ev) => {
  const t = ev.target;
  if (t.id === 'filterQ') { S.filter.q = t.value; renderGrid(); }
  if (t.id === 'discQ') { S.disc.q = t.value; }
  if (t.id === 'favQ') { S.ffilter.q = t.value; renderGrid(); }
});

document.addEventListener('change', (ev) => {
  const t = ev.target;
  if (t.id === 'filterSort') { S.filter.sort = t.value; renderGrid(); }
  if (t.id === 'filterGenre') { S.filter.genre = t.value; renderGrid(); }
  if (t.id === 'filterYear') { S.filter.year = t.value; renderGrid(); }
  if (t.id === 'favSort') { S.ffilter.sort = t.value; renderGrid(); }
  if (t.id === 'favGenre') { S.ffilter.genre = t.value; renderGrid(); }
  if (t.id === 'favYear') { S.ffilter.year = t.value; renderGrid(); }
  if (t.id === 'favFormat') { S.ffilter.format = t.value; renderGrid(); }
  if (t.id === 'discYear') { S.disc.year = t.value; runDiscover(true); }
  if (t.id === 'discSeason') { S.disc.season = t.value; runDiscover(true); }
  if (t.id === 'discFormat') { S.disc.format = t.value; runDiscover(true); }
  if (t.id === 'discStatus') { S.disc.status = t.value; runDiscover(true); }
  if (t.id === 'discScore') { S.disc.minScore = t.value; runDiscover(true); }
  if (t.id === 'discSort') { S.disc.sort = t.value; runDiscover(true); }
});

/* ---------------- boot ---------------- */
function absorbToken() {
  if (location.hash.startsWith('#access_token=')) {
    const p = new URLSearchParams(location.hash.slice(1));
    const t = p.get('access_token');
    if (t) {
      S.token = t; LS.set('token', t);
      history.replaceState(null, '', location.pathname + location.search);
    }
  }
}

async function bootSession() {
  render();
  try {
    await loadViewer();
  } catch (e) {
    toast('Falha ao conectar: ' + e.message, 3500);
    render();
    return;
  }
  const cached = S.viewer && LS.get('lists:' + S.viewer.id, null);
  if (cached && cached.lists) {
    S.lists = cached.lists; S.listsAt = cached.at || 0;
    for (const k in cached.lists) for (const e of cached.lists[k]) S.index.set(e.media.id, e.media);
    render();
  }
  const cf = S.viewer && LS.get('favs:' + S.viewer.id, null);
  if (cf && cf.favs) {
    S.favs = cf.favs; S.favsAt = cf.at || 0;
    for (const m of cf.favs) S.index.set(m.id, m);
  }
  await loadLists(false);
}

function init() {
  absorbToken();
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); window.__bip = e; });
  if ('serviceWorker' in navigator) {
    // Versão nova do service worker assumiu → recarrega uma vez para usar os arquivos novos.
    const hadController = !!navigator.serviceWorker.controller;
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hadController && !reloaded) { reloaded = true; location.reload(); }
    });
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' })
      .then(reg => reg.update())
      .catch(() => {});
  }
  if (S.token) {
    if (S.viewer) render();
    bootSession();
  } else {
    render();
  }
}

init();
