-- Night City Marketplace: GM-owned, campaign-scoped reusable catalogs.
-- Apply in Supabase SQL Editor before testing catalog persistence.
create table if not exists public.marketplace_catalogs (
 id uuid primary key default gen_random_uuid(),
 campaign_id uuid not null references public.campaigns(id) on delete cascade,
 name text not null check (length(btrim(name)) between 1 and 80),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(id,campaign_id)
);
create index if not exists marketplace_catalogs_campaign_idx on public.marketplace_catalogs(campaign_id);
create table if not exists public.marketplace_catalog_items (
 catalog_id uuid not null references public.marketplace_catalogs(id) on delete cascade,
 item_id uuid not null references public.items(id) on delete cascade,
 primary key(catalog_id,item_id)
);
alter table public.marketplace_catalogs enable row level security;
alter table public.marketplace_catalog_items enable row level security;
drop policy if exists "GM manages campaign catalogs" on public.marketplace_catalogs;
create policy "GM manages campaign catalogs" on public.marketplace_catalogs
 for all to authenticated
 using (exists(select 1 from public.campaigns c where c.id=marketplace_catalogs.campaign_id and c.gm_id=auth.uid()))
 with check (exists(select 1 from public.campaigns c where c.id=marketplace_catalogs.campaign_id and c.gm_id=auth.uid()));
drop policy if exists "GM reads catalog items" on public.marketplace_catalog_items;
create policy "GM reads catalog items" on public.marketplace_catalog_items
 for select to authenticated
 using (exists(select 1 from public.marketplace_catalogs mc join public.campaigns c on c.id=mc.campaign_id
 where mc.id=marketplace_catalog_items.catalog_id and c.gm_id=auth.uid()));
-- Item membership changes go through one atomic RPC, never partial browser writes.
create or replace function public.marketplace_save_catalog(
 p_campaign_id uuid, p_catalog_id uuid, p_name text, p_item_ids uuid[]
) returns uuid language plpgsql security invoker set search_path=''
as $$
declare v_id uuid;
begin
 if not exists(select 1 from public.campaigns c where c.id=p_campaign_id and c.gm_id=auth.uid()) then
  raise exception 'GM access required';
 end if;
 if p_name is null or length(btrim(p_name)) not between 1 and 80 then
  raise exception 'Catalog name must be 1 to 80 characters';
 end if;
 if p_item_ids is null then raise exception 'Item selection required'; end if;
 if exists(select 1 from unnest(p_item_ids) id where not exists(select 1 from public.items i where i.id=id)) then
  raise exception 'Invalid item in catalog';
 end if;
 if p_catalog_id is null then
  insert into public.marketplace_catalogs(campaign_id,name) values(p_campaign_id,btrim(p_name)) returning id into v_id;
 else
  update public.marketplace_catalogs set name=btrim(p_name),updated_at=now()
  where id=p_catalog_id and campaign_id=p_campaign_id returning id into v_id;
  if v_id is null then raise exception 'Catalog not found'; end if;
 end if;
 delete from public.marketplace_catalog_items where catalog_id=v_id;
 insert into public.marketplace_catalog_items(catalog_id,item_id)
 select v_id, x from (select distinct unnest(p_item_ids) as x) s;
 return v_id;
end;$$;
-- RPC needs write access to memberships, restricted to the owning GM.
drop policy if exists "GM writes catalog items" on public.marketplace_catalog_items;
create policy "GM writes catalog items" on public.marketplace_catalog_items
 for all to authenticated
 using (exists(select 1 from public.marketplace_catalogs mc join public.campaigns c on c.id=mc.campaign_id
 where mc.id=marketplace_catalog_items.catalog_id and c.gm_id=auth.uid()))
 with check (exists(select 1 from public.marketplace_catalogs mc join public.campaigns c on c.id=mc.campaign_id
 where mc.id=marketplace_catalog_items.catalog_id and c.gm_id=auth.uid()));
revoke execute on function public.marketplace_save_catalog(uuid,uuid,text,uuid[]) from public,anon;
grant execute on function public.marketplace_save_catalog(uuid,uuid,text,uuid[]) to authenticated;
