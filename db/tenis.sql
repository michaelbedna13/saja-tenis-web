-- Dvojchyba: vlastní schéma ve sdíleném projektu Supabase.
-- Tabulky nejsou přes API vidět. Web volá jen funkce tenis_*: číst může každý, zapisovat jen správce.
-- Správce nemá účet v auth.users, takže se s ním nedá dostat do jiných aplikací ve stejném projektu.
-- Výchozí heslo tu schválně není, viz README.

create schema tenis;
revoke all on schema tenis from public, anon, authenticated;

create table tenis.stav (
  id int primary key default 1 check (id = 1),
  verze int not null default 0,
  data jsonb not null default '{"v":1,"players":[],"tournaments":[]}',
  zmeneno timestamptz not null default now()
);
insert into tenis.stav default values;

-- stav na začátku každého dne, kdy se něco měnilo
create table tenis.zalohy (den date primary key, verze int not null, data jsonb not null);

create table tenis.spravce (id int primary key default 1 check (id = 1), heslo text not null);
create table tenis.prihlaseni (token bytea primary key, plati_do timestamptz not null);
create table tenis.pokusy (kdo text not null, kdy timestamptz not null default now());
create index pokusy_kdy on tenis.pokusy (kdy);

alter table tenis.stav enable row level security;
alter table tenis.zalohy enable row level security;
alter table tenis.spravce enable row level security;
alter table tenis.prihlaseni enable row level security;
alter table tenis.pokusy enable row level security;
revoke all on all tables in schema tenis from public, anon, authenticated;

create function tenis.prihlasen(p_token text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from tenis.prihlaseni
    where token = extensions.digest(coalesce(p_token, ''), 'sha256') and plati_do > now());
$$;

