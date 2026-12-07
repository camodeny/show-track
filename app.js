'use strict';

// ---------- Storage ----------
const STORE_KEY = 'showtrack.library.v1';
const SETTINGS_KEY = 'showtrack.settings.v1';
const DEFAULT_MODEL = 'gemini-flash-latest';
const STALE_MS = 12 * 60 * 60 * 1000; // refresh show info (new episodes etc.) twice a day

const GENRES = [
  'Action', 'Adventure', 'Animation', 'Comedy', 'Crime', 'Documentary', 'Drama',
  'Fantasy', 'Horror', 'Mystery', 'Romance', 'Sci-Fi', 'Thriller', 'Reality',
  'Sitcom', 'Teen', 'Family', 'Historical', 'War', 'Western', 'Musical', 'Sports',
  'Superhero', 'Anime', 'Kids', 'Talk Show', 'Game Show',
];

function loadJSON(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
function saveJSON(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { toast('Could not save: ' + e.message); }
}

let shows = loadJSON(STORE_KEY, []);
let settings = { apiKey: '', model: DEFAULT_MODEL, tmdbKey: '', omdbKey: '', ...loadJSON(SETTINGS_KEY, {}) };
const view = { status: 'all', genre: null, tag: null, search: '', sort: 'match' };
let pending = []; // links currently being identified
let detailId = null;
const detailUI = { season: null, expanded: false };

function persist() { saveJSON(STORE_KEY, shows); }
const keys = () => ({ tmdb: settings.tmdbKey, omdb: settings.omdbKey });

// ---------- Helpers ----------
const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
const normTitle = (t) => String(t || '').toLowerCase().replace(/^the\s+/, '').replace(/[^a-z0-9]/g, '');
const hue = (s) => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
const findShow = (id) => shows.find((s) => s.id === id);

const ICONS = {
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="m5 12 5 5L20 7"/>',
  clipboard: '<rect x="8" y="3" width="8" height="4" rx="1"/><path d="M16 5h2a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h2"/>',
  sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
  external: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  alert: '<path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  play: '<path d="M7 4.5v15a1 1 0 0 0 1.5.9l12-7.5a1 1 0 0 0 0-1.8l-12-7.5A1 1 0 0 0 7 4.5z" fill="currentColor" stroke="none"/>',
  share: '<path d="M12 3v13M7 8l5-5 5 5"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  tv: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="m8 2 4 4 4-4"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/>',
};
const icon = (name) => `<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>`;
const STAR = '<svg class="i" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.8l2.9 6 6.5.8-4.8 4.5 1.2 6.5L12 17.4l-5.8 3.2 1.2-6.5L2.6 9.6l6.5-.8z"/></svg>';
document.querySelectorAll('[data-icon]').forEach((el) => el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon)));

let toastTimer;
function toast(msg, ms = 3500) {
  const el = $('#toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, ms);
}

function platformOf(url) {
  if (/tiktok\.com/i.test(url)) return 'TikTok';
  if (/instagram\.com/i.test(url)) return 'Instagram';
  if (/youtu\.?be/i.test(url)) return 'YouTube';
  return 'Link';
}

function canonicalGenre(g) {
  const s = String(g || '').trim();
  if (!s) return null;
  const hit = GENRES.find((x) => x.toLowerCase() === s.toLowerCase());
  if (hit) return hit;
  if (/science fiction|sci[- ]?fi/i.test(s)) return 'Sci-Fi';
  return s.replace(/\b\w/g, (c) => c.toUpperCase());
}

function canonicalTag(t) {
  const s = String(t || '').trim();
  if (!s) return null;
  return TAGS.find((x) => x.toLowerCase() === s.toLowerCase()) || s.replace(/\b\w/g, (c) => c.toUpperCase());
}
const tagsOf = (s) => s.tags || [];

function dayDiff(ms) {
  const a = new Date(ms); a.setHours(0, 0, 0, 0);
  const b = new Date(); b.setHours(0, 0, 0, 0);
  return Math.round((a - b) / 864e5);
}
function airLabel(ms) {
  const days = dayDiff(ms);
  const d = new Date(ms);
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days > 1 && days < 7) return d.toLocaleDateString(undefined, { weekday: 'long' });
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: d.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined });
}

// ---------- Episodes ----------
// Episode rows from sources.js: [id, season, number, name, airstamp ms, runtime, image path]
const epCode = (e) => `S${e[1]} · E${e[2]}`;

function epProgress(show) {
  const eps = (show.ext?.eps || []).filter((e) => e[1] > 0); // skip specials
  if (!eps.length) return null;
  const now = Date.now();
  const watched = new Set(show.watchedEps || []);
  const aired = eps.filter((e) => e[4] && e[4] <= now);
  const done = aired.filter((e) => watched.has(e[0])).length;
  const upcoming = eps.find((e) => e[4] && e[4] > now) || null;
  return {
    eps, aired: aired.length, done, upcoming,
    next: aired.find((e) => !watched.has(e[0])) || null,
    pct: aired.length ? done / aired.length : 0,
  };
}

function setEpisodes(show, ids, on) {
  const set = new Set(show.watchedEps || []);
  for (const id of ids) on ? set.add(id) : set.delete(id);
  show.watchedEps = [...set];
  if (on && show.status === 'want') show.status = 'watching';
  const p = epProgress(show);
  if (on && p && p.aired && p.done === p.aired && show.ext?.status === 'Ended' && show.status !== 'watched') {
    show.status = 'watched';
    toast(show.rating ? `Finished ${show.title}!` : `Finished ${show.title}! Give it a rating.`, 4500);
  }
  navigator.vibrate?.(8);
  persist();
  render();
}

// ---------- Show info (TMDB / TVMaze / Wikipedia / Wikidata / OMDb) ----------
const enriching = new Set();
let lastSourceError = '';

async function ensureEnriched(show, force = false) {
  const fresh = show.ext && show.ext.v === EXT_VERSION && Date.now() - show.ext.fetchedAt < STALE_MS;
  if (enriching.has(show.id) || (!force && fresh)) return;
  enriching.add(show.id);
  try {
    const ext = await enrichShow(show, keys());
    // Keep episode list if a refresh failed to fetch it.
    if (!ext.eps?.length && show.ext?.eps?.length && ext.tvmazeId === show.ext.tvmazeId) ext.eps = show.ext.eps;
    show.ext = ext;
    if (ext.poster) show.poster = ext.poster;
    // TMDB/TVMaze genres and tags win over Gemini's guesses, unless you edited them yourself.
    if (ext.genres?.length && (!show.genresEdited || !show.genres.length)) show.genres = ext.genres;
    if (ext.tags?.length && (!show.tagsEdited || !show.tags?.length)) show.tags = ext.tags;
    if (!show.synopsis) show.synopsis = ext.overview || ext.summary || ext.extract || '';
    if (!show.year && ext.year) show.year = ext.year;
    if (ext.errors?.length && ext.errors[0] !== lastSourceError) {
      lastSourceError = ext.errors[0];
      toast(ext.errors[0], 6000);
    }
    persist();
    render();
  } catch (err) {
    console.warn('Enrich failed', err);
  } finally {
    enriching.delete(show.id);
  }
}

async function refreshAll(force = false) {
  for (const s of [...shows]) {
    if (!force && s.status === 'dropped' && s.ext) continue;
    await ensureEnriched(s, force);
  }
}

