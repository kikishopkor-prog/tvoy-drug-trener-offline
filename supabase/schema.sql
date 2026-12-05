-- =============================================================
-- «Твой Друг Тренер» — база данных (Supabase / PostgreSQL)
-- Вставьте весь этот файл в Supabase → SQL Editor → Run.
-- Можно запускать повторно: файл ничего не удаляет.
-- =============================================================

create extension if not exists pgcrypto;

-- ---------- Профили и роли ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  email text,
  role text not null default 'none' check (role in ('trainer','client','none')),
  created_at timestamptz default now()
);

create or replace function public.is_trainer() returns boolean
language sql security definer set search_path = public stable as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'trainer');
$$;

-- ---------- Ученики ----------
create table if not exists public.clients (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users on delete set null,
  email text unique,
  full_name text not null,
  goal text,
  start_date date default current_date,
  days_per_week int not null default 3 check (days_per_week between 1 and 6),
  weekdays int[] not null default '{}',
  time text,
  package_total int not null default 12,
  package_used int not null default 0,
  norm jsonb not null default '{"kcal":1800,"p":110,"f":60,"c":180}',
  pair_id uuid,
  archived boolean not null default false,
  active boolean not null default true,
  created_at timestamptz default now()
);

create or replace function public.my_client_id() returns uuid
language sql security definer set search_path = public stable as $$
  select id from public.clients
  where user_id = auth.uid() and archived = false and active = true
  limit 1;
$$;

-- Новый пользователь: первый зарегистрированный = тренер,
-- остальные становятся учениками, если тренер добавил их e-mail.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare r text := 'none';
begin
  if not exists (select 1 from public.profiles where role = 'trainer') then
    r := 'trainer';
  elsif exists (select 1 from public.clients where lower(email) = lower(new.email)) then
    r := 'client';
    update public.clients set user_id = new.id where lower(email) = lower(new.email);
  end if;
  insert into public.profiles (id, email, role) values (new.id, new.email, r)
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Тренер добавил e-mail ученика, который уже зарегистрировался → связать.
create or replace function public.link_client() returns trigger
language plpgsql security definer set search_path = public as $$
declare uid uuid;
begin
  if new.email is not null and new.user_id is null then
    select id into uid from auth.users where lower(email) = lower(new.email) limit 1;
    if uid is not null then
      new.user_id := uid;
      update public.profiles set role = 'client' where id = uid and role = 'none';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists clients_link on public.clients;
create trigger clients_link before insert or update of email on public.clients
  for each row execute function public.link_client();

-- ---------- Данные ----------
create table if not exists public.programs (
  client_id uuid primary key references public.clients on delete cascade,
  data jsonb not null default '{"days":[]}',
  updated_at timestamptz default now()
);

create table if not exists public.templates (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  days_per_week int not null default 3,
  data jsonb not null default '{"days":[]}',
  created_at timestamptz default now()
);

create table if not exists public.exercises (
  id bigint generated always as identity primary key,
  grp text not null,
  sub text default '',
  name text not null unique,
  created_at timestamptz default now()
);

create table if not exists public.measurements (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients on delete cascade,
  date date not null default current_date,
  kind text not null check (kind in ('body','inbody')),
  vals jsonb not null default '{}',
  created_at timestamptz default now()
);

create table if not exists public.daily_logs (
  client_id uuid not null references public.clients on delete cascade,
  date date not null,
  kcal numeric, p numeric, f numeric, c numeric,
  steps int, water numeric, sleep numeric,
  primary key (client_id, date)
);

create table if not exists public.notes (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients on delete cascade,
  date date not null default current_date,
  tag text,
  body text not null,
  created_at timestamptz default now()
);

create table if not exists public.sessions (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients on delete cascade,
  starts_at timestamptz not null,
  status text not null default 'planned' check (status in ('planned','done','cancelled','missed')),
  original_at timestamptz,
  history jsonb not null default '[]',
  created_at timestamptz default now()
);

create table if not exists public.photos (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients on delete cascade,
  date date not null default current_date,
  angle text not null default 'Спереди',
  path text not null,
  created_at timestamptz default now()
);

