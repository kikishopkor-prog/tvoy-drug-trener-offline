// Разделы, общие для тренера и ученика: прогресс, фото, дневник, материалы
import {
  html, useState, useEffect, useMemo, sb, q, toast, useLoad, Icon, Chips, Sheet, Field, Btn, Stat, Loading, Empty,
  LineChart, Bars, BODY_FIELDS, INBODY_FIELDS, unitOf, MAT_CATS, todayISO, addDays, ruDate, num, toNum, big, sum, parseSet, loadExercises,
} from './lib.js';

const UP_GOOD = ['Мышцы', 'Бицепс', 'Плечи'];
const DOWN_GOOD = ['Талия', 'Жир, %'];
const LINE_COLORS = ['#fb2c36', '#f5f5f5', '#a78bfa', '#f59e0b', '#38bdf8', '#34d399', '#f472b6', '#facc15', '#94a3b8'];
const GROUP_COLORS = { 'Ноги и ягодицы': '#f59e0b', 'Спина': '#f5f5f5', 'Грудь': '#fb2c36', 'Плечи': '#38bdf8', 'Руки': '#34d399', 'Пресс': '#a78bfa', 'Другое': '#94a3b8' };
const MAIN_BODY = ['Вес', 'Талия', 'Ягодицы', 'Бедро', 'Грудь'];
const sgn = (x, d = 1) => (x > 0 ? '+' : x < 0 ? '−' : '') + String(Math.round(Math.abs(x) * 10 ** d) / 10 ** d).replace('.', ',');
const fx = (x) => String(Math.round(x * 100) / 100).replace('.', ',');
const median = (a) => { const b = a.slice().sort((x, y) => x - y), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };

// Несколько линий на одном графике (значения в %)
function MultiChart({ series, labels, label }) {
  const all = series.flatMap((s) => s.v.filter((v) => v != null));
  if (!all.length || labels.length < 2) return html`<${Empty}>Для графика нужно хотя бы два замера</${Empty}>`;
  const W = 600, H = 240, L = 54, hi = Math.max(0, ...all), lo = Math.min(0, ...all), rg = hi - lo || 1;
  const X = (i) => L + (i * (W - L - 14)) / (labels.length - 1), Y = (v) => 14 + ((hi - v) / rg) * (H - 46);
  const ticks = [...new Set([hi, 0, lo].map((t) => Math.round(t * 10) / 10))];
  const step = Math.ceil(labels.length / 6);
  return html`<svg class="chart" viewBox=${`0 0 ${W} ${H}`} role="img" aria-label=${label}>
    ${ticks.map((t) => html`<g><line x1=${L} x2=${W} y1=${Y(t)} y2=${Y(t)} class="grid" /><text x=${L - 8} y=${Y(t) + 4} class="axis" text-anchor="end">${sgn(t) + '%'}</text></g>`)}
    ${series.map((s) => { const pts = s.v.map((v, i) => (v == null ? null : [X(i), Y(v)])).filter(Boolean);
      return html`<g><polyline points=${pts.map((p) => p.join(',')).join(' ')} fill="none" stroke=${s.c} stroke-width="3" stroke-linejoin="round" stroke-linecap="round" />
        ${pts.length < 40 && pts.map((p) => html`<circle cx=${p[0]} cy=${p[1]} r="4" fill=${s.c} />`)}</g>`; })}
    ${labels.map((l, i) => (i % step === 0 || i === labels.length - 1) && html`<text x=${X(i)} y=${H - 6} class="axis" text-anchor=${i === labels.length - 1 ? 'end' : 'middle'}>${l}</text>`)}
  </svg>`;
}
function Legend({ items, off, onToggle }) {
  return html`<div class="legend">${items.map(([name, color]) => html`<button type="button" class=${'leg' + (off && off.has(name) ? ' off' : '')} aria-pressed=${!(off && off.has(name))} onClick=${() => onToggle && onToggle(name)}>
    <i style=${'background:' + (off && off.has(name) ? '#525252' : color)}></i>${name}</button>`)}</div>`;
}

