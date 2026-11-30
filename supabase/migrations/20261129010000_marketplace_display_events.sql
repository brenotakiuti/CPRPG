-- Reliable recipient-specific Marketplace close notifications.
create table if not exists public.marketplace_display_events (
 id bigint generated always as identity primary key,
 display_id uuid not null references public.marketplace_displays(id) on delete cascade,
 character_id uuid not null references public.characters(id) on delete cascade,
 event_type text not null check (event_type in ('closed')),
 created_at timestamptz not null default now()
);
create index if not exists marketplace_display_events_character_idx on public.marketplace_display_events(character_id,id);
alter table public.marketplace_display_events enable row level security;
revoke all on public.marketplace_display_events from anon,authenticated;
grant select on public.marketplace_display_events to authenticated;
drop policy if exists "marketplace player reads own display events" on public.marketplace_display_events;
create policy "marketplace player reads own display events"
 on public.marketplace_display_events for select to authenticated
 using (exists (select 1 from public.characters ch where ch.id=character_id and ch.player_id=(select auth.uid())));

create or replace function public.marketplace_emit_display_closed()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
 if old.active and not new.active then
  insert into public.marketplace_display_events(display_id,character_id,event_type)
  select new.id,r.character_id,'closed'
  from public.marketplace_display_recipients r where r.display_id=new.id;
 end if;
 return new;
end; $$;
drop trigger if exists marketplace_display_closed_event on public.marketplace_displays;
create trigger marketplace_display_closed_event
 after update of active on public.marketplace_displays
 for each row execute function public.marketplace_emit_display_closed();

do $$
begin
 if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='marketplace_display_events') then
  alter publication supabase_realtime add table public.marketplace_display_events;
 end if;
end $$;
