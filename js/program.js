// Таблица программы по дням: упражнения × даты, замена из базы, прирост
import { html, useState, useEffect, useMemo, useRef, Icon, Chips, Sheet, Btn, GROUPS, parseSet, sum, num, wl, loadExercises, toast, isPlanLabel, dayLabel, todayISO, addDays, wdIdx } from './lib.js';

export function normalizeProgram(data, n) {
  const d = data && Array.isArray(data.days) ? JSON.parse(JSON.stringify(data)) : { days: [] };
  for (let i = 0; i < n; i++) {
    if (!d.days[i]) d.days[i] = { title: 'День ' + (i + 1), dates: ['', '', '', ''], rows: [], hist: {} };
    const day = d.days[i];
    day.dates = day.dates || ['', '', '', ''];
    day.rows = day.rows || [];
    day.hist = day.hist || {};
    day.rows.forEach((r) => { r.prev = r.prev || []; });
  }
  return d;
}

// Чистая копия программы для шаблона/нового ученика: упражнения без весов и дат
export function blankFrom(data) {
  return {
    days: (data.days || []).map((d) => ({ title: d.title, dates: ['', '', '', ''], rows: d.rows.filter((r) => r.name).map((r) => ({ name: r.name, prev: [] })), hist: {} })),
  };
}

function rowSummary(cells) {
  const ps = cells.map(parseSet).filter(Boolean);
  if (!ps.length) return null;
  const a = ps[0], b = ps[ps.length - 1];
  let best = a;
  ps.forEach((p) => { if (p.w > best.w || (p.w === best.w && sum(p.reps) > sum(best.reps))) best = p; });
  const dw = b.w - a.w, dr = sum(b.reps) - sum(a.reps);
  let delta, cls;
  if (dw !== 0) { delta = (dw > 0 ? '+' : '−') + num(Math.abs(dw)) + ' кг'; cls = dw > 0 ? 'green' : 'red'; }
  else { delta = (dr > 0 ? '+' : dr < 0 ? '−' : '±') + Math.abs(dr) + ' повт.'; cls = dr > 0 ? 'green' : dr < 0 ? 'red' : 'muted'; }
  return { from: wl(a) + ' · ' + a.reps.join('-'), to: wl(b) + ' · ' + b.reps.join('-'), best: wl(best) + ' × ' + Math.max(...best.reps), delta, cls, grow: dw > 0 || (dw === 0 && dr > 0), kg: a.w > 0 ? dw : null };
}

// Проставить столбцы-даты по расписанию ученика на N месяцев вперёд
export function fillDates(value, client, months = 3) {
  const ws = (client && client.weekdays || []).slice().sort((a, b) => a - b), n = value.days.length;
  if (!ws.length || !n) return { data: value, added: 0 };
  const c = JSON.parse(JSON.stringify(value)), start = todayISO();
  let added = 0;
  for (let i = 0; i <= months * 31; i++) {
    const day = addDays(start, i), idx = ws.indexOf(wdIdx(new Date(day + 'T00:00:00')));
    if (idx < 0) continue;
    const d = c.days[idx % n], label = dayLabel(day);
    if (d.dates.includes(label)) continue;
    // сначала занимаем пустые столбцы в конце (без даты и без весов)
    let j = d.dates.length;
    while (j > 0 && !d.dates[j - 1] && !Object.values(d.hist).some((h) => h && h[j - 1])) j--;
    if (j < d.dates.length) d.dates[j] = label; else d.dates.push(label);
    added++;
  }
  return { data: c, added };
}

