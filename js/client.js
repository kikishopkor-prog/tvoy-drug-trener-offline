// Кабинет ученика
import { html, sb, q, useLoad, useState, Icon, Top, Nav, Btn, Stat, Bar, Loading, Empty, todayISO, addDays, iso, wdIdx, WD, ruDate, ruTime, toNum, num, big, Safe } from './lib.js';
import { ProgramEditor, normalizeProgram } from './program.js';
import { ProgressView, PhotosView, DiaryView, MaterialsView } from './shared.js';

const CNAV = [['Главная', '/', 'home'], ['Тренировки', '/workouts', 'dumb'], ['Прогресс', '/progress', 'chart'], ['Дневник', '/diary', 'pen'], ['Материалы', '/materials', 'book']];

export function ClientApp({ route, client, onLogout }) {
  const a = route.split('/').filter(Boolean)[0] || '';
  let page, active = '/' + a;
  if (!a) { page = html`<${CHome} c=${client} onLogout=${onLogout} />`; active = '/'; }
  else if (a === 'workouts') page = html`<${CWorkouts} c=${client} />`;
  else if (a === 'progress') page = html`<div class="page"><${Top} title="Мой прогресс" /><${ProgressView} clientId=${client.id} /><${PhotosView} clientId=${client.id} /></div>`;
  else if (a === 'diary') page = html`<div class="page"><${Top} title="Дневник" sub="Питание, активность и сон" /><${DiaryView} client=${client} canEdit /></div>`;
  else if (a === 'materials') page = html`<div class="page"><${Top} title="Материалы" sub="Методички от тренера" /><${MaterialsView} /></div>`;
  else { page = html`<div class="page"><${Top} title="Страница не найдена" back="/" /></div>`; active = '/'; }
  return html`<div class="shell"><${Nav} items=${CNAV} active=${active} /><main class="main" key=${route}><${Safe}>${page}<//></main></div>`;
}

function CHome({ c, onLogout }) {
  const [d, loading] = useLoad(async () => {
    const [next, log, meas] = await Promise.all([
      q(sb.from('sessions').select('*').eq('client_id', c.id).eq('status', 'planned').gte('starts_at', new Date().toISOString()).order('starts_at').limit(1)),
      q(sb.from('daily_logs').select('*').eq('client_id', c.id).eq('date', todayISO()).maybeSingle()),
      q(sb.from('measurements').select('*').eq('client_id', c.id).order('date')),
    ]);
    return { next: next[0], log: log || {}, meas };
  }, [c.id]);
  const first = c.full_name.split(' ')[0];
  if (loading || !d) return html`<div class="page"><${Top} title=${'Привет, ' + first} /><${Loading} /></div>`;
  const n = c.norm || {};
  const ser = (k) => d.meas.filter((m) => toNum(m.vals[k]) !== null).map((m) => toNum(m.vals[k]));
  const st = (label, k, unit) => { const s = ser(k); if (!s.length) return html`<${Stat} label=${label} value="—" />`; const dd = s[s.length - 1] - s[0]; return html`<${Stat} label=${label} value=${num(s[s.length - 1]) + ' ' + unit} delta=${s.length > 1 ? (dd > 0 ? '+' : dd < 0 ? '−' : '±') + num(Math.abs(dd)) + ' с начала' : ''} good=${dd <= 0} />`; };
  const pct = (v, goal) => (v != null && goal ? (v / goal) * 100 : 0);
  return html`<div class="page">
    <${Top} title=${'Привет, ' + first} sub=${ruDate(todayISO(), { weekday: 'long', day: 'numeric', month: 'long' })} />
    ${d.next ? html`<a class="hero" href="#/workouts"><span class="small b">Следующая тренировка</span><b class="hero-big">${ruDate(d.next.starts_at, { weekday: 'short', day: 'numeric', month: 'long' })} · ${ruTime(d.next.starts_at)}</b><span class="small b row gap">Открыть программу <${Icon} n="next" s=${16} /></span></a>`
      : html`<a class="hero" href="#/workouts"><span class="small b">Моя программа</span><b class="hero-big">Тренировки и прогресс в весах</b></a>`}
    ${c.package_total > 0 && html`<section class="card">
      <div class="row between"><h2>Мой пакет</h2>${left(c) <= 2 && html`<span class="badge red-bg">Скоро продление</span>`}</div>
      <div class="grid2">
        <div class="stat"><span class="stat-label">Проведено</span><b class="stat-value">${c.package_used || 0}</b></div>
        <div class="stat"><span class="stat-label">Осталось</span><b class=${'stat-value ' + (left(c) <= 2 ? 'red' : 'green')}>${left(c)} из ${c.package_total}</b></div>
      </div>
      <${Bar} label=${'Проведено ' + (c.package_used || 0) + ' из ' + c.package_total} value=${'осталось ' + left(c)} pct=${((c.package_used || 0) / c.package_total) * 100} />
    </section>`}
    <${ClientCalendar} c=${c} />
    <section class="card"><div class="row between"><h2>Сегодня</h2><a class="red small b" href="#/diary">Заполнить</a></div>
      <${Bar} label="Калории" value=${(d.log.kcal != null ? big(d.log.kcal) : '—') + ' / ' + (n.kcal ?? '—')} pct=${pct(d.log.kcal, n.kcal)} />
      <${Bar} label="Шаги" value=${(d.log.steps != null ? big(d.log.steps) : '—') + ' / 8 000'} pct=${pct(d.log.steps, 8000)} />
      <${Bar} label="Вода" value=${(d.log.water != null ? num(d.log.water) : '—') + ' / 2 л'} pct=${pct(d.log.water, 2)} />
      <${Bar} label="Сон" value=${d.log.sleep != null ? num(d.log.sleep) + ' ч' : '—'} pct=${pct(d.log.sleep, 8)} />
    </section>
    <div class="grid2">${st('Вес', 'Вес', 'кг')}${st('Талия', 'Талия', 'см')}</div>
    <section class="card"><div class="row between"><h2>Мой прогресс</h2><a class="red small b" href="#/progress">Открыть</a></div><span class="muted small">Графики веса, замеров и InBody, фото до и после</span></section>
    <${Btn} kind="ghost" icon="out" onClick=${onLogout}>Выйти<//>
  </div>`;
}