function posterHTML(s, cls = '', overlay = '') {
  const fallback = `<div class="poster-fallback" style="--h:${hue(s.title)}"><b>${esc(s.title)}</b>${s.year ? `<small>${esc(s.year)}</small>` : ''}</div>`;
  const img = s.poster ? `<img src="${esc(s.poster)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : '';
  return `<div class="poster ${cls}">${fallback}${img}${overlay}</div>`;
}

// ---------- Link metadata ----------
// Drop tracking params (?igsh=, ?fqnt=, ?_r=…) so the same post isn't saved twice.
function cleanUrl(url) {
  try {
    const u = new URL(url);
    if (/(^|\.)(instagram|tiktok)\.com$/i.test(u.hostname)) u.search = '';
    u.hash = '';
    return u.toString();
  } catch {
    return url;
  }
}

// Shrink an image and wrap it as a Gemini inline_data part.
async function imagePart(source, max = 1024) {
  const blob = source instanceof Blob ? source : await fetch(source, { referrerPolicy: 'no-referrer' }).then((r) => {
    if (!r.ok) throw new Error('Image ' + r.status);
    return r.blob();
  });
  const bmp = await createImageBitmap(blob);
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const cv = document.createElement('canvas');
  cv.width = Math.round(bmp.width * scale);
  cv.height = Math.round(bmp.height * scale);
  cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
  const jpeg = await new Promise((res) => cv.toBlob(res, 'image/jpeg', 0.82));
  const data = await new Promise((res) => {
    const fr = new FileReader();
    fr.onload = () => res(String(fr.result).split(',')[1]);
    fr.readAsDataURL(jpeg);
  });
  return { inline_data: { mime_type: 'image/jpeg', data } };
}

// TikTok's public oEmbed gives the caption and cover image (titles are often written on it).
async function tiktokMeta(url) {
  const res = await fetch('https://www.tiktok.com/oembed?url=' + encodeURIComponent(url));
  if (!res.ok) return {};
  const j = await res.json();
  const cover = j.thumbnail_url ? await imagePart(j.thumbnail_url).catch(() => null) : null;
  return { caption: j.title || '', author: j.author_name || '', images: cover ? [cover] : [] };
}

// Instagram blocks browser requests, so its public embed page is read through Jina Reader
// (free, no key). The raw HTML carries the caption and every carousel slide, which matters
// for "if you liked X, watch these" posts where the titles only appear on the slides.
async function instagramMeta(url) {
  const code = url.match(/instagram\.com\/(?:[^/]+\/)?(?:p|reels?|tv)\/([A-Za-z0-9_-]+)/i)?.[1];
  if (!code) return {};
  const res = await fetch(`https://r.jina.ai/https://www.instagram.com/p/${code}/embed/captioned/`, { headers: { 'X-Return-Format': 'html' } });
  if (!res.ok) return {};
  const raw = await res.text();
  const doc = new DOMParser().parseFromString(raw, 'text/html');
  const author = doc.querySelector('.UsernameText')?.textContent.trim() || '';
  let caption = (doc.querySelector('.Caption')?.textContent || '').replace(/\s+/g, ' ').replace(/View all [\d,]+ comments?/i, '').trim();
  if (author && caption.startsWith(author)) caption = caption.slice(author.length).trim();
  const slides = [];
  for (const m of raw.matchAll(/display_url\\*"\s*:\s*\\*"(https:.*?)\\*"/g)) {
    const u = m[1].replace(/\\+\//g, '/').replace(/\\+u([0-9a-f]{4})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
    if (!slides.includes(u)) slides.push(u);
  }
  if (!slides.length) {
    const img = doc.querySelector('.EmbeddedMediaImage')?.getAttribute('src');
    if (img) slides.push(img);
  }
  const images = (await Promise.all(slides.slice(0, 12).map((u) => imagePart(u).catch(() => null)))).filter(Boolean);
  return { caption, author, images };
}

async function fetchLinkMeta(url) {
  try {
    if (platformOf(url) === 'TikTok') return await tiktokMeta(url);
    if (platformOf(url) === 'Instagram') return await instagramMeta(url);
  } catch (err) {
    console.warn('Link preview failed', err);
  }
  return {};
}

// ---------- Gemini ----------
async function gemini(prompt, { tools = true, images = [] } = {}) {
  if (!settings.apiKey) {
    openSettings();
    throw new Error('Add your Gemini API key first.');
  }
  const model = (settings.model || DEFAULT_MODEL).trim();
  const body = {
    contents: [{ role: 'user', parts: [...images, { text: prompt }] }],
    generationConfig: { temperature: 0.2 },
  };
  if (tools) body.tools = [{ url_context: {} }, { google_search: {} }];

  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': settings.apiKey },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data?.error?.message || `HTTP ${res.status}`;
    // Some models don't support combined tools; retry once without them.
    if (tools && res.status === 400 && /tool|url_context|search/i.test(msg)) return gemini(prompt, { tools: false, images });
    throw new Error('Gemini: ' + msg);
  }
  const text = (data.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('');
  if (!text) throw new Error('Gemini returned an empty response.');
  return text;
}

function parseJSON(text) {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const raw = fenced ? fenced[1] : text;
  const start = raw.search(/[[{]/);
  const end = Math.max(raw.lastIndexOf('}'), raw.lastIndexOf(']'));
  if (start < 0 || end < start) throw new Error('Could not read Gemini response.');
  return JSON.parse(raw.slice(start, end + 1));
}

const SHOW_SCHEMA = `{
  "title": string | null,      // official title of the TV show / movie, null if you can't tell
  "year": number | null,       // first release year
  "type": "TV Series" | "Movie" | "Anime" | "Documentary" | "Miniseries" | "Other",
  "genres": string[],          // 1-4 from: ${GENRES.join(', ')}
  "tags": string[],            // 2-6 specific sub-genres or vibes, preferably from: ${TAGS.join(', ')}
  "synopsis": string,          // 1-2 sentences, no spoilers
  "where_to_watch": string[],  // streaming services in the US, if known
  "critic_score": number | null, // typical audience rating out of 10 (e.g. IMDb)
  "wikipedia_title": string | null, // exact English Wikipedia article title, if one exists
  "confidence": number         // 0-1, how sure you are of the identification
}`;

// Returns every show in a clip, post or screenshots: one for a normal clip, several for
// compilations like "5 shows to watch if you loved Severance".
async function identifyShows({ url = '', hint = '', meta = {} }) {
  const n = meta.images?.length || 0;
  const source = url ? `this ${platformOf(url)} post` : 'these screenshots';
  const prompt = `A user saw ${source} and wants to know which TV shows or movies are in it.

${url ? `URL: ${url}\n` : ''}${meta.caption ? `Caption: ${meta.caption}\n` : ''}${meta.author ? `Posted by: ${meta.author}\n` : ''}${hint ? `User's hint: ${hint}\n` : ''}${n ? `Attached: ${n} image${n > 1 ? 's' : ''} from it${n > 1 ? ', in order (carousel slides, cover frames or screenshots)' : ''}. Read any titles, posters or logos shown on them; recommendation lists usually put each title on its own slide.\n` : ''}
${url ? 'Open the URL if you can, and use search to confirm. ' : 'Use search to confirm. '}Clips are often fan edits, so look for show names, hashtags, character names, or actors.
Most posts are about one show, but some are compilations or recommendation lists ("if you liked X, watch these", "top 5 thrillers"). List every distinct show or movie it features or recommends, in the order they appear. Don't include a show that's only the point of comparison (the X in "if you liked X").
Respond with ONLY a JSON object: { "shows": [ ...one object per show matching this shape... ] }
${SHOW_SCHEMA}`;
  const res = parseJSON(await gemini(prompt, { images: meta.images || [] }));
  const list = Array.isArray(res) ? res : Array.isArray(res.shows) ? res.shows : [res];
  return list.filter((x) => x && typeof x === 'object').slice(0, 20);
}

async function identifyFromTitle(title, extra = '') {
  const prompt = `Look up this TV show or movie: "${title}"${extra ? ` (${extra})` : ''}.
Respond with ONLY a JSON object matching this shape:
${SHOW_SCHEMA}`;
  return parseJSON(await gemini(prompt));
}

function applyInfo(show, info) {
  if (info.title) show.title = String(info.title).trim();
  if (info.year) show.year = Number(info.year) || show.year;
  if (info.type) show.type = info.type;
  if (Array.isArray(info.genres) && info.genres.length) show.genres = [...new Set(info.genres.map(canonicalGenre).filter(Boolean))];
  if (Array.isArray(info.tags) && info.tags.length) show.tags = [...new Set(info.tags.map(canonicalTag).filter(Boolean))].slice(0, MAX_TAGS);
  if (info.synopsis) show.synopsis = info.synopsis;
  if (Array.isArray(info.where_to_watch)) show.platforms = info.where_to_watch.filter(Boolean);
  if (info.critic_score != null) show.criticScore = Number(info.critic_score) || null;
  if (info.wikipedia_title) show.wikiTitle = info.wikipedia_title;
  if (info.confidence != null) show.confidence = Number(info.confidence);
}

function findExisting(title, year) {
  const n = normTitle(title);
  if (!n) return null;
  return shows.find((s) => normTitle(s.title) === n && (!year || !s.year || Math.abs(s.year - year) <= 1)) || null;
}

function newShow() {
  return {
    id: uid(), title: '', year: null, type: 'TV Series', genres: [], tags: [], synopsis: '',
    platforms: [], criticScore: null, confidence: null, links: [], poster: '', wikiTitle: '',
    status: 'want', rating: null, notes: '', watchedEps: [], addedAt: Date.now(),
  };
}

// ---------- Adding ----------
async function addLinks() {
  const urls = [...new Set($('#linksInput').value.split(/\s+/).map((s) => s.trim()).filter((s) => /^https?:\/\//i.test(s)).map(cleanUrl))];
  const hint = $('#hintInput').value.trim();
  if (!urls.length) return toast('Paste at least one link.');
  if (!settings.apiKey) { closeSheet('#addSheet'); openSettings(); return toast('Add your Gemini API key first.'); }

  $('#linksInput').value = '';
  $('#hintInput').value = '';
  closeSheet('#addSheet');

  const fresh = urls.filter((url) => !shows.some((s) => s.links.some((l) => l.url === url)));
  if (fresh.length < urls.length) toast('Some of those are already in your list.');
  const jobs = fresh.map((url) => ({ id: uid(), url }));
  pending.push(...jobs);
  render();

  const failed = [];
  for (const job of jobs) {
    try {
      const meta = await fetchLinkMeta(job.url);
      const found = await identifyShows({ url: job.url, hint, meta });
      saveFound(found, { url: job.url, platform: platformOf(job.url), caption: meta.caption || '' });
    } catch (e) {
      console.error(e);
      failed.push(job.url);
      toast(e.message, 6000);
    } finally {
      pending = pending.filter((p) => p !== job);
      render();
    }
  }
  if (failed.length) $('#linksInput').value = failed.join('\n');
}

// Add each identified show (or attach the source to shows already in the library).
function saveFound(found, link) {
  found = found.filter((x) => x.title);
  if (!found.length) found = [{ title: 'Unknown show', confidence: 0 }];
  link = { ...link, addedAt: Date.now(), showCount: found.length };
  let existed = 0;
  // Reverse so the first show in the post ends up first in the list.
  for (const info of [...found].reverse()) {
    const existing = findExisting(info.title, info.year);
    if (existing) {
      if (!link.url || !existing.links.some((l) => l.url === link.url)) existing.links.push({ ...link });
      existed++;
    } else {
      const show = newShow();
      applyInfo(show, info);
      show.links.push({ ...link });
      shows.unshift(show);
      ensureEnriched(show, true);
    }
  }
  const what = link.url ? 'that post' : 'those screenshots';
  if (found.length > 1) toast(`Found ${found.length} shows in ${what}${existed ? ` (${existed} already in your list)` : ''}`, 4500);
  else if (existed) toast(`${found[0].title} is already in your list`);
  persist();
}

async function addFromScreenshots(files) {
  if (!files.length) return;
  if (!settings.apiKey) { closeSheet('#addSheet'); openSettings(); return toast('Add your Gemini API key first.'); }
  const hint = $('#hintInput').value.trim();
  $('#hintInput').value = '';
  closeSheet('#addSheet');
  const job = { id: uid(), url: `${files.length} screenshot${files.length > 1 ? 's' : ''}` };
  pending.push(job);
  render();
  try {
    const images = await Promise.all([...files].slice(0, 12).map((f) => imagePart(f)));
    const found = await identifyShows({ hint, meta: { images } });
    saveFound(found, { url: '', platform: 'Screenshot', caption: hint });
  } catch (e) {
    console.error(e);
    toast(e.message, 6000);
  } finally {
    pending = pending.filter((p) => p !== job);
    render();
  }
}

async function addByTitle(title) {
  if (findExisting(title)) return toast(`"${title}" is already in your list.`);
  closeSheet('#addSheet');
  if (!settings.apiKey && !settings.tmdbKey) {
    // No keys: enter details by hand.
    const show = newShow();
    show.title = title;
    return openEdit(show, true);
  }
  const job = { id: uid(), url: title };
  pending.push(job);
  render();
  try {
    const show = newShow();
    show.title = title;
    if (settings.apiKey) {
      applyInfo(show, await identifyFromTitle(title));
    } else {
      // TMDB only: find the title, then take its canonical name, type and year.
      const hit = await tmdb.find(settings.tmdbKey, show);
      if (!hit) throw new Error(`Couldn't find "${title}" on TMDB.`);
      const d = await tmdb.get(settings.tmdbKey, `/${hit.kind}/${hit.id}`);
      show.title = d.title || d.name || title;
      show.type = hit.kind === 'movie' ? 'Movie' : 'TV Series';
      show.ext = { tmdbId: hit.id, tmdbKind: hit.kind, fetchedAt: 0 };
    }
    if (findExisting(show.title, show.year)) toast(`"${show.title}" is already in your list.`);
    else {
      shows.unshift(show);
      persist();
      await ensureEnriched(show, true);
    }
  } catch (e) {
    toast(e.message, 6000);
  } finally {
    pending = pending.filter((p) => p !== job);
    render();
  }
}

function addFromRec(rec) {
  if (findExisting(rec.title, rec.year)) return toast('Already on your list.');
  const show = newShow();
  Object.assign(show, {
    title: rec.title, year: rec.year, type: rec.kind === 'movie' ? 'Movie' : 'TV Series',
    genres: rec.genres || [], synopsis: rec.overview || rec.why || '', poster: rec.poster || '',
    wikiTitle: rec.wikiTitle || '',
  });
  if (rec.tmdbId) show.ext = { tmdbId: rec.tmdbId, tmdbKind: rec.kind, fetchedAt: 0 };
  shows.unshift(show);
  persist();
  render();
  ensureEnriched(show, true);
  toast(`Added ${show.title} to your watchlist`);
  return show;
}

// ---------- Recommendation % ----------
// Genre and tag affinity learned from your star ratings, nudged by critic scores.
// Tags are stored as "#Dystopian" so they don't collide with a genre of the same name.
const features = (s) => [...s.genres, ...tagsOf(s).map((t) => '#' + t)];
const featureLabel = (f) => f.replace(/^#/, '');

function genreAffinity() {
  const sums = {}, counts = {};
  for (const s of shows) {
    if (!s.rating) continue;
    const v = (s.rating - 3) / 2; // 1★ → -1, 3★ → 0, 5★ → +1
    for (const g of features(s)) {
      sums[g] = (sums[g] || 0) + v;
      counts[g] = (counts[g] || 0) + 1;
    }
  }
  const aff = {};
  // Shrink toward 0 so one rating doesn't dominate a genre.
  for (const g in sums) aff[g] = sums[g] / (counts[g] + 1);
  return aff;
}

// Best available critic score, out of 10.
function criticScore(show) {
  const x = show.ext || {};
  return x.imdbRating || x.tmdbRating || x.tvmazeRating || show.criticScore || null;
}

function matchPercent(show, aff) {
  const all = features(show);
  const known = all.filter((g) => g in aff);
  const genreScore = known.length ? known.reduce((a, g) => a + aff[g], 0) / known.length : 0;
  const coverage = all.length ? known.length / all.length : 0;
  const cs = criticScore(show);
  const critic = cs ? Math.max(-1, Math.min(1, (cs - 6.5) / 2.5)) : 0;
  const pct = 55 + 35 * genreScore * (0.5 + 0.5 * coverage) + 10 * critic;
  return Math.round(Math.max(1, Math.min(99, pct)));
}

function matchClass(p) { return p >= 75 ? 'good' : p >= 55 ? 'ok' : 'low'; }

// Genres that pushed a show's score up, for the "why" line.
function topReasons(show, aff) {
  return features(show).filter((g) => aff[g] > 0.1).sort((a, b) => aff[b] - aff[a]).slice(0, 2).map(featureLabel);
}

function computeMatches() {
  const aff = genreAffinity();
  const hasRatings = shows.some((s) => s.rating);
  const map = new Map();
  for (const s of shows) map.set(s.id, hasRatings && !s.rating ? matchPercent(s, aff) : null);
  return { aff, hasRatings, map };
}

// ---------- Home ----------
const STATUS_LABEL = { want: 'Watchlist', watching: 'Watching', watched: 'Watched', dropped: 'Dropped' };

function render() {
  const { aff, hasRatings, map } = computeMatches();
  renderHero(aff, hasRatings, map);
  renderUpNext();

  const inStatus = shows.filter((s) => view.status === 'all' || s.status === view.status);
  const genreCounts = {};
  for (const s of inStatus) for (const g of s.genres) genreCounts[g] = (genreCounts[g] || 0) + 1;
  const genres = Object.keys(genreCounts).sort((a, b) => genreCounts[b] - genreCounts[a] || a.localeCompare(b));
  if (view.genre && !genreCounts[view.genre]) view.genre = null;
  $('#genreChips').hidden = genres.length < 2;
  $('#genreChips').innerHTML = [
    `<button class="chip ${!view.genre ? 'active' : ''}" data-genre="">All genres</button>`,
    ...genres.map((g) => `<button class="chip ${view.genre === g ? 'active' : ''}" data-genre="${esc(g)}">${esc(g)}<span class="n">${genreCounts[g]}</span></button>`),
  ].join('');

  // Nuanced tags, scoped to the chosen genre. Only tags shared by 2+ shows are useful as filters.
  const inGenre = inStatus.filter((s) => !view.genre || s.genres.includes(view.genre));
  const tagCounts = {};
  for (const s of inGenre) for (const t of tagsOf(s)) tagCounts[t] = (tagCounts[t] || 0) + 1;
  const tags = Object.keys(tagCounts).filter((t) => tagCounts[t] > 1 || t === view.tag)
    .sort((a, b) => tagCounts[b] - tagCounts[a] || a.localeCompare(b)).slice(0, 24);
  if (view.tag && !tagCounts[view.tag]) view.tag = null;
  $('#tagChips').hidden = tags.length === 0;
  $('#tagChips').innerHTML = tags.map((t) => `<button class="chip small ${view.tag === t ? 'active' : ''}" data-tag="${esc(t)}">${esc(t)}<span class="n">${tagCounts[t]}</span></button>`).join('');

  const q = view.search.toLowerCase();
  const list = inGenre.filter((s) =>
    (!view.tag || tagsOf(s).includes(view.tag)) &&
    (!q || [s.title, s.synopsis, s.notes, ...s.genres, ...tagsOf(s), ...(s.ext?.cast || []).map((c) => c.name)].join(' ').toLowerCase().includes(q)));

  const m = (s) => map.get(s.id) ?? -1;
  const sorters = {
    match: (a, b) => m(b) - m(a) || (b.rating || 0) - (a.rating || 0) || b.addedAt - a.addedAt,
    recent: (a, b) => b.addedAt - a.addedAt,
    rating: (a, b) => (b.rating || 0) - (a.rating || 0) || b.addedAt - a.addedAt,
    title: (a, b) => a.title.localeCompare(b.title),
  };
  list.sort(sorters[view.sort]);

  $('#countLabel').textContent = `${list.length} ${list.length === 1 ? 'title' : 'titles'}`;
  const empty = shows.length === 0 && pending.length === 0;
  $('#emptyState').hidden = !empty;
  for (const id of ['#statusTabs', '.listbar']) $(id).hidden = empty;
  if (empty) $('#genreChips').hidden = $('#tagChips').hidden = true;

  const pendingTiles = pending.map((p) => `<div class="tile pending">
      <div class="poster"><div class="pending-label"><span class="spinner"></span>Finding show…</div></div>
      <div class="tile-title">${esc(/^https?:/.test(p.url) ? platformOf(p.url) + ' clip' : p.url)}</div>
    </div>`).join('');
  $('#grid').innerHTML = pendingTiles + list.map((s) => tileHTML(s, map.get(s.id))).join('');

  if (detailId) renderDetail();
}

function tileHTML(s, match) {
  let badge = '';
  if (s.rating) badge = `<span class="badge rated">${STAR}${s.rating}</span>`;
  else if (match != null) badge = `<span class="badge ${matchClass(match)}"><span class="dot"></span>${match}%</span>`;
  const check = s.confidence != null && s.confidence < 0.6 ? `<span class="badge check">${icon('alert')}Check</span>` : '';
  const p = s.status === 'watching' || s.status === 'watched' ? epProgress(s) : null;
  const bar = p && p.done ? `<span class="tile-progress"><span style="width:${Math.round(p.pct * 100)}%"></span></span>` : '';
  const soon = s.status !== 'dropped' && p?.upcoming && dayDiff(p.upcoming[4]) <= 7
    ? `<span class="badge left new">New ep ${esc(airLabel(p.upcoming[4]).replace(/day$/, ''))}</span>` : '';
  let sub = [s.year, s.genres[0]].filter(Boolean).join(' · ');
  if (p && s.status === 'watching') sub = p.next ? `Up next ${epCode(p.next)}` : 'All caught up';
  return `<button class="tile" data-id="${s.id}">
    ${posterHTML(s, '', badge + soon + check + bar)}
    <div class="tile-title">${esc(s.title)}</div>
    <div class="tile-sub">${esc(sub)}</div>
  </button>`;
}

function renderHero(aff, hasRatings, map) {
  const hero = $('#hero');
  if (!shows.length) { hero.innerHTML = ''; return; }
  if (!hasRatings) {
    hero.innerHTML = `<div class="hero prompt">
      <div class="hero-icon">${STAR}</div>
      <div><h2>Rate what you've seen</h2><p class="muted small">Tap a poster and give it stars. Show Track learns your taste and scores everything else.</p></div>
    </div>`;
    return;
  }
  const candidates = shows.filter((s) => !s.rating && s.status === 'want');
  const best = candidates.sort((a, b) => map.get(b.id) - map.get(a.id))[0];
  if (!best) {
    hero.innerHTML = `<div class="hero prompt">
      <div class="hero-icon">${icon('sparkle')}</div>
      <div><h2>Your watchlist is clear</h2><p class="muted small">Ask Gemini for new picks based on your ratings.</p>
      <button class="pill-btn hero-discover" data-open="discover">${icon('sparkle')}Get suggestions</button></div>
    </div>`;
    return;
  }
  const pct = map.get(best.id);
  const reasons = topReasons(best, aff);
  const why = reasons.length ? `Because you rate ${reasons.join(' & ')} highly` : best.genres.slice(0, 3).join(' · ');
  const bg = best.ext?.backdrop;
  hero.innerHTML = `<button class="hero ${bg ? 'has-bg' : ''}" data-id="${best.id}" style="--tint-h:${best.ext?.hue ?? 158}">
    ${bg ? `<img class="backdrop sharp" src="${esc(bg)}" alt="" referrerpolicy="no-referrer">`
         : best.poster ? `<img class="backdrop" src="${esc(best.poster)}" alt="" referrerpolicy="no-referrer">` : ''}
    ${posterHTML(best, 'hero-poster')}
    <div>
      <div class="eyebrow">Top pick for you</div>
      <h2>${esc(best.title)}</h2>
      <p class="why">${esc(why)}</p>
      <div class="hero-match"><b>${pct}%</b><span>match</span></div>
    </div>
  </button>
  <div class="hero-links"><button class="pill-btn" data-open="discover">${icon('sparkle')}More like what you love</button></div>`;
}

// "Up next" row: the next episode of everything you're watching, plus new episodes airing soon.
function renderUpNext() {
  const cards = [];
  for (const s of shows) {
    if (s.status === 'dropped') continue;
    const p = epProgress(s);
    if (!p) continue;
    if (s.status === 'watching' && p.next) {
      cards.push({ s, ep: p.next, p, sort: 0 });
    } else if ((s.status === 'watching' || s.status === 'watched') && p.upcoming && dayDiff(p.upcoming[4]) <= 14) {
      cards.push({ s, ep: p.upcoming, p, sort: 1 + dayDiff(p.upcoming[4]), soon: true });
    }
  }
  cards.sort((a, b) => a.sort - b.sort);
  const box = $('#upNext');
  box.hidden = !cards.length;
  if (!cards.length) { box.innerHTML = ''; return; }
  box.innerHTML = `<div class="section-head"><h2>Up next</h2><span class="muted small">${cards.length}</span></div>
    <div class="up-row scroll-x">${cards.map(({ s, ep, p, soon }) => {
      const img = tvmazeImage(ep[6]) || s.ext?.backdrop || s.poster;
      return `<div class="up-card" data-id="${s.id}" style="--tint-h:${s.ext?.hue ?? 158}">
        ${img ? `<img src="${esc(img)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}
        <div class="up-info">
          <span class="up-show">${esc(s.title)}</span>
          <span class="up-ep">${epCode(ep)} · ${esc(ep[3])}</span>
          ${soon ? `<span class="up-when">${icon('calendar')}${esc(airLabel(ep[4]))}</span>`
                 : `<span class="up-bar"><span style="width:${Math.round(p.pct * 100)}%"></span></span>`}
        </div>
        ${soon ? '' : `<button class="up-check" data-ep="${ep[0]}" aria-label="Mark ${epCode(ep)} watched">${icon('check')}</button>`}
      </div>`;
    }).join('')}</div>`;
}

$('#upNext').addEventListener('click', (e) => {
  const card = e.target.closest('.up-card');
  if (!card) return;
  const show = findShow(card.dataset.id);
  const check = e.target.closest('[data-ep]');
  if (check) {
    setEpisodes(show, [Number(check.dataset.ep)], true);
    toast(`Marked ${show.title} ${epCode(show.ext.eps.find((x) => x[0] === Number(check.dataset.ep)))} watched`);
  } else openDetail(show.id);
});

// ---------- Show page ----------
function openDetail(id) {
  detailId = id;
  const s = findShow(id);
  detailUI.expanded = false;
  detailUI.season = epProgress(s)?.next?.[1] ?? null;
  renderDetail();
  openSheet('#detailSheet');
  $('#detailSheet').scrollTop = 0;
  if (s) ensureEnriched(s);
}

function scoreTiles(s, match) {
  const x = s.ext || {};
  const tiles = [];
  if (s.rating) tiles.push(`<div class="score you"><b>${s.rating}<small>/5</small></b><span>You</span></div>`);
  else if (match != null) tiles.push(`<div class="score match ${matchClass(match)}"><b>${match}<small>%</small></b><span>Match</span></div>`);
  if (x.imdbRating) tiles.push(`<a class="score imdb" href="https://www.imdb.com/title/${esc(x.imdb)}/" target="_blank" rel="noopener"><b>${x.imdbRating}</b><span>IMDb</span></a>`);
  if (x.rt != null) tiles.push(`<div class="score rt ${x.rt >= 60 ? 'fresh' : 'rotten'}"><b>${x.rt}<small>%</small></b><span>${x.rt >= 60 ? '🍅' : '🤢'} Tomatometer</span></div>`);
  if (x.metacritic != null) tiles.push(`<div class="score mc ${x.metacritic >= 61 ? 'hi' : x.metacritic >= 40 ? 'mid' : 'lo'}"><b>${x.metacritic}</b><span>Metacritic</span></div>`);
  if (x.tmdbRating) tiles.push(`<div class="score"><b>${x.tmdbRating}</b><span>TMDB</span></div>`);
  else if (x.tvmazeRating) tiles.push(`<div class="score"><b>${x.tvmazeRating}</b><span>TVMaze</span></div>`);
  if (!x.imdbRating && !x.tmdbRating && !x.tvmazeRating && s.criticScore) tiles.push(`<div class="score"><b>${s.criticScore}</b><span>Critics</span></div>`);
  return tiles.join('');
}

function factsHTML(s) {
  const x = s.ext || {};
  const isTV = s.type !== 'Movie';
  const rows = [];
  if (x.creators?.length) rows.push(['Created by', x.creators.join(', ')]);
  if (x.directors?.length && !isTV) rows.push(['Directed by', x.directors.join(', ')]);
  if (x.network) rows.push(['Network', x.network]);
  if (x.runtime) rows.push(['Runtime', `${x.runtime} min${isTV ? ' / episode' : ''}`]);
  if (x.seasons) rows.push(['Seasons', `${x.seasons}${x.episodeCount ? ` · ${x.episodeCount} episodes` : ''}`]);
  if (x.premiered) rows.push(['Aired', `${x.premiered.slice(0, 4)}${x.ended ? `–${x.ended.slice(0, 4)}` : x.status === 'Running' ? '–now' : ''}`]);
  if (x.certification || x.rated) rows.push(['Rated', x.certification || x.rated]);
  if (x.boxOffice) rows.push(['Box office', x.boxOffice]);
  if (x.awards) rows.push(['Awards', x.awards]);
  if (!rows.length) return '';
  return `<dl class="facts">${rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`;
}

function providersHTML(s) {
  const pv = s.ext?.providers;
  if (pv && (pv.stream.length || pv.rent.length || pv.buy.length)) {
    const logos = (arr) => arr.map((p) => `<span class="provider">${p.logo ? `<img src="${esc(p.logo)}" alt="" loading="lazy">` : ''}${esc(p.name)}</span>`).join('');
    const other = [...new Set([...pv.rent, ...pv.buy].map((p) => p.name))].slice(0, 5);
    return `${pv.stream.length ? `<div class="providers">${logos(pv.stream)}</div>` : '<p class="muted small">Not streaming on a subscription right now.</p>'}
      ${other.length ? `<p class="muted small" style="margin-top:10px">Rent or buy: ${esc(other.join(', '))}</p>` : ''}
      ${pv.link ? `<a class="source-link" href="${esc(pv.link)}" target="_blank" rel="noopener">All options via JustWatch ${icon('external')}</a>` : ''}`;
  }
  const names = [...new Set([...(s.platforms || []), s.ext?.network].filter(Boolean))];
  return names.length ? `<div class="providers">${names.map((n) => `<span class="provider">${esc(n)}</span>`).join('')}</div>` : '';
}

function episodesHTML(s, p) {
  const seasons = [...new Set(p.eps.map((e) => e[1]))];
  if (detailUI.season == null || !seasons.includes(detailUI.season)) detailUI.season = seasons[0];
  const watched = new Set(s.watchedEps || []);
  const now = Date.now();
  const inSeason = p.eps.filter((e) => e[1] === detailUI.season);
  const airedInSeason = inSeason.filter((e) => e[4] && e[4] <= now);
  const seasonDone = airedInSeason.length && airedInSeason.every((e) => watched.has(e[0]));
  const seasonPct = (n) => {
    const aired = p.eps.filter((e) => e[1] === n && e[4] && e[4] <= now);
    return aired.length ? aired.filter((e) => watched.has(e[0])).length / aired.length : 0;
  };
  return `<div class="season-tabs scroll-x">${seasons.map((n) => `<button data-season="${n}" class="${n === detailUI.season ? 'on' : ''}" style="--sp:${Math.round(seasonPct(n) * 100)}%">Season ${n}</button>`).join('')}</div>
    <div class="ep-head">
      <span class="muted small">${airedInSeason.filter((e) => watched.has(e[0])).length} of ${inSeason.length} watched</span>
      ${airedInSeason.length ? `<button class="link-btn" data-season-all="${seasonDone ? 'off' : 'on'}">${seasonDone ? 'Unmark season' : 'Mark season watched'}</button>` : ''}
    </div>
    <div class="ep-list">${inSeason.map((e) => {
      const aired = e[4] && e[4] <= now;
      const on = watched.has(e[0]);
      const img = tvmazeImage(e[6]);
      return `<div class="ep ${on ? 'on' : ''} ${aired ? '' : 'future'}">
        <div class="ep-img">${img ? `<img src="${esc(img)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}<span>E${e[2]}</span></div>
        <div class="ep-txt"><b>${esc(e[3])}</b><small>${e[4] ? (aired ? new Date(e[4]).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : `Airs ${esc(airLabel(e[4]))}`) : 'TBA'}${e[5] ? ` · ${e[5]}m` : ''}</small></div>
        ${aired ? `<button class="ep-check" data-ep="${e[0]}" aria-label="${on ? 'Unmark' : 'Mark'} watched">${icon('check')}</button>` : ''}
      </div>`;
    }).join('')}</div>`;
}

function renderDetail() {
  const s = findShow(detailId);
  if (!s) { closeSheet('#detailSheet'); return; }
  const x = s.ext || {};
  const { aff, map } = computeMatches();
  const match = map.get(s.id);
  const p = epProgress(s);
  const sheet = $('#detailSheet');
  sheet.style.setProperty('--tint-h', x.hue ?? 158);
  $('#detailTitle').textContent = s.title;

  const isTV = s.type !== 'Movie';
  const meta = [x.certification || x.rated, s.year, isTV ? (x.seasons ? `${x.seasons} season${x.seasons > 1 ? 's' : ''}` : s.type) : (x.runtime ? `${Math.floor(x.runtime / 60)}h ${x.runtime % 60}m` : 'Movie')].filter(Boolean);
  const statusPill = x.status === 'Running' ? '<span class="air-pill live">Airing</span>' : x.status === 'Ended' ? '<span class="air-pill">Ended</span>' : '';
  const about = s.synopsis || x.overview || '';
  const longAbout = [x.extract, x.summary].find((t) => t && t.length > about.length + 40) || '';
  const reasons = topReasons(s, aff);

  let progressCard = '';
  if (p) {
    const pct = Math.round(p.pct * 100);
    if (p.next) {
      progressCard = `<div class="next-card">
        <div class="next-img">${p.next[6] ? `<img src="${esc(tvmazeImage(p.next[6]))}" alt="" referrerpolicy="no-referrer">` : ''}</div>
        <div class="next-txt"><span class="eyebrow">${p.done ? 'Up next' : 'Start watching'}</span><b>${epCode(p.next)}</b><small>${esc(p.next[3])}</small></div>
        <button class="next-check" data-ep="${p.next[0]}" aria-label="Mark watched">${icon('check')}</button>
      </div>`;
    } else if (p.aired) {
      progressCard = `<div class="next-card done"><div class="next-txt"><span class="eyebrow">All caught up</span><b>${p.upcoming ? `Next episode ${esc(airLabel(p.upcoming[4]))}` : x.status === 'Ended' ? 'You finished the series' : 'Waiting on new episodes'}</b>${p.upcoming ? `<small>${epCode(p.upcoming)} · ${esc(p.upcoming[3])}</small>` : ''}</div></div>`;
    }
    progressCard += `<div class="progress-line"><span class="bar"><span style="width:${pct}%"></span></span><span class="muted small">${p.done}/${p.aired} episodes · ${pct}%</span></div>`;
    if (p.upcoming && p.next) progressCard += `<p class="air-note">${icon('calendar')}New episode ${esc(airLabel(p.upcoming[4]))} · ${epCode(p.upcoming)}</p>`;
  }

  const cast = (x.cast || []).filter((c) => c.name);
  const recs = (x.recs || []).filter((r) => r.poster);
  const links = [
    x.imdb && ['IMDb', `https://www.imdb.com/title/${x.imdb}/`],
    x.wikiUrl && ['Wikipedia', x.wikiUrl],
    x.officialSite && ['Official site', x.officialSite],
    x.tmdbId && ['TMDB', `https://www.themoviedb.org/${x.tmdbKind}/${x.tmdbId}`],
  ].filter(Boolean);
  const clips = s.links.filter((l) => l.url).map((l) => {
    const pf = l.platform || platformOf(l.url);
    const cls = pf === 'TikTok' ? 'tiktok' : pf === 'Instagram' ? 'instagram' : 'other';
    return `<a class="clip" href="${esc(l.url)}" target="_blank" rel="noopener">
      <span class="src ${cls}">${pf === 'TikTok' ? '♪' : pf === 'Instagram' ? '◎' : '↗'}</span>
      <span class="txt"><div>${esc(pf)} clip${l.showCount > 1 ? ` · 1 of ${l.showCount} shows` : ''}</div><small>${esc(l.caption || l.url)}</small></span>
      ${icon('external')}</a>`;
  }).join('');
  const backdrop = x.backdrop || s.poster;

  $('#detailBody').innerHTML = `
    <div class="d-hero ${x.backdrop ? '' : 'blurred'}">
      ${backdrop ? `<img src="${esc(backdrop)}" alt="" referrerpolicy="no-referrer">` : ''}
    </div>
    <div class="d-head">
      ${posterHTML(s, 'd-poster')}
      <div class="d-title">
        <h2>${esc(s.title)}</h2>
        ${x.tagline ? `<p class="tagline">${esc(x.tagline)}</p>` : ''}
        <div class="d-meta">${statusPill}<span>${esc(meta.join(' · '))}</span></div>
      </div>
    </div>

    <div class="d-actions">
      <button class="btn tint" data-act="trailer">${icon('play')}Trailer</button>
      <button class="btn round" data-act="share" aria-label="Share">${icon('share')}</button>
      <button class="btn round" data-act="edit" aria-label="Edit">${icon('edit')}</button>
    </div>

    <div class="scores scroll-x">${scoreTiles(s, match)}</div>
    ${match != null && reasons.length ? `<p class="match-why">${icon('sparkle')}${match}% match: you tend to love ${esc(reasons.join(' and '))}.</p>` : ''}

    ${s.confidence != null && s.confidence < 0.6 ? `<div class="d-sec"><div class="notice">${icon('alert')}<span>Gemini wasn't sure about this one. Check it's right, or tap Edit to fix it.</span></div></div>` : ''}

    <div class="d-sec">
      <div class="seg">${Object.entries(STATUS_LABEL).map(([k, v]) => `<button data-status="${k}" class="${s.status === k ? 'on' : ''}">${v}</button>`).join('')}</div>
      <div class="stars-big">${[1, 2, 3, 4, 5].map((n) => `<button data-rate="${n}" class="${s.rating >= n ? 'on' : ''}" aria-label="${n} star${n > 1 ? 's' : ''}">${STAR}</button>`).join('')}</div>
    </div>

    ${p ? `<div class="d-sec"><h3>Your progress</h3>${progressCard}</div>` : ''}

    ${about ? `<div class="d-sec"><h3>About</h3>
      <p class="synopsis">${esc(detailUI.expanded && longAbout ? longAbout : about)}</p>
      ${longAbout ? `<button class="link-btn" data-act="more">${detailUI.expanded ? 'Show less' : 'Read more'}</button>` : ''}
      <div class="tags">${s.genres.map((g) => `<span class="tag">${esc(g)}</span>`).join('')}${tagsOf(s).map((t) => `<span class="tag sub">${esc(t)}</span>`).join('')}</div>
    </div>` : ''}

    ${providersHTML(s) ? `<div class="d-sec"><h3>Where to watch</h3>${providersHTML(s)}</div>` : ''}

    ${p ? `<div class="d-sec"><h3>Episodes</h3>${episodesHTML(s, p)}</div>` : ''}

    ${cast.length ? `<div class="d-sec flush"><h3>Cast</h3><div class="cast scroll-x">${cast.map((c) => `<div class="person">
      <div class="face">${c.photo ? `<img src="${esc(c.photo)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}<span>${esc(c.name.split(' ').map((w) => w[0]).slice(0, 2).join(''))}</span></div>
      <b>${esc(c.name)}</b>${c.character ? `<small>${esc(c.character)}</small>` : ''}</div>`).join('')}</div></div>` : ''}

    ${facts(s)}

    ${recs.length ? `<div class="d-sec flush"><h3>More like this</h3><div class="recs scroll-x">${recs.map((r, i) => {
      const have = findExisting(r.title, r.year);
      return `<div class="rec" data-rec="${i}">${posterHTML(r, '', `<button class="rec-add ${have ? 'done' : ''}" data-rec-add="${i}" aria-label="Add">${icon(have ? 'check' : 'plus')}</button>`)}<b>${esc(r.title)}</b><small>${esc([r.year, r.rating && `★ ${r.rating}`].filter(Boolean).join(' · '))}</small></div>`;
    }).join('')}</div></div>` : ''}

    ${clips ? `<div class="d-sec"><h3>Where you found it</h3><div class="clips">${clips}</div></div>` : ''}
    ${s.notes ? `<div class="d-sec"><h3>Notes</h3><p class="synopsis">${esc(s.notes)}</p></div>` : ''}
    ${links.length ? `<div class="d-sec"><div class="ext-links">${links.map(([n, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(n)} ${icon('external')}</a>`).join('')}</div></div>` : ''}

    <div class="d-sec d-foot">
      <button class="btn danger block" data-act="delete">Remove from library</button>
      ${enriching.has(s.id) ? '<p class="muted small center">Updating show info…</p>' : ''}
    </div>`;

  function facts(show) {
    const f = factsHTML(show);
    return f ? `<div class="d-sec"><h3>Details</h3>${f}</div>` : '';
  }
}

$('#detailBody').addEventListener('click', async (e) => {
  const s = findShow(detailId);
  if (!s) return;
  const t = e.target;
  const rate = t.closest('[data-rate]');
  const status = t.closest('[data-status]');
  const ep = t.closest('[data-ep]');
  const season = t.closest('[data-season]');
  const seasonAll = t.closest('[data-season-all]');
  const recAdd = t.closest('[data-rec-add]');
  const act = t.closest('[data-act]')?.dataset.act;

  if (rate) {
    const n = Number(rate.dataset.rate);
    s.rating = s.rating === n ? null : n;
    if (s.rating && s.status === 'want') s.status = 'watched';
    navigator.vibrate?.(8);
  } else if (status) {
    s.status = status.dataset.status;
  } else if (ep) {
    const id = Number(ep.dataset.ep);
    return setEpisodes(s, [id], !(s.watchedEps || []).includes(id));
  } else if (season) {
    detailUI.season = Number(season.dataset.season);
    return renderDetail();
  } else if (seasonAll) {
    const now = Date.now();
    const ids = s.ext.eps.filter((x) => x[1] === detailUI.season && x[4] && x[4] <= now).map((x) => x[0]);
    return setEpisodes(s, ids, seasonAll.dataset.seasonAll === 'on');
  } else if (recAdd) {
    const rec = s.ext.recs.filter((r) => r.poster)[recAdd.dataset.recAdd];
    if (rec && !findExisting(rec.title, rec.year)) addFromRec(rec);
    return;
  } else if (act === 'trailer') {
    return openTrailer(s);
  } else if (act === 'share') {
    const url = s.ext?.imdb ? `https://www.imdb.com/title/${s.ext.imdb}/` : s.links[0]?.url || '';
    const text = `${s.title}${s.year ? ` (${s.year})` : ''}`;
    try {
      if (navigator.share) await navigator.share({ title: s.title, text, url });
      else { await navigator.clipboard.writeText(`${text} ${url}`.trim()); toast('Copied'); }
    } catch { /* cancelled */ }
    return;
  } else if (act === 'more') {
    detailUI.expanded = !detailUI.expanded;
    return renderDetail();
  } else if (act === 'edit') {
    closeSheet('#detailSheet');
    return openEdit(s);
  } else if (act === 'delete') {
    if (!confirm(`Remove "${s.title}"?`)) return;
    shows = shows.filter((x) => x !== s);
    closeSheet('#detailSheet');
  } else return;
  persist();
  render();
});

$('#detailClose').addEventListener('click', () => closeSheet('#detailSheet'));
$('#detailSheet').addEventListener('scroll', (e) => {
  $('#detailSheet').classList.toggle('scrolled', e.target.scrollTop > 220);
}, { passive: true });

// ---------- Trailer ----------
function openTrailer(s) {
  const key = s.ext?.trailer;
  if (!key) {
    window.open(`https://www.youtube.com/results?search_query=${encodeURIComponent(`${s.title} ${s.year || ''} official trailer`)}`, '_blank', 'noopener');
    return;
  }
  $('#trailerFrame').innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(key)}?autoplay=1&playsinline=1&rel=0&modestbranding=1" title="Trailer" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>`;
  openSheet('#trailerSheet');
}
$('#trailerSheet').addEventListener('close', () => { $('#trailerFrame').innerHTML = ''; });

// ---------- Sheets ----------
function openSheet(sel) {
  const d = $(sel);
  d.returnValue = '';
  if (!d.open) d.showModal();
  // Keep focus on the sheet itself so the first button doesn't light up.
  d.focus({ preventScroll: true });
}
function closeSheet(sel) {
  const d = $(sel);
  if (d.open) d.close();
}

document.querySelectorAll('dialog.sheet, dialog.page').forEach((d) => {
  // Tap the dimmed backdrop to close.
  d.addEventListener('click', (e) => { if (e.target === d) d.close(); });

  // Swipe down from the top of a sheet to dismiss it.
  let startY = null, startX = 0, dy = 0;
  d.addEventListener('touchstart', (e) => {
    if (d.scrollTop > 0 || e.target.closest('input, textarea, select, .scroll-x, iframe')) { startY = null; return; }
    startY = e.touches[0].clientY;
    startX = e.touches[0].clientX;
    dy = 0;
  }, { passive: true });
  d.addEventListener('touchmove', (e) => {
    if (startY == null) return;
    const mx = Math.abs(e.touches[0].clientX - startX);
    dy = Math.max(0, e.touches[0].clientY - startY);
    if (mx > dy) { dy = 0; return; }
    d.style.transform = dy ? `translateY(${dy}px)` : '';
  }, { passive: true });
  d.addEventListener('touchend', () => {
    if (startY == null) return;
    d.style.transition = 'transform .2s ease';
    if (dy > 110) {
      d.style.transform = 'translateY(100%)';
      setTimeout(() => { d.close(); d.style.transform = ''; d.style.transition = ''; }, 180);
    } else {
      d.style.transform = '';
      setTimeout(() => { d.style.transition = ''; }, 200);
    }
    startY = null;
  });
});
$('#detailSheet').addEventListener('close', () => { detailId = null; $('#detailSheet').classList.remove('scrolled'); });

// ---------- Edit sheet ----------
let editing = null, editingIsNew = false;

function openEdit(show, isNew = false) {
  editing = show;
  editingIsNew = isNew;
  const f = $('#editForm').elements;
  $('#editHeading').textContent = isNew ? 'Add a show' : 'Edit show';
  f.title.value = show.title;
  f.year.value = show.year || '';
  f.type.value = show.type || 'TV Series';
  f.genres.value = show.genres.join(', ');
  f.tags.value = tagsOf(show).join(', ');
  f.synopsis.value = show.synopsis || '';
  f.notes.value = show.notes || '';
  openSheet('#editSheet');
}

function readEditForm(target) {
  const f = $('#editForm').elements;
  target.title = f.title.value.trim();
  target.year = Number(f.year.value) || null;
  target.type = f.type.value;
  const genres = [...new Set(f.genres.value.split(',').map(canonicalGenre).filter(Boolean))];
  const tags = [...new Set(f.tags.value.split(',').map(canonicalTag).filter(Boolean))];
  if (genres.join() !== target.genres.join()) target.genresEdited = true;
  if (tags.join() !== tagsOf(target).join()) target.tagsEdited = true;
  target.genres = genres;
  target.tags = tags;
  target.synopsis = f.synopsis.value.trim();
  target.notes = f.notes.value.trim();
}

$('#editSheet').addEventListener('close', () => {
  if ($('#editSheet').returnValue === 'save' && editing) {
    const before = editing.title + '|' + editing.year + '|' + editing.type;
    readEditForm(editing);
    const identityChanged = before !== editing.title + '|' + editing.year + '|' + editing.type;
    if (identityChanged) {
      // Different show now: drop cached info so it's looked up fresh.
      editing.poster = '';
      editing.ext = null;
      editing.watchedEps = [];
    }
    if (editingIsNew) {
      const dup = findExisting(editing.title, editing.year);
      if (dup) toast(`"${dup.title}" is already in your list.`);
      else shows.unshift(editing);
    } else {
      editing.confidence = null; // user confirmed it
    }
    persist();
    render();
    ensureEnriched(editing, identityChanged || editingIsNew);
    if (!editingIsNew) openDetail(editing.id);
  }
  editing = null;
});

$('#refetchBtn').addEventListener('click', async () => {
  const f = $('#editForm').elements;
  const title = f.title.value.trim();
  if (!title) return toast('Enter a title first.');
  const btn = $('#refetchBtn');
  btn.disabled = true;
  try {
    const info = await identifyFromTitle(title, f.year.value ? `released ${f.year.value}` : '');
    const tmp = { ...editing };
    readEditForm(tmp);
    applyInfo(tmp, info);
    Object.assign(editing, { platforms: tmp.platforms, criticScore: tmp.criticScore, wikiTitle: tmp.wikiTitle });
    f.title.value = tmp.title;
    f.year.value = tmp.year || '';
    f.type.value = tmp.type;
    f.genres.value = tmp.genres.join(', ');
    if (tmp.tags?.length) f.tags.value = tmp.tags.join(', ');
    f.synopsis.value = tmp.synopsis;
    toast('Details updated. Tap Save to keep them.');
  } catch (e) {
    toast(e.message, 6000);
  } finally {
    btn.disabled = false;
  }
});

// ---------- Discover ----------
let picks = [];

async function discover() {
  const rated = shows.filter((s) => s.rating);
  if (rated.length < 2) return toast('Rate at least 2 shows so Gemini knows your taste.');
  if (!settings.apiKey) { openSettings(); return toast('Add your Gemini API key first.'); }
  $('#discoverList').innerHTML = '<div class="skeleton"></div>'.repeat(4);
  openSheet('#discoverSheet');
  try {
    const lines = rated.map((s) => `- ${s.title}${s.year ? ` (${s.year})` : ''}: ${s.rating}/5`).join('\n');
    const tracked = shows.map((s) => s.title).join('; ');
    const text = await gemini(`Here are TV shows/movies I've rated (out of 5):
${lines}

Already on my list (don't suggest these): ${tracked}

Suggest 6 shows or movies I'd probably love. Respond with ONLY a JSON array of:
{ "title": string, "year": number, "type": "TV Series" | "Movie" | "Anime" | "Documentary" | "Miniseries", "genres": string[], "why": string (one short sentence), "match": number (0-100), "wikipedia_title": string | null }`, { tools: false });
    picks = parseJSON(text).map((p) => ({
      title: p.title, year: Number(p.year) || null, type: p.type || 'TV Series',
      kind: p.type === 'Movie' ? 'movie' : 'tv', genres: (p.genres || []).map(canonicalGenre),
      wikiTitle: p.wikipedia_title || '', why: p.why, match: Number(p.match) || null, poster: '',
    }));
    renderPicks();
    await Promise.all(picks.map(async (p) => { p.poster = await findPoster(p, keys()); }));
    renderPicks();
  } catch (e) {
    closeSheet('#discoverSheet');
    toast(e.message, 6000);
  }
}

function renderPicks() {
  $('#discoverList').innerHTML = picks.map((p, i) => {
    const have = findExisting(p.title, p.year);
    return `<div class="pick">
    ${posterHTML(p)}
    <div class="info">
      ${p.match ? `<span class="m">${p.match}% match</span>` : ''}
      <b>${esc(p.title)}${p.year ? ` <span class="muted">${esc(p.year)}</span>` : ''}</b>
      <p>${esc(p.why)}</p>
    </div>
    <button class="add ${have ? 'done' : ''}" data-pick="${i}" aria-label="Add to watchlist">${icon(have ? 'check' : 'plus')}</button>
  </div>`;
  }).join('');
}

$('#discoverList').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-pick]');
  if (!btn) return;
  const p = picks[btn.dataset.pick];
  if (!p || findExisting(p.title, p.year)) return;
  addFromRec(p);
  renderPicks();
});

// ---------- Settings ----------
function openSettings() {
  $('#apiKeyInput').value = settings.apiKey || '';
  $('#modelInput').value = settings.model || DEFAULT_MODEL;
  $('#tmdbKeyInput').value = settings.tmdbKey || '';
  $('#omdbKeyInput').value = settings.omdbKey || '';
  openSheet('#settingsSheet');
}
$('#settingsBtn').addEventListener('click', openSettings);
document.querySelectorAll('[data-reveal]').forEach((btn) => btn.addEventListener('click', () => {
  const i = $('#' + btn.dataset.reveal);
  i.type = i.type === 'password' ? 'text' : 'password';
  btn.textContent = i.type === 'password' ? 'Show' : 'Hide';
}));
$('#settingsSheet').addEventListener('close', () => {
  if ($('#settingsSheet').returnValue !== 'save') return;
  const before = settings.tmdbKey + '|' + settings.omdbKey;
  settings.apiKey = $('#apiKeyInput').value.trim();
  settings.model = $('#modelInput').value.trim() || DEFAULT_MODEL;
  settings.tmdbKey = $('#tmdbKeyInput').value.trim();
  settings.omdbKey = $('#omdbKeyInput').value.trim();
  saveJSON(SETTINGS_KEY, settings);
  if (before !== settings.tmdbKey + '|' + settings.omdbKey) {
    lastSourceError = '';
    toast('Saved. Updating your shows…');
    refreshAll(true);
  } else toast('Saved.');
});

$('#exportBtn').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify({ version: 1, shows }, null, 2)], { type: 'application/json' });
  const a = Object.assign(document.createElement('a'), {
    href: URL.createObjectURL(blob),
    download: `show-track-${new Date().toISOString().slice(0, 10)}.json`,
  });
  a.click();
  URL.revokeObjectURL(a.href);
});
$('#importBtn').addEventListener('click', () => $('#importFile').click());
$('#importFile').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    const incoming = Array.isArray(data) ? data : data.shows;
    if (!Array.isArray(incoming)) throw new Error('Not a Show Track export.');
    let n = 0;
    for (const s of incoming) {
      if (!s?.title || findExisting(s.title, s.year)) continue;
      shows.push({ ...newShow(), ...s, id: s.id || uid() });
      n++;
    }
    persist();
    render();
    refreshAll();
    toast(`Imported ${n} shows.`);
  } catch (err) {
    toast('Import failed: ' + err.message);
  }
  e.target.value = '';
});

