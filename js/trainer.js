// Кабинет тренера
import {
  html, useState, useEffect, useMemo, useRef, sb, q, toast, useLoad, loadExercises, go, download, uuid,
  Icon, Top, Nav, Chips, Sheet, Field, Btn, Stat, Bar, Loading, Empty,
  WD, GROUPS, slotsFor, todayISO, addDays, iso, ruDate, ruTime, wdIdx, toNum, num, big, sum, parseSet, timeFor, hasSchedule, dayLabel, isPlanLabel, Safe, LoadErr,
} from './lib.js';
import { ProgramEditor, normalizeProgram, blankFrom } from './program.js';
import { ProgressView, PhotosView, DiaryView, MaterialsView, colKey } from './shared.js';

export const TNAV = [['Главная', '/', 'home'], ['Ученики', '/clients', 'users'], ['Календарь', '/calendar', 'cal'], ['Программы', '/templates', 'dumb'], ['Материалы', '/materials', 'book']];

const DEFAULT_HOURS = { slot: 90, days: {} };
async function loadHours() {
  const r = await q(sb.from('settings').select('value').eq('key', 'work_hours').maybeSingle());
  return (r && r.value) || DEFAULT_HOURS;
}
const schedText = (c) => {
  const ws = c.weekdays || [];
  if (!ws.length) return 'дни не выбраны';
  const ts = ws.map((d) => timeFor(c, d));
  if (ts.every((t) => t === ts[0])) return ws.map((d) => WD[d]).join(', ') + (ts[0] ? ' · ' + ts[0] : '');
  return ws.map((d, i) => WD[d] + ' ' + (ts[i] || '—')).join(', ');
};
const left = (c) => Math.max(0, (c.package_total || 0) - (c.package_used || 0));
const initials = (name) => { const w = name.split(/\s+/).filter(Boolean); return w.length > 1 ? w.slice(0, 2).map((x) => x[0].toUpperCase()).join('') : (w[0] || '?').slice(0, 2); };
const sessionDate = (dateISO, time) => { const [h, m] = (time || '10:00').split(':').map(Number); const d = new Date(dateISO + 'T00:00:00'); d.setHours(h, m || 0, 0, 0); return d; };

// Автосохранение с задержкой
function useAutosave(save, delay = 700) {
  const t = useRef(null);
  const [state, setState] = useState('');
  const run = (value) => {
    setState('Сохраняю…');
    clearTimeout(t.current);
    t.current = setTimeout(async () => { try { await save(value); setState('Сохранено'); } catch { setState('Не сохранилось'); } }, delay);
  };
  useEffect(() => () => clearTimeout(t.current), []);
  return [run, state];
}

export function TrainerApp({ route, onLogout }) {
  const seg = route.split('/').filter(Boolean);
  let page, active = '/', wide = false;
  const [a, b, c] = seg;
  if (!a) page = html`<${THome} />`;
  else if (a === 'clients') { page = html`<${TClients} />`; active = '/clients'; }
  else if (a === 'client' && b === 'new') { page = html`<${TClientForm} />`; active = '/clients'; }
  else if (a === 'client' && !c) { page = html`<${TProfile} id=${b} />`; active = '/clients'; }
  else if (a === 'client' && c === 'edit') { page = html`<${TClientForm} id=${b} />`; active = '/clients'; }
  else if (a === 'client' && c === 'program') { page = html`<${TProgram} id=${b} />`; active = '/clients'; wide = true; }
  else if (a === 'client' && c === 'progress') { page = html`<${TClientSection} id=${b} kind="progress" />`; active = '/clients'; }
  else if (a === 'client' && c === 'diary') { page = html`<${TClientSection} id=${b} kind="diary" />`; active = '/clients'; }
  else if (a === 'client' && c === 'notes') { page = html`<${TNotes} id=${b} />`; active = '/clients'; }
  else if (a === 'pair') { page = html`<${TPair} pid=${b} />`; active = '/clients'; wide = true; }
  else if (a === 'calendar') { page = html`<${TCalendar} />`; active = '/calendar'; wide = true; }
  else if (a === 'schedule') { page = html`<${TSchedule} />`; wide = true; }
  else if (a === 'free') page = html`<${TFree} />`;
  else if (a === 'train') { page = html`<${TTrain} sid=${b} />`; wide = true; }
  else if (a === 'mytrain') { page = html`<${TTrain} self />`; wide = true; }
  else if (a === 'templates') { page = html`<${TTemplates} />`; active = '/templates'; }
  else if (a === 'template') { page = html`<${TTemplate} id=${b} />`; active = '/templates'; wide = true; }
  else if (a === 'library') { page = html`<${TLibrary} />`; active = '/templates'; }
  else if (a === 'materials') { page = html`<div class="page"><${Top} title="Материалы" sub="Методички для учеников" /><${MaterialsView} trainer /></div>`; active = '/materials'; }
  else if (a === 'settings') page = html`<${TSettings} onLogout=${onLogout} />`;
  else if (a === 'me') page = html`<${TMe} />`;
  else page = html`<div class="page"><${Top} title="Страница не найдена" back="/" /></div>`;
  return html`<div class=${'shell' + (wide ? ' wide' : '')}><${Nav} items=${TNAV} active=${active} /><main class="main" key=${route}><${Safe}>${page}<//></main></div>`;
}

// ---------- Главная ----------
const won = (x) => big(x || 0) + ' ₩';
function THome() {
  const start = new Date(); start.setHours(0, 0, 0, 0);
  const end = new Date(start); end.setDate(end.getDate() + 1);
  const [d, loading, reload] = useLoad(async () => { try {
    const sel = '*, clients(full_name, pair_id, archived)';
    const [ses, away, cl, me] = await Promise.all([
      q(sb.from('sessions').select(sel).gte('starts_at', start.toISOString()).lt('starts_at', end.toISOString()).order('starts_at')),
      q(sb.from('sessions').select(sel).gte('original_at', start.toISOString()).lt('original_at', end.toISOString())),
      q(sb.from('clients').select('id,full_name,package_total,package_used,is_self').eq('archived', false).eq('active', true)),
      q(sb.from('clients').select('*').eq('is_self', true).limit(1)).then(async (l) => {
        if (!l[0]) return null;
        const p = (await q(sb.from('programs').select('data').eq('client_id', l[0].id).limit(1)))[0];
        const data = normalizeProgram(p && p.data, l[0].days_per_week);
        const di = myDayIndex(data, dayLabel(todayISO()));
        const day = data.days[di];
        const dlab = dayLabel(todayISO()), ci = day ? day.dates.indexOf(dlab) : -1;
        const done = ci >= 0 && day.rows.some((r) => r.name && (day.hist[r.name] || [])[ci]);
        return day ? { title: day.title || 'День ' + (di + 1), done } : null;
      }).catch(() => null),
    ]);
    const live = (x) => x.clients && !x.clients.archived;
    return {
      groups: groupSessions(ses.filter(live)),
      away: groupSessions(away.filter((x) => live(x) && iso(new Date(x.starts_at)) !== iso(start))),
      renew: cl.filter((c) => !c.is_self && c.package_total > 0 && left(c) <= 2),
      me,
    };
  } catch (e) { return { error: (e && e.message) || String(e), groups: [], away: [], renew: [], me: null }; } }, []);
  const [move, setMove] = useState(null);
  const [notesFor, setNotesFor] = useState(null);
  const cancel = async (g) => {
    if (!confirm('Отменить тренировку ' + ruTime(g.at) + ' — ' + names(g) + '?\n\nОна сгорит: минус 1 из пакета' + (g.items.length > 1 ? ' у обоих' : '') + '.')) return;
    await setSessionsStatus(g.items, 'cancelled'); toast('Тренировка отменена'); reload();
  };
  const tiles = [['Мой раздел', '/me', 'chart'], ['Мои свободные окошки', '/free', 'clock'], ['Настройки', '/settings', 'sliders']];
  const groups = (d && d.groups) || [];
  return html`<div class="page">
    <${Top} title="Привет, Антон" sub=${ruDate(todayISO(), { weekday: 'long', day: 'numeric', month: 'long' })} />
    <section class="card">
      <div class="row between"><h2>Сегодня</h2><span class="badge">${groups.filter((g) => groupStatus(g) !== 'cancelled').length} трен.</span></div>
      ${loading && !d ? html`<${Loading} />` : d && d.error ? html`<div class="stack"><p class="muted">Не получилось загрузить тренировки. Проверь интернет и нажми «Повторить».</p><p class="muted small">Ошибка: ${d.error}</p><${Btn} onClick=${reload}>Повторить<//></div>` :
        !d || (!groups.length && !d.away.length && !d.me) ? html`<${Empty}>Сегодня тренировок нет. Чтобы они появились, открой «Календарь» и нажми «Заполнить по пакету».</${Empty}>` :
        groups.map((g) => {
          const s = g.items[0], pair = g.items.length > 1, st = groupStatus(g);
          const href = pair && s.clients.pair_id ? '#/pair/' + s.clients.pair_id : '#/client/' + s.client_id;
          return html`<div class=${'today-row' + (st === 'cancelled' ? ' is-cancelled' : '')}>
            <div class="row gap"><b class="time">${ruTime(s.starts_at)}</b>
              <a class="grow link" href=${href}><b class="who">${names(g)}</b><div class="muted small">${pair ? 'Пара' : 'Персональная'}${g.items.some((x) => x.original_at) ? ' · перенесена с ' + ruDate(g.items.find((x) => x.original_at).original_at, { day: 'numeric', month: 'short' }) : ''}</div></a>
              ${st === 'done' ? html`<a class="badge green-bg" href=${'#/train/' + s.id}>Проведена</a>` : st === 'cancelled' ? html`<span class="badge red-bg">Отменена</span>` : st === 'missed' ? html`<span class="badge red-bg">Пропущена</span>` : ''}
            </div>
            <div class="note-btns">${g.items.map((x) => html`<button type="button" class="note-btn" onClick=${() => setNotesFor({ id: x.client_id, full_name: x.clients.full_name })}>📝 ${pair ? x.clients.full_name.split(' ')[0] : 'Заметки'}</button>`)}</div>
            ${st === 'planned' && html`<div class="today-actions">
              <a class="btn primary start-btn" href=${'#/train/' + s.id}><svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4l13 8-13 8z"/></svg><span>Начать</span></a>
              <button type="button" class="btn ghost small-act" onClick=${() => setMove(g.items)}>Перенести</button>
              <button type="button" class="btn ghost small-act" onClick=${() => cancel(g)}>Отменить</button>
            </div>`}
          </div>`;
        })}
      ${d && d.away.map((g) => html`<div class="today-row is-moved"><div class="row gap"><b class="time">${ruTime(g.items[0].original_at)}</b>
        <div class="grow"><b class="who">${names(g)}</b><div class="muted small">перенесена на ${ruDate(g.at, { weekday: 'short', day: 'numeric', month: 'short' })}, ${ruTime(g.at)}</div></div><span class="badge">Перенесена</span></div></div>`)}
      ${d && d.me && html`<div class="today-row my-row"><div class="row gap"><b class="time"></b>
        <a class="grow link" href="#/me"><b class="who">Моя тренировка</b><div class="muted small">${d.me.title}</div></a>
        ${d.me.done ? html`<a class="badge green-bg" href="#/mytrain">Записана</a>` : html`<a class="btn primary start-btn" href="#/mytrain"><svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4l13 8-13 8z"/></svg><span>Начать</span></a>`}
      </div></div>`}
    </section>
    ${d && d.renew.length > 0 && html`<section class="card"><h2>Пора продлить пакет</h2>
      ${d.renew.map((c) => html`<a class="list-row link" href=${'#/client/' + c.id}><b class="grow">${c.full_name}</b><span class=${'badge' + (left(c) === 0 ? ' red-bg' : '')}>осталось ${left(c)}</span><${Icon} n="next" /></a>`)}
    </section>`}
    <div class="tiles">${tiles.map(([t, p, i]) => html`<a class="tile" href=${'#' + p}><span class="tile-ic"><${Icon} n=${i} /></span><b>${t}</b></a>`)}</div>
    ${move && html`<${MoveSheet} items=${move} onClose=${() => setMove(null)} onSaved=${() => { setMove(null); reload(); }} />`}
    ${notesFor && html`<${NotesSheet} c=${notesFor} onClose=${() => setNotesFor(null)} />`}
  </div>`;
}