function CWorkouts({ c }) {
  const [p, loading] = useLoad(() => q(sb.from('programs').select('*').eq('client_id', c.id).maybeSingle()), [c.id]);
  if (loading) return html`<div class="page"><${Top} title="Мои тренировки" /><${Loading} /></div>`;
  const data = normalizeProgram(p && p.data, c.days_per_week);
  const empty = !data.days.some((d) => d.rows.length);
  return html`<div class="page">
    <${Top} title="Мои тренировки" sub="Программа и прогресс в весах" />
    <p class="note-line"><${Icon} n="lock" s=${16} /> Только просмотр. Веса и повторы вписывает тренер.</p>
    ${empty ? html`<${Empty}>Тренер ещё не заполнил программу</${Empty}>` : html`<${ProgramEditor} value=${data} readonly onChange=${() => {}} />`}
  </div>`;
}

const left = (c) => Math.max(0, (c.package_total || 0) - (c.package_used || 0));

// ---------- Календарь тренировок ученика (только просмотр) ----------
const CAL_STATUS = { done: 'проведена', cancelled: 'отменена', missed: 'отменена', planned: 'запланирована', moved: 'перенесена' };
function ClientCalendar({ c }) {
  const today = todayISO();
  const [month, setMonth] = useState(today.slice(0, 8) + '01');
  const [sel, setSel] = useState(null);
  const first = new Date(month + 'T00:00:00');
  const gridStart = addDays(month, -wdIdx(first));
  const next = new Date(first); next.setMonth(next.getMonth() + 1);
  const days = Math.round((next - new Date(gridStart + 'T00:00:00')) / 864e5);
  const rows = Math.ceil(days / 7);
  const gridEnd = addDays(gridStart, rows * 7);
  const [d, loading] = useLoad(async () => {
    const a = new Date(gridStart + 'T00:00:00').toISOString(), b = new Date(gridEnd + 'T00:00:00').toISOString();
    const [ses, away] = await Promise.all([
      q(sb.from('sessions').select('id,starts_at,status,original_at').eq('client_id', c.id).gte('starts_at', a).lt('starts_at', b).order('starts_at')),
      q(sb.from('sessions').select('id,starts_at,status,original_at').eq('client_id', c.id).gte('original_at', a).lt('original_at', b)),
    ]);
    return { ses, away: away.filter((s) => iso(new Date(s.original_at)) !== iso(new Date(s.starts_at))) };
  }, [month, c.id]);
  const byDay = {};
  ((d && d.ses) || []).forEach((s) => { const k = iso(new Date(s.starts_at)); (byDay[k] = byDay[k] || []).push({ at: s.starts_at, st: s.status === 'missed' ? 'cancelled' : s.status || 'planned', moved: s.original_at }); });
  ((d && d.away) || []).forEach((s) => { const k = iso(new Date(s.original_at)); (byDay[k] = byDay[k] || []).push({ at: s.original_at, st: 'moved', to: s.starts_at }); });
  const inMonth = (k) => k.slice(0, 7) === month.slice(0, 7);
  const all = Object.entries(byDay).filter(([k]) => inMonth(k)).flatMap(([, l]) => l);
  const cnt = (st) => all.filter((x) => x.st === st).length;
  const ahead = all.filter((x) => x.st === 'planned').length;
  const cellSt = (l) => (!l ? '' : l.some((x) => x.st === 'done') ? 'done' : l.some((x) => x.st === 'planned') ? 'planned' : l.some((x) => x.st === 'cancelled') ? 'cancelled' : 'moved');
  const shift = (n) => { const m = new Date(first); m.setMonth(m.getMonth() + n); setMonth(iso(m).slice(0, 8) + '01'); setSel(null); };
  const cells = [];
  for (let i = 0; i < rows * 7; i++) cells.push(addDays(gridStart, i));
  const selList = sel ? (byDay[sel] || []) : [];
  return html`<section class="card">
    <h2>Тренировки</h2>
    <span class="muted small">Проведено ${cnt('done')} · отменено ${cnt('cancelled')} · впереди ${ahead}</span>
    <div class="row between">
      <button type="button" class="icon-btn" aria-label="Предыдущий месяц" onClick=${() => shift(-1)}><${Icon} n="back" /></button>
      <b class="ccal-title">${(() => { const t = first.toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' }).replace(/\s*г\.?$/, ''); return t[0].toUpperCase() + t.slice(1); })()}</b>
      <button type="button" class="icon-btn" aria-label="Следующий месяц" onClick=${() => shift(1)}><${Icon} n="next" /></button>
    </div>
    ${loading && !d ? html`<${Loading} />` : html`<div class="ccal">
      ${WD.map((w) => html`<span class="ccal-wd">${w}</span>`)}
      ${cells.map((k) => {
        const l = byDay[k], st = cellSt(l), out = !inMonth(k);
        if (out) return html`<span class="ccal-day out"></span>`;
        return html`<button type="button" class=${'ccal-day ' + st + (k === today ? ' today' : '') + (k === sel ? ' sel' : '')} disabled=${!l} onClick=${() => setSel(k === sel ? null : k)}
          aria-label=${ruDate(k, { day: 'numeric', month: 'long' }) + (l ? ', ' + l.map((x) => CAL_STATUS[x.st]).join(', ') : '')}>
          <span class="n">${new Date(k + 'T00:00:00').getDate()}</span>
          ${st === 'done' ? html`<span class="m">✓</span>` : st === 'planned' ? html`<span class="m">•</span>` : st === 'moved' ? html`<span class="m">↻</span>` : st === 'cancelled' ? html`<span class="m">✕</span>` : ''}
        </button>`;
      })}
    </div>`}
    ${sel && html`<div class="ccal-info">${selList.map((x) => html`<div class="row between small"><b>${ruDate(x.at, { weekday: 'short', day: 'numeric', month: 'short' })} · ${ruTime(x.at)}</b>
      <span class=${x.st === 'done' ? 'green b' : x.st === 'cancelled' ? 'red b' : 'muted b'}>${CAL_STATUS[x.st]}${x.st === 'moved' ? ' на ' + ruDate(x.to, { day: 'numeric', month: 'short' }) + ', ' + ruTime(x.to) : ''}${x.moved && x.st === 'planned' ? ' (перенесена)' : ''}</span></div>`)}</div>`}
    <div class="ccal-legend">
      <span><i class="lg done"></i>Проведено <b>${cnt('done')}</b></span>
      <span><i class="lg cancelled"></i>Отменено <b>${cnt('cancelled')}</b></span>
      <span><i class="lg planned"></i>Впереди <b>${ahead}</b></span>
    </div>
    <span class="muted small">Нажми на день с тренировкой, чтобы увидеть время. Отмечает тренировки тренер.</span>
  </section>`;
}
