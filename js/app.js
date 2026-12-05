// Точка входа: вход, роли, выбор кабинета
import { html, render, useState, useEffect, sb, CONFIGURED, q, toast, useRoute, go, Btn, Field, Loading } from './lib.js';
import { TrainerApp } from './trainer.js';
import { ClientApp } from './client.js';

function Setup() {
  return html`<div class="center"><div class="auth">
    <div class="logo">Твой Друг Тренер</div>
    <h1>Почти готово</h1>
    <p class="muted">Приложение ещё не подключено к базе данных. Открой файл <b>config.js</b> и вставь туда адрес и ключ своего проекта Supabase — как написано в инструкции.</p>
  </div></div>`;
}

function Auth({ recovery, onDone }) {
  const [mode, setMode] = useState(recovery ? 'newpass' : 'login');
  const [email, setEmail] = useState('');
  const [pass, setPass] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const redirect = location.origin + location.pathname;
  const submit = async (e) => {
    e && e.preventDefault();
    setBusy(true); setMsg('');
    try {
      if (mode === 'login') {
        const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password: pass });
        if (error) setMsg(error.message.includes('Invalid') ? 'Неверный e-mail или пароль' : error.message.includes('confirm') ? 'Сначала подтверди e-mail — письмо пришло на почту' : error.message);
      } else if (mode === 'signup') {
        if (pass.length < 6) { setMsg('Пароль — минимум 6 символов'); return; }
        const { data, error } = await sb.auth.signUp({ email: email.trim(), password: pass, options: { emailRedirectTo: redirect } });
        if (error) setMsg(error.message.includes('registered') ? 'Этот e-mail уже зарегистрирован — войди' : error.message);
        else if (!data.session) setMsg('Готово! Мы отправили письмо для подтверждения. Открой его, затем войди.');
      } else if (mode === 'forgot') {
        const { error } = await sb.auth.resetPasswordForEmail(email.trim(), { redirectTo: redirect });
        setMsg(error ? error.message : 'Письмо со ссылкой для смены пароля отправлено');
      } else if (mode === 'newpass') {
        if (pass.length < 6) { setMsg('Пароль — минимум 6 символов'); return; }
        const { error } = await sb.auth.updateUser({ password: pass });
        if (error) setMsg(error.message); else { toast('Пароль изменён'); onDone && onDone(); }
      }
    } finally { setBusy(false); }
  };
  const titles = { login: 'Вход', signup: 'Регистрация', forgot: 'Восстановить пароль', newpass: 'Новый пароль' };
  return html`<div class="center"><form class="auth" onSubmit=${submit}>
    <div class="logo">Твой Друг Тренер</div>
    <h1>${titles[mode]}</h1>
    ${mode !== 'newpass' && html`<${Field} label="E-mail" type="email" value=${email} onInput=${setEmail} placeholder="name@mail.com" />`}
    ${mode !== 'forgot' && html`<${Field} label=${mode === 'newpass' ? 'Новый пароль' : 'Пароль'} type="password" value=${pass} onInput=${setPass} />`}
    ${msg && html`<p class="note-line">${msg}</p>`}
    <button type="submit" class="btn primary full" disabled=${busy}>${busy ? 'Подождите…' : mode === 'login' ? 'Войти' : mode === 'signup' ? 'Зарегистрироваться' : mode === 'forgot' ? 'Отправить письмо' : 'Сохранить пароль'}</button>
    ${mode === 'login' && html`<button type="button" class="link-btn" onClick=${() => { setMode('signup'); setMsg(''); }}>Нет аккаунта? Регистрация</button>
      <button type="button" class="link-btn" onClick=${() => { setMode('forgot'); setMsg(''); }}>Забыли пароль?</button>`}
    ${(mode === 'signup' || mode === 'forgot') && html`<button type="button" class="link-btn" onClick=${() => { setMode('login'); setMsg(''); }}>Уже есть аккаунт? Войти</button>`}
    ${mode === 'signup' && html`<p class="muted small">Ученик: регистрируйся на тот e-mail, который ты дал тренеру.</p>`}
  </form></div>`;
}

function App() {
  const route = useRoute();
  const [session, setSession] = useState(undefined);
  const [recovery, setRecovery] = useState(false);
  const [me, setMe] = useState(null); // { role, client }
  const [tick, setTick] = useState(0);

  useEffect(() => {
    sb.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = sb.auth.onAuthStateChange((ev, s) => { if (ev === 'PASSWORD_RECOVERY') setRecovery(true); setSession(s); });
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) { setMe(null); return; }
    let alive = true;
    (async () => {
      try {
        const prof = await q(sb.from('profiles').select('role').eq('id', session.user.id).maybeSingle());
        const role = (prof && prof.role) || 'none';
        let client = null;
        if (role === 'client') client = await q(sb.from('clients').select('*').eq('user_id', session.user.id).maybeSingle());
        if (alive) setMe({ role, client });
      } catch { if (alive) setMe({ role: 'error' }); }
    })();
    return () => { alive = false; };
  }, [session && session.user.id, tick]);

  const logout = async () => { await sb.auth.signOut(); go('/'); };

  if (session === undefined) return html`<div class="center"><${Loading} /></div>`;
  if (recovery) return html`<${Auth} recovery onDone=${() => setRecovery(false)} />`;
  if (!session) return html`<${Auth} />`;
  if (!me) return html`<div class="center"><${Loading} /></div>`;
  if (me.role === 'trainer') return html`<${TrainerApp} route=${route} onLogout=${logout} />`;
  if (me.role === 'client' && me.client) return html`<${ClientApp} route=${route} client=${me.client} onLogout=${logout} />`;
  return html`<div class="center"><div class="auth">
    <div class="logo">Твой Друг Тренер</div>
    <h1>${me.role === 'client' ? 'Доступ закрыт' : 'Аккаунт ещё не подключён'}</h1>
    <p class="muted">${me.role === 'client' ? 'Тренер временно выключил доступ к кабинету. Напиши тренеру.' : me.role === 'error' ? 'Не получилось загрузить данные. Проверь интернет и попробуй ещё раз.' : 'Тренер ещё не добавил твой e-mail (' + session.user.email + '). Попроси тренера добавить тебя, затем нажми «Проверить снова».'}</p>
    <${Btn} full onClick=${() => setTick(tick + 1)}>Проверить снова<//>
    <${Btn} kind="ghost" full onClick=${logout}>Выйти<//>
  </div></div>`;
}

const root = document.getElementById('app');
render(CONFIGURED ? html`<${App} />` : html`<${Setup} />`, root);
