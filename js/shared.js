// Разделы, общие для тренера и ученика: прогресс, фото, дневник, материалы
import {
  html, useState, useEffect, useMemo, sb, q, toast, useLoad, Icon, Chips, Sheet, Field, Btn, Stat, Loading, Empty,
  LineChart, Bars, BODY_FIELDS, INBODY_FIELDS, unitOf, MAT_CATS, todayISO, addDays, ruDate, num, toNum, big,
} from './lib.js';

const UP_GOOD = ['Мышцы', 'Бицепс', 'Плечи'];

// ---------- Замеры и InBody ----------
export function ProgressView({ clientId, canDelete }) {
  const [rows, loading, reload] = useLoad(() => q(sb.from('measurements').select('*').eq('client_id', clientId).order('date')), [clientId]);
  const [mode, setMode] = useState('Вес');
  const [sub, setSub] = useState(null);
  const [form, setForm] = useState(false);
  if (loading && !rows) return html`<${Loading} />`;
  const list = rows || [];
  const subs = mode === 'Вес' ? ['Вес'] : mode === 'Замеры' ? BODY_FIELDS.filter((f) => f !== 'Вес') : INBODY_FIELDS;
  const cur = subs.includes(sub) ? sub : (mode === 'Замеры' ? 'Талия' : subs[0]);
  const series = list.filter((m) => (mode === 'Вес' ? true : m.kind === (mode === 'Замеры' ? 'body' : 'inbody')) && toNum(m.vals[cur]) !== null)
    .map((m) => ({ date: m.date, v: toNum(m.vals[cur]) }));
  const vals = series.map((s) => s.v), u = unitOf(cur);
  const d = vals.length > 1 ? vals[vals.length - 1] - vals[0] : 0;
  const good = UP_GOOD.includes(cur) ? d > 0 : d < 0;
  return html`<div class="stack">
    <section class="card">
      <h2>Графики</h2>
      <${Chips} items=${['Вес', 'Замеры', 'InBody']} value=${mode} onChange=${(m) => { setMode(m); setSub(null); }} />
      ${subs.length > 1 && html`<${Chips} items=${subs} value=${cur} onChange=${setSub} />`}
      ${vals.length > 0 && html`<div class="row between"><span class="muted small b">${cur}</span>
        ${vals.length > 1 && html`<span class=${'small b ' + (d === 0 ? 'muted' : good ? 'green' : 'red')}>${(d > 0 ? '+' : d < 0 ? '−' : '±') + num(Math.abs(d)) + ' ' + u} с ${ruDate(series[0].date)}</span>`}</div>
      <div class="big-num">${num(vals[vals.length - 1])} ${u}</div>`}
      <${LineChart} values=${vals} labels=${series.map((s) => ruDate(s.date))} label=${'График: ' + cur} />
      <${Btn} icon="plus" full onClick=${() => setForm(true)}>Внести замеры или InBody<//>
    </section>
    <section class="card">
      <h2>История</h2>
      ${!list.length && html`<${Empty}>Замеров пока нет</${Empty}>`}
      ${list.slice().reverse().slice(0, 30).map((m) => html`<div class="list-row">
        <div class="grow"><b>${ruDate(m.date, { day: 'numeric', month: 'long', year: 'numeric' })} · ${m.kind === 'body' ? 'Замеры' : 'InBody'}</b>
          <div class="muted small">${Object.entries(m.vals).map(([k, v]) => k + ' ' + String(v).replace('.', ',')).join(' · ')}</div></div>
        ${canDelete && html`<button type="button" class="icon-btn" aria-label="Удалить замер" onClick=${async () => { if (confirm('Удалить этот замер?')) { await q(sb.from('measurements').delete().eq('id', m.id)); reload(); } }}><${Icon} n="trash" s=${18} /></button>`}
      </div>`)}
    </section>
    ${form && html`<${MeasureForm} clientId=${clientId} last=${list} onClose=${() => setForm(false)} onSaved=${() => { setForm(false); reload(); }} />`}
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