// ---------- Прогресс: замеры, рабочие веса, InBody ----------
export function ProgressView({ clientId, canDelete }) {
  const [rows, loading, reload] = useLoad(() => q(sb.from('measurements').select('*').eq('client_id', clientId).order('date')), [clientId]);
  const [tab, setTab] = useState('body');
  const [form, setForm] = useState(false);
  if (loading && !rows) return html`<${Loading} />`;
  const list = rows || [];
  return html`<div class="stack">
    <${Chips} items=${[['body', 'Замеры'], ['weights', 'Рабочие веса'], ['inbody', 'InBody']]} value=${tab} onChange=${setTab} />
    ${tab === 'weights' ? html`<${WeightsProgress} clientId=${clientId} />` : html`<${MeasureProgress} list=${list} kind=${tab} />`}
    ${tab !== 'weights' && html`<${Btn} icon="plus" full onClick=${() => setForm(true)}>Внести замеры или InBody<//>`}
    ${tab !== 'weights' && html`<section class="card">
      <h2>История</h2>
      ${!list.length && html`<${Empty}>Замеров пока нет</${Empty}>`}
      ${list.slice().reverse().slice(0, 30).map((m) => html`<div class="list-row">
        <div class="grow"><b>${ruDate(m.date, { day: 'numeric', month: 'long', year: 'numeric' })} · ${m.kind === 'body' ? 'Замеры' : 'InBody'}</b>
          <div class="muted small">${Object.entries(m.vals).map(([k, v]) => k + ' ' + String(v).replace('.', ',')).join(' · ')}</div></div>
        ${canDelete && html`<button type="button" class="icon-btn" aria-label="Удалить замер" onClick=${async () => { if (confirm('Удалить этот замер?')) { await q(sb.from('measurements').delete().eq('id', m.id)); reload(); } }}><${Icon} n="trash" s=${18} /></button>`}
      </div>`)}
    </section>`}
    ${form && html`<${MeasureForm} clientId=${clientId} last=${list} onClose=${() => setForm(false)} onSaved=${() => { setForm(false); reload(); }} />`}
  </div>`;
}

function MeasureProgress({ list, kind }) {
  const fields = kind === 'body' ? BODY_FIELDS : INBODY_FIELDS;
  const [off, setOff] = useState(() => new Set(kind === 'body' ? BODY_FIELDS.filter((f) => !MAIN_BODY.includes(f)) : []));
  // Вес берём и из замеров, и из InBody; остальное — только из своего вида
  const src = list.filter((m) => fields.some((f) => toNum(m.vals[f]) !== null && (m.kind === kind || f === 'Вес')));
  const dates = [...new Set(src.map((m) => m.date))].sort();
  const valAt = (f, d) => { const ms = src.filter((m) => m.date === d && (m.kind === kind || f === 'Вес')); for (const m of ms) { const x = toNum(m.vals[f]); if (x !== null) return x; } return null; };
  const stats = fields.map((f, i) => {
    const vals = dates.map((d) => valAt(f, d)), have = vals.filter((v) => v !== null);
    if (!have.length) return null;
    const first = have[0], last = have[have.length - 1], dd = last - first, dp = first ? (dd / first) * 100 : 0;
    const good = UP_GOOD.includes(f) ? 1 : DOWN_GOOD.includes(f) ? -1 : 0;
    const cls = Math.abs(dd) < 0.001 || !good ? '' : dd * good > 0 ? 'green' : 'red';
    return { f, c: LINE_COLORS[i % LINE_COLORS.length], v: vals.map((v) => (v === null || !first ? null : ((v - first) / first) * 100)), first, last, dd, dp, cls, n: have.length };
  }).filter(Boolean);
  if (!stats.length) return html`<section class="card"><${Empty}>${kind === 'body' ? 'Замеров пока нет. Нажми «Внести замеры», и здесь появится общий график.' : 'Данных InBody пока нет.'}</${Empty}></section>`;
  const tiles = (kind === 'body' ? ['Талия', 'Вес'] : ['Жир, %', 'Мышцы']).map((f) => stats.find((s) => s.f === f && s.n > 1)).filter(Boolean);
  const toggle = (f) => { const n = new Set(off); n.has(f) ? n.delete(f) : n.add(f); setOff(n); };
  return html`<div class="stack">
    ${tiles.length > 0 && html`<div class="grid2">${tiles.map((s) => html`<div class="stat"><span class="stat-label">${s.f}</span><b class=${'stat-value ' + s.cls}>${sgn(s.dd) + ' ' + unitOf(s.f)}</b><span class="muted small">с ${ruDate(dates[0])}</span></div>`)}</div>`}
    <section class="card">
      <h2>${kind === 'body' ? 'Вес и замеры' : 'InBody'}, % от первого</h2>
      <${MultiChart} series=${stats.filter((s) => !off.has(s.f))} labels=${dates.map((d) => ruDate(d))} label="Общий график замеров" />
      <${Legend} items=${stats.map((s) => [s.f, s.c])} off=${off} onToggle=${toggle} />
      <span class="muted small">Нажми на название, чтобы показать или скрыть линию.</span>
    </section>
    <section class="card"><h2>Было → стало</h2>
      ${stats.map((s) => html`<div class="list-row"><div class="grow"><b>${s.f}</b><div class="muted small">${fx(s.first)} → ${fx(s.last)} ${unitOf(s.f)}${s.n > 1 ? ' · ' + sgn(s.dd, 2) + ' ' + unitOf(s.f) : ' · один замер'}</div></div>
        <b class=${s.cls}>${s.n > 1 ? sgn(s.dp) + '%' : '—'}</b></div>`)}
    </section>
  </div>`;
}

// ---------- Рост рабочих весов ----------
const MONTHS = { янв: 0, фев: 1, мар: 2, апр: 3, мая: 4, май: 4, июн: 5, июл: 6, авг: 7, сен: 8, окт: 9, ноя: 10, дек: 11 };
function colKey(label) {
  const t = String(label || '').toLowerCase();
  let m = t.match(/нед\D*(\d+)/);
  if (m) return +m[1];
  m = t.match(/(\d{1,2})\s*([а-яё]{3})/);
  if (m && MONTHS[m[2]] !== undefined) return 1000 + MONTHS[m[2]] * 31 + +m[1];
  m = t.match(/(\d{1,2})[./](\d{1,2})/);
  if (m) return 1000 + (+m[2] - 1) * 31 + +m[1];
  return null;
}
export function weightsProgress(program, exercises) {
  const grp = {}; (exercises || []).forEach((e) => { grp[e.name] = e.grp; });
  const ex = {}, labelOf = {};
  ((program && program.days) || []).forEach((day) => {
    const dates = day.dates || [];
    let prevKey = 0;
    const keys = dates.map((l) => { const k = colKey(l); prevKey = k === null ? prevKey + 0.01 : k; return prevKey; });
    keys.forEach((k, i) => { if (!labelOf[k]) labelOf[k] = dates[i] || ''; });
    Object.entries(day.hist || {}).forEach(([name, cells]) => {
      (cells || []).forEach((cell, i) => {
        if (i >= keys.length) return;
        const p = parseSet(cell);
        if (!p || !(p.w > 0)) return;
        (ex[name] = ex[name] || []).push([keys[i], p.w]);
      });
    });
  });
  const items = [];
  Object.entries(ex).forEach(([name, pts]) => {
    pts.sort((a, b) => a[0] - b[0]);
    // резкий скачок (в 2,5+ раза) — скорее всего, другой тренажёр: считаем с нового старта
    let s = 0;
    for (let i = 1; i < pts.length; i++) if (pts[i][1] >= pts[i - 1][1] * 2.5 || pts[i][1] * 2.5 <= pts[i - 1][1]) s = i;
    const seg = pts.slice(s);
    if (seg.length < 2) return;
    const start = seg[0][1], best = Math.max(...seg.map((p) => p[1]));
    items.push({ name, g: grp[name] || 'Другое', seg, start, best, pct: ((best - start) / start) * 100 });
  });
  const keys = [...new Set(items.flatMap((it) => it.seg.map((p) => p[0])))].sort((a, b) => a - b);
  const groups = [...new Set(items.map((it) => it.g))].sort((a, b) => Object.keys(GROUP_COLORS).indexOf(a) - Object.keys(GROUP_COLORS).indexOf(b));
  // Цепной индекс: новое упражнение в группе не «роняет» линию
  const bestAt = (it, k) => Math.max(...it.seg.filter((p) => p[0] <= k).map((p) => p[1]));
  const series = groups.map((g) => {
    const mine = items.filter((it) => it.g === g);
    let idx = 1, prevK = null;
    const v = keys.map((k) => {
      const live = mine.filter((it) => it.seg[0][0] <= k);
      if (!live.length) return null;
      if (prevK !== null) {
        const both = live.filter((it) => it.seg[0][0] <= prevK);
        if (both.length) idx *= sum(both.map((it) => bestAt(it, k))) / sum(both.map((it) => bestAt(it, prevK)));
      }
      prevK = k;
      return (idx - 1) * 100;
    });
    return { f: g, c: GROUP_COLORS[g] || '#94a3b8', v };
  });
  items.sort((a, b) => b.pct - a.pct);
  return { items, keys, labels: keys.map((k) => labelOf[k] || ''), series };
}

function WeightsProgress({ clientId }) {
  const [d, loading] = useLoad(async () => ({
    p: await q(sb.from('programs').select('data').eq('client_id', clientId).maybeSingle()),
    ex: await loadExercises(),
  }), [clientId]);
  const [all, setAll] = useState(false);
  const [off, setOff] = useState(() => new Set());
  const r = useMemo(() => (d ? weightsProgress(d.p && d.p.data, d.ex) : null), [d]);
  if (loading || !r) return html`<${Loading} />`;
  if (!r.items.length) return html`<section class="card"><${Empty}>Пока мало данных: нужно хотя бы два записанных веса в одном упражнении.</${Empty}></section>`;
  const grew = r.items.filter((it) => it.best > it.start).length;
  const toggle = (f) => { const n = new Set(off); n.has(f) ? n.delete(f) : n.add(f); setOff(n); };
  return html`<div class="stack">
    <div class="grid2">
      <div class="stat"><span class="stat-label">Рабочие веса выросли</span><b class="stat-value green">${sgn(median(r.items.map((it) => it.pct)), 0)}%</b><span class="muted small">в среднем</span></div>
      <div class="stat"><span class="stat-label">Упражнений с ростом</span><b class="stat-value green">${grew} из ${r.items.length}</b></div>
    </div>
    <section class="card"><h2>Рост по группам мышц, %</h2>
      <${MultiChart} series=${r.series.filter((s) => !off.has(s.f))} labels=${r.labels} label="Рост рабочих весов по группам мышц" />
      <${Legend} items=${r.series.map((s) => [s.f, s.c])} off=${off} onToggle=${toggle} />
    </section>
    <section class="card"><h2>По упражнениям</h2>
      ${(all ? r.items : r.items.slice(0, 8)).map((it) => html`<div class="list-row"><div class="grow"><b>${it.name}</b><div class="muted small">${fx(it.start)} → ${fx(it.best)} кг · ${it.g}</div></div>
        <b class=${it.pct > 0 ? 'green' : 'muted'}>${it.pct > 0 ? sgn(it.pct, 0) + '%' : '0%'}</b></div>`)}
      ${r.items.length > 8 && html`<button type="button" class="link-btn" onClick=${() => setAll(!all)}>${all ? 'Свернуть' : 'Показать все (' + r.items.length + ')'}</button>`}
      <span class="muted small">Считается лучший рабочий вес от первой записи. Если вес резко подскочил в 2,5+ раза (например, сменился тренажёр), счёт идёт с нового веса.</span>
    </section>
  </div>`;
}

function MeasureForm({ clientId, last, onClose, onSaved }) {
  const [tab, setTab] = useState('body');
  const [date, setDate] = useState(todayISO());
  const [v, setV] = useState({});
  const [busy, setBusy] = useState(false);
  const fields = tab === 'body' ? BODY_FIELDS : INBODY_FIELDS;
  const prevOf = (k) => { for (let i = last.length - 1; i >= 0; i--) if (last[i].kind === tab && toNum(last[i].vals[k]) !== null) return last[i].vals[k]; return null; };
  const save = async () => {
    const vals = {};
    fields.forEach((k) => { const x = toNum(v[tab + k]); if (x !== null) vals[k] = x; });
    if (!Object.keys(vals).length) { toast('Заполни хотя бы одно поле', true); return; }
    setBusy(true);
    try { await q(sb.from('measurements').insert({ client_id: clientId, date, kind: tab, vals })); toast('Сохранено'); onSaved(); } finally { setBusy(false); }
  };
  return html`<${Sheet} title="Новые замеры" onClose=${onClose}>
    <${Chips} items=${[['body', 'Замеры'], ['inbody', 'InBody']]} value=${tab} onChange=${setTab} />
    <${Field} label="Дата" type="date" value=${date} onInput=${setDate} />
    <div class="grid2">
      ${fields.map((k) => { const p = prevOf(k); return html`<${Field} label=${k + (p !== null ? ' · было ' + String(p).replace('.', ',') : '')} unit=${unitOf(k)} inputmode="decimal" placeholder="—" value=${v[tab + k] || ''} onInput=${(x) => setV({ ...v, [tab + k]: x })} />`; })}
    </div>
    <p class="muted small">Можно заполнить не всё. Тренер видит замеры и может их поправить.</p>
    <${Btn} icon="check" full disabled=${busy} onClick=${save}>Сохранить<//>
  <//>`;
}

