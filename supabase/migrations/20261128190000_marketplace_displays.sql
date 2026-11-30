-- Catalog displays are sessions, not vendor profiles.
create table if not exists public.marketplace_displays (
 id uuid primary key default gen_random_uuid(),
 campaign_id uuid not null references public.campaigns(id) on delete cascade,
 catalog_id uuid not null references public.marketplace_catalogs(id) on delete cascade,
 mode text not null check(mode in ('manual','automatic')),
 active boolean not null default true,
 created_at timestamptz not null default now()
);
create table if not exists public.marketplace_display_recipients (
 display_id uuid not null references public.marketplace_displays(id) on delete cascade,
 character_id uuid not null references public.characters(id) on delete cascade,
 primary key(display_id,character_id)
);
create table if not exists public.marketplace_display_items (
 display_id uuid not null references public.marketplace_displays(id) on delete cascade,
 item_id uuid not null references public.items(id),
 price numeric(12,2) not null check(price>=0),
 stock integer check(stock is null or stock>=0),
 primary key(display_id,item_id)
);
alter table public.marketplace_displays enable row level security;
alter table public.marketplace_display_recipients enable row level security;
alter table public.marketplace_display_items enable row level security;
revoke all on public.marketplace_displays,public.marketplace_display_recipients,public.marketplace_display_items from anon,authenticated;

create or replace function public.marketplace_show_display(p_campaign_id uuid,p_catalog_id uuid,p_mode text,p_recipients uuid[],p_limited boolean default false,p_stock integer default 10,p_price_multiplier numeric default 1)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid;
begin
 if not exists(select 1 from public.campaigns where id=p_campaign_id and gm_id=auth.uid()) then raise exception 'GM access required'; end if;
 if not exists(select 1 from public.marketplace_catalogs where id=p_catalog_id and campaign_id=p_campaign_id) then raise exception 'Invalid catalog'; end if;
 if p_mode not in ('manual','automatic') or p_mode is null then raise exception 'Invalid mode'; end if;
 if p_recipients is null or cardinality(p_recipients)=0 or exists(select 1 from unnest(p_recipients) x where not exists(select 1 from public.characters where id=x and campaign_id=p_campaign_id)) then raise exception 'Invalid recipients'; end if;
 if p_price_multiplier is null or p_price_multiplier<0 or p_price_multiplier>100 then raise exception 'Invalid multiplier'; end if;
 if p_limited and (p_stock is null or p_stock<0) then raise exception 'Invalid stock'; end if;
 insert into public.marketplace_displays(campaign_id,catalog_id,mode) values(p_campaign_id,p_catalog_id,p_mode) returning id into v_id;
 insert into public.marketplace_display_recipients(display_id,character_id) select v_id,x from (select distinct unnest(p_recipients) x) r;
 insert into public.marketplace_display_items(display_id,item_id,price,stock)
 select v_id,ci.item_id,round(coalesce(i.price,0)*p_price_multiplier,2),case when p_limited then p_stock else null end
 from public.marketplace_catalog_items ci join public.items i on i.id=ci.item_id where ci.catalog_id=p_catalog_id;
 return v_id;
end;$$;
create or replace function public.marketplace_close_display(p_display_id uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
 update public.marketplace_displays d set active=false where d.id=p_display_id and exists(select 1 from public.campaigns c where c.id=d.campaign_id and c.gm_id=auth.uid());
 if not found then raise exception 'Display not found or unauthorized'; end if;
end;$$;
create or replace function public.marketplace_gm_displays(p_campaign_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.campaigns where id=p_campaign_id and gm_id=auth.uid()) then raise exception 'GM access required'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',d.id,'name',c.name,'mode',d.mode,'created_at',d.created_at,'recipients',(select string_agg(ch.name,', ' order by ch.name) from public.marketplace_display_recipients r join public.characters ch on ch.id=r.character_id where r.display_id=d.id)) order by d.created_at desc)
 from public.marketplace_displays d join public.marketplace_catalogs c on c.id=d.catalog_id where d.campaign_id=p_campaign_id and d.active),'[]'::jsonb);
end;$$;
create or replace function public.marketplace_player_displays(p_character_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.characters where id=p_character_id and player_id=auth.uid()) then raise exception 'Character access required'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',d.id,'name',c.name,'mode',d.mode,'items',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'name',i.name,'category',i.category,'rarity',i.rarity,'description',i.description,'properties',i.properties,'price',case when d.mode='automatic' then di.price else null end,'stock',case when d.mode='automatic' then di.stock else null end) order by i.name) from public.marketplace_display_items di join public.items i on i.id=di.item_id where di.display_id=d.id),'[]'::jsonb)) order by d.created_at desc)
 from public.marketplace_displays d join public.marketplace_catalogs c on c.id=d.catalog_id join public.marketplace_display_recipients r on r.display_id=d.id
 where r.character_id=p_character_id and d.active),'[]'::jsonb);
end;$$;
create or replace function public.marketplace_purchase(p_character_id uuid,p_display_id uuid,p_item_id uuid,p_quantity integer)
returns void language plpgsql security definer set search_path='' as $$
declare v_price numeric;v_stock integer;v_balance numeric;v_campaign uuid;v_total numeric;
begin
 if p_quantity is null or p_quantity<1 or p_quantity>100 then raise exception 'Invalid quantity'; end if;
 select ch.campaign_id,ch.balance into v_campaign,v_balance from public.characters ch where ch.id=p_character_id and ch.player_id=auth.uid() for update;
 if v_campaign is null then raise exception 'Character access required'; end if;
 if not exists(select 1 from public.marketplace_displays d join public.marketplace_display_recipients r on r.display_id=d.id
 where d.id=p_display_id and d.campaign_id=v_campaign and d.active and d.mode='automatic' and r.character_id=p_character_id) then raise exception 'Shop unavailable'; end if;
 select price,stock into v_price,v_stock from public.marketplace_display_items where display_id=p_display_id and item_id=p_item_id for update;
 if not found then raise exception 'Item unavailable'; end if;
 if v_stock is not null and v_stock<p_quantity then raise exception 'Out of stock'; end if;
 v_total:=v_price*p_quantity;
 if v_balance<v_total then raise exception 'Insufficient funds'; end if;
 update public.characters set balance=balance-v_total where id=p_character_id;
 if v_stock is not null then update public.marketplace_display_items set stock=stock-p_quantity where display_id=p_display_id and item_id=p_item_id; end if;
 -- Inventory uses the existing character_inventory table; weapons are separate instances.
 if (select category from public.items where id=p_item_id)='Weapon' then
  insert into public.character_inventory(character_id,item_id,quantity)
  select p_character_id,p_item_id,1 from generate_series(1,p_quantity);
 else
  insert into public.character_inventory(character_id,item_id,quantity)
  values(p_character_id,p_item_id,p_quantity);
 end if;
end;$$;
revoke all on function public.marketplace_show_display(uuid,uuid,text,uuid[],boolean,integer,numeric),public.marketplace_close_display(uuid),public.marketplace_gm_displays(uuid),public.marketplace_player_displays(uuid),public.marketplace_purchase(uuid,uuid,uuid,integer) from public,anon,authenticated;
grant execute on function public.marketplace_show_display(uuid,uuid,text,uuid[],boolean,integer,numeric),public.marketplace_close_display(uuid),public.marketplace_gm_displays(uuid),public.marketplace_player_displays(uuid),public.marketplace_purchase(uuid,uuid,uuid,integer) to authenticated;