export function ProgramEditor({ value, onChange, readonly, label, showSummary = true, initialDay = 0, hlLabel, onDay, scrollEnd, client }) {
  const [di, setDi] = useState(initialDay);
  const wrap = useRef(null);
  // Прокрутить к «сегодня»: подсвеченный столбец или последний перед планом
  useEffect(() => {
    const w = wrap.current; if (!w) return;
    const ths = w.querySelectorAll('thead th');
    let t = [...ths].findIndex((th) => th.classList.contains('hl'));
    if (t < 0) { const fp = [...ths].findIndex((th) => th.classList.contains('plan')); t = fp > 1 ? fp - 1 : fp === -1 && scrollEnd ? ths.length - 1 : -1; }
    if (t > 0) w.scrollLeft = Math.max(0, ths[t].offsetLeft - ths[0].offsetWidth - (t > 1 ? ths[t - 1].offsetWidth : 0));
  }, [di]);
  const [picker, setPicker] = useState(null); // индекс строки
  const day = value.days[di] || value.days[0];
  if (!day) return html`<p class="empty">В программе пока нет дней.</p>`;
  const n = day.dates.length;

  const upd = (fn) => { const c = JSON.parse(JSON.stringify(value)); fn(c.days[di], c); onChange(c); };

  const plan = day.dates.map(isPlanLabel);
  const rows = day.rows.map((r) => {
    const h = (r.name && day.hist[r.name]) || [];
    const cells = [];
    let prevW = null, prevR = null;
    for (let ci = 0; ci < n; ci++) {
      const v = h[ci] || '';
      if (plan[ci]) { cells.push({ v, up: false }); continue; }
      const p = parseSet(v);
      let up = false;
      if (p) { if (prevW !== null && (p.w > prevW || (p.w === prevW && sum(p.reps) > prevR))) up = true; prevW = p.w; prevR = sum(p.reps); }
      cells.push({ v, up });
    }
    return { r, cells, sum: r.name ? rowSummary(h.slice(0, n).filter((_, ci) => !plan[ci])) : null };
  });
  const summ = rows.filter((x) => x.sum);
  const growN = summ.filter((x) => x.sum.grow).length;
  const kgs = summ.map((x) => x.sum.kg).filter((x) => x !== null);
  const avgKg = kgs.length ? sum(kgs) / kgs.length : 0;

  const delCol = (ci) => {
    const t = day.dates[ci] || 'без даты';
    const has = day.rows.some((r) => r.name && (day.hist[r.name] || [])[ci]);
    if (!confirm('Удалить столбец «' + t + '»?' + (has ? '\n\nВеса в этом столбце тоже удалятся.' : ''))) return;
    upd((d) => { d.dates.splice(ci, 1); Object.values(d.hist).forEach((h) => { if (h && h.length > ci) h.splice(ci, 1); }); });
  };
  const canFill = !readonly && client && (client.weekdays || []).length > 0;
  const fill = () => {
    const r = fillDates(value, client);
    if (!r.added) { toast('Даты на 3 месяца вперёд уже стоят'); return; }
    onChange(r.data); toast('Добавлено дат: ' + r.added);
  };
  const setCell = (name, ci, val) => upd((d) => { if (!d.hist[name]) d.hist[name] = []; d.hist[name][ci] = val; });

  return html`<div class="program">
    ${label && html`<div class="program-label">${label}</div>`}
    <div class="row wrap gap">
      <${Chips} items=${value.days.map((d, i) => [i, d.title || 'День ' + (i + 1)])} value=${di} onChange=${(i) => { setDi(i); setPicker(null); if (onDay) onDay(i); }} />
    </div>
    ${!readonly && html`<div class="row wrap gap">
      <label class="field inline"><span>Название дня</span><span class="field-box"><input value=${day.title} onInput=${(e) => upd((d) => { d.title = e.target.value; })} /></span></label>
      <${Btn} kind="ghost" icon="plus" onClick=${() => upd((d) => { d.dates.push(''); })}>Новая дата<//>
      ${canFill && html`<${Btn} kind="ghost" icon="cal" onClick=${fill}>Заполнить даты на 3 месяца<//>`}
      </div>
    <p class="muted small">Нажми на упражнение, чтобы заменить его из базы. В ячейке: вес, потом повторы через дефис — <b>40-8-8-7</b>. Без веса: <b>св-15-15-12</b>. Зелёный — прогресс к прошлому разу. Будущие даты — «план»: в прирост и графики не считаются. ✕ у даты — удалить столбец.</p>`}

    <div class="tbl-wrap" ref=${wrap}><table class="ptable">
      <thead><tr>
        <th class="sticky">Упражнение</th>
        ${day.dates.map((dt, ci) => html`<th class=${(hlLabel && dt === hlLabel ? 'hl' : '') + (plan[ci] ? ' plan' : '')}>${readonly
          ? html`<div class="th-ro">${dt || '—'}${plan[ci] && html`<span class="plan-tag">план</span>`}</div>`
          : html`<div class="th-edit"><input class="cell date" placeholder="дата" value=${dt} aria-label="Дата" onInput=${(e) => upd((d) => { d.dates[ci] = e.target.value; })} />
              ${plan[ci] && html`<span class="plan-tag">план</span>`}
              <button type="button" class="col-del" aria-label=${'Удалить столбец ' + (dt || '')} title="Удалить столбец" onClick=${() => delCol(ci)}>✕</button></div>`}</th>`)}
      </tr></thead>
      <tbody>
        ${rows.map(({ r, cells }, ri) => html`<tr>
          <td class="sticky">${readonly ? html`<div class="ex-name">${r.name}</div>` : html`<button type="button" class=${'ex-btn' + (r.name ? '' : ' red')} onClick=${() => setPicker(ri)}>
            <span><span class="ex-name">${r.name || 'Выбрать упражнение'}</span>
            ${r.prev.length > 0 && html`<span class="muted tiny">было: ${r.prev[r.prev.length - 1]}</span>`}</span>
            <${Icon} n="swap" s=${16} /></button>`}</td>
          ${cells.map((c, ci) => html`<td class=${(hlLabel && day.dates[ci] === hlLabel ? 'hl' : '') + (plan[ci] ? ' plan' : '')}>${readonly
            ? html`<div class=${'cell ro' + (c.up ? ' up' : '')}>${c.v || '—'}</div>`
            : r.name ? html`<input class=${'cell' + (c.up ? ' up' : '')} value=${c.v} placeholder="вес-повт" aria-label="Вес и повторы" onInput=${(e) => setCell(r.name, ci, e.target.value)} />` : ''}</td>`)}
        </tr>`)}
        ${!readonly && html`<tr><td class="sticky"><button type="button" class="add-row" onClick=${() => { upd((d) => { d.rows.push({ name: '', prev: [] }); }); setPicker(day.rows.length); }}><${Icon} n="plus" s=${16} />Упражнение</button></td><td colspan=${n}></td></tr>`}
      </tbody>
    </table></div>
    ${!rows.length && html`<p class="empty">В этом дне пока нет упражнений.</p>`}

    ${showSummary && summ.length > 0 && html`<div class="grid2">
      <div class="stat"><span class="muted small">Упражнений с приростом</span><b class="green">${growN} из ${summ.length}</b></div>
      <div class="stat"><span class="muted small">Средний прирост веса</span><b class="green">${(avgKg >= 0 ? '+' : '−') + num(Math.abs(avgKg))} кг</b></div>
    </div>
    <section class="card">
      <h2>Прирост: было → стало</h2>
      ${summ.map(({ r, sum: s }) => html`<div class="list-row">
        <div class="grow"><b>${r.name}</b><div class="muted small">${s.from} → ${s.to} · лучший ${s.best}</div></div>
        <b class=${s.cls}>${s.delta}</b></div>`)}
    </section>`}

    ${picker !== null && day.rows[picker] && html`<${Picker} row=${day.rows[picker]} hist=${day.hist}
      onClose=${() => { if (!day.rows[picker].name) upd((d) => { d.rows.splice(picker, 1); }); setPicker(null); }}
      onPick=${(name) => { upd((d) => { const rr = d.rows[picker]; if (rr.name && rr.name !== name) { rr.prev = rr.prev.filter((p) => p !== name); rr.prev.push(rr.name); } rr.prev = rr.prev.filter((p) => p !== name); rr.name = name; }); setPicker(null); }}
      onRemove=${() => { upd((d) => { d.rows.splice(picker, 1); }); setPicker(null); }}
      onMove=${(dir) => { upd((d) => { const j = picker + dir; if (j < 0 || j >= d.rows.length) return; const t = d.rows[picker]; d.rows[picker] = d.rows[j]; d.rows[j] = t; }); setPicker(null); }} />`}
  </div>`;
}