// ---------- Фото прогресса ----------
const ANGLES = ['Спереди', 'Сбоку', 'Сзади'];
export function PhotosView({ clientId }) {
  const [rows, loading, reload] = useLoad(async () => {
    const list = await q(sb.from('photos').select('*').eq('client_id', clientId).order('date'));
    if (list.length) {
      const signed = await q(sb.storage.from('photos').createSignedUrls(list.map((p) => p.path), 3600));
      list.forEach((p, i) => { p.url = signed[i] && signed[i].signedUrl; });
    }
    return list;
  }, [clientId]);
  const [angle, setAngle] = useState('Спереди');
  const [upAngle, setUpAngle] = useState('Спереди');
  const [busy, setBusy] = useState(false);
  const [a, setA] = useState(null), [b, setB] = useState(null);
  const list = (rows || []).filter((p) => p.angle === angle);
  const dates = [...new Set(list.map((p) => p.date))];
  const da = a && dates.includes(a) ? a : dates[0], db = b && dates.includes(b) ? b : dates[dates.length - 1];
  const pic = (dt) => list.find((p) => p.date === dt);
  const upload = async (e) => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    setBusy(true);
    try {
      const ext = (f.name.split('.').pop() || 'jpg').toLowerCase();
      const path = clientId + '/' + Date.now() + '.' + ext;
      await q(sb.storage.from('photos').upload(path, f, { contentType: f.type }));
      await q(sb.from('photos').insert({ client_id: clientId, angle: upAngle, path, date: todayISO() }));
      toast('Фото загружено'); reload();
    } finally { setBusy(false); e.target.value = ''; }
  };
  return html`<section class="card">
    <h2>Фото: до и после</h2>
    <div class="row wrap gap"><span class="muted small b">Загрузить:</span><${Chips} items=${ANGLES} value=${upAngle} onChange=${setUpAngle} /></div>
    <label class=${'btn ghost full' + (busy ? ' disabled' : '')}><${Icon} n="cam" /><span>${busy ? 'Загружаю…' : 'Выбрать фото (' + upAngle.toLowerCase() + ')'}</span>
      <input type="file" accept="image/*" hidden onChange=${upload} disabled=${busy} /></label>
    ${loading && !rows ? html`<${Loading} />` : html`
      <${Chips} items=${ANGLES} value=${angle} onChange=${(x) => { setAngle(x); setA(null); setB(null); }} />
      ${dates.length === 0 ? html`<${Empty}>Фото «${angle.toLowerCase()}» пока нет</${Empty}>` : html`
        <div class="grid2">
          ${[[da, setA], [db, setB]].map(([dt, set]) => html`<div class="stack-s">
            <div class="photo">${pic(dt) && pic(dt).url ? html`<img src=${pic(dt).url} alt=${'Фото ' + angle + ' ' + dt} />` : html`<${Icon} n="img" s=${36} />`}</div>
            <select class="select" value=${dt} onChange=${(e) => set(e.target.value)} aria-label="Дата фото">${dates.map((x) => html`<option value=${x}>${ruDate(x, { day: 'numeric', month: 'long', year: 'numeric' })}</option>`)}</select>
          </div>`)}
        </div>`}`}
  </section>`;
}

