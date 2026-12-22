create schema if not exists pnu_bootcamp_private;
revoke all on schema pnu_bootcamp_private from public, anon, authenticated;
grant usage on schema pnu_bootcamp_private to authenticated;

create table pnu_bootcamp_private.faculty (
  email text primary key check (email = lower(btrim(email)) and position('@' in email) > 1),
  added_at timestamptz not null default now()
);
alter table pnu_bootcamp_private.faculty enable row level security;
revoke all on pnu_bootcamp_private.faculty from public, anon, authenticated;

create function pnu_bootcamp_private.can_access()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from auth.users as account
    join pnu_bootcamp_private.faculty as faculty on faculty.email = lower(account.email)
    where account.id = (select auth.uid())
      and account.email_confirmed_at is not null
      and not account.is_anonymous
  );
$$;
revoke all on function pnu_bootcamp_private.can_access() from public, anon, authenticated;
grant execute on function pnu_bootcamp_private.can_access() to authenticated;

create function public.pnu_bootcamp_can_access()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$ select pnu_bootcamp_private.can_access() $$;
revoke all on function public.pnu_bootcamp_can_access() from public, anon, authenticated;
grant execute on function public.pnu_bootcamp_can_access() to authenticated;

create table public.pnu_bootcamp_students (
  id text primary key check (length(id) between 1 and 100),
  record jsonb not null check (
    jsonb_typeof(record) = 'object'
    and (record ->> 'id') is not distinct from id
    and jsonb_typeof(record -> 'name') is not distinct from 'string'
  ),
  revision bigint not null default 1 check (revision >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid()
);
alter table public.pnu_bootcamp_students enable row level security;
revoke all on public.pnu_bootcamp_students from public, anon, authenticated;
grant select on public.pnu_bootcamp_students to authenticated;
grant insert (id, record), update (record) on public.pnu_bootcamp_students to authenticated;

create policy pnu_bootcamp_faculty_read on public.pnu_bootcamp_students
  for select to authenticated using ((select pnu_bootcamp_private.can_access()));
create policy pnu_bootcamp_faculty_insert on public.pnu_bootcamp_students
  for insert to authenticated with check ((select pnu_bootcamp_private.can_access()));
create policy pnu_bootcamp_faculty_update on public.pnu_bootcamp_students
  for update to authenticated
  using ((select pnu_bootcamp_private.can_access()))
  with check ((select pnu_bootcamp_private.can_access()));

create function pnu_bootcamp_private.set_student_revision()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.revision := old.revision + 1;
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end;
$$;
revoke all on function pnu_bootcamp_private.set_student_revision() from public, anon, authenticated;

create trigger pnu_bootcamp_student_revision
before update on public.pnu_bootcamp_students
for each row execute function pnu_bootcamp_private.set_student_revision();

create function public.pnu_bootcamp_save_students(changes jsonb)
returns table (student_id text, student_revision bigint)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  incoming record;
  saved_revision bigint;
begin
  if not pnu_bootcamp_private.can_access() then
    raise exception 'PNU_BOOTCAMP_ACCESS_DENIED' using errcode = '42501';
  end if;

  if jsonb_typeof(changes) is distinct from 'array' or jsonb_array_length(changes) > 1000 then
    raise exception 'PNU_BOOTCAMP_INVALID_CHANGES' using errcode = '22023';
  end if;

  for incoming in
    select * from jsonb_to_recordset(changes) as item(id text, record jsonb, expected_revision bigint)
    order by item.id
  loop
    if incoming.expected_revision is null or incoming.expected_revision < 0 then
      raise exception 'PNU_BOOTCAMP_INVALID_REVISION' using errcode = '22023';
    end if;

    if incoming.expected_revision = 0 then
      insert into public.pnu_bootcamp_students as student (id, record)
        values (incoming.id, incoming.record)
        on conflict (id) do nothing
        returning student.revision into saved_revision;
    else
      update public.pnu_bootcamp_students as student set record = incoming.record
      where student.id = incoming.id and student.revision = incoming.expected_revision
      returning student.revision into saved_revision;
    end if;

    if not found then
      raise exception 'PNU_BOOTCAMP_STUDENT_CONFLICT' using errcode = '40001';
    end if;

    return query select incoming.id, saved_revision;
  end loop;
end;
$$;
revoke all on function public.pnu_bootcamp_save_students(jsonb) from public, anon, authenticated;
grant execute on function public.pnu_bootcamp_save_students(jsonb) to authenticated;