// ---------- Events ----------
document.addEventListener('click', (e) => {
  const open = e.target.closest('[data-open]')?.dataset.open;
  if (open === 'add') { openSheet('#addSheet'); setTimeout(() => $('#linksInput').focus(), 350); }
  else if (open === 'discover') discover();
});
$('#addBtn').addEventListener('click', addLinks);
$('#shotsBtn').addEventListener('click', () => $('#shotsInput').click());
$('#shotsInput').addEventListener('change', (e) => {
  addFromScreenshots([...e.target.files]);
  e.target.value = '';
});
$('#pasteBtn').addEventListener('click', async () => {
  try {
    const text = await navigator.clipboard.readText();
    const urls = text.match(/https?:\/\/\S+/g);
    if (!urls) return toast('No link on your clipboard.');
    const box = $('#linksInput');
    box.value = [box.value.trim(), ...urls].filter(Boolean).join('\n');
  } catch {
    toast('Long-press the box and choose Paste.');
    $('#linksInput').focus();
  }
});
$('#titleForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const title = $('#titleInput').value.trim();
  if (!title) return;
  $('#titleInput').value = '';
  addByTitle(title);
});

$('#grid').addEventListener('click', (e) => {
  const tile = e.target.closest('.tile[data-id]');
  if (tile) openDetail(tile.dataset.id);
});
$('#hero').addEventListener('click', (e) => {
  const h = e.target.closest('.hero[data-id]');
  if (h) openDetail(h.dataset.id);
});