// ---------- Ученики ----------
function TClients() {
  const [list, loading] = useLoad(() => q(sb.from('clients').select('*').order('full_name')), []);
  const [tab, setTab] = useState('active');
  const [s, setS] = useState('');
  const all = (list || []).filter((c) => !c.is_self);
  const filtered = all.filter((c) => (tab === 'archive' ? c.archived : !c.archived) && (!s || c.full_name.toLowerCase().includes(s.toLowerCase())));
  const pairs = {};
  all.filter((c) => !c.archived && c.pair_id).forEach((c) => { (pairs[c.pair_id] = pairs[c.pair_id] || []).push(c); });
  const pairList = Object.entries(pairs).filter(([, v]) => v.length > 1);
  return html`<div class="page">
    <${Top} title="Ученики" right=${html`<a class="icon-btn red-bg" href="#/client/new" aria-label="Добавить ученика"><${Icon} n="plus" /></a>`} />
    <label class="search"><${Icon} n="search" /><input placeholder="Поиск по имени" value=${s} onInput=${(e) => setS(e.target.value)} aria-label="Поиск" /></label>
    <${Chips} items=${[['active', 'Активные · ' + all.filter((c) => !c.archived).length], ['pairs', 'Пары · ' + pairList.length], ['archive', 'Архив · ' + all.filter((c) => c.archived).length]]} value=${tab} onChange=${setTab} />
    ${loading && !list ? html`<${Loading} />` : tab === 'pairs' ? html`<section class="card">
        ${!pairList.length && html`<${Empty}>Пар пока нет. Пару можно указать в анкете ученика.</${Empty}>`}
        ${pairList.map(([pid, v]) => html`<a class="list-row link" href=${'#/pair/' + pid}>
          <span class="avatars">${v.map((c) => html`<span class="avatar">${initials(c.full_name)}</span>`)}</span>
          <div class="grow"><b>${v.map((c) => c.full_name).join(' + ')}</b><div class="muted small">${schedText(v[0])} · программы свои</div></div><${Icon} n="next" /></a>`)}
      </section>` : html`<section class="card">
        ${!filtered.length && html`<${Empty}>${tab === 'archive' ? 'Архив пуст' : 'Учеников пока нет — нажми «+», чтобы добавить первого'}</${Empty}>`}
        ${filtered.map((c) => html`<a class="list-row link" href=${'#/client/' + c.id}>
          <span class="avatar">${initials(c.full_name)}</span>
          <div class="grow"><b>${c.full_name}</b><div class="muted small">${schedText(c)}${c.pair_id && pairs[c.pair_id] && pairs[c.pair_id].length > 1 ? ' · в паре' : ''}${!c.user_id ? ' · не зарегистрирован' : ''}${!c.active ? ' · доступ выключен' : ''}</div></div>
          <span class="small muted right">осталось<br /><b class="white">${left(c)} из ${c.package_total}</b></span></a>`)}
      </section>`}
    <${Btn} icon="plus" full href="#/client/new">Добавить ученика<//>
  </div>`;
}

// ---------- Анкета ученика ----------
// Будущие запланированные тренировки — на новые дни и время из анкеты
async function applySchedule(cid, rec) {
  const now = new Date();
  const ses = await q(sb.from('sessions').select('*').eq('client_id', cid).eq('status', 'planned').gte('starts_at', now.toISOString()));
  const has = new Set();
  let n = 0;
  for (const s of ses) {
    if (s.original_at) { has.add(iso(new Date(s.original_at))); continue; }
    const dt = new Date(s.starts_at), day = iso(dt), wd = wdIdx(dt);
    if (!(rec.weekdays || []).includes(wd)) { await q(sb.from('sessions').delete().eq('id', s.id)); n++; continue; }
    has.add(day);
    const t = timeFor(rec, wd);
    if (!t) continue;
    const nd = sessionDate(day, t);
    if (nd.getTime() !== dt.getTime()) { await q(sb.from('sessions').update({ starts_at: nd.toISOString() }).eq('id', s.id)); n++; }
  }
  const last = ses.reduce((m, s) => Math.max(m, new Date(s.starts_at).getTime()), 0);
  const days = Math.max(28, Math.ceil((last - now) / 864e5) + 1);
  const rows = [];
  for (let i = 0; i < days; i++) {
    const day = addDays(todayISO(), i), wd = wdIdx(new Date(day + 'T00:00:00'));
    if (!(rec.weekdays || []).includes(wd) || has.has(day)) continue;
    const t = timeFor(rec, wd); if (!t) continue;
    const dt = sessionDate(day, t);
    if (dt < now) continue;
    rows.push({ client_id: cid, starts_at: dt.toISOString() });
  }
  if (rows.length) { await q(sb.from('sessions').insert(rows)); n += rows.length; }
  return n;
}

