-- Atomically remove an owned item from marketplace displays before deleting it.
-- Existing inventory/other protected references are intentionally NOT deleted.
create or replace function public.marketplace_delete_owned_item(p_item_id uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not exists (
   select 1 from public.items i where i.id=p_item_id and i.gm_id=auth.uid()
 ) then raise exception 'Item not found or unauthorized'; end if;

 -- Prevent removing items from displays belonging to other GMs.
 if exists (
   select 1 from public.marketplace_display_items di
   join public.marketplace_displays d on d.id=di.display_id
   join public.campaigns c on c.id=d.campaign_id
   where di.item_id=p_item_id and c.gm_id is distinct from auth.uid()
 ) then raise exception 'Item is referenced by another GM''s display'; end if;

 -- Do not destroy player-owned items or other references silently.
 if exists(select 1 from public.character_inventory where item_id=p_item_id) then
   raise exception 'Item is held in a character inventory. Remove or replace those inventory entries before deleting it';
 end if;
 if exists(select 1 from public.marketplace_item_variants where base_item_id=p_item_id) then
   raise exception 'Item has campaign variants. Delete those variants first';
 end if;

 delete from public.marketplace_display_items where item_id=p_item_id;
 -- Catalog membership and the variant's own mapping have ON DELETE CASCADE.
 delete from public.items where id=p_item_id and gm_id=auth.uid();
 if not found then raise exception 'Item not found or unauthorized'; end if;
end;$$;
revoke all on function public.marketplace_delete_owned_item(uuid) from public,anon,authenticated;
grant execute on function public.marketplace_delete_owned_item(uuid) to authenticated;
