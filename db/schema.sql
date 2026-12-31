-- Nicki's Planner storage. Safe to run more than once.
-- One table holds every record as JSON, stamped with a per-person revision number, so a device can
-- ask for "everything since revision N" in one indexed read.

create table if not exists planner_owner (
  id text primary key,
  rev bigint not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists planner_item (
  owner_id text not null references planner_owner (id),
  kind text not null check (kind in ('area', 'project', 'task', 'calendar', 'event')),
  id text not null,
  data jsonb, -- null marks a deletion, so other devices learn about it
  rev bigint not null,
  updated_at timestamptz not null default now(),
  primary key (owner_id, kind, id)
);

create index if not exists planner_item_since on planner_item (owner_id, rev);

create or replace function planner_pull(p_owner text, p_since bigint) returns jsonb language sql stable as $$
  with owner as (
    select coalesce((select rev from planner_owner where id = p_owner), 0) as rev
  ), nearest as (
    select kind, id, rev, data from planner_item
    where owner_id = p_owner and rev > p_since and (p_since > 0 or data is not null)
    order by rev limit 1001
  ), sized as (
    select *, row_number() over (order by rev) as n, sum(coalesce(octet_length(data::text), 0)) over (order by rev) as bytes from nearest
  ), page as (
    -- Keeps a reply under Vercel's 4.5 MB limit.
    select * from sized where n <= 1000 and (bytes <= 3000000 or n = 1)
  ), size as (
    select (select count(*) from page) < (select count(*) from nearest) as more
  )
  select jsonb_build_object(
    'more', size.more,
    'rev', case when size.more then (select max(rev) from page) else owner.rev end,
    'rows', coalesce((select jsonb_agg(jsonb_build_object('kind', kind, 'id', id, 'rev', rev, 'data', data) order by rev) from page), '[]'::jsonb)
  ) from owner, size;
$$;

create or replace function planner_push(p_owner text, p_changes jsonb) returns jsonb language plpgsql as $$
declare
  c jsonb;
  incoming jsonb;
  saved planner_item;
  next_rev bigint;
  results jsonb := '[]'::jsonb;
begin
  insert into planner_owner (id) values (p_owner) on conflict do nothing;
  -- The lock makes one person's devices take turns, so revisions are never seen out of order.
  select rev into next_rev from planner_owner where id = p_owner for update;

  for c in select value from jsonb_array_elements(p_changes) loop
    incoming := nullif(c -> 'data', 'null'::jsonb);
    select * into saved from planner_item where owner_id = p_owner and kind = c ->> 'kind' and id = c ->> 'id';
    if found and saved.data is not distinct from incoming then
      results := results || jsonb_build_object('kind', saved.kind, 'id', saved.id, 'ok', true, 'rev', saved.rev);
    elsif found and saved.rev > (c ->> 'base')::bigint then
      results := results || jsonb_build_object('kind', saved.kind, 'id', saved.id, 'ok', false, 'rev', saved.rev, 'data', saved.data);
    else
      next_rev := next_rev + 1;
      insert into planner_item (owner_id, kind, id, data, rev) values (p_owner, c ->> 'kind', c ->> 'id', incoming, next_rev)
      on conflict (owner_id, kind, id) do update set data = excluded.data, rev = excluded.rev, updated_at = now();
      results := results || jsonb_build_object('kind', c ->> 'kind', 'id', c ->> 'id', 'ok', true, 'rev', next_rev);
    end if;
  end loop;

  update planner_owner set rev = next_rev where id = p_owner;
  return results;
end;
$$;