create table if not exists public.materials (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  category text not null default 'Питание',
  url text,
  path text,
  created_at timestamptz default now()
);

create table if not exists public.settings (
  key text primary key,
  value jsonb not null
);

-- ---------- Доступы (Row Level Security) ----------
alter table public.profiles enable row level security;
alter table public.clients enable row level security;
alter table public.programs enable row level security;
alter table public.templates enable row level security;
alter table public.exercises enable row level security;
alter table public.measurements enable row level security;
alter table public.daily_logs enable row level security;
alter table public.notes enable row level security;
alter table public.sessions enable row level security;
alter table public.photos enable row level security;
alter table public.materials enable row level security;
alter table public.settings enable row level security;

do $$
declare t text;
begin
  -- удаляем старые политики, чтобы файл можно было запускать повторно
  for t in select policyname || ' on ' || schemaname || '.' || tablename from pg_policies
           where schemaname = 'public' and policyname like 'tdt_%' loop
    execute 'drop policy ' || t;
  end loop;
end $$;

create policy tdt_profiles_sel on public.profiles for select using (id = auth.uid() or public.is_trainer());
create policy tdt_profiles_upd on public.profiles for update using (public.is_trainer());

create policy tdt_clients_trainer on public.clients for all using (public.is_trainer()) with check (public.is_trainer());
create policy tdt_clients_self on public.clients for select using (user_id = auth.uid() and archived = false and active = true);

create policy tdt_programs_trainer on public.programs for all using (public.is_trainer()) with check (public.is_trainer());
create policy tdt_programs_self on public.programs for select using (client_id = public.my_client_id());

create policy tdt_templates_trainer on public.templates for all using (public.is_trainer()) with check (public.is_trainer());

create policy tdt_ex_read on public.exercises for select using (auth.uid() is not null);
create policy tdt_ex_trainer on public.exercises for all using (public.is_trainer()) with check (public.is_trainer());

create policy tdt_meas_trainer on public.measurements for all using (public.is_trainer()) with check (public.is_trainer());
create policy tdt_meas_self_sel on public.measurements for select using (client_id = public.my_client_id());
create policy tdt_meas_self_ins on public.measurements for insert with check (client_id = public.my_client_id());

create policy tdt_daily_trainer on public.daily_logs for all using (public.is_trainer()) with check (public.is_trainer());
create policy tdt_daily_self on public.daily_logs for all using (client_id = public.my_client_id()) with check (client_id = public.my_client_id());

create policy tdt_notes_trainer on public.notes for all using (public.is_trainer()) with check (public.is_trainer());

create policy tdt_sessions_trainer on public.sessions for all using (public.is_trainer()) with check (public.is_trainer());
create policy tdt_sessions_self on public.sessions for select using (client_id = public.my_client_id());

create policy tdt_photos_trainer on public.photos for all using (public.is_trainer()) with check (public.is_trainer());
create policy tdt_photos_self on public.photos for all using (client_id = public.my_client_id()) with check (client_id = public.my_client_id());

create policy tdt_mat_read on public.materials for select using (public.is_trainer() or public.my_client_id() is not null);
create policy tdt_mat_trainer on public.materials for all using (public.is_trainer()) with check (public.is_trainer());

create policy tdt_settings_trainer on public.settings for all using (public.is_trainer()) with check (public.is_trainer());

-- ---------- Хранилище файлов (фото и методички) ----------
insert into storage.buckets (id, name, public) values ('photos', 'photos', false)
  on conflict (id) do nothing;
insert into storage.buckets (id, name, public) values ('materials', 'materials', false)
  on conflict (id) do nothing;

drop policy if exists tdt_st_photos on storage.objects;
create policy tdt_st_photos on storage.objects for all
  using (bucket_id = 'photos' and (public.is_trainer() or (storage.foldername(name))[1] = public.my_client_id()::text))
  with check (bucket_id = 'photos' and (public.is_trainer() or (storage.foldername(name))[1] = public.my_client_id()::text));

drop policy if exists tdt_st_mat_read on storage.objects;
create policy tdt_st_mat_read on storage.objects for select
  using (bucket_id = 'materials' and (public.is_trainer() or public.my_client_id() is not null));