function TClientForm({ id }) {
  const isNew = !id;
  const [data, loading] = useLoad(async () => {
    const [clients, hours, templates] = await Promise.all([
      q(sb.from('clients').select('*').eq('archived', false).order('full_name')).then((l) => l.filter((c) => !c.is_self)),
      loadHours(),
      q(sb.from('templates').select('id,title,days_per_week,data').order('title')),
    ]);
    let me = null;
    if (id) me = await q(sb.from('clients').select('*').eq('id', id).single());
    return { clients, hours, templates, me };
  }, [id]);
  const [f, setF] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!data) return;
    const m = data.me || {};
    const partner = m.pair_id ? data.clients.find((c) => c.pair_id === m.pair_id && c.id !== m.id) : null;
    setF({
      full_name: m.full_name || '', email: m.email || '', goal: m.goal || '', start_date: m.start_date || todayISO(),
      days_per_week: m.days_per_week || 3, weekdays: m.weekdays || [], time: m.time || '',
      package_total: String(m.package_total ?? 12), package_used: String(m.package_used ?? 0),
      package_price: m.package_price ? String(m.package_price) : '', package_size: String(m.package_size ?? m.package_total ?? 12),
      kcal: String((m.norm || {}).kcal ?? 1800), p: String((m.norm || {}).p ?? 110), fat: String((m.norm || {}).f ?? 60), c: String((m.norm || {}).c ?? 180),
      partner: partner ? partner.id : '', template: '', active: m.active !== false, day_times: m.day_times || {}, perDay: !!(m.day_times && Object.keys(m.day_times).length),
    });
  }, [data]);
  if (loading || !f) return html`<div class="page"><${Top} title=${isNew ? 'Новый ученик' : 'Анкета'} back="/clients" /><${Loading} /></div>`;
  const set = (k) => (v) => setF({ ...f, [k]: v });
  const partner = data.clients.find((c) => c.id === f.partner);
  const others = data.clients.filter((c) => c.id !== id && c.id !== f.partner);
  const busyAt = (d, t) => others.some((c) => (c.weekdays || []).includes(d) && timeFor(c, d) === t);
  const H = data.hours;
  const times = f.weekdays.length ? slotsFor(H.days[f.weekdays[0]], H.slot).filter((t) => f.weekdays.every((d) => slotsFor(H.days[d], H.slot).includes(t) && !busyAt(d, t))) : [];
  const toggleDay = (d) => {
    let w = f.weekdays.slice();
    if (w.includes(d)) w = w.filter((x) => x !== d); else { if (w.length >= f.days_per_week) w.shift(); w.push(d); }
    setF({ ...f, weekdays: w.sort((x, y) => x - y) });
  };
  const usePartnerSlot = () => partner && setF({ ...f, weekdays: partner.weekdays || [], time: partner.time || '', day_times: partner.day_times || {}, perDay: !!(partner.day_times && Object.keys(partner.day_times).length), days_per_week: partner.days_per_week || f.days_per_week });

  const save = async () => {
    if (!f.full_name.trim()) { toast('Напиши имя ученика', true); return; }
    setBusy(true);
    try {
      const rec = {
        full_name: f.full_name.trim(), email: f.email.trim().toLowerCase() || null, goal: f.goal.trim() || null, start_date: f.start_date || null,
        days_per_week: f.days_per_week, weekdays: f.weekdays, time: f.time || null,
        day_times: f.perDay ? Object.fromEntries(f.weekdays.filter((d) => f.day_times[d]).map((d) => [d, f.day_times[d]])) : {},
        package_total: parseInt(f.package_total) || 0, package_used: parseInt(f.package_used) || 0,
        package_price: parseInt(String(f.package_price).replace(/\D/g, '')) || 0, package_size: parseInt(f.package_size) || 0,
        norm: { kcal: toNum(f.kcal), p: toNum(f.p), f: toNum(f.fat), c: toNum(f.c) }, active: f.active,
      };
      let cid = id;
      if (isNew) {
        const ins = await q(sb.from('clients').insert(rec).select().single());
        cid = ins.id;
        const tpl = data.templates.find((t) => t.id === f.template);
        await q(sb.from('programs').insert({ client_id: cid, data: normalizeProgram(tpl ? blankFrom(tpl.data) : { days: [] }, f.days_per_week) }));
      } else {
        await q(sb.from('clients').update(rec).eq('id', cid));
      }
      // пара
      const me = data.me || {};
      const oldPartner = me.pair_id ? data.clients.find((c) => c.pair_id === me.pair_id && c.id !== cid) : null;
      if (f.partner) {
        await q(sb.from('clients').update({ package_price: rec.package_price, package_size: rec.package_size }).eq('id', f.partner));
        if (!oldPartner || oldPartner.id !== f.partner) {
          if (oldPartner) await q(sb.from('clients').update({ pair_id: null }).eq('id', oldPartner.id));
          const pid = (partner && partner.pair_id) || uuid();
          await q(sb.from('clients').update({ pair_id: pid }).in('id', [cid, f.partner]));
        }
      } else if (me.pair_id) {
        await q(sb.from('clients').update({ pair_id: null }).eq('pair_id', me.pair_id));
      }
      if (!isNew) {
        const schedKey = (x) => JSON.stringify([(x.weekdays || []).slice().sort(), x.time || '', x.day_times || {}]);
        if (schedKey(me) !== schedKey(rec) && rec.weekdays.length) {
          const t = rec.weekdays.map((wd) => WD[wd] + ' ' + (timeFor(rec, wd) || '—')).join(', ');
          if (confirm('Расписание изменилось: ' + t + '.\n\nПеренести уже созданные будущие тренировки ' + rec.full_name + ' на новое время?\n(Проведённые, отменённые и вручную перенесённые не трогаю.)')) {
            const n = await applySchedule(cid, rec);
            const mate = f.partner ? data.clients.find((c) => c.id === f.partner) : null;
            if (mate && schedKey(mate) === schedKey(me) && confirm('У напарника (' + mate.full_name + ') было то же время. Поменять и ему?')) {
              const part = { weekdays: rec.weekdays, time: rec.time, day_times: rec.day_times, days_per_week: rec.days_per_week };
              await q(sb.from('clients').update(part).eq('id', mate.id));
              await applySchedule(mate.id, { ...mate, ...part });
            }
            toast('Тренировки перенесены: ' + n);
          }
        }
      }
      toast('Сохранено');
      go('/client/' + cid);
    } finally { setBusy(false); }
  };
  const removeForever = async () => {
    const name = prompt('Удалить ученика НАВСЕГДА вместе с программой, замерами, фото, дневником, заметками и тренировками?\n\nЧтобы подтвердить, введи его имя: ' + data.me.full_name);
    if (name === null) return;
    if (name.trim().toLowerCase() !== data.me.full_name.trim().toLowerCase()) { toast('Имя не совпало — ничего не удалено', true); return; }
    const photos = await q(sb.from('photos').select('path').eq('client_id', id));
    if (photos.length) await sb.storage.from('photos').remove(photos.map((p) => p.path));
    await q(sb.from('clients').delete().eq('id', id));
    toast('Ученик удалён'); go('/clients');
  };
  const archive = async (v) => {
    if (v && !confirm('Перенести ученика в архив?\n\nЕго будущие тренировки (с сегодняшнего дня) уберутся из календаря. Если он был в паре — напарник останется на своём времени. Вся история сохранится.')) return;
    await q(sb.from('clients').update({ archived: v, ...(v ? { pair_id: null } : {}) }).eq('id', id));
    if (v) {
      const from = new Date(); from.setHours(0, 0, 0, 0);
      await q(sb.from('sessions').delete().eq('client_id', id).eq('status', 'planned').gte('starts_at', from.toISOString()));
    }
    toast(v ? 'Перенесён в архив, будущие тренировки убраны' : 'Ученик восстановлен. Тренировки: Календарь → «Заполнить по пакету»'); go('/clients');
  };
  return html`<div class="page">
    <${Top} title=${isNew ? 'Новый ученик' : 'Анкета: ' + f.full_name} back=${isNew ? '/clients' : '/client/' + id} />
    <section class="card"><h2>Ученик</h2>
      <${Field} label="Имя и фамилия" value=${f.full_name} onInput=${set('full_name')} />
      <${Field} label="E-mail ученика (для входа в приложение)" type="email" value=${f.email} onInput=${set('email')} placeholder="name@mail.com" />
      <${Field} label="Цель" value=${f.goal} onInput=${set('goal')} placeholder="Снижение жира, сила…" />
      <${Field} label="Дата начала" type="date" value=${f.start_date} onInput=${set('start_date')} />
      <label class="check"><input type="checkbox" checked=${f.active} onChange=${(e) => set('active')(e.target.checked)} /> Доступ ученика к приложению включён</label>
    </section>
    ${!(data.me && data.me.is_self) && html`<section class="card"><h2>Пакет и оплата</h2>
      <div class="grid2">
        <${Field} label=${f.partner ? 'Цена пакета за двоих, ₩' : 'Цена пакета, ₩'} inputmode="numeric" value=${f.package_price} onInput=${set('package_price')} placeholder="450000" />
        <${Field} label="Тренировок в пакете" inputmode="numeric" value=${f.package_size} onInput=${set('package_size')} />
      </div>
      <span class="muted small">${f.package_price ? won(parseInt(String(f.package_price).replace(/\D/g, '')) || 0) + (f.partner ? ' за двоих — у партнёра цена обновится тоже' : '') : 'Вписываешь один раз — при оплате сумма подставится сама.'}</span>
      <div class="grid2">
        <${Field} label="Сейчас в пакете, трен." inputmode="numeric" value=${f.package_total} onInput=${set('package_total')} />
        <${Field} label="Из них проведено" inputmode="numeric" value=${f.package_used} onInput=${set('package_used')} />
      </div>
      <p class="muted small">Счётчик меняется сам: «Проведена» в календаре или «Завершить тренировку» −1, «Оплатил пакет» в профиле +пакет.</p>
    </section>`}
    ${!(data.me && data.me.is_self) && html`<section class="card"><h2>Пара</h2>
      <select class="select" value=${f.partner} onChange=${(e) => set('partner')(e.target.value)} aria-label="Занимается в паре с">
        <option value="">Занимается один</option>
        ${data.clients.filter((c) => c.id !== id).map((c) => html`<option value=${c.id}>${c.full_name}</option>`)}
      </select>
      ${partner && html`<p class="muted small">Окошко общее, программы у каждого свои.</p>
        <${Btn} kind="ghost" icon="clock" onClick=${usePartnerSlot}>Взять дни и время партнёра (${schedText(partner)})<//>`}
    </section>`}
    <section class="card"><h2>Сколько дней в неделю</h2>
      <${Chips} items=${[1, 2, 3, 4, 5].map((n) => [n, n + ' ' + (n === 1 ? 'день' : n < 5 ? 'дня' : 'дней')])} value=${f.days_per_week} onChange=${(n) => setF({ ...f, days_per_week: n, weekdays: f.weekdays.slice(0, n) })} wrap />
    </section>
    <section class="card"><h2>Дни и время</h2>
      <div class="row between small muted b"><span>Дни</span><span>Выбрано ${f.weekdays.length} из ${f.days_per_week}</span></div>
      <div class="chips wrap">${WD.map((w, i) => html`<button type="button" class=${'chip' + (f.weekdays.includes(i) ? ' on' : '')} aria-pressed=${f.weekdays.includes(i)} onClick=${() => toggleDay(i)}>${w}</button>`)}</div>
      <span class="muted small b">Свободное время во все выбранные дни</span>
      ${f.weekdays.length ? (times.length ? html`<${Chips} items=${times} value=${f.time} onChange=${set('time')} wrap />` : html`<p class="red small">В эти дни нет общего свободного окошка.</p>`) : html`<p class="muted small">Сначала выбери дни.</p>`}
      <${Field} label="Или впиши время вручную" value=${f.time} onInput=${set('time')} placeholder="10:00" />
      <label class="check"><input type="checkbox" checked=${f.perDay} onChange=${(e) => setF({ ...f, perDay: e.target.checked })} /> Разное время в разные дни</label>
      ${f.perDay && html`<div class="grid3">${f.weekdays.map((d) => html`<${Field} label=${WD[d]} type="time" value=${f.day_times[d] || f.time} onInput=${(v) => setF({ ...f, day_times: { ...f.day_times, [d]: v } })} />`)}</div>`}
      <a class="red small b" href="#/schedule">Открыть моё расписание</a>
    </section>
    ${isNew && html`<section class="card"><h2>Программа из шаблона</h2>
      <select class="select" value=${f.template} onChange=${(e) => set('template')(e.target.value)} aria-label="Шаблон">
        <option value="">Пустая программа</option>
        ${data.templates.map((t) => html`<option value=${t.id}>${t.title} · ${t.days_per_week} дн.</option>`)}
      </select>
      <p class="muted small">Ученику копируется шаблон. Его можно менять, исходный шаблон не меняется.</p></section>`}
    <section class="card"><h2>Норма питания</h2>
      <div class="grid2">
        <${Field} label="Калории" unit="ккал" inputmode="numeric" value=${f.kcal} onInput=${set('kcal')} />
        <${Field} label="Белки" unit="г" inputmode="numeric" value=${f.p} onInput=${set('p')} />
        <${Field} label="Жиры" unit="г" inputmode="numeric" value=${f.fat} onInput=${set('fat')} />
        <${Field} label="Углеводы" unit="г" inputmode="numeric" value=${f.c} onInput=${set('c')} />
      </div><p class="muted small">Ученик видит норму в дневнике, но не может её изменить.</p></section>
    <${Btn} icon="check" full disabled=${busy} onClick=${save}>${busy ? 'Сохраняю…' : 'Сохранить ученика'}<//>
    ${!isNew && data.me && !data.me.is_self && (data.me.archived ? html`<${Btn} kind="ghost" icon="archive" full onClick=${() => archive(false)}>Вернуть из архива<//>` : html`<${Btn} kind="ghost" icon="archive" full onClick=${() => archive(true)}>Перенести в архив<//>`)}
    ${!isNew && data.me && !data.me.is_self && data.me.archived && html`<${Btn} kind="danger" icon="trash" full onClick=${removeForever}>Удалить навсегда<//>
      <p class="muted small">Удаление нельзя отменить. Перед этим можно скачать резервную копию в Настройках.</p>`}
    ${f.email && html`<p class="muted small">Как ученику войти: открыть сайт приложения → «Регистрация» → указать этот e-mail (${f.email}) и придумать пароль.</p>`}
  </div>`;
}

// ---------- Профиль ученика ----------
function TProfile({ id }) {
  const [rk, setRk] = useState(0);
  const [d, loading, reloadP] = useLoad(async () => {
    const [c, meas, partner, next] = await Promise.all([
      q(sb.from('clients').select('*').eq('id', id).single()),
      q(sb.from('measurements').select('*').eq('client_id', id).order('date')),
      Promise.resolve(null),
      q(sb.from('sessions').select('*').eq('client_id', id).eq('status', 'planned').gte('starts_at', new Date().toISOString()).order('starts_at').limit(1)),
    ]);
    let mate = null;
    if (c.pair_id) mate = (await q(sb.from('clients').select('*').eq('pair_id', c.pair_id).neq('id', id)))[0] || null;
    return { c, meas, mate, next: next[0] };
  }, [id]);
  if (loading || !d) return html`<div class="page"><${Top} title="Профиль" back="/clients" /><${Loading} /></div>`;
  const { c, meas, mate, next } = d;
  const ser = (k) => meas.filter((m) => toNum(m.vals[k]) !== null).map((m) => toNum(m.vals[k]));
  const st = (label, k, unit, upGood) => { const s = ser(k); if (!s.length) return html`<${Stat} label=${label} value="—" />`; const dd = s[s.length - 1] - s[0]; return html`<${Stat} label=${label} value=${num(s[s.length - 1]) + ' ' + unit} delta=${s.length > 1 ? (dd > 0 ? '+' : dd < 0 ? '−' : '±') + num(Math.abs(dd)) + ' ' + unit + ' с начала' : ''} good=${upGood ? dd > 0 : dd <= 0} />`; };
  const links = [['Программа по дням', '/program', 'dumb'], ['Замеры, InBody, фото', '/progress', 'chart'], ['Питание и активность', '/diary', 'pen'], ['Заметки (только для тебя)', '/notes', 'note'], ['Анкета и настройки', '/edit', 'sliders']];
  return html`<div class="page">
    <${Top} title=${c.is_self ? 'Мой раздел' : c.full_name} sub=${(c.goal || 'Цель не указана') + (c.start_date ? ' · с ' + ruDate(c.start_date, { day: 'numeric', month: 'long', year: 'numeric' }) : '')} back=${c.is_self ? '/' : '/clients'}
      right=${html`<a class="icon-btn" href=${'#/client/' + id + '/edit'} aria-label="Настроить"><${Icon} n="sliders" /></a>`} />
    ${!c.is_self && (c.archived || !c.active || !c.user_id) && html`<p class="note-line">${c.archived ? 'Ученик в архиве. ' : ''}${!c.active ? 'Доступ к приложению выключен. ' : ''}${!c.user_id ? 'Ученик ещё не зарегистрировался' + (c.email ? ' (' + c.email + ')' : ' — укажи его e-mail в анкете') + '.' : ''}</p>`}
    <div class="grid2">${st('Вес', 'Вес', 'кг')}${st('Талия', 'Талия', 'см')}${st('Жир (InBody)', 'Жир, %', '%')}${st('Мышцы (InBody)', 'Мышцы', 'кг', true)}</div>
    <section class="card"><h2>Расписание</h2>
      <b>${schedText(c)}</b>
      <span class="muted small">${c.days_per_week} дн. в неделю${next ? ' · следующая: ' + ruDate(next.starts_at, { weekday: 'short', day: 'numeric', month: 'long' }) + ', ' + ruTime(next.starts_at) : ''}</span>
      ${!c.is_self && html`<${Bar} label=${'Пакет: проведено ' + c.package_used + ' из ' + c.package_total} value=${'осталось ' + left(c)} pct=${c.package_total ? (c.package_used / c.package_total) * 100 : 0} />`}
      ${mate && html`<a class="list-row link" href=${'#/pair/' + c.pair_id}><div class="grow"><b>В паре с: ${mate.full_name}</b><div class="muted small">Окошко общее, программы у каждого свои</div></div><${Icon} n="next" /></a>`}
    </section>
    ${!c.is_self && html`<${Payments} c=${c} mate=${mate} reloadKey=${rk} onChanged=${() => { reloadP(); setRk(rk + 1); }} />`}
    <section class="card">${links.map(([t, p, i]) => html`<a class="list-row link" href=${'#/client/' + id + p}><span class="tile-ic"><${Icon} n=${i} /></span><b class="grow">${t}</b><${Icon} n="next" /></a>`)}</section>
    <section class="card"><h2>Норма питания</h2>
      <div class="grid4">${[['Ккал', (c.norm || {}).kcal], ['Белки', ((c.norm || {}).p ?? '—') + ' г'], ['Жиры', ((c.norm || {}).f ?? '—') + ' г'], ['Углев.', ((c.norm || {}).c ?? '—') + ' г']].map(([l, v]) => html`<div class="mini dark"><span class="muted small">${l}</span><b>${v ?? '—'}</b></div>`)}</div>
    </section>
  </div>`;
}

// ---------- Программа ученика ----------
function TProgram({ id }) {
  const [d, loading] = useLoad(async () => {
    const [c, p] = await Promise.all([q(sb.from('clients').select('*').eq('id', id).single()), q(sb.from('programs').select('*').eq('client_id', id).maybeSingle())]);
    return { c, data: normalizeProgram(p && p.data, c.days_per_week) };
  }, [id]);
  const [val, setVal] = useState(null);
  useEffect(() => { if (d) setVal(d.data); }, [d]);
  const [save, state] = useAutosave((v) => q(sb.from('programs').upsert({ client_id: id, data: v, updated_at: new Date().toISOString() })));
  if (loading || !val) return html`<div class="page"><${Top} title="Программа" back=${'/client/' + id} /><${Loading} /></div>`;
  const asTemplate = async () => {
    const title = prompt('Название шаблона', 'Программа ' + d.c.full_name);
    if (!title) return;
    await q(sb.from('templates').insert({ title, days_per_week: val.days.length, data: blankFrom(val) }));
    toast('Шаблон сохранён');
  };
  return html`<div class="page">
    <${Top} title="Программа по дням" sub=${d.c.full_name + ' · ' + schedText(d.c)} back=${'/client/' + id}
      right=${html`<span class="muted small">${state}</span>`} />
    <${ProgramEditor} value=${val} client=${d.c} onChange=${(v) => { setVal(v); save(v); }} />
    <${Btn} kind="ghost" icon="note" onClick=${asTemplate}>Сохранить как шаблон (без весов)<//>
  </div>`;
}

// ---------- Пара ----------
function PairMember({ c, initial }) {
  const [val, setVal] = useState(initial);
  const [save, state] = useAutosave((v) => q(sb.from('programs').upsert({ client_id: c.id, data: v, updated_at: new Date().toISOString() })));
  return html`<section class="pair-block">
    <div class="row gap"><span class="avatar">${initials(c.full_name)}</span><div class="grow"><b>${c.full_name}</b><div class="muted small">своя программа · <a class="red" href=${'#/client/' + c.id}>профиль</a></div></div><span class="muted small">${state}</span></div>
    <${ProgramEditor} value=${val} client=${c} onChange=${(v) => { setVal(v); save(v); }} />
  </section>`;
}
function TPair({ pid }) {
  const [d, loading] = useLoad(async () => {
    const cs = await q(sb.from('clients').select('*').eq('pair_id', pid).order('full_name'));
    const ps = cs.length ? await q(sb.from('programs').select('*').in('client_id', cs.map((c) => c.id))) : [];
    return cs.map((c) => ({ c, data: normalizeProgram((ps.find((p) => p.client_id === c.id) || {}).data, c.days_per_week) }));
  }, [pid]);
  const [who, setWho] = useState('all');
  if (loading || !d) return html`<div class="page"><${Top} title="Пара" back="/clients" /><${Loading} /></div>`;
  if (!d.length) return html`<div class="page"><${Top} title="Пара" back="/clients" /><${Empty}>Пара не найдена</${Empty}></div>`;
  return html`<div class="page">
    <${Top} title="Пара" sub=${d.map((x) => x.c.full_name).join(' + ')} back="/clients" />
    <p class="note-line"><${Icon} n="clock" s=${16} /> Окошко общее: ${schedText(d[0].c)}. Программы и веса у каждого свои, каждый видит только себя.</p>
    <${Chips} items=${[['all', 'Оба'], ...d.map((x) => [x.c.id, x.c.full_name.split(' ')[0]])]} value=${who} onChange=${setWho} />
    ${d.filter((x) => who === 'all' || who === x.c.id).map((x) => html`<${PairMember} key=${x.c.id} c=${x.c} initial=${x.data} />`)}
  </div>`;
}

// ---------- Замеры / питание ученика ----------
function TClientSection({ id, kind }) {
  const [c, loading] = useLoad(() => q(sb.from('clients').select('*').eq('id', id).single()), [id]);
  if (loading || !c) return html`<div class="page"><${Top} title="…" back=${'/client/' + id} /><${Loading} /></div>`;
  return html`<div class="page">
    <${Top} title=${kind === 'progress' ? 'Замеры, InBody, фото' : 'Питание и активность'} sub=${c.full_name} back=${'/client/' + id} />
    ${kind === 'progress' ? html`<${ProgressView} clientId=${id} canDelete /><${PhotosView} clientId=${id} />` : html`<${DiaryView} client=${c} canEdit />`}
  </div>`;
}

// ---------- Заметки ----------
const TAGS = ['Об ученике', 'Техника', 'Проверить'];
// Быстрые заметки — окошко снизу, без перехода в профиль
function NotesSheet({ c, onClose }) {
  const [list, loading, reload] = useLoad(() => q(sb.from('notes').select('*').eq('client_id', c.id).order('date', { ascending: false }).order('created_at', { ascending: false }).limit(5)), [c.id]);
  const [tag, setTag] = useState('Об ученике');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const add = async () => {
    if (!text.trim()) return;
    setBusy(true);
    try { await q(sb.from('notes').insert({ client_id: c.id, tag, body: text.trim(), date: todayISO() })); setText(''); toast('Заметка сохранена'); reload(); }
    finally { setBusy(false); }
  };
  return html`<${Sheet} title="Заметки" sub=${c.full_name} onClose=${onClose}>
    <${Chips} items=${TAGS} value=${tag} onChange=${setTag} wrap />
    <textarea class="textarea" rows="3" placeholder="Новая заметка…" value=${text} onInput=${(e) => setText(e.target.value)}></textarea>
    <${Btn} icon="plus" full disabled=${busy || !text.trim()} onClick=${add}>Сохранить заметку<//>
    <span class="muted small b">Последние заметки</span>
    ${loading && !list ? html`<${Loading} />` : !(list || []).length ? html`<span class="muted small">Заметок пока нет.</span>` :
      list.map((n) => html`<div class="note-mini"><div class="row between"><span class="muted small">${ruDate(n.date, { day: 'numeric', month: 'long' })}</span><span class=${'badge' + (n.tag === 'Проверить' ? ' red-bg' : '')}>${n.tag}</span></div><p class="pre">${n.body}</p></div>`)}
    <a class="red small b" href=${'#/client/' + c.id + '/notes'} onClick=${onClose}>Все заметки →</a>
  <//>`;
}
function TNotes({ id }) {
  const [d, loading, reload] = useLoad(async () => ({
    c: await q(sb.from('clients').select('full_name').eq('id', id).single()),
    notes: await q(sb.from('notes').select('*').eq('client_id', id).order('date', { ascending: false }).order('created_at', { ascending: false })),
  }), [id]);
  const [tag, setTag] = useState('Об ученике');
  const [filter, setFilter] = useState('Все');
  const [text, setText] = useState('');
  const add = async () => {
    if (!text.trim()) return;
    await q(sb.from('notes').insert({ client_id: id, tag, body: text.trim(), date: todayISO() }));
    setText(''); reload();
  };
  if (!d) return html`<div class="page"><${Top} title="Заметки" back=${'/client/' + id} />${loading ? html`<${Loading} />` : html`<${LoadErr} retry=${reload} />`}</div>`;
  const list = d.notes.filter((n) => filter === 'Все' || n.tag === filter);
  return html`<div class="page">
    <${Top} title="Заметки" sub=${d.c.full_name} back=${'/client/' + id} />
    <p class="note-line soft"><${Icon} n="lock" s=${16} /> Видишь только ты, ученику заметки не показываются.</p>
    <section class="card"><h2>Новая заметка</h2>
      <${Chips} items=${TAGS} value=${tag} onChange=${setTag} wrap />
      <textarea class="textarea" rows="3" placeholder="Например: в жиме отрывает таз на последних повторах…" value=${text} onInput=${(e) => setText(e.target.value)}></textarea>
      <${Btn} icon="plus" onClick=${add}>Добавить<//>
    </section>
    <${Chips} items=${['Все', ...TAGS]} value=${filter} onChange=${setFilter} />
    ${!list.length && html`<${Empty}>Заметок пока нет</${Empty}>`}
    ${list.map((n) => html`<section class="card">
      <div class="row between"><span class="muted small">${ruDate(n.date, { day: 'numeric', month: 'long', year: 'numeric' })}</span>
        <span class="row gap"><span class=${'badge' + (n.tag === 'Проверить' ? ' red-bg' : '')}>${n.tag}</span>
        <button type="button" class="icon-btn small-btn" aria-label="Удалить заметку" onClick=${async () => { if (confirm('Удалить заметку?')) { await q(sb.from('notes').delete().eq('id', n.id)); reload(); } }}><${Icon} n="trash" s=${16} /></button></span></div>
      <p class="pre">${n.body}</p></section>`)}
  </div>`;
}

