-- Enable scoped Realtime change notifications for Marketplace displays.
-- The client fetches full catalog details through the existing authorized RPC.
-- Policies below only expose rows needed to notify a recipient of a change.

create policy "marketplace recipient can observe own assignment"
on public.marketplace_display_recipients for select to authenticated
using (
 character_id in (select id from public.characters where player_id=auth.uid())
 or exists (
  select 1 from public.marketplace_displays d
  join public.campaigns c on c.id=d.campaign_id
  where d.id=display_id and c.gm_id=auth.uid()
 )
);

create policy "marketplace recipient can observe display status"
on public.marketplace_displays for select to authenticated
using (
 exists (
  select 1 from public.marketplace_display_recipients r
  join public.characters ch on ch.id=r.character_id
  where r.display_id=id and ch.player_id=auth.uid()
 )
 or exists(select 1 from public.campaigns c where c.id=campaign_id and c.gm_id=auth.uid())
);

create policy "marketplace recipient can observe automated stock"
on public.marketplace_display_items for select to authenticated
using (
 exists (
  select 1 from public.marketplace_displays d
  join public.marketplace_display_recipients r on r.display_id=d.id
  join public.characters ch on ch.id=r.character_id
  where d.id=display_id and d.mode='automatic' and ch.player_id=auth.uid()
 )
 or exists (
  select 1 from public.marketplace_displays d
  join public.campaigns c on c.id=d.campaign_id
  where d.id=display_id and c.gm_id=auth.uid()
 )
);

grant select on public.marketplace_display_recipients, public.marketplace_displays, public.marketplace_display_items to authenticated;

do $$
declare v_table text;
begin
 foreach v_table in array array['marketplace_display_recipients','marketplace_displays','marketplace_display_items']
 loop
  if not exists (
   select 1 from pg_publication_tables
   where pubname='supabase_realtime' and schemaname='public' and tablename=v_table
  ) then
   execute format('alter publication supabase_realtime add table public.%I',v_table);
  end if;
 end loop;
end $$;