$('#statusTabs').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-status]');
  if (!b) return;
  view.status = b.dataset.status;
  document.querySelectorAll('#statusTabs button').forEach((x) => x.classList.toggle('active', x === b));
  b.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: 'smooth' });
  render();
});
$('#genreChips').addEventListener('click', (e) => {
  const b = e.target.closest('[data-genre]');
  if (!b) return;
  view.genre = b.dataset.genre || null;
  render();
});
$('#tagChips').addEventListener('click', (e) => {
  const b = e.target.closest('[data-tag]');
  if (!b) return;
  view.tag = view.tag === b.dataset.tag ? null : b.dataset.tag;
  render();
});
$('#searchToggle').addEventListener('click', () => {
  const wrap = $('#searchWrap');
  wrap.hidden = !wrap.hidden;
  $('#searchToggle').classList.toggle('on', !wrap.hidden);
  if (!wrap.hidden) $('#searchInput').focus();
  else if (view.search) { $('#searchInput').value = ''; view.search = ''; render(); }
});
$('#searchInput').addEventListener('input', (e) => { view.search = e.target.value; render(); });
$('#sortSelect').addEventListener('change', (e) => { view.sort = e.target.value; render(); });

// ---------- Share target / URL params ----------
// When installed as a PWA on Android, sharing a TikTok/Instagram link to Show Track lands here.
(function handleSharedLink() {
  const p = new URLSearchParams(location.search);
  const shared = [p.get('url'), p.get('text'), p.get('title')].filter(Boolean).join(' ');
  const urls = shared.match(/https?:\/\/\S+/g);
  if (!urls) return;
  history.replaceState(null, '', location.pathname);
  $('#linksInput').value = urls.join('\n');
  if (settings.apiKey) addLinks();
  else openSheet('#addSheet');
})();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch((e) => console.warn('SW registration failed', e));
}

render();
refreshAll();
// Pick up new episodes when the app comes back to the foreground.
document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshAll(); });
if (!settings.apiKey && !shows.length) setTimeout(openSettings, 400);