// ---------- Календарь ----------
const STATUS = { planned: ['Запланирована', ''], done: ['Проведена', 'green-bg'], cancelled: ['Отменена', 'red-bg'], missed: ['Пропущена', 'red-bg'], moved: ['Перенесена', ''] };
// Отмена теперь сгорает. Старые отмены (до обновления) не списывались — их узнаём по отсутствию отметки.
const CHARGE = 'cancel_charged';
const isCharged = (s) => s.status === 'done' || (s.status === 'cancelled' && (s.history || []).some((h) => h && h[CHARGE]));
async function setSessionsStatus(items, status) {
  for (const s of items) {
    const was = isCharged(s) ? 1 : 0, now = status === 'done' || status === 'cancelled' ? 1 : 0;
    let history = (s.history || []).filter((h) => !(h && h[CHARGE]));
    if (status === 'cancelled') history = [...history, { [CHARGE]: true, at: new Date().toISOString() }];
    await q(sb.from('sessions').update({ status, history }).eq('id', s.id));
    if (now !== was) {
      const c = await q(sb.from('clients').select('package_used').eq('id', s.client_id).single());
      await q(sb.from('clients').update({ package_used: Math.max(0, (c.package_used || 0) + now - was) }).eq('id', s.client_id));
    }
    s.status = status; s.history = history;
  }
}
const movesOf = (s) => (s.history || []).filter((h) => h && h.from);
const groupSessions = (list) => {
  const out = [];
  list.forEach((s) => {
    const pid = s.clients && s.clients.pair_id;
    const g = out.find((x) => x.at === s.starts_at && pid && x.pid === pid);
    if (g) g.items.push(s); else out.push({ at: s.starts_at, pid, items: [s] });
  });
  return out;
};
const groupStatus = (g) => (g.items.every((s) => s.status === 'cancelled') ? 'cancelled' : g.items.some((s) => s.status === 'missed') ? 'missed' : g.items.every((s) => s.status === 'done') ? 'done' : 'planned');
const names = (g) => [...new Set(g.items.map((x) => (x.clients && x.clients.full_name) || ''))].join(' + ');
// Дубли: у одного ученика больше одной тренировки в один день. Оставляем одну (проведённую/списанную — в первую очередь), лишние невыполненные удаляем.
const dupsOf = (list) => {
  const by = {};
  list.forEach((s) => { const k = s.client_id + '|' + iso(new Date(s.starts_at)); (by[k] = by[k] || []).push(s); });
  const ids = [];
  Object.values(by).forEach((g) => {
    if (g.length < 2) return;
    const keep = g.find(isCharged) || g.find((x) => x.original_at) || g[0];
    g.forEach((x) => { if (x !== keep && !isCharged(x)) ids.push(x.id); });
  });
  return ids;
};
function TCalendar() {
  const today = todayISO();
  const [month, setMonth] = useState(today.slice(0, 8) + '01');
  const [sel, setSel] = useState(today);
  const first = new Date(month + 'T00:00:00');
  const gridStart = addDays(month, -wdIdx(first));
  const gridEnd = addDays(gridStart, 42);
  const [d, loading, reload] = useLoad(async () => ({
    ses: (await q(sb.from('sessions').select('*, clients(full_name, pair_id, archived)').gte('starts_at', new Date(gridStart + 'T00:00:00').toISOString()).lt('starts_at', new Date(gridEnd + 'T00:00:00').toISOString()).order('starts_at'))).filter((x) => x.clients && !x.clients.archived),
    away: (await q(sb.from('sessions').select('*, clients(full_name, pair_id, archived)').gte('original_at', new Date(gridStart + 'T00:00:00').toISOString()).lt('original_at', new Date(gridEnd + 'T00:00:00').toISOString()))).filter((x) => x.clients && !x.clients.archived && iso(new Date(x.original_at)) !== iso(new Date(x.starts_at))),
    clients: await q(sb.from('clients').select('*').eq('archived', false).order('full_name')),
  }), [month]);
  const [who, setWho] = useState('');
  const [move, setMove] = useState(null);
  const [busy, setBusy] = useState(false);
  const fill = async () => {
    setBusy(true);
    try {
      const now = new Date(), start = todayISO(), end = addDays(start, 400);
      const existing = await q(sb.from('sessions').select('id,client_id,starts_at,original_at,status').gte('starts_at', new Date(start + 'T00:00:00').toISOString()).lt('starts_at', new Date(end + 'T00:00:00').toISOString()));
      const has = new Set(existing.map((x) => x.client_id + '|' + iso(new Date(x.original_at || x.starts_at))));
      const planned = {};
      existing.filter((x) => x.status === 'planned' && new Date(x.starts_at) >= now).forEach((x) => { (planned[x.client_id] = planned[x.client_id] || []).push(x); });
      const rows = [], surplus = [], noPack = [];
      d.clients.filter((c) => c.active && hasSchedule(c) && (!who || c.id === who)).forEach((c) => {
        const pl = planned[c.id] || [];
        const hasPack = (c.package_total || 0) > 0;
        let need = hasPack ? left(c) - pl.length : Infinity;
        if (hasPack && left(c) === 0) noPack.push(c.full_name);
        if (hasPack && need < 0) pl.slice().sort((x, y) => y.starts_at.localeCompare(x.starts_at)).slice(0, -need).forEach((x) => surplus.push({ id: x.id, name: c.full_name }));
        for (let i = 0; i < (hasPack ? 400 : 28) && need > 0; i++) {
          const day = addDays(start, i), wd = wdIdx(new Date(day + 'T00:00:00'));
          if (!c.weekdays.includes(wd)) continue;
          const dt = sessionDate(day, timeFor(c, wd));
          if (dt < now) continue;
          if (has.has(c.id + '|' + day)) continue;
          rows.push({ client_id: c.id, starts_at: dt.toISOString() }); need--;
        }
      });
      if (rows.length) await q(sb.from('sessions').insert(rows));
      let removed = 0;
      if (surplus.length) {
        const cnt = {}; surplus.forEach((x) => { cnt[x.name] = (cnt[x.name] || 0) + 1; });
        const txt = Object.entries(cnt).map(([n, k]) => n + ': ' + k).join(', ');
        if (confirm('В календаре больше тренировок, чем осталось в пакете (' + txt + '). Убрать лишние с конца?')) {
          await q(sb.from('sessions').delete().in('id', surplus.map((x) => x.id))); removed = surplus.length;
        }
      }
      const parts = [];
      if (rows.length) parts.push('Добавлено тренировок: ' + rows.length);
      if (removed) parts.push('Убрано лишних: ' + removed);
      if (!parts.length) parts.push(noPack.length ? 'Пакет закончился: ' + noPack.join(', ') : 'Всё уже заполнено по пакету');
      toast(parts.join('. ')); reload();
    } finally { setBusy(false); }
  };
  const setStatus = async (g, status) => {
    if (status === 'cancelled' && !confirm('Отменить тренировку — ' + names(g) + '? Она сгорит: минус 1 из пакета.')) return;
    await setSessionsStatus(g.items, status); reload();
  };
  if (!d) return html`<div class="page"><${Top} title="Календарь" />${loading ? html`<${Loading} />` : html`<${LoadErr} retry=${reload} />`}</div>`;
  const mine = (s) => !who || s.client_id === who;
  // по дням; пары в одно время — одной строкой; перенесённые — «тенью» на старом месте
  const byDay = {};
  const put = (k, g) => { (byDay[k] = byDay[k] || []).push(g); };
  const days = {};
  d.ses.filter(mine).forEach((s) => { const k = iso(new Date(s.starts_at)); (days[k] = days[k] || []).push(s); });
  Object.entries(days).forEach(([k, l]) => groupSessions(l).forEach((g) => put(k, g)));
  const awayDays = {};
  d.away.filter(mine).forEach((s) => { const k = iso(new Date(s.original_at)); (awayDays[k] = awayDays[k] || []).push(s); });
  Object.entries(awayDays).forEach(([k, l]) => groupSessions(l).forEach((g) => put(k, { ...g, ghost: true, from: g.items[0].original_at })));
  Object.values(byDay).forEach((l) => l.sort((a, b) => String(a.ghost ? a.from : a.at).localeCompare(String(b.ghost ? b.from : b.at))));
  const firstName = (s) => ((s.clients && s.clients.full_name) || '').split(' ')[0];
  const evStatus = (g) => (g.ghost ? 'moved' : groupStatus(g));
  const cells = [];
  for (let i = 0; i < 42; i++) cells.push(addDays(gridStart, i));
  const selGroups = byDay[sel] || [];
  const dupIds = dupsOf(d.ses);
  const removeDups = async () => {
    if (!confirm('Убрать лишние тренировки (' + dupIds.length + ')? На каждый день у ученика останется одна. Проведённые и списанные не трогаю.')) return;
    await q(sb.from('sessions').delete().in('id', dupIds));
    toast('Убрано дублей: ' + dupIds.length); reload();
  };
  const shiftMonth = (n) => { const m = new Date(first); m.setMonth(m.getMonth() + n); const mi = iso(m).slice(0, 8) + '01'; setMonth(mi); };
  return html`<div class="page">
    <${Top} title="Календарь" right=${html`<button type="button" class="btn ghost" onClick=${() => { setMonth(today.slice(0, 8) + '01'); setSel(today); }}>Сегодня</button>`} />
    <div class="row between">
      <button type="button" class="icon-btn" aria-label="Предыдущий месяц" onClick=${() => shiftMonth(-1)}><${Icon} n="back" /></button>
      <h2 class="cal-title">${first.toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' })}</h2>
      <button type="button" class="icon-btn" aria-label="Следующий месяц" onClick=${() => shiftMonth(1)}><${Icon} n="next" /></button>
    </div>
    ${dupIds.length > 0 && html`<div class="dup-banner"><span>Есть дубли: ${dupIds.length} (у ученика две тренировки в один день)</span><button type="button" class="chip on" onClick=${removeDups}>Убрать дубли</button></div>`}
    <div class="cal">
      ${WD.map((w) => html`<div class="cal-wd">${w}</div>`)}
      ${cells.map((day) => {
        const gs = byDay[day] || [], out = day.slice(0, 7) !== month.slice(0, 7);
        return html`<button type="button" class=${'cal-cell' + (out ? ' out' : '') + (day === sel ? ' sel' : '')} onClick=${() => setSel(day)} aria-label=${ruDate(day, { day: 'numeric', month: 'long' }) + ', тренировок: ' + gs.length}>
          <span class=${'cal-num' + (day === today ? ' today' : '')}>${new Date(day + 'T00:00:00').getDate()}</span>
          ${gs.slice(0, 4).map((g) => html`<span class=${'ev ' + evStatus(g)}><b class="ev-time">${ruTime(g.ghost ? g.from : g.at)}</b> ${g.ghost ? '↻ ' : ''}${g.items.map(firstName).join('+')}</span>`)}
          ${gs.length > 4 && html`<span class="ev more">ещё ${gs.length - 4}</span>`}
        </button>`;
      })}
    </div>
    <div class="row wrap gap small muted">
      <span><i class="dot planned"></i>запланирована</span><span><i class="dot done"></i>проведена — сгорает</span><span><i class="dot moved"></i>перенесена — не сгорает</span><span><i class="dot cancelled"></i>отменена — сгорает</span>
    </div>
    <section class="card">
      <h2>${ruDate(sel, { weekday: 'long', day: 'numeric', month: 'long' })}${sel === today ? ' · сегодня' : ''}</h2>
      ${!selGroups.length && html`<${Empty}>Тренировок нет</${Empty}>`}
      ${selGroups.map((g) => {
        if (g.ghost) return html`<div class="session is-moved"><div class="row gap"><b class="time">${ruTime(g.from)}</b><div class="grow"><b>${names(g)}</b>
          <div class="muted small">перенесена на ${ruDate(g.at, { weekday: 'short', day: 'numeric', month: 'short' })}, ${ruTime(g.at)}</div></div><span class="badge">Перенесена</span></div></div>`;
        const st = groupStatus(g), s0 = g.items[0];
        return html`<div class=${'session' + (st === 'cancelled' ? ' is-cancelled' : '')}>
        <div class="row gap"><b class="time">${ruTime(g.at)}</b><div class="grow"><b class="who">${names(g)}</b>
          ${s0.original_at && html`<div class="muted small">перенесена с ${ruDate(s0.original_at, { day: 'numeric', month: 'short' })}, ${ruTime(s0.original_at)}</div>`}</div>
          <span class=${'badge ' + STATUS[st][1]}>${STATUS[st][0]}</span></div>
        <div class="chips wrap">
          ${st === 'planned' && html`<a class="chip on" href=${'#/train/' + s0.id}>▶ Начать</a>`}
          ${['done', 'cancelled', 'planned'].filter((x) => x !== st).map((x) => html`<button type="button" class="chip" onClick=${() => setStatus(g, x)}>${x === 'planned' ? 'Вернуть в план' : STATUS[x][0]}</button>`)}
          ${st !== 'done' && html`<button type="button" class="chip" onClick=${() => setMove(g.items)}>Перенести</button>`}
        </div></div>`;
      })}
    </section>
    <div class="row wrap gap">
      <select class="select grow-select" value=${who} onChange=${(e) => setWho(e.target.value)} aria-label="Ученик"><option value="">Все ученики</option>${d.clients.map((c) => html`<option value=${c.id}>${c.full_name}</option>`)}</select>
      <${Btn} icon="plus" disabled=${busy} onClick=${fill}>${busy ? 'Заполняю…' : 'Заполнить по пакету'}<//>
    </div>
    <p class="muted small">«Заполнить» ставит ровно столько тренировок, сколько осталось в пакете, по дням и времени из анкеты ученика. Уже созданные и перенесённые не дублируются. Если ученик не выбран, заполняются все.</p>
    ${move && html`<${MoveSheet} items=${move} onClose=${() => setMove(null)} onSaved=${() => { setMove(null); reload(); }} />`}
  </div>`;
}
function MoveSheet({ items, onClose, onSaved }) {
  const s = items[0];
  const cur = new Date(s.starts_at), curDay = iso(cur), today = todayISO();
  const [date, setDate] = useState(null);
  const [time, setTime] = useState(ruTime(s.starts_at));
  const [busy, setBusy] = useState(false);
  const [month, setMonth] = useState(curDay.slice(0, 8) + '01');
  const cids = items.map((x) => x.client_id), mine = new Set(items.map((x) => x.id));
  const [info] = useLoad(async () => ({
    ses: await q(sb.from('sessions').select('id,client_id,starts_at,status').in('client_id', cids).gte('starts_at', new Date(addDays(today, -60) + 'T00:00:00').toISOString())),
    cls: await q(sb.from('clients').select('*').in('id', cids)),
  }), []);
  const others = info ? info.ses.filter((x) => !mine.has(x.id) && (x.status === 'planned' || x.status === 'done')) : [];
  const busyDays = new Set(others.map((x) => iso(new Date(x.starts_at))));
  const c0 = info && info.cls[0];
  const usual = new Set((c0 && c0.weekdays) || []);
  const lastDay = others.length ? others.map((x) => iso(new Date(x.starts_at))).sort().at(-1) : null;
  const timeOn = (day) => (c0 && timeFor(c0, wdIdx(new Date(day + 'T00:00:00')))) || time;
  const nextFree = () => {
    if (!c0 || !usual.size) return null;
    const from = curDay >= today ? addDays(curDay, 1) : today;
    for (let i = 0; i < 400; i++) { const day = addDays(from, i); if (usual.has(wdIdx(new Date(day + 'T00:00:00'))) && !busyDays.has(day)) return day; }
    return null;
  };
  const sug = info ? nextFree() : null;
  const choose = (day) => { setDate(day); setTime(day === curDay ? ruTime(s.starts_at) : timeOn(day)); };
  const sameDayOthers = date ? others.filter((x) => iso(new Date(x.starts_at)) === date) : [];
  const unchanged = date && time && sessionDate(date, time).getTime() === cur.getTime();
  const first = new Date(month + 'T00:00:00'), gridStart = addDays(month, -wdIdx(first));
  const cells = []; for (let i = 0; i < 42; i++) cells.push(addDays(gridStart, i));
  const shiftMonth = (n) => { const m = new Date(first); m.setMonth(m.getMonth() + n); setMonth(iso(m).slice(0, 8) + '01'); };
  const save = async () => {
    if (!date) return;
    const nd = sessionDate(date, time);
    setBusy(true);
    try {
      for (const x of items) {
        if (isCharged(x)) await setSessionsStatus([x], 'planned');
        await q(sb.from('sessions').update({ starts_at: nd.toISOString(), original_at: x.original_at || x.starts_at, status: 'planned', history: [...(x.history || []), { from: x.starts_at, to: nd.toISOString(), at: new Date().toISOString() }] }).eq('id', x.id));
      }
      toast('Перенесено на ' + ruDate(nd, { day: 'numeric', month: 'short' }) + ', ' + ruTime(nd)); onSaved();
    } catch (e) { toast('Не получилось: ' + (e.message || e), true); setBusy(false); }
  };
  const mv = movesOf(s);
  return html`<${Sheet} title="Перенести тренировку" sub=${items.map((x) => x.clients && x.clients.full_name).join(' + ')} onClose=${onClose}>
    <p class="muted">Сейчас: ${ruDate(s.starts_at, { weekday: 'short', day: 'numeric', month: 'long' })}, ${ruTime(s.starts_at)}</p>
    ${info && info.cls.map((c) => html`<p class="muted small">${c.full_name}: проведено ${c.package_used || 0} из ${c.package_total || 0}, осталось ${left(c)}${c.weekdays && c.weekdays.length ? ' · обычно ' + schedText(c) : ''}</p>`)}
    ${lastDay && html`<p class="muted small">Последняя запланированная тренировка: ${ruDate(lastDay, { weekday: 'short', day: 'numeric', month: 'long' })}</p>`}
    ${sug && html`<${Btn} full onClick=${() => { choose(sug); setMonth(sug.slice(0, 8) + '01'); }}>На ближайшее свободное окно: ${ruDate(sug, { weekday: 'short', day: 'numeric', month: 'short' })}<//>`}
    <div class="row between">
      <button type="button" class="icon-btn" aria-label="Предыдущий месяц" onClick=${() => shiftMonth(-1)}><${Icon} n="back" /></button>
      <b class="cal-title">${first.toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' })}</b>
      <button type="button" class="icon-btn" aria-label="Следующий месяц" onClick=${() => shiftMonth(1)}><${Icon} n="next" /></button>
    </div>
    <div class="mv-grid">
      ${WD.map((w) => html`<div class="mv-wd">${w}</div>`)}
      ${cells.map((day) => {
        const out = day.slice(0, 7) !== month.slice(0, 7), isBusy = busyDays.has(day), isCur = day === curDay, past = day < today;
        const ok = info && !past;
        const cls = 'mv-day' + (out ? ' out' : '') + (isBusy ? ' has' : '') + (isCur ? ' cur' : '') + (day === date ? ' pick' : '') + (day === lastDay ? ' last' : '');
        return html`<button type="button" class=${cls} disabled=${!ok} aria-label=${new Date(day + 'T00:00:00').getDate() + (isBusy ? ': есть тренировка' : isCur ? ': текущая' : '')} onClick=${() => choose(day)}>
          ${new Date(day + 'T00:00:00').getDate()}${ok && !isBusy && !isCur && usual.has(wdIdx(new Date(day + 'T00:00:00'))) && html`<i class="mv-dot">•</i>`}</button>`;
      })}
    </div>
    <div class="row wrap gap small muted"><span><i class="mv-key has"></i>есть тренировка</span><span><i class="mv-key cur"></i>переносимая</span><span><i class="mv-key last"></i>последняя запланированная</span><span class="red">• обычный день ученика</span></div>
    <div class="grid2"><${Field} label="Дата" value=${date ? ruDate(date, { weekday: 'short', day: 'numeric', month: 'long' }) : 'выберите в календаре'} onInput=${() => {}} readonly /><${Field} label="Время" type="time" value=${time} onInput=${setTime} /></div>
    ${sameDayOthers.length > 0 && html`<div class="mv-warn">В этот день уже есть тренировка в ${sameDayOthers.map((x) => ruTime(x.starts_at)).join(', ')}. Если так и нужно — выберите время и переносите.</div>`}
    ${date === curDay && html`<p class="muted small">Тот же день — можно просто поменять время.</p>`}
    <p class="muted small">Перенос не сгорает — пакет не меняется.${items.length > 1 ? ' Переносится вся пара.' : ''} Выбрать можно любой день, в том числе с тренировкой и тот же. На старом месте в календаре останется отметка «перенесена».</p>
    ${mv.length > 0 && html`<div class="muted small">История переносов: ${mv.map((h) => ruDate(h.from, { day: 'numeric', month: 'short' }) + ' → ' + ruDate(h.to, { day: 'numeric', month: 'short' })).join(', ')}</div>`}
    <${Btn} icon="cal" full disabled=${busy || !date || unchanged} onClick=${save}>${busy ? 'Переношу…' : !date ? 'Выберите дату' : unchanged ? 'Измените дату или время' : date === curDay ? 'Поменять время на ' + time : 'Перенести на ' + ruDate(date, { day: 'numeric', month: 'short' }) + ', ' + time}<//>
  <//>`;
}

// ---------- Моё расписание ----------
function TSchedule() {
  const [d, loading, reload] = useLoad(async () => ({ hours: await loadHours(), clients: await q(sb.from('clients').select('id,full_name,weekdays,time,day_times,pair_id').eq('archived', false)) }), []);
  const [edit, setEdit] = useState(false);
  if (loading || !d) return html`<div class="page"><${Top} title="Моё расписание" back="/" /><${Loading} /></div>`;
  const H = d.hours;
  const allTimes = [...new Set([...WD.flatMap((_, i) => slotsFor(H.days[i], H.slot)), ...d.clients.flatMap((c) => (c.weekdays || []).map((wd) => timeFor(c, wd))).filter(Boolean)])].sort();
  const who = (di, t) => d.clients.filter((c) => (c.weekdays || []).includes(di) && timeFor(c, di) === t);
  let free = 0;
  const cells = allTimes.map((t) => WD.map((_, di) => {
    const works = slotsFor(H.days[di], H.slot).includes(t), cs = who(di, t);
    if (works && !cs.length) free++;
    return { works, cs };
  }));
  return html`<div class="page">
    <${Top} title="Моё расписание" sub=${'Слоты по ' + H.slot + ' мин · обед не занимается'} back="/" />
    <div class="grid2"><${Stat} label="Свободных окошек в неделю" value=${free} /><${Stat} label="Учеников с расписанием" value=${d.clients.filter(hasSchedule).length} /></div>
    <div class="tbl-wrap"><table class="sched">
      <thead><tr><th></th>${WD.map((w, i) => html`<th>${w}${H.days[i] && H.days[i].on && H.days[i].lunch && H.days[i].lunch[0] ? html`<div class="tiny muted">обед ${H.days[i].lunch[0]}–${H.days[i].lunch[1]}</div>` : ''}</th>`)}</tr></thead>
      <tbody>${allTimes.map((t, ti) => html`<tr><th class="muted">${t}</th>${cells[ti].map((cell, di) => html`<td>
        ${cell.cs.length ? html`<a class="slot busy" href=${cell.cs.length > 1 && cell.cs[0].pair_id ? '#/pair/' + cell.cs[0].pair_id : '#/client/' + cell.cs[0].id} title=${cell.cs.map((c) => c.full_name).join(' + ')}>${cell.cs.map((c) => initials(c.full_name)).join('+')}</a>`
          : !cell.works ? html`<span class="slot off"></span>`
          : html`<a class="slot free" href="#/client/new" title=${'Свободно: ' + WD[di] + ' ' + t}>+</a>`}</td>`)}</tr>`)}</tbody>
    </table></div>
    <div class="row wrap gap small muted"><span><span class="slot free mini-slot">+</span> свободно (нажми — новый ученик)</span><span><span class="slot busy mini-slot">АБ</span> занято</span><span><span class="slot off mini-slot"></span> не работаю</span></div>
    <${Btn} kind="ghost" icon="clock" onClick=${() => setEdit(true)}>Изменить рабочее время и обед<//>
    ${edit && html`<${HoursSheet} hours=${H} onClose=${() => setEdit(false)} onSaved=${() => { setEdit(false); reload(); }} />`}
  </div>`;
}
function HoursSheet({ hours, onClose, onSaved }) {
  const [h, setH] = useState(() => { const c = JSON.parse(JSON.stringify(hours)); for (let i = 0; i < 7; i++) c.days[i] = c.days[i] || { on: false, start: '09:00', end: '18:00', lunch: ['', ''] }; return c; });
  const setDay = (i, k, v) => { const c = JSON.parse(JSON.stringify(h)); if (k === 'ls') c.days[i].lunch[0] = v; else if (k === 'le') c.days[i].lunch[1] = v; else c.days[i][k] = v; setH(c); };
  const save = async () => { await q(sb.from('settings').upsert({ key: 'work_hours', value: h })); toast('Сохранено'); onSaved(); };
  return html`<${Sheet} title="Рабочее время" onClose=${onClose}>
    <span class="muted small b">Длина тренировки</span>
    <${Chips} items=${[[60, '60 мин'], [90, '90 мин'], [120, '120 мин']]} value=${h.slot} onChange=${(v) => setH({ ...h, slot: v })} />
    ${WD.map((w, i) => html`<div class="day-hours">
      <label class="check"><input type="checkbox" checked=${h.days[i].on} onChange=${(e) => setDay(i, 'on', e.target.checked)} /> <b>${w}</b></label>
      ${h.days[i].on && html`<div class="grid4">
        <${Field} label="Начало" type="time" value=${h.days[i].start} onInput=${(v) => setDay(i, 'start', v)} />
        <${Field} label="Конец" type="time" value=${h.days[i].end} onInput=${(v) => setDay(i, 'end', v)} />
        <${Field} label="Обед с" type="time" value=${h.days[i].lunch[0]} onInput=${(v) => setDay(i, 'ls', v)} />
        <${Field} label="Обед до" type="time" value=${h.days[i].lunch[1]} onInput=${(v) => setDay(i, 'le', v)} />
      </div>
      <div class="muted tiny">Слоты: ${slotsFor(h.days[i], h.slot).join(', ') || 'нет'}</div>`}
    </div>`)}
    <${Btn} icon="check" full onClick=${save}>Сохранить<//>
  <//>`;
}

// ---------- Шаблоны ----------
function TTemplates() {
  const [list, loading, reload] = useLoad(() => q(sb.from('templates').select('id,title,days_per_week,data').order('title')), []);
  const create = async () => {
    const title = prompt('Название шаблона', 'Full Body');
    if (!title) return;
    const n = parseInt(prompt('Сколько дней в неделю? (1–5)', '3')) || 3;
    const t = await q(sb.from('templates').insert({ title, days_per_week: n, data: normalizeProgram({ days: [] }, n) }).select().single());
    go('/template/' + t.id);
  };
  return html`<div class="page">
    <${Top} title="Программы" right=${html`<button type="button" class="icon-btn red-bg" aria-label="Новый шаблон" onClick=${create}><${Icon} n="plus" /></button>`} />
    <${Chips} items=${[['t', 'Шаблоны'], ['l', 'База упражнений']]} value="t" onChange=${(v) => v === 'l' && go('/library')} />
    ${loading && !list ? html`<${Loading} />` : html`<section class="card">
      ${!(list || []).length && html`<${Empty}>Шаблонов пока нет. Создай новый или сохрани программу ученика как шаблон.</${Empty}>`}
      ${(list || []).map((t) => html`<div class="list-row">
        <a class="grow link" href=${'#/template/' + t.id}><b>${t.title}</b><div class="muted small">${t.days_per_week} дн. · ${t.data.days.map((d) => d.rows.length).reduce((a, b) => a + b, 0)} упражнений</div></a>
        <button type="button" class="icon-btn" aria-label="Удалить шаблон" onClick=${async () => { if (confirm('Удалить шаблон «' + t.title + '»?')) { await q(sb.from('templates').delete().eq('id', t.id)); reload(); } }}><${Icon} n="trash" s=${18} /></button>
      </div>`)}
    </section>`}
    <p class="muted small">Шаблон назначается в анкете нового ученика. Ученику копируются упражнения, дальше его программа меняется отдельно.</p>
    <${Btn} icon="plus" full onClick=${create}>Новый шаблон<//>
  </div>`;
}
function TTemplate({ id }) {
  const [t, loading] = useLoad(() => q(sb.from('templates').select('*').eq('id', id).single()), [id]);
  const [val, setVal] = useState(null);
  const [title, setTitle] = useState('');
  useEffect(() => { if (t) { setVal(normalizeProgram(t.data, t.days_per_week)); setTitle(t.title); } }, [t]);
  const [save, state] = useAutosave((patch) => q(sb.from('templates').update(patch).eq('id', id)));
  if (loading || !val) return html`<div class="page"><${Top} title="Шаблон" back="/templates" /><${Loading} /></div>`;
  return html`<div class="page">
    <${Top} title="Шаблон" sub=${state} back="/templates" />
    <${Field} label="Название шаблона" value=${title} onInput=${(v) => { setTitle(v); save({ title: v, data: val }); }} />
    <${ProgramEditor} value=${val} showSummary=${false} onChange=${(v) => { setVal(v); save({ title, data: v, days_per_week: v.days.length }); }} />
  </div>`;
}

// ---------- База упражнений ----------
function TLibrary() {
  const [list, loading] = useLoad(() => loadExercises(true), []);
  const [items, setItems] = useState(null);
  useEffect(() => { if (list) setItems(list); }, [list]);
  const [grp, setGrp] = useState('Все');
  const [s, setS] = useState('');
  const [add, setAdd] = useState(false);
  if (loading && !items) return html`<div class="page"><${Top} title="База упражнений" back="/templates" /><${Loading} /></div>`;
  const shown = (items || []).filter((e) => (grp === 'Все' || e.grp === grp) && (!s || e.name.toLowerCase().includes(s.toLowerCase())));
  const secs = [];
  shown.forEach((e) => { const k = e.grp + (e.sub ? ' · ' + e.sub : ''); let sec = secs.find((x) => x.k === k); if (!sec) secs.push(sec = { k, items: [] }); sec.items.push(e); });
  const del = async (e) => { if (!confirm('Удалить «' + e.name + '» из базы? В программах учеников оно останется.')) return; await q(sb.from('exercises').delete().eq('id', e.id)); setItems(items.filter((x) => x.id !== e.id)); loadExercises(true); };
  return html`<div class="page">
    <${Top} title="База упражнений" sub=${(items || []).length + ' упражнений'} back="/templates" right=${html`<button type="button" class="icon-btn red-bg" aria-label="Добавить упражнение" onClick=${() => setAdd(true)}><${Icon} n="plus" /></button>`} />
    <label class="search"><${Icon} n="search" /><input placeholder="Найти упражнение" value=${s} onInput=${(e) => setS(e.target.value)} aria-label="Найти" /></label>
    <${Chips} items=${['Все', ...GROUPS]} value=${grp} onChange=${setGrp} />
    ${secs.map((sec) => html`<section class="card"><div class="row between"><h2>${sec.k}</h2><span class="muted small b">${sec.items.length}</span></div>
      ${sec.items.map((e) => html`<div class="list-row"><span class="grow">${e.name}</span><button type="button" class="icon-btn small-btn" aria-label="Удалить" onClick=${() => del(e)}><${Icon} n="trash" s=${16} /></button></div>`)}</section>`)}
    ${!secs.length && html`<${Empty}>Ничего не нашлось</${Empty}>`}
    ${add && html`<${AddExercise} onClose=${() => setAdd(false)} onSaved=${(e) => { setAdd(false); setItems([...(items || []), e]); loadExercises(true); }} />`}
  </div>`;
}
function AddExercise({ onClose, onSaved }) {
  const [grp, setGrp] = useState('Грудь');
  const [sub, setSub] = useState('');
  const [name, setName] = useState('');
  const save = async () => {
    if (!name.trim()) { toast('Напиши название', true); return; }
    const e = await q(sb.from('exercises').insert({ grp, sub: sub.trim(), name: name.trim() }).select().single());
    toast('Добавлено'); onSaved(e);
  };
  return html`<${Sheet} title="Новое упражнение" onClose=${onClose}>
    <${Chips} items=${GROUPS} value=${grp} onChange=${setGrp} wrap />
    <${Field} label="Подгруппа (необязательно)" value=${sub} onInput=${setSub} placeholder="Например: Средняя дельта" />
    <${Field} label="Название" value=${name} onInput=${setName} />
    <${Btn} icon="check" full onClick=${save}>Добавить<//>
  <//>`;
}

// ---------- Настройки ----------
function TSettings({ onLogout }) {
  const [busy, setBusy] = useState(false);
  const exportAll = async () => {
    setBusy(true);
    try {
      const tables = ['clients', 'programs', 'templates', 'exercises', 'measurements', 'daily_logs', 'notes', 'sessions', 'photos', 'materials', 'settings', 'payments'];
      const out = { exported_at: new Date().toISOString() };
      for (const t of tables) out[t] = await q(sb.from(t).select('*'));
      download('tvoy-drug-trener-backup-' + todayISO() + '.json', JSON.stringify(out, null, 1));
      toast('Резервная копия скачана');
    } finally { setBusy(false); }
  };
  return html`<div class="page">
    <${Top} title="Настройки" back="/" />
    <${Income} />
    <section class="card"><h2>Рабочее время</h2><p class="muted small">Дни, часы, обед и длина тренировки.</p><${Btn} kind="ghost" icon="clock" href="#/schedule">Открыть моё расписание<//></section>
    <section class="card"><h2>Резервная копия</h2>
      <p class="muted small">Скачивает все данные (учеников, программы, замеры, дневники, заметки, расписание) одним файлом. Делай раз в неделю и храни, например, на Google Диске. Фото и PDF хранятся в Supabase отдельно.</p>
      <${Btn} icon="download" disabled=${busy} onClick=${exportAll}>${busy ? 'Собираю…' : 'Скачать резервную копию'}<//></section>
    <section class="card"><h2>Аккаунт</h2><${Btn} kind="ghost" icon="out" onClick=${onLogout}>Выйти<//></section>
  </div>`;
}

// ---------- Мой раздел (тренер как ученик, отдельно от списка) ----------
function TMe() {
  const [me, loading, reload] = useLoad(async () => (await q(sb.from('clients').select('*').eq('is_self', true).limit(1)))[0] || null, []);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (me) go('/client/' + me.id); }, [me]);
  const create = async () => {
    setBusy(true);
    try {
      const c = await q(sb.from('clients').insert({ full_name: 'Антон', is_self: true, days_per_week: 3, weekdays: [], package_total: 0, norm: { kcal: 2400, p: 150, f: 75, c: 270 } }).select().single());
      await q(sb.from('programs').insert({ client_id: c.id, data: normalizeProgram({ days: [] }, 3) }));
      go('/client/' + c.id);
    } finally { setBusy(false); }
  };
  if (loading || me) return html`<div class="page"><${Top} title="Мой раздел" back="/" /><${Loading} /></div>`;
  return html`<div class="page">
    <${Top} title="Мой раздел" back="/" />
    <section class="card"><h2>Твоя программа и прогресс</h2>
      <p class="muted">Здесь будет твоя программа по дням, замеры, InBody, фото и питание — как у учеников, но отдельно от них: в списке учеников и в счётчиках тебя не будет.</p>
      <${Btn} icon="plus" disabled=${busy} onClick=${create}>${busy ? 'Создаю…' : 'Создать мой раздел'}<//>
    </section>
  </div>`;
}

