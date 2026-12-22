create table public.pnu_bootcamp_demo_students
  (like public.pnu_bootcamp_students including defaults including constraints including indexes);

alter table public.pnu_bootcamp_demo_students enable row level security;
revoke all on public.pnu_bootcamp_demo_students from public, anon, authenticated;
grant select, delete on public.pnu_bootcamp_demo_students to authenticated;
grant insert (id, record), update (record) on public.pnu_bootcamp_demo_students to authenticated;

create policy pnu_bootcamp_demo_read on public.pnu_bootcamp_demo_students
  for select to authenticated using ((select pnu_bootcamp_private.can_access()));
create policy pnu_bootcamp_demo_insert on public.pnu_bootcamp_demo_students
  for insert to authenticated with check ((select pnu_bootcamp_private.can_access()));
create policy pnu_bootcamp_demo_update on public.pnu_bootcamp_demo_students
  for update to authenticated
  using ((select pnu_bootcamp_private.can_access()))
  with check ((select pnu_bootcamp_private.can_access()));
create policy pnu_bootcamp_demo_delete on public.pnu_bootcamp_demo_students
  for delete to authenticated using ((select pnu_bootcamp_private.can_access()));

create trigger pnu_bootcamp_demo_student_revision
before update on public.pnu_bootcamp_demo_students
for each row execute function pnu_bootcamp_private.set_student_revision();

create function public.pnu_bootcamp_save_demo_students(changes jsonb)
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
      insert into public.pnu_bootcamp_demo_students as student (id, record)
        values (incoming.id, incoming.record)
        on conflict (id) do nothing
        returning student.revision into saved_revision;
    else
      update public.pnu_bootcamp_demo_students as student set record = incoming.record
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
revoke all on function public.pnu_bootcamp_save_demo_students(jsonb) from public, anon, authenticated;
grant execute on function public.pnu_bootcamp_save_demo_students(jsonb) to authenticated;