-- Vrátí 'ok', 'heslo', nebo 'pokusy'. Neúspěch se zapíše, proto se tu nevyhazují chyby.
create function tenis.over_heslo(p_heslo text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  hlavicky json := nullif(current_setting('request.headers', true), '')::json;
  odkud text := encode(extensions.digest('tenis' || coalesce(hlavicky ->> 'cf-connecting-ip', hlavicky ->> 'x-forwarded-for', ''), 'sha256'), 'hex');
begin
  perform pg_advisory_xact_lock(hashtext('tenis.heslo'));
  delete from tenis.pokusy where kdy < now() - interval '1 day';
  if (select count(*) filter (where kdo = odkud) >= 8 or count(*) >= 100
      from tenis.pokusy where kdy > now() - interval '15 minutes') then
    return 'pokusy';
  end if;
  if length(coalesce(p_heslo, '')) between 1 and 72
     and exists (select 1 from tenis.spravce where heslo = extensions.crypt(p_heslo, heslo)) then
    delete from tenis.pokusy where kdo = odkud;
    return 'ok';
  end if;
  insert into tenis.pokusy (kdo) values (odkud);
  return 'heslo';
end $$;

create function public.tenis_nacti(p_verze int default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('verze', verze, 'data', case when verze is distinct from p_verze then data end)
  from tenis.stav;
$$;

create function public.tenis_prihlasit(p_heslo text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v text := tenis.over_heslo(p_heslo);
  t text;
begin
  if v <> 'ok' then return jsonb_build_object('ok', false, 'duvod', v); end if;
  t := encode(extensions.gen_random_bytes(32), 'hex');
  delete from tenis.prihlaseni where plati_do < now();
  insert into tenis.prihlaseni values (extensions.digest(t, 'sha256'), now() + interval '180 days');
  return jsonb_build_object('ok', true, 'token', t);
end $$;

create function public.tenis_odhlasit(p_token text) returns void
language sql security definer set search_path = '' as $$
  delete from tenis.prihlaseni where token = extensions.digest(coalesce(p_token, ''), 'sha256');
$$;

-- Uloží celý stav. Když mezitím uložil někdo jiný, nic nepřepíše a vrátí jeho verzi ke sloučení.
create function public.tenis_uloz(p_token text, p_verze int, p_data jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s tenis.stav;
begin
  if not tenis.prihlasen(p_token) then return jsonb_build_object('ok', false, 'duvod', 'prihlaseni'); end if;
  if jsonb_typeof(p_data -> 'players') is distinct from 'array'
     or jsonb_typeof(p_data -> 'tournaments') is distinct from 'array'
     or octet_length(p_data::text) > 3000000 then
    return jsonb_build_object('ok', false, 'duvod', 'data');
  end if;
  select * into s from tenis.stav for update;
  if s.verze is distinct from p_verze then
    return jsonb_build_object('ok', false, 'duvod', 'verze', 'verze', s.verze, 'data', s.data);
  end if;
  insert into tenis.zalohy values (current_date, s.verze, s.data) on conflict do nothing;
  delete from tenis.zalohy where den < current_date - 90;
  update tenis.stav set verze = s.verze + 1, data = p_data, zmeneno = now() where id = 1;
  return jsonb_build_object('ok', true, 'verze', s.verze + 1);
end $$;

-- Změna hesla odhlásí všechna ostatní zařízení.
create function public.tenis_zmen_heslo(p_token text, p_stare text, p_nove text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v text;
begin
  if not tenis.prihlasen(p_token) then return jsonb_build_object('ok', false, 'duvod', 'prihlaseni'); end if;
  if length(coalesce(p_nove, '')) < 8 or octet_length(p_nove) > 72 then return jsonb_build_object('ok', false, 'duvod', 'kratke'); end if;
  v := tenis.over_heslo(p_stare);
  if v <> 'ok' then return jsonb_build_object('ok', false, 'duvod', v); end if;
  update tenis.spravce set heslo = extensions.crypt(p_nove, extensions.gen_salt('bf', 10)) where id = 1;
  delete from tenis.prihlaseni where token <> extensions.digest(p_token, 'sha256');
  return jsonb_build_object('ok', true);
end $$;

-- Fotky na kartách turnajů. V datech turnaje je jen id, takže se stav nenafoukne.
create table tenis.fotky (id text primary key check (id ~ '^[a-z0-9]{8,40}$'), data text not null, vlozeno timestamptz not null default now());
alter table tenis.fotky enable row level security;
revoke all on tenis.fotky from public, anon, authenticated;

create function public.tenis_fotka(p_id text) returns text
language sql stable security definer set search_path = '' as $$
  select data from tenis.fotky where id = p_id;
$$;

-- Fotky, které už na žádné kartě nejsou, se po 90 dnech uklidí stejně jako zálohy.
create function public.tenis_fotka_uloz(p_token text, p_id text, p_data text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not tenis.prihlasen(p_token) then return jsonb_build_object('ok', false, 'duvod', 'prihlaseni'); end if;
  if coalesce(p_id, '') !~ '^[a-z0-9]{8,40}$' or octet_length(coalesce(p_data, '')) not between 100 and 700000
     or p_data !~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+=*$' then
    return jsonb_build_object('ok', false, 'duvod', 'data');
  end if;
  delete from tenis.fotky f where f.vlozeno < now() - interval '90 days' and not exists (
    select 1 from tenis.stav s, jsonb_array_elements(s.data -> 'tournaments') t where t -> 'photo' ->> 'id' = f.id);
  insert into tenis.fotky (id, data) values (p_id, p_data) on conflict (id) do nothing;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.tenis_fotka(text), public.tenis_fotka_uloz(text, text, text) from public;
grant execute on function public.tenis_fotka(text), public.tenis_fotka_uloz(text, text, text) to anon, authenticated;

revoke all on function tenis.prihlasen(text), tenis.over_heslo(text) from public, anon, authenticated;
revoke all on function public.tenis_nacti(int), public.tenis_prihlasit(text), public.tenis_odhlasit(text),
  public.tenis_uloz(text, int, jsonb), public.tenis_zmen_heslo(text, text, text) from public;
grant execute on function public.tenis_nacti(int), public.tenis_prihlasit(text), public.tenis_odhlasit(text),
  public.tenis_uloz(text, int, jsonb), public.tenis_zmen_heslo(text, text, text) to anon, authenticated;
