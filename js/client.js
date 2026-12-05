// Кабинет ученика
import { html, sb, q, useLoad, Icon, Top, Nav, Btn, Stat, Bar, Loading, Empty, todayISO, ruDate, ruTime, toNum, num, big } from './lib.js';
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
  return html`<div class="shell"><${Nav} items=${CNAV} active=${active} /><main class="main" key=${route}>${page}</main></div>`;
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