// ---------- Дневник питания и активности ----------
const METRICS = [['kcal', 'Калории', 'ккал'], ['p', 'Белки', 'г'], ['f', 'Жиры', 'г'], ['c', 'Углеводы', 'г'], ['steps', 'Шаги', ''], ['water', 'Вода', 'л'], ['sleep', 'Сон', 'ч']];
export function DiaryView({ client, canEdit }) {
  const norm = client.norm || {};
  const normOf = { kcal: norm.kcal, p: norm.p, f: norm.f, c: norm.c, steps: 8000, water: 2, sleep: 8 };
  const [date, setDate] = useState(todayISO());
  const [rows, loading, reload] = useLoad(() => q(sb.from('daily_logs').select('*').eq('client_id', client.id).gte('date', addDays(todayISO(), -120)).order('date')), [client.id]);
  const [form, setForm] = useState({});
  const [met, setMet] = useState('kcal');
  const [per, setPer] = useState(7);
  const [busy, setBusy] = useState(false);
  const byDate = useMemo(() => Object.fromEntries((rows || []).map((r) => [r.date, r])), [rows]);
  useEffect(() => { const r = byDate[date] || {}; const f = {}; METRICS.forEach(([k]) => { f[k] = r[k] != null ? String(r[k]).replace('.', ',') : ''; }); setForm(f); }, [date, rows]);
  const save = async () => {
    const rec = { client_id: client.id, date };
    METRICS.forEach(([k]) => { rec[k] = toNum(form[k]); });
    setBusy(true);
    try { await q(sb.from('daily_logs').upsert(rec)); toast('Сохранено'); reload(); } finally { setBusy(false); }
  };
  // данные для графика
  const days = per === 'all' ? 84 : per;
  const series = [];
  for (let i = days - 1; i >= 0; i--) { const dt = addDays(todayISO(), -i); const r = byDate[dt]; series.push({ dt, v: r && r[met] != null ? Number(r[met]) : null }); }
  let vals, labels;
  if (per === 'all') {
    vals = []; labels = [];
    for (let w = 0; w < 12; w++) { const ch = series.slice(w * 7, w * 7 + 7).filter((x) => x.v !== null); vals.push(ch.length ? ch.reduce((a, x) => a + x.v, 0) / ch.length : 0); labels.push('н' + (w + 1)); }
  } else {
    vals = series.map((x) => x.v || 0);
    labels = series.map((x, i) => (per === 7 ? ruDate(x.dt, { weekday: 'short' }) : (i % 5 === 4 ? new Date(x.dt + 'T00:00:00').getDate() : '')));
  }
  const avg = (k) => { const xs = series.map((x) => byDate[x.dt]).filter((r) => r && r[k] != null).map((r) => Number(r[k])); return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null; };
  const M = METRICS.find((m) => m[0] === met);
  const fmtV = (k, v) => v == null ? '—' : (k === 'water' || k === 'sleep' ? num(v) : big(v));
  const perName = per === 7 ? 'за неделю' : per === 30 ? 'за месяц' : 'за 12 недель';
  const F = (k, label, unit) => html`<${Field} label=${label} unit=${unit} inputmode="decimal" value=${form[k]} readonly=${!canEdit} onInput=${(x) => setForm({ ...form, [k]: x })} />`;
  return html`<div class="stack">
    <section class="card soft">
      <div class="row gap b"><${Icon} n="lock" s=${18} />Норма от тренера</div>
      <div class="grid4">
        ${[['Ккал', norm.kcal], ['Белки', norm.p + ' г'], ['Жиры', norm.f + ' г'], ['Углев.', norm.c + ' г']].map(([l, v]) => html`<div class="mini"><span class="small">${l}</span><b>${v ?? '—'}</b></div>`)}
      </div>
      <span class="small">Менять норму может только тренер.</span>
    </section>
    <div class="row between">
      <button type="button" class="icon-btn" aria-label="Предыдущий день" onClick=${() => setDate(addDays(date, -1))}><${Icon} n="back" /></button>
      <b>${ruDate(date, { weekday: 'long', day: 'numeric', month: 'long' })}</b>
      <button type="button" class="icon-btn" aria-label="Следующий день" disabled=${date >= todayISO()} onClick=${() => setDate(addDays(date, 1))}><${Icon} n="next" /></button>
    </div>
    <section class="card"><h2>Съедено</h2>${F('kcal', 'Калории', 'ккал')}
      <div class="grid3">${F('p', 'Белки', 'г')}${F('f', 'Жиры', 'г')}${F('c', 'Углеводы', 'г')}</div></section>
    <section class="card"><h2>Активность и сон</h2>
      <div class="grid3">${F('steps', 'Шаги', '')}${F('water', 'Вода', 'л')}${F('sleep', 'Сон', 'ч')}</div>
      ${canEdit && html`<${Btn} icon="check" full disabled=${busy} onClick=${save}>Сохранить день<//>`}</section>
    <section class="card">
      <h2>Калораж и активность по дням</h2>
      <${Chips} items=${METRICS.map((m) => [m[0], m[1]])} value=${met} onChange=${setMet} />
      <${Chips} items=${[[7, 'Неделя'], [30, 'Месяц'], ['all', 'Всё время']]} value=${per} onChange=${setPer} />
      ${loading && !rows ? html`<${Loading} />` : html`
        <div class="row between"><span class="muted small b">Среднее ${perName}</span></div>
        <div class="big-num">${fmtV(met, avg(met))} ${M[2]}</div>
        <${Bars} values=${vals} labels=${labels} norm=${normOf[met]} fmt=${(v) => fmtV(met, v)} />
        <span class="muted small"><span class="norm-key"></span> норма ${fmtV(met, normOf[met])} ${M[2]}</span>`}
    </section>
    <section class="card"><h2>Среднее КБЖУ ${perName}</h2>
      <div class="grid2">${METRICS.slice(0, 4).map(([k, l, u]) => html`<div class="mini dark"><span class="muted small">${l}</span><b>${fmtV(k, avg(k))} ${u}</b><span class="muted tiny">норма ${fmtV(k, normOf[k])} ${u}</span></div>`)}</div>
    </section>
  </div>`;
}

// ---------- Материалы ----------
export function MaterialsView({ trainer }) {
  const [rows, loading, reload] = useLoad(() => q(sb.from('materials').select('*').order('created_at')), []);
  const [cat, setCat] = useState('Все');
  const [s, setS] = useState('');
  const [add, setAdd] = useState(false);
  const [busyId, setBusyId] = useState(null);
  if (loading && !rows) return html`<${Loading} />`;
  const list = (rows || []).filter((m) => (trainer || m.path || m.url) && (cat === 'Все' || m.category === cat) && (!s || m.title.toLowerCase().includes(s.toLowerCase())));
  const open = async (m) => {
    if (m.url) { window.open(m.url, '_blank', 'noopener'); return; }
    if (!m.path) { toast('Файл ещё не загружен', true); return; }
    const win = window.open('', '_blank');
    try {
      const r = await q(sb.storage.from('materials').createSignedUrl(m.path, 3600));
      if (win) win.location = r.signedUrl; else location.href = r.signedUrl;
    } catch (e) { if (win) win.close(); }
  };
  const upload = async (m, e) => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    setBusyId(m.id);
    try {
      const path = Date.now() + '-' + f.name.replace(/[^\w.\-]+/g, '_');
      await q(sb.storage.from('materials').upload(path, f, { contentType: f.type || 'application/pdf' }));
      if (m.path) await sb.storage.from('materials').remove([m.path]);
      await q(sb.from('materials').update({ path }).eq('id', m.id));
      toast('Файл загружен'); reload();
    } finally { setBusyId(null); e.target.value = ''; }
  };
  const del = async (m) => {
    if (!confirm('Удалить «' + m.title + '»?')) return;
    if (m.path) await sb.storage.from('materials').remove([m.path]);
    await q(sb.from('materials').delete().eq('id', m.id)); reload();
  };
  return html`<div class="stack">
    <label class="search"><${Icon} n="search" /><input placeholder="Найти методичку" value=${s} onInput=${(e) => setS(e.target.value)} aria-label="Найти методичку" /></label>
    <${Chips} items=${['Все', ...MAT_CATS]} value=${cat} onChange=${setCat} />
    <section class="card">
      ${!list.length && html`<${Empty}>${trainer ? 'Материалов пока нет' : 'Тренер ещё не добавил материалы'}</${Empty}>`}
      ${list.map((m) => html`<div class="list-row">
        <button type="button" class="mat" onClick=${() => open(m)}>
          <span class="pdf"><i></i>${m.url ? 'LINK' : 'PDF'}</span>
          <span class="grow"><b>${m.title}</b><span class="muted small">${m.category}${trainer && !m.path && !m.url ? ' · файл не загружен' : ''}</span></span>
        </button>
        ${trainer && html`<label class="icon-btn" aria-label="Загрузить PDF" title="Загрузить PDF">${busyId === m.id ? '…' : html`<${Icon} n="download" s=${18} />`}
          <input type="file" accept="application/pdf,image/*" hidden onChange=${(e) => upload(m, e)} /></label>
          <button type="button" class="icon-btn" aria-label="Удалить" onClick=${() => del(m)}><${Icon} n="trash" s=${18} /></button>`}
      </div>`)}
    </section>
    ${trainer && html`<${Btn} icon="plus" full onClick=${() => setAdd(true)}>Добавить материал<//>
      <p class="muted small">Значок со стрелкой — загрузить или заменить PDF. Ученики видят только материалы с файлом или ссылкой.</p>`}
    ${add && html`<${AddMaterial} onClose=${() => setAdd(false)} onSaved=${() => { setAdd(false); reload(); }} />`}
  </div>`;
}

function AddMaterial({ onClose, onSaved }) {
  const [title, setTitle] = useState('');
  const [cat, setCat] = useState('Питание');
  const [url, setUrl] = useState('');
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!title.trim()) { toast('Напиши название', true); return; }
    setBusy(true);
    try {
      let path = null;
      if (file) { path = Date.now() + '-' + file.name.replace(/[^\w.\-]+/g, '_'); await q(sb.storage.from('materials').upload(path, file, { contentType: file.type || 'application/pdf' })); }
      await q(sb.from('materials').insert({ title: title.trim(), category: cat, path, url: url.trim() || null }));
      toast('Добавлено'); onSaved();
    } finally { setBusy(false); }
  };
  return html`<${Sheet} title="Новый материал" onClose=${onClose}>
    <${Field} label="Название" value=${title} onInput=${setTitle} />
    <${Chips} items=${MAT_CATS} value=${cat} onChange=${setCat} wrap />
    <label class="btn ghost full"><${Icon} n="file" /><span>${file ? file.name : 'Выбрать PDF или картинку'}</span>
      <input type="file" accept="application/pdf,image/*" hidden onChange=${(e) => setFile(e.target.files[0] || null)} /></label>
    <${Field} label="…или ссылка (видео, статья)" value=${url} onInput=${setUrl} placeholder="https://" />
    <${Btn} icon="check" full disabled=${busy} onClick=${save}>${busy ? 'Сохраняю…' : 'Сохранить'}<//>
  <//>`;
}
