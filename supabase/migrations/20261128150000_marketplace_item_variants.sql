-- Campaign variants are ordinary items with a campaign-scoped origin mapping.
-- Apply in Supabase SQL Editor before using Create Variant.
create table if not exists public.marketplace_item_variants (
 item_id uuid primary key references public.items(id) on delete cascade,
 base_item_id uuid not null references public.items(id) on delete restrict,
 campaign_id uuid not null references public.campaigns(id) on delete cascade,
 created_at timestamptz not null default now(),
 check (item_id <> base_item_id)
);
create index if not exists marketplace_item_variants_campaign_idx on public.marketplace_item_variants(campaign_id);
alter table public.marketplace_item_variants enable row level security;
drop policy if exists "GM reads campaign variants" on public.marketplace_item_variants;
create policy "GM reads campaign variants" on public.marketplace_item_variants
 for select to authenticated using (exists (
 select 1 from public.campaigns c where c.id=marketplace_item_variants.campaign_id and c.gm_id=auth.uid()
));
drop policy if exists "GM deletes campaign variants" on public.marketplace_item_variants;
create policy "GM deletes campaign variants" on public.marketplace_item_variants
 for delete to authenticated using (exists (
 select 1 from public.campaigns c where c.id=marketplace_item_variants.campaign_id and c.gm_id=auth.uid()
));
-- SECURITY DEFINER is required to clone globally read-only items while preserving the original.
create or replace function public.marketplace_create_item_variant(p_campaign_id uuid,p_base_item_id uuid)
returns uuid language plpgsql security definer set search_path=''
as $$
declare v_item public.items%rowtype;v_id uuid;
begin
 if auth.uid() is null or not exists(select 1 from public.campaigns c where c.id=p_campaign_id and c.gm_id=auth.uid()) then
  raise exception 'GM access required';
 end if;
 select * into v_item from public.items where id=p_base_item_id;
 if not found then raise exception 'Original item not found'; end if;
 if exists(select 1 from public.marketplace_item_variants v where v.item_id=p_base_item_id) then
  raise exception 'Create variants from original items, not from other variants';
 end if;
 insert into public.items(gm_id,name,description,category,rarity,price,properties,is_iconic)
 values(auth.uid(),v_item.name,v_item.description,v_item.category,v_item.rarity,v_item.price,v_item.properties,v_item.is_iconic)
 returning id into v_id;
 insert into public.marketplace_item_variants(item_id,base_item_id,campaign_id)
 values(v_id,p_base_item_id,p_campaign_id);
 return v_id;
end;$$;
revoke execute on function public.marketplace_create_item_variant(uuid,uuid) from public,anon;
grant execute on function public.marketplace_create_item_variant(uuid,uuid) to authenticated;
-- Keep a variant scoped to its campaign for GM reads and writes.
-- Item RLS remains enforced separately; callers must not use the global item list to expose variants to other campaigns.