drop policy if exists tdt_st_mat_write on storage.objects;
create policy tdt_st_mat_write on storage.objects for all
  using (bucket_id = 'materials' and public.is_trainer())
  with check (bucket_id = 'materials' and public.is_trainer());

-- ---------- Начальные данные ----------
insert into public.settings (key, value) values ('work_hours', '{
  "slot": 90,
  "days": {
    "0": {"on": true,  "start": "07:00", "end": "21:00", "lunch": ["11:30", "13:30"]},
    "1": {"on": true,  "start": "08:00", "end": "21:00", "lunch": ["11:00", "12:00"]},
    "2": {"on": true,  "start": "07:00", "end": "21:00", "lunch": ["11:30", "13:30"]},
    "3": {"on": true,  "start": "08:00", "end": "21:00", "lunch": ["11:00", "12:00"]},
    "4": {"on": true,  "start": "07:00", "end": "21:00", "lunch": ["11:30", "13:30"]},
    "5": {"on": true,  "start": "09:00", "end": "15:00", "lunch": ["", ""]},
    "6": {"on": false, "start": "09:00", "end": "15:00", "lunch": ["", ""]}
  }
}') on conflict (key) do nothing;

-- База упражнений (74)
insert into public.exercises (grp, sub, name) values
  ('Грудь', '', 'Жим штанги на прямой скамье'),
  ('Грудь', '', 'Жим штанги на наклонной скамье'),
  ('Грудь', '', 'Жим гантелей на прямой скамье'),
  ('Грудь', '', 'Жим гантелей на скамье 30°'),
  ('Грудь', '', 'Жим в Смите на скамье 30°'),
  ('Грудь', '', 'Жим в хаммере на верх груди'),
  ('Грудь', '', 'Сведение рук в тренажёре «бабочка»'),
  ('Грудь', '', 'Сведение рук в кроссовере'),
  ('Грудь', '', 'Брусья'),
  ('Спина', '', 'Тяга верхнего блока к груди'),
  ('Спина', '', 'Тяга верхнего блока одной рукой'),
  ('Спина', '', 'Тяга горизонтального блока'),
  ('Спина', '', 'Тяга горизонтального блока одной рукой'),
  ('Спина', '', 'Тяга гантели в наклоне'),
  ('Спина', '', 'Тяга штанги в наклоне'),
  ('Спина', '', 'Тяга Т-грифа'),
  ('Спина', '', 'Тяга гантелей лёжа на скамье'),
  ('Спина', '', 'Подтягивания'),
  ('Спина', '', 'Подтягивания в гравитроне'),
  ('Спина', '', 'Пуловер в кроссовере'),
  ('Спина', 'Трапеция', 'Подъём плеч (шраги) в Смите'),
  ('Спина', 'Трапеция', 'Шраги с гантелями'),
  ('Ноги и ягодицы', 'Квадрицепс', 'Присед со штангой'),
  ('Ноги и ягодицы', 'Квадрицепс', 'Гакк-приседания'),
  ('Ноги и ягодицы', 'Квадрицепс', 'Приседания с гантелью (гоблет-присед)'),
  ('Ноги и ягодицы', 'Квадрицепс', 'Жим ногами (узко / широко)'),
  ('Ноги и ягодицы', 'Квадрицепс', 'Разгибание ног в тренажёре'),
  ('Ноги и ягодицы', 'Квадрицепс', 'Выпады с гантелями'),
  ('Ноги и ягодицы', 'Квадрицепс', 'Зашагивания на платформу'),
  ('Ноги и ягодицы', 'Бицепс бедра', 'Сгибание ног лёжа'),
  ('Ноги и ягодицы', 'Бицепс бедра', 'Сгибание ног сидя'),
  ('Ноги и ягодицы', 'Бицепс бедра', 'Румынская тяга со штангой'),
  ('Ноги и ягодицы', 'Бицепс бедра', 'Румынская тяга с гантелями'),
  ('Ноги и ягодицы', 'Ягодицы', 'Болгарские сплит-приседания с гантелями'),
  ('Ноги и ягодицы', 'Ягодицы', 'Ягодичный мост со свободным весом'),
  ('Ноги и ягодицы', 'Ягодицы', 'Ягодичный мост в тренажёре'),
  ('Ноги и ягодицы', 'Ягодицы', 'Присед сумо с гантелью'),
  ('Ноги и ягодицы', 'Ягодицы', 'Жим ногами в горизонтальной платформе (одной / двумя ногами)'),
  ('Ноги и ягодицы', 'Ягодицы', 'Гиперэкстензия'),
  ('Ноги и ягодицы', 'Ягодицы', 'Отведение ноги в кроссовере'),
  ('Ноги и ягодицы', 'Ягодицы', 'Разведение ног в тренажёре сидя'),
  ('Ноги и ягодицы', 'Приводящие', 'Сведение ног в тренажёре сидя'),
  ('Ноги и ягодицы', 'Икры', 'Подъём на носки стоя в Смите'),
  ('Плечи', 'Передняя дельта', 'Жим гантелей на плечи'),
  ('Плечи', 'Передняя дельта', 'Жим штанги на плечи'),
  ('Плечи', 'Передняя дельта', 'Жим в хаммере'),
  ('Плечи', 'Средняя дельта', 'Махи гантелями стоя'),
  ('Плечи', 'Средняя дельта', 'Махи гантелями сидя'),
  ('Плечи', 'Средняя дельта', 'Махи в кроссовере'),
  ('Плечи', 'Средняя дельта', 'Махи гантелями лёжа грудью на наклонной скамье'),
  ('Плечи', 'Средняя дельта', 'Тяга штанги к подбородку'),
  ('Плечи', 'Задняя дельта', 'Разведение рук в кроссовере'),
  ('Плечи', 'Задняя дельта', 'Разведение рук в тренажёре «бабочка»'),
  ('Плечи', 'Задняя дельта', 'Разведение гантелей в наклоне'),
  ('Руки', 'Бицепс', 'Сгибание рук с гантелями стоя'),
  ('Руки', 'Бицепс', 'Сгибание рук с гантелями сидя на скамье'),
  ('Руки', 'Бицепс', 'Сгибание рук с EZ-штангой (кривой гриф)'),
  ('Руки', 'Бицепс', 'Молотки с гантелями сидя'),
  ('Руки', 'Бицепс', 'Сгибание рук на нижнем блоке'),
  ('Руки', 'Бицепс', 'Сгибание рук на скамье Скотта'),
  ('Руки', 'Трицепс', 'Разгибание руки с гантелью одной рукой'),
  ('Руки', 'Трицепс', 'Разгибание рук из-за головы с гантелью'),
  ('Руки', 'Трицепс', 'Разгибание рук в кроссовере на прямой ручке'),
  ('Руки', 'Трицепс', 'Разгибание рук в кроссовере на канате'),
  ('Руки', 'Трицепс', 'Разгибание рук в кроссовере на V-ручке'),
  ('Руки', 'Трицепс', 'Французский жим лёжа'),
  ('Пресс', '', 'Подъём корпуса на скамье'),
  ('Пресс', '', 'Подъём ног лёжа'),
  ('Пресс', '', 'Подъём ног в висе'),
  ('Пресс', '', 'Скручивания в кроссовере на коленях'),
  ('Пресс', '', 'Скручивания лёжа'),
  ('Пресс', '', 'Обратные скручивания'),
  ('Пресс', '', 'Планка'),
  ('Пресс', '', 'Боковая планка')
on conflict (name) do nothing;

-- Методички (файлы PDF загружаются в приложении: Материалы → Загрузить PDF)
insert into public.materials (title, category)
select t, c from (values
  ('Основы питания', 'Питание'),
  ('Рацион на день', 'Питание'),
  ('Методичка по тренировкам', 'Тренировки'),
  ('Мышцы тела', 'Тренировки'),
  ('Словарь фитнеса', 'Тренировки'),
  ('Привычки и восстановление', 'Восстановление'),
  ('Как отслеживать прогресс', 'Прогресс')
) as v(t, c)
where not exists (select 1 from public.materials m where m.title = v.t);

-- Готово.