// ---------- Тренировка сейчас ----------
const pickDay = (c, s, n) => {
  const wd = wdIdx(new Date(s.original_at || s.starts_at));
  const ws = (c.weekdays || []).slice().sort((x, y) => x - y);
  const i = ws.indexOf(wd);
  return n ? Math.max(0, i) % n : 0;
};
const pickCol = (day, label) => {
  const i = day.dates.indexOf(label);
  if (i >= 0) return i;
  let last = -1;
  const len = Math.max(day.dates.length, ...Object.values(day.hist).map((h) => (h || []).length));
  for (let ci = 0; ci < len; ci++) if (day.dates[ci] || Object.values(day.hist).some((h) => h && h[ci])) last = ci;
  return last + 1;
};
const prevOf = (day, name, col) => {
  const h = day.hist[name] || [];
  for (let ci = Math.min(col, h.length) - 1; ci >= 0; ci--) if (h[ci] && !isPlanLabel(day.dates[ci])) return { v: h[ci], date: day.dates[ci] || '' };
  return null;
};
const deltaOf = (prev, cur) => {
  const a = parseSet(prev), b = parseSet(cur);
  if (!a || !b) return null;
  const dw = b.w - a.w, dr = sum(b.reps) - sum(a.reps);
  if (dw > 0) return '+' + num(dw) + ' кг';
  if (dw === 0 && dr > 0) return '+' + dr + ' повт.';
  return null;
};

