// Общие функции и элементы интерфейса
import { h, render, Fragment, Component } from 'https://esm.sh/preact@10.24.3';
import { useState, useEffect, useMemo, useRef, useCallback } from 'https://esm.sh/preact@10.24.3/hooks';
import htm from 'https://esm.sh/htm@3.1.1';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../config.js';

export const html = htm.bind(h);
export { h, render, Fragment, useState, useEffect, useMemo, useRef, useCallback };

export const CONFIGURED = /^https:\/\/.+\.supabase\.co/.test(SUPABASE_URL || '') && (SUPABASE_ANON_KEY || '').length > 20;
export const sb = CONFIGURED ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;

// ---------- Константы ----------
export const WD = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
export const WD_FULL = ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье'];
export const GROUPS = ['Грудь', 'Спина', 'Ноги и ягодицы', 'Плечи', 'Руки', 'Пресс'];
export const BODY_FIELDS = ['Вес', 'Шея', 'Плечи', 'Грудь', 'Бицепс', 'Талия', 'Ягодицы', 'Бедро', 'Икры'];
export const INBODY_FIELDS = ['Вес', 'Жир, %', 'Мышцы'];
export const UNITS = { 'Вес': 'кг', 'Мышцы': 'кг', 'Жир, %': '%' };
export const unitOf = (k) => UNITS[k] || 'см';
export const MAT_CATS = ['Питание', 'Тренировки', 'Восстановление', 'Прогресс'];

// ---------- Числа и даты ----------
function parseOne(t) {
  const nums = (t.match(/\d+(\.\d+)?/g) || []).map(Number);
  if (/^\s*св/i.test(t)) return nums.length ? { w: 0, reps: nums } : null;
  if (/[а-яёa-z]/i.test(t)) return null;
  if (!/^\s*\d/.test(t)) return nums.length ? { w: 0, reps: nums } : null;
  if (nums.length < 2) return null;
  return { w: nums[0], reps: nums.slice(1) };
}
// "40-8-8-7", "40-8/8/7", "св-15-15-12"; несколько весов через ";" — берём самый тяжёлый
export function parseSet(s) {
  if (!s || !String(s).trim()) return null;
  const parts = String(s).replace(/,/g, '.').split(';').map(parseOne).filter(Boolean);
  if (!parts.length) return null;
  return parts.reduce((a, b) => (b.w > a.w ? b : a));
}
export const sum = (a) => a.reduce((x, y) => x + y, 0);
export const num = (x) => String(Math.round(x * 10) / 10).replace('.', ',');
export const big = (x) => Math.round(x).toLocaleString('ru-RU');
export const toNum = (v) => { if (v === '' || v == null) return null; const x = parseFloat(String(v).replace(',', '.')); return isNaN(x) ? null : x; };
export const wl = (p) => (p.w === 0 ? 'св. вес' : num(p.w) + ' кг');