function Picker({ row, hist, onClose, onPick, onRemove, onMove }) {
  const [list, setList] = useState([]);
  const [grp, setGrp] = useState('Грудь');
  const [qq, setQ] = useState('');
  useEffect(() => { loadExercises().then(setList).catch(() => {}); }, []);
  const s = qq.trim().toLowerCase();
  const items = useMemo(() => list.filter((e) => (s ? e.name.toLowerCase().includes(s) : e.grp === grp)), [list, grp, s]);
  return html`<${Sheet} title=${row.name ? 'Заменить: ' + row.name : 'Выбрать упражнение'} onClose=${onClose}>
    ${row.prev.length > 0 && html`<div class="stack-s"><span class="muted small b">Вернуть прежнее (веса сохранились)</span>
      ${row.prev.slice().reverse().map((p) => html`<button type="button" class="outline-btn" onClick=${() => onPick(p)}><${Icon} n="back" s=${16} />${p}</button>`)}</div>`}
    <label class="search"><${Icon} n="search" /><input placeholder="Найти по всей базе" value=${qq} onInput=${(e) => setQ(e.target.value)} aria-label="Найти упражнение" /></label>
    <${Chips} items=${GROUPS} value=${s ? null : grp} onChange=${(g) => { setGrp(g); setQ(''); }} />
    <div class="pick-list">
      ${items.map((e) => {
        const cur = e.name === row.name, has = (hist[e.name] || []).some(Boolean);
        return html`<div class="list-row"><div class="grow"><b>${e.name}</b><div class="muted small">${e.sub || e.grp}${has ? ' · есть записи' : ''}</div></div>
          <button type="button" class=${'chip' + (cur ? '' : ' on')} disabled=${cur} onClick=${() => onPick(e.name)}>${cur ? 'Сейчас' : 'Выбрать'}</button></div>`;
      })}
      ${!items.length && html`<p class="empty">Ничего не нашлось. Новое упражнение можно добавить в «Базе упражнений».</p>`}
    </div>
    ${row.name && html`<div class="row gap wrap">
      <${Btn} kind="ghost" icon="back" onClick=${() => onMove(-1)}>Выше<//>
      <${Btn} kind="ghost" icon="next" onClick=${() => onMove(1)}>Ниже<//>
      <${Btn} kind="danger" icon="trash" onClick=${onRemove}>Убрать из дня<//>
    </div>`}
  <//>`;
}