// Добавляет в день столбец с сегодняшней датой (только в памяти, пока не начнёшь писать)
const withCol = (data, di, label) => {
  const day = data.days[di];
  if (!day || day.dates.includes(label)) return data;
  const c = JSON.parse(JSON.stringify(data)), d = c.days[di];
  const fp = d.dates.findIndex(isPlanLabel);
  if (fp >= 0 && fp <= pickCol(d, label)) {
    const empty = (j) => !d.dates[j] && !Object.values(d.hist).some((h) => h && h[j]);
    let j = fp - 1;
    while (j >= 0 && empty(j)) j--;
    if (j + 1 < fp) { d.dates[j + 1] = label; return c; }
    d.dates.splice(fp, 0, label);
    Object.values(d.hist).forEach((h) => { if (h && h.length > fp) h.splice(fp, 0, ''); });
    return c;
  }
  const col = pickCol(d, label);
  while (d.dates.length <= col) d.dates.push('');
  d.dates[col] = label;
  return c;
};

// День для «Моей тренировки»: сегодняшний, если уже начат, иначе тот, что делал давнее всего
function myDayIndex(data, label) {
  let best = 0, bestKey = Infinity;
  for (let i = 0; i < data.days.length; i++) {
    const d = data.days[i];
    if (d.dates.includes(label) && d.rows.some((r) => r.name && (d.hist[r.name] || [])[d.dates.indexOf(label)])) return i;
    let k = -1;
    d.dates.forEach((dt, ci) => { if (!isPlanLabel(dt) && d.rows.some((r) => r.name && (d.hist[r.name] || [])[ci])) k = Math.max(k, colKey(dt) ?? ci); });
    if (k < bestKey) { bestKey = k; best = i; }
  }
  return best;
}