const z = (n) => String(n).padStart(2, '0');
export const iso = (d) => d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate());
export const todayISO = () => iso(new Date());
export const addDays = (s, n) => { const d = new Date(s + 'T00:00:00'); d.setDate(d.getDate() + n); return iso(d); };
export const ruDate = (s, opts) => {
  if (!s) return '';
  const d = s instanceof Date ? s : new Date(String(s).length > 10 ? s : s + 'T00:00:00');
  return isNaN(d) ? '' : d.toLocaleDateString('ru-RU', opts || { day: 'numeric', month: 'short' });
};
export const ruTime = (s) => { if (!s) return ''; const d = new Date(s); return isNaN(d) ? '' : d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }); };
export const wdIdx = (d) => (d.getDay() + 6) % 7;
// Подписи столбцов-дат в программе: «21 дек». Год не пишется — угадываем ближайший к сегодня.
export const MON_SHORT = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const MON_PARSE = { янв: 0, фев: 1, мар: 2, апр: 3, мая: 4, май: 4, июн: 5, июл: 6, авг: 7, сен: 8, окт: 9, ноя: 10, дек: 11 };
export const dayLabel = (dISO) => { const d = new Date(dISO + 'T00:00:00'); return d.getDate() + ' ' + MON_SHORT[d.getMonth()]; };
export const labelISO = (label) => {
  const t = String(label || '').toLowerCase();
  let day, mon;
  let m = t.match(/(\d{1,2})\s*([а-яё]{3})/);
  if (m && MON_PARSE[m[2]] !== undefined) { day = +m[1]; mon = MON_PARSE[m[2]]; }
  else if ((m = t.match(/^\s*(\d{1,2})[./](\d{1,2})\s*$/))) { day = +m[1]; mon = +m[2] - 1; }
  else return null;
  const now = new Date(), y = now.getFullYear();
  let best = null;
  for (const yy of [y - 1, y, y + 1]) { const d = new Date(yy, mon, day); if (!best || Math.abs(d - now) < Math.abs(best - now)) best = d; }
  return iso(best);
};
// Столбец «план» — дата ещё не наступила. Такие записи не считаются тренировкой.
export const isPlanLabel = (label) => { const d = labelISO(label); return !!d && d > iso(new Date()); };
export const toMin = (t) => { if (!t) return null; const [a, b] = t.split(':').map(Number); return a * 60 + (b || 0); };
export const fromMin = (m) => z(Math.floor(m / 60)) + ':' + z(m % 60);

// Свободные слоты одного дня по настройкам рабочего времени
export function slotsFor(cfg, slot = 90) {
  if (!cfg || !cfg.on) return [];
  const out = [];
  const end = toMin(cfg.end), ls = toMin(cfg.lunch && cfg.lunch[0]), le = toMin(cfg.lunch && cfg.lunch[1]);
  let t = toMin(cfg.start);
  if (t == null || end == null) return [];
  while (t + slot <= end) {
    if (ls != null && le != null && t < le && t + slot > ls) { t = Math.max(t, le); continue; }
    out.push(fromMin(t)); t += slot;
  }
  return out;
}

export const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => { const r = (Math.random() * 16) | 0; return (c === 'x' ? r : (r & 3) | 8).toString(16); }));

// Время ученика в конкретный день недели (у некоторых разное по дням)
export const timeFor = (c, d) => (c.day_times && c.day_times[d]) || c.time || null;
export const hasSchedule = (c) => (c.weekdays || []).length > 0 && (weekdaysTimes(c).every(Boolean));
export const weekdaysTimes = (c) => (c.weekdays || []).map((d) => timeFor(c, d));

// ---------- Навигация ----------
export const go = (path) => { location.hash = path; };
export function useRoute() {
  const [r, setR] = useState(location.hash.slice(1) || '/');
  useEffect(() => {
    const f = () => { setR(location.hash.slice(1) || '/'); window.scrollTo(0, 0); };
    addEventListener('hashchange', f);
    return () => removeEventListener('hashchange', f);
  }, []);
  return r;
}

// ---------- Сообщения ----------
export function toast(msg, bad) {
  const el = document.createElement('div');
  el.className = 'toast' + (bad ? ' bad' : '');
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 3200);
}
export async function q(promise) {
  const { data, error } = await promise;
  if (error) { toast('Ошибка: ' + error.message, true); throw error; }
  return data;
}
// Если страница упала с ошибкой — показываем сообщение, а не зависаем
export class Safe extends Component {
  constructor() { super(); this.state = { err: null }; }
  componentDidCatch(err) { console.error(err); this.setState({ err }); }
  render() {
    if (!this.state.err) return this.props.children;
    return html`<div class="page"><section class="card">
      <h2>Что-то пошло не так</h2>
      <p class="muted">Эта страница не открылась. Остальное приложение работает — можно перейти в другой раздел внизу.</p>
      <p class="muted small">Ошибка: ${String(this.state.err && this.state.err.message || this.state.err)}</p>
      <button type="button" class="btn primary" onClick=${() => location.reload()}>Обновить</button>
    </section></div>`;
  }
}
export function LoadErr({ retry }) {
  return html`<section class="card"><p class="muted">Не получилось загрузить данные. Проверь интернет и нажми «Повторить».</p>
    <button type="button" class="btn primary" onClick=${retry || (() => location.reload())}>Повторить</button></section>`;
}
export function useLoad(fn, deps) {
  const [state, set] = useState({ loading: true, data: null });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    set((s) => ({ ...s, loading: true }));
    fn().then((data) => alive && set({ loading: false, data })).catch(() => alive && set({ loading: false, data: null }));
    return () => { alive = false; };
  }, [...deps, tick]);
  return [state.data, state.loading, () => setTick((t) => t + 1)];
}