function TTrain({ sid, self }) {
  const [d, loading] = useLoad(async () => {
    if (self) {
      const c = (await q(sb.from('clients').select('*').eq('is_self', true).limit(1)))[0];
      if (!c) return [];
      const p = await q(sb.from('programs').select('*').eq('client_id', c.id).maybeSingle());
      return [{ s: { id: null, starts_at: new Date().toISOString(), status: 'planned', history: [] }, c, data: normalizeProgram(p && p.data, c.days_per_week), self: true }];
    }
    const s = await q(sb.from('sessions').select('*, clients(*)').eq('id', sid).single());
    let ses = [s];
    const pid = s.clients && s.clients.pair_id;
    if (pid) ses = (await q(sb.from('sessions').select('*, clients(*)').eq('starts_at', s.starts_at))).filter((x) => x.clients && x.clients.pair_id === pid);
    ses.sort((x, y) => String(x.clients.created_at || '').localeCompare(String(y.clients.created_at || '')) || x.clients.full_name.localeCompare(y.clients.full_name));
    const ps = await q(sb.from('programs').select('*').in('client_id', ses.map((x) => x.client_id)));
    return ses.map((x) => ({ s: x, c: x.clients, data: normalizeProgram((ps.find((p) => p.client_id === x.client_id) || {}).data, x.clients.days_per_week) }));
  }, [sid, self]);
  const [st, setSt] = useState(null); // { [cid]: { data, di } }
  const [notesFor, setNotesFor] = useState(null);
  const [who, setWho] = useState(0);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [move, setMove] = useState(false);
  const dirty = useRef({});
  const timers = useRef({});
  const label = d && d.length ? dayLabel(iso(new Date(d[0].s.starts_at))) : '';
  useEffect(() => {
    if (!d) return;
    const o = {};
    d.forEach((x) => { const di = x.self ? myDayIndex(x.data, label) : pickDay(x.c, x.s, x.data.days.length); o[x.c.id] = { data: withCol(x.data, di, label), di }; });
    setSt(o);
  }, [d]);
  useEffect(() => () => Object.values(timers.current).forEach(clearTimeout), []);
  const saveProg = (cid, data) => q(sb.from('programs').upsert({ client_id: cid, data, updated_at: new Date().toISOString() }));
  if (d && !d.length) return html`<div class="page"><${Top} title="Моя тренировка" back="/" /><${Empty}>Сначала открой «Мой раздел» на главной — он создастся, и там можно вписать свою программу.</${Empty}></div>`;
  if (loading || !d || !st) return html`<div class="page"><${Top} title="Тренировка" back="/" /><${Loading} /></div>`;
  const isSelf = !!d[0].self;
  const allDone = d.every((x) => x.s.status === 'done');
  const cancelled = d.every((x) => x.s.status === 'cancelled');

  const edit = (cid, data) => {
    setSt((o) => ({ ...o, [cid]: { ...o[cid], data } }));
    dirty.current[cid] = data;
    clearTimeout(timers.current[cid]);
    timers.current[cid] = setTimeout(() => saveProg(cid, data).catch(() => toast('Не сохранилось — проверь интернет', true)), 800);
  };
  const pickDayFor = (cid, i) => setSt((o) => ({ ...o, [cid]: { data: withCol(o[cid].data, i, label), di: i } }));
  const flush = async () => {
    Object.values(timers.current).forEach(clearTimeout);
    for (const [cid, data] of Object.entries(dirty.current)) await saveProg(cid, data);
  };

  const finish = async () => {
    setBusy(true);
    try {
      await flush();
      if (!isSelf) await setSessionsStatus(d.map((x) => x.s).filter((s) => s.status !== 'done'), 'done');
      const out = [];
      for (const x of d) {
        const c = await q(sb.from('clients').select('package_used,package_total').eq('id', x.c.id).single());
        const { data, di } = st[x.c.id];
        const day = data.days[di], col = day ? day.dates.indexOf(label) : -1;
        const ups = [], rows = day ? day.rows.filter((r) => r.name) : [];
        let filled = 0;
        if (col >= 0) rows.forEach((r) => {
          const cur = (day.hist[r.name] || [])[col];
          if (!cur) return;
          filled++;
          const p = prevOf(day, r.name, col), dl = p && deltaOf(p.v, cur);
          if (dl) ups.push([r.name, dl]);
        });
        out.push({ self: isSelf, c: x.c, left: Math.max(0, (c.package_total || 0) - (c.package_used || 0)), total: c.package_total || 0, ups, filled, rows: rows.length });
      }
      setResult(out); window.scrollTo(0, 0);
    } catch (e) { toast('Не получилось сохранить: ' + (e.message || e), true); }
    finally { setBusy(false); }
  };
  const cancel = async () => {
    if (!confirm('Отменить тренировку? Она сгорит: минус 1 из пакета' + (d.length > 1 ? ' у обоих' : '') + '.')) return;
    setBusy(true);
    try { await flush(); await setSessionsStatus(d.map((x) => x.s), 'cancelled'); toast('Тренировка отменена'); location.hash = '#/'; }
    finally { setBusy(false); }
  };

  if (result) return html`<div class="page">
    <${Top} title="Готово" sub=${result.map((r) => r.c.full_name).join(' + ') + ' · ' + label} />
    <div class="done-ic"><${Icon} n="check" s=${36} /></div>
    <h2 class="tc">${isSelf ? 'Тренировка записана' : 'Тренировка проведена'}</h2>
    <p class="muted tc small">${isSelf ? '' : 'Отмечено в календаре. '}Веса записаны в программу, в столбец «${label}».</p>
    <div class="grid-auto">${result.map((r) => html`<section class="card">
      <h2>${r.c.full_name}</h2>
      <div class="grid2">
        ${!r.self && html`<${Stat} label="Пакет" value=${r.total ? 'осталось ' + r.left : '—'} delta=${r.total ? 'из ' + r.total + ' тренировок' : ''} good=${r.left > 2} />`}
        <${Stat} label="Прирост сегодня" value=${r.ups.length + ' из ' + r.rows} delta="упражнений ↑" good />
      </div>
      ${r.total && r.left <= 2 ? html`<p class="note-line">Пора продлить пакет — осталось ${r.left}.</p>` : ''}
      ${r.ups.map(([n, dl]) => html`<div class="list-row"><span class="grow">${n}</span><b class="green">${dl}</b></div>`)}
      ${r.filled < r.rows && html`<p class="muted small">Не заполнено упражнений: ${r.rows - r.filled}.</p>`}
    </section>`)}</div>
    <${Btn} icon="home" full href="#/">На главную<//>
  </div>`;

  const cur = d[Math.min(who, d.length - 1)];
  return html`<div class="page">
    <${Top} title=${isSelf ? 'Моя тренировка' : d.map((x) => x.c.full_name).join(' + ')} sub=${ruDate(d[0].s.starts_at, { weekday: 'long', day: 'numeric', month: 'long' }) + (isSelf ? '' : ' · ' + ruTime(d[0].s.starts_at))} back="/" />
    ${!isSelf && html`<div class="row wrap gap">${d.map((x) => html`<button type="button" class="chip note-chip" onClick=${() => setNotesFor(x.c)}>📝 Заметки${d.length > 1 ? ' · ' + x.c.full_name.split(' ')[0] : ''}</button>`)}</div>`}
    ${allDone && html`<p class="note-line">Тренировка уже отмечена как проведённая. Можно поправить веса — пакет второй раз не спишется.</p>`}
    ${cancelled && html`<p class="note-line">Эта тренировка отменена. Вернуть её можно в календаре.</p>`}
    ${d.length > 1 && html`<${Chips} items=${d.map((x, i) => [i, x.c.full_name])} value=${who} onChange=${setWho} />`}
    ${d.map((x, i) => html`<div style=${i === Math.min(who, d.length - 1) ? '' : 'display:none'}>
      <${ProgramEditor} key=${x.c.id} value=${st[x.c.id].data} initialDay=${st[x.c.id].di} hlLabel=${label} scrollEnd client=${x.c}
        onDay=${(di) => pickDayFor(x.c.id, di)} onChange=${(v) => edit(x.c.id, v)} showSummary=${false} />
    </div>`)}
    <p class="muted small">Сегодняшний столбец — «${label}», подсвечен красным. Можно смотреть прошлые тренировки и вписать план на следующую. Всё сохраняется сразу.</p>
    ${!cancelled && html`<div class="train-bar">
      <${Btn} icon="check" full disabled=${busy} onClick=${finish}>${busy ? 'Сохраняю…' : allDone ? 'Сохранить' : 'Завершить тренировку'}<//>
      ${!allDone && !isSelf && html`<div class="grid2">
        <${Btn} kind="ghost" icon="cal" disabled=${busy} onClick=${async () => { await flush(); setMove(true); }}>Перенести<//>
        <${Btn} kind="ghost" icon="x" disabled=${busy} onClick=${cancel}>Отменить<//>
      </div>`}
    </div>`}
    ${notesFor && html`<${NotesSheet} c=${notesFor} onClose=${() => setNotesFor(null)} />`}
    ${move && html`<${MoveSheet} items=${d.map((x) => ({ ...x.s, clients: x.c }))} onClose=${() => setMove(false)} onSaved=${() => { setMove(false); location.hash = '#/'; }} />`}
  </div>`;
}

// ---------- Мои свободные окошки ----------
function TFree() {
  const [d, loading, reload] = useLoad(async () => ({ hours: await loadHours(), clients: await q(sb.from('clients').select('id,weekdays,time,day_times,archived,is_self').eq('archived', false)) }), []);
  const [edit, setEdit] = useState(false);
  if (loading || !d) return html`<div class="page"><${Top} title="Свободные окошки" back="/" /><${Loading} /></div>`;
  const H = d.hours;
  const days = WD.map((w, di) => {
    const busy = new Set(d.clients.filter((c) => !c.is_self && (c.weekdays || []).includes(di)).map((c) => timeFor(c, di)));
    return { w, di, on: !!(H.days[di] && H.days[di].on), free: slotsFor(H.days[di], H.slot).filter((t) => !busy.has(t)) };
  });
  const total = sum(days.map((x) => x.free.length));
  const working = days.filter((x) => x.on);
  return html`<div class="page">
    <${Top} title="Мои свободные окошки" sub=${'Тренировка ' + H.slot + ' мин · обед не занимается'} back="/" />
    <section class="card"><span class="muted small b">Свободно в неделю</span><span class="big-num">${total} ${total % 10 === 1 && total % 100 !== 11 ? 'окошко' : [2, 3, 4].includes(total % 10) && ![12, 13, 14].includes(total % 100) ? 'окошка' : 'окошек'}</span></section>
    ${!working.length ? html`<section class="card"><p class="muted">Рабочее время пока не указано — без него не понять, какие окошки свободны.</p><${Btn} icon="clock" onClick=${() => setEdit(true)}>Указать рабочее время<//></section>`
      : html`<section class="card"><h2>По дням</h2>
        ${working.map((x) => html`<div class="free-day"><b>${WD_LONG[x.di]}</b>
          ${x.free.length ? html`<div class="free-times">${x.free.map((t) => html`<span>${t}</span>`)}</div>` : html`<span class="muted small">Всё занято</span>`}</div>`)}
      </section>`}
    <${Btn} kind="ghost" icon="clock" onClick=${() => setEdit(true)}>Изменить рабочее время и обед<//>
    <a class="red small b" href="#/schedule">Открыть полную таблицу недели</a>
    ${edit && html`<${HoursSheet} hours=${H} onClose=${() => setEdit(false)} onSaved=${() => { setEdit(false); reload(); }} />`}
  </div>`;
}
const WD_LONG = ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье'];

// ---------- Оплата пакета ----------
function PaySheet({ c, mate, onClose, onSaved }) {
  const [amount, setAmount] = useState(String(c.package_price || ''));
  const [n, setN] = useState(String(c.package_size || c.package_total || 12));
  const [date, setDate] = useState(todayISO());
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const a = parseInt(String(amount).replace(/\D/g, '')) || 0, k = parseInt(n) || 0;
    if (!a) { toast('Впиши сумму', true); return; }
    setBusy(true);
    try {
      await q(sb.from('payments').insert({ client_id: c.id, pair_id: mate ? c.pair_id : null, paid_at: date, amount: a, sessions: k }));
      for (const m of [c, mate].filter(Boolean)) await q(sb.from('clients').update({ package_total: left(m) + k, package_used: 0 }).eq('id', m.id));
      toast('Оплата записана'); onSaved();
    } catch (e) { toast('Не получилось: ' + (e.message || e), true); setBusy(false); }
  };
  return html`<${Sheet} title="Оплата пакета" sub=${mate ? c.full_name + ' + ' + mate.full_name : c.full_name} onClose=${onClose}>
    <div class="grid2">
      <${Field} label=${mate ? 'Сумма за двоих, ₩' : 'Сумма, ₩'} inputmode="numeric" value=${amount} onInput=${setAmount} />
      <${Field} label="Тренировок в пакете" inputmode="numeric" value=${n} onInput=${setN} />
    </div>
    <span class="muted small">${won(parseInt(String(amount).replace(/\D/g, '')) || 0)}</span>
    <${Field} label="Дата оплаты" type="date" value=${date} onInput=${setDate} />
    <p class="muted small">Сейчас осталось ${left(c)}${mate ? ' у ' + c.full_name.split(' ')[0] + ' и ' + left(mate) + ' у ' + mate.full_name.split(' ')[0] : ''}. После оплаты станет ${left(c) + (parseInt(n) || 0)}${mate ? ' и ' + (left(mate) + (parseInt(n) || 0)) : ''} — неиспользованные тренировки не сгорают.</p>
    <${Btn} icon="check" full disabled=${busy} onClick=${save}>${busy ? 'Записываю…' : 'Оплатил'}<//>
  <//>`;
}
function Payments({ c, mate, reloadKey, onChanged }) {
  const [list, loading, reload] = useLoad(() => q(c.pair_id
    ? sb.from('payments').select('*').or('client_id.eq.' + c.id + ',pair_id.eq.' + c.pair_id).order('paid_at', { ascending: false })
    : sb.from('payments').select('*').eq('client_id', c.id).order('paid_at', { ascending: false })), [c.id, reloadKey]);
  const [pay, setPay] = useState(false);
  const del = async (p) => {
    if (!confirm('Удалить запись об оплате ' + won(p.amount) + ' от ' + ruDate(p.paid_at, { day: 'numeric', month: 'long' }) + '? Счётчик тренировок не изменится — его можно поправить в анкете.')) return;
    await q(sb.from('payments').delete().eq('id', p.id)); reload();
  };
  return html`<section class="card">
    <div class="row between"><h2>Оплата</h2><span class="muted small">${c.package_price ? 'цена ' + won(c.package_price) + (mate ? ' за двоих' : '') : 'цена не указана'}</span></div>
    <${Btn} icon="plus" full onClick=${() => setPay(true)}>Оплатил пакет<//>
    ${loading && !list ? html`<${Loading} />` : !(list || []).length ? html`<p class="muted small">Оплат пока нет.</p>` :
      (list || []).slice(0, 12).map((p) => html`<div class="list-row"><div class="grow"><b>${won(p.amount)}</b><div class="muted small">${ruDate(p.paid_at, { day: 'numeric', month: 'long', year: 'numeric' })} · ${p.sessions} трен.${p.pair_id ? ' · за пару' : ''}</div></div>
        <button type="button" class="icon-btn small-btn" aria-label="Удалить оплату" onClick=${() => del(p)}><${Icon} n="trash" s=${16} /></button></div>`)}
    ${pay && html`<${PaySheet} c=${c} mate=${mate} onClose=${() => setPay(false)} onSaved=${() => { setPay(false); reload(); onChanged(); }} />`}
  </section>`;
}

// ---------- Доход за месяц ----------
function Income() {
  const [month, setMonth] = useState(todayISO().slice(0, 8) + '01');
  const first = new Date(month + 'T00:00:00');
  const next = new Date(first); next.setMonth(next.getMonth() + 1);
  const [list, loading] = useLoad(() => q(sb.from('payments').select('*, clients(full_name)').gte('paid_at', month).lt('paid_at', iso(next)).order('paid_at')), [month]);
  const shift = (k) => { const m = new Date(first); m.setMonth(m.getMonth() + k); setMonth(iso(m).slice(0, 8) + '01'); };
  return html`<section class="card"><h2>Доход за месяц</h2>
    <div class="row between">
      <button type="button" class="icon-btn" aria-label="Предыдущий месяц" onClick=${() => shift(-1)}><${Icon} n="back" /></button>
      <b>${first.toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' })}</b>
      <button type="button" class="icon-btn" aria-label="Следующий месяц" onClick=${() => shift(1)}><${Icon} n="next" /></button>
    </div>
    ${loading && !list ? html`<${Loading} />` : html`
      <span class="big-num">${won(sum((list || []).map((p) => p.amount)))}</span>
      <span class="muted small">оплат: ${(list || []).length}</span>
      ${(list || []).map((p) => html`<div class="list-row"><div class="grow"><b>${(p.clients && p.clients.full_name) || '—'}${p.pair_id ? ' (пара)' : ''}</b><div class="muted small">${ruDate(p.paid_at, { day: 'numeric', month: 'long' })} · ${p.sessions} трен.</div></div><b>${won(p.amount)}</b></div>`)}`}
  </section>`;
}