let exCache = null;
export function loadExercises(force) {
  if (!exCache || force) exCache = q(sb.from('exercises').select('*').order('id'));
  return exCache;
}

// ---------- Иконки ----------
const ICONS = {
  home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2 20v-1a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v1M16 4.5a3.5 3.5 0 0 1 0 7M19 14a5 5 0 0 1 3 5v1"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  dumb: '<path d="M6 7v10M3 9.5v5M18 7v10M21 9.5v5M6 12h12"/>',
  book: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11"/>',
  chart: '<path d="M4 20V11M10 20V5M16 20v-6M2 20h20"/>',
  pen: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  swap: '<path d="M7 7h13l-3-3M17 17H4l3 3"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  back: '<path d="M15 6l-6 6 6 6"/>',
  next: '<path d="M9 6l6 6-6 6"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  check: '<path d="M5 12l5 5 9-10"/>',
  cam: '<path d="M4 8h3l2-3h6l2 3h3v12H4z"/><circle cx="12" cy="13" r="3.5"/>',
  img: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 17l5-5 4 4 3-3 6 6"/>',
  file: '<path d="M6 3h8l4 4v14H6zM14 3v4h4"/>',
  archive: '<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v11h14V9M10 13h4"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  sliders: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
  out: '<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  note: '<path d="M5 3h10l4 4v14H5zM9 12h6M9 16h6"/>',
};
export function Icon({ n, s = 20 }) {
  return html`<svg aria-hidden="true" width=${s} height=${s} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" dangerouslySetInnerHTML=${{ __html: ICONS[n] || '' }}></svg>`;
}

// ---------- Элементы интерфейса ----------
export function Top({ title, sub, back, right }) {
  return html`<header class="top">
    ${back && html`<a class="icon-btn" href=${'#' + back} aria-label="Назад"><${Icon} n="back" /></a>`}
    <div class="top-text"><h1>${title}</h1>${sub && html`<div class="muted">${sub}</div>`}</div>
    ${right}
  </header>`;
}

export function Nav({ items, active }) {
  return html`<nav class="nav" aria-label="Основное меню">
    <div class="nav-brand">Твой Друг Тренер</div>
    ${items.map(([label, path, icon]) => html`<a href=${'#' + path} class=${'nav-item' + (active === path ? ' on' : '')}>
      <${Icon} n=${icon} /><span>${label}</span></a>`)}
  </nav>`;
}

export function Chips({ items, value, onChange, wrap }) {
  return html`<div class=${'chips' + (wrap ? ' wrap' : '')}>
    ${items.map((it) => {
      const v = Array.isArray(it) ? it[0] : it, l = Array.isArray(it) ? it[1] : it;
      return html`<button type="button" class=${'chip' + (v === value ? ' on' : '')} onClick=${() => onChange(v)}>${l}</button>`;
    })}
  </div>`;
}

export function Sheet({ title, sub, onClose, children }) {
  useEffect(() => {
    const f = (e) => e.key === 'Escape' && onClose();
    addEventListener('keydown', f);
    document.body.classList.add('noscroll');
    return () => { removeEventListener('keydown', f); document.body.classList.remove('noscroll'); };
  }, []);
  return html`<div class="sheet-bg" onClick=${onClose}></div>
  <div class="sheet" role="dialog" aria-label=${title}>
    <div class="sheet-head">
      <div style="flex:1;min-width:0">${sub && html`<div class="red small">${sub}</div>`}<h2>${title}</h2></div>
      <button type="button" class="icon-btn" aria-label="Закрыть" onClick=${onClose}><${Icon} n="x" /></button>
    </div>
    <div class="sheet-body">${children}</div>
  </div>`;
}

export function Field({ label, value, onInput, unit, type = 'text', placeholder, inputmode, readonly }) {
  return html`<label class="field"><span>${label}</span>
    <span class="field-box">
      <input type=${type} value=${value ?? ''} placeholder=${placeholder || ''} inputmode=${inputmode} readOnly=${readonly}
        onInput=${(e) => onInput && onInput(e.target.value)} />
      ${unit && html`<em>${unit}</em>`}
    </span></label>`;
}

export function Btn({ children, onClick, kind = 'primary', icon, href, disabled, full }) {
  const cls = 'btn ' + kind + (full ? ' full' : '');
  const inner = html`${icon && html`<${Icon} n=${icon} />`}<span>${children}</span>`;
  if (href) return html`<a class=${cls} href=${href}>${inner}</a>`;
  return html`<button type="button" class=${cls} onClick=${onClick} disabled=${disabled}>${inner}</button>`;
}

export const Stat = ({ label, value, delta, good }) => html`<div class="stat">
  <span class="muted small">${label}</span><b>${value}</b>
  ${delta && html`<span class=${'small ' + (good ? 'green' : 'red')}>${delta}</span>`}</div>`;

export const Loading = () => html`<div class="loading">Загрузка…</div>`;
export const Empty = ({ children }) => html`<p class="empty">${children}</p>`;

export function Bar({ label, value, pct }) {
  return html`<div class="bar"><div class="bar-top"><span>${label}</span><span class="muted">${value}</span></div>
    <div class="bar-track"><div class="bar-fill" style=${'width:' + Math.max(0, Math.min(100, pct)) + '%'}></div></div></div>`;
}

// Линейный график
export function LineChart({ values, labels, label }) {
  if (!values.length) return html`<${Empty}>Пока нет данных для графика</${Empty}>`;
  const W = 600, H = 200, mx = Math.max(...values), mn = Math.min(...values), rg = mx - mn || 1;
  const pts = values.map((v, i) => [values.length === 1 ? W / 2 : 12 + (i * (W - 24)) / (values.length - 1), 14 + ((mx - v) / rg) * (H - 40)]);
  const step = Math.ceil(labels.length / 8);
  return html`<svg class="chart" viewBox=${`0 0 ${W} ${H}`} role="img" aria-label=${label || 'График'}>
    ${[14, (H - 26) / 2 + 7, H - 26].map((y) => html`<line x1="0" x2=${W} y1=${y} y2=${y} class="grid" />`)}
    <polyline points=${pts.map((p) => p.join(',')).join(' ')} class="line" />
    ${pts.map((p, i) => html`<circle cx=${p[0]} cy=${p[1]} r=${i === pts.length - 1 ? 6 : 3.5} class=${i === pts.length - 1 ? 'dot last' : 'dot'} />`)}
    ${labels.map((l, i) => (i % step === 0 || i === labels.length - 1) && html`<text x=${pts[i][0]} y=${H - 6} class="axis" text-anchor="middle">${l}</text>`)}
  </svg>`;
}

// Столбики с линией нормы
export function Bars({ values, labels, norm, fmt }) {
  const mx = Math.max(...values, norm || 0, 1) * 1.12, H = 150;
  return html`<div class="bars" role="img" aria-label="График по дням">
    <div class="bars-area" style=${'height:' + H + 'px'}>
      ${values.map((v, i) => html`<div class="bars-col" title=${fmt ? fmt(v) : v}>
        <div class=${'bars-bar' + (i === values.length - 1 ? ' last' : '')} style=${'height:' + Math.round(((v || 0) / mx) * H) + 'px'}></div></div>`)}
      ${norm ? html`<div class="bars-norm" style=${'top:' + Math.round(H - (norm / mx) * H) + 'px'}></div>` : null}
    </div>
    <div class="bars-labels">${labels.map((l) => html`<span>${l}</span>`)}</div>
  </div>`;
}

// Скачать файл
export function download(name, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
