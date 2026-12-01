import { rarityColor } from './itemRarity';
import { useEffect, useMemo, useState } from 'react';
import { BookOpen, Boxes, Monitor, Search, Plus, Trash2, ShoppingCart, Package, Info, X } from 'lucide-react';
import { supabase } from './supabase';
import './NightCityMarketplace.css';
import MarketplaceItemLibrary from './MarketplaceItemLibrary';
import MarketplaceDisplays from './MarketplaceDisplays';

type Item = { id:string; gm_id?:string|null; name:string; category:string; rarity:string; price:number|null; description:string|null; properties:Record<string,unknown>|null };
type CatalogType = 'general' | 'ripperdoc' | 'restaurant';
type Draft = { id:string; name:string; catalogType:CatalogType; savedCatalogType:CatalogType; itemIds:string[]; persisted:boolean; savedName:string; savedItemIds:string[] };
const isDirty=(d:Draft)=>!d.persisted||d.name!==d.savedName||d.catalogType!==d.savedCatalogType||[...d.itemIds].sort().join('|')!==[...d.savedItemIds].sort().join('|');
export default function NightCityMarketplace({campaignName,campaignId}:{campaignName:string;campaignId:string}){
 const tabKey='marketplace-tab:'+campaignId;
 const [tab,setTab]=useState<'catalogs'|'items'|'displays'>(()=>{
  const saved=sessionStorage.getItem(tabKey);
  return saved==='items'||saved==='displays'?saved:'catalogs';
 });
 const [inspect,setInspect]=useState<Item|null>(null);
 const [variantIds,setVariantIds]=useState<Set<string>>(new Set());
 const [itemRevision,setItemRevision]=useState(0);
 const selectTab=(next:'catalogs'|'items'|'displays')=>{
  if(next===tab)return;
  window.history.pushState({...window.history.state,marketplaceTab:next},'');
  setTab(next);setInspect(null);
 };
 useEffect(()=>{
  sessionStorage.setItem(tabKey,tab);
 },[tabKey,tab]);
 useEffect(()=>{
  window.history.replaceState({...window.history.state,marketplaceTab:tab},'');
  const onPop=(event:PopStateEvent)=>{
   const next=event.state?.marketplaceTab;
   if(next==='catalogs'||next==='items'||next==='displays'){setTab(next);setInspect(null);}
  };
  window.addEventListener('popstate',onPop);
  return()=>window.removeEventListener('popstate',onPop);
 },[]);
 useEffect(()=>{
  void supabase.from('marketplace_item_variants').select('item_id').eq('campaign_id',campaignId).then(({data})=>setVariantIds(new Set((data??[]).map(row=>row.item_id))));
 },[campaignId,itemRevision]);

 const [items,setItems]=useState<Item[]>([]);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState('');
 const [query,setQuery]=useState('');
 const [category,setCategory]=useState('All');
 const [drafts,setDrafts]=useState<Draft[]>([]);
 const [active,setActive]=useState<string|null>(null);
 const [editing,setEditing]=useState(false);
 const [saving,setSaving]=useState(false);
 const [catalogLoading,setCatalogLoading]=useState(true);
 const [notice,setNotice]=useState('');
 const dirty=drafts.some(isDirty);
 useEffect(()=>{
  const warn=(event:BeforeUnloadEvent)=>{if(dirty){event.preventDefault();event.returnValue='';}};
  window.addEventListener('beforeunload',warn);
  return()=>window.removeEventListener('beforeunload',warn);
 },[dirty]);
 useEffect(()=>{
  let alive=true;
  void (async()=>{
   const {data:catalogs,error:catalogError}=await supabase.from('marketplace_catalogs').select('id,name,catalog_type').eq('campaign_id',campaignId).order('created_at');
   if(!alive)return;
   if(catalogError){setError('Unable to load saved catalogs: '+catalogError.message);setCatalogLoading(false);return;}
   const ids=(catalogs??[]).map(c=>c.id);
   const {data:memberships,error:memberError}=ids.length?await supabase.from('marketplace_catalog_items').select('catalog_id,item_id').in('catalog_id',ids):{data:[],error:null};
   if(!alive)return;
   if(memberError){setError('Unable to load catalog items: '+memberError.message);setCatalogLoading(false);return;}
   setDrafts((catalogs??[]).map(c=>{
    const itemIds=(memberships??[]).filter(m=>m.catalog_id===c.id).map(m=>m.item_id);
    return {id:c.id,name:c.name,catalogType:(c.catalog_type??'general') as CatalogType,savedCatalogType:(c.catalog_type??'general') as CatalogType,itemIds,persisted:true,savedName:c.name,savedItemIds:[...itemIds]};
   }));
   setCatalogLoading(false);
  })();
  return()=>{alive=false};
 },[campaignId]);
 const canLeave=()=>!selected||!isDirty(selected)||window.confirm('This catalog has unsaved changes. Discard them?');
 const selectCatalog=(id:string)=>{
  if(id===active)return;
  if(!canLeave())return;
  if(selected&&!selected.persisted)setDrafts(old=>old.filter(d=>d.id!==selected.id));
  else if(selected&&isDirty(selected))update({...selected,name:selected.savedName,itemIds:[...selected.savedItemIds],catalogType:selected.savedCatalogType});
  setActive(id);setEditing(false);setNotice('');window.dispatchEvent(new Event('marketplace-catalog-updated'));
 };
 const discard=()=>{
  if(!selected||!window.confirm('Discard all unsaved changes to this catalog?'))return;
  if(!selected.persisted){setDrafts(old=>old.filter(d=>d.id!==selected.id));setActive(null);}
  else update({...selected,name:selected.savedName,itemIds:[...selected.savedItemIds]});
  setEditing(false);setNotice('');
 };
 const save=async()=>{
  if(!selected||saving)return;
  if(!selected.name.trim()){setNotice('Catalog name cannot be empty.');return;}
  setSaving(true);setNotice('');
  const {data,error:saveError}=await supabase.rpc('marketplace_save_catalog',{
   p_campaign_id:campaignId,p_catalog_id:selected.persisted?selected.id:null,
   p_name:selected.name.trim(),p_item_ids:selected.itemIds
  });
  setSaving(false);
  if(saveError){setNotice('Save failed: '+saveError.message);return;}
  const newId=String(data);
  const {error:typeError}=await supabase.rpc('marketplace_set_catalog_type',{p_campaign_id:campaignId,p_catalog_id:newId,p_catalog_type:selected.catalogType});
  if(typeError){setNotice('Catalog items saved, but catalog type could not be saved: '+typeError.message);return;}
  setDrafts(old=>old.map(d=>d.id===selected.id?{...d,id:newId,name:selected.name.trim(),persisted:true,savedName:selected.name.trim(),savedCatalogType:selected.catalogType,savedItemIds:[...selected.itemIds]}:d));
  setActive(newId);setEditing(false);setNotice('Catalog saved.');window.dispatchEvent(new Event('marketplace-catalog-updated'));
 };
 const remove=async()=>{
  if(!selected||saving)return;
  if(!window.confirm(selected.persisted?'Permanently delete this saved catalog?':'Discard this unsaved catalog?'))return;
  if(selected.persisted){
   const {error:deleteError}=await supabase.from('marketplace_catalogs').delete().eq('id',selected.id).eq('campaign_id',campaignId);
   if(deleteError){setNotice('Delete failed: '+deleteError.message);return;}
  }
  setDrafts(old=>old.filter(d=>d.id!==selected.id));setActive(null);sessionStorage.removeItem('marketplace-catalog:'+campaignId);setEditing(false);setNotice('');window.dispatchEvent(new Event('marketplace-catalog-updated'));
 };
 useEffect(()=>{
  let alive=true;
  void supabase.from('items').select('id,gm_id,name,category,rarity,price,description,properties').order('name').then(({data,error:loadError})=>{
   if(!alive)return;
   setItems((data??[]) as Item[]);
   setError(loadError?.message??'');
   setLoading(false);
  });
  return()=>{alive=false};
 },[itemRevision]);
 const selected=drafts.find(d=>d.id===active);
 const categories=useMemo(()=>['All',...new Set(items.map(i=>i.category).filter(Boolean))], [items]);
 const filtered=items.filter(i=>(category==='All'||i.category===category)&&
  (i.name+' '+i.category+' '+i.rarity).toLowerCase().includes(query.toLowerCase()));
 const update=(next:Draft)=>setDrafts(old=>old.map(d=>d.id===next.id?next:d));
 const create=()=>{
  if(!canLeave())return;
  if(selected&&!selected.persisted)setDrafts(old=>old.filter(d=>d.id!==selected.id));
  else if(selected&&isDirty(selected))update({...selected,name:selected.savedName,itemIds:[...selected.savedItemIds]});
  const id=crypto.randomUUID();
  setDrafts(old=>[...old,{id,name:'New Catalog',catalogType:'general',savedCatalogType:'general',itemIds:[],persisted:false,savedName:'',savedItemIds:[]}]);
  setActive(id);setEditing(true);setTab('catalogs');setNotice('');
 };
 const toggle=(id:string)=>{
  if(!selected)return;
  update({...selected,itemIds:selected.itemIds.includes(id)?selected.itemIds.filter(x=>x!==id):[...selected.itemIds,id]});
 };
 return <div className="ncm">
  <header className="ncm-top">
   <div className="ncm-logo"><span><ShoppingCart size={28}/></span><div><strong>NIGHT CITY<br/>MARKETPLACE</strong><small>CATALOG MANAGEMENT</small></div></div>
   <div className="ncm-search"><Search size={20}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search items and categories..." aria-label="Search items"/></div>
   <div className="ncm-campaign">Campaign <strong>{campaignName}</strong></div>
  </header>
  <nav className="ncm-tabs" aria-label="Marketplace navigation">
   <button className={tab==='catalogs'?'active':''} onClick={()=>selectTab('catalogs')}><BookOpen size={20}/> Catalog Management</button>
   <button className={tab==='items'?'active':''} onClick={()=>selectTab('items')}><Boxes size={20}/> Item Library</button>
   <button className={tab==='displays'?'active':''} onClick={()=>selectTab('displays')}><Monitor size={20}/> Displays</button>
  </nav>
  {tab==='items'?<MarketplaceItemLibrary campaignId={campaignId} onItemsChanged={()=>setItemRevision(n=>n+1)}/>:tab==='displays'?<MarketplaceDisplays campaignId={campaignId}/>:
  <div className="ncm-layout">
   <aside className="ncm-sidebar">
    <h3>YOUR CATALOGS <span>{drafts.length}</span></h3>
    <button className="ncm-create" onClick={create}><Plus size={18}/> Create Catalog</button>
    {drafts.map(d=><button key={d.id} className={'ncm-catalog-link '+(active===d.id?'selected':'')} onClick={()=>selectCatalog(d.id)}><BookOpen size={17}/><span>{d.name}<small>{d.catalogType} · {d.itemIds.length} items</small></span></button>)}
    {catalogLoading&&<p className="ncm-muted">Loading catalogs...</p>}
    {!catalogLoading&&!drafts.length&&<p className="ncm-muted">No catalogs yet. Create one to start selecting items.</p>}
    <div className="ncm-sidebar-tip">Catalogs are reusable item selections. Pricing, stock and player displays will be configured separately.</div>
   </aside>
   <main className="ncm-main">
    <div className="ncm-banner"><div><small>WELCOME TO THE MARKETPLACE</small><h1>Build catalogs for your campaign</h1><p>Choose items once. Reuse your selection for stores, vendors and vending machines.</p><button onClick={create}><Plus size={17}/> New Catalog</button></div><ShoppingCart size={110} strokeWidth={1.2}/></div>
    {error&&<p className="ncm-error" role="alert">{error}</p>}
    {notice&&<p className="ncm-muted" role="status">{notice}</p>}
    <div className="ncm-section-head"><div>{selected ? (editing ? <input className="ncm-inline-name" autoFocus aria-label="Catalog name" value={selected.name} onChange={e=>update({...selected,name:e.target.value})} onBlur={()=>setEditing(false)} onKeyDown={e=>{if(e.key==='Enter'||e.key==='Escape')e.currentTarget.blur()}} maxLength={80}/> : <h2 className="ncm-editable-title" title="Click to rename catalog" onClick={()=>setEditing(true)}>{selected.name}</h2>) : <h2>Catalog Management</h2>}<p>{selected?'Select items below. Click the title to rename.':'Start with a catalog, then add items from your master library.'}</p>{selected&&<small className="ncm-save-status">{isDirty(selected)?'● Unsaved changes':'✓ Saved'}</small>}</div>{selected&&<div className="ncm-head-actions"><button disabled={saving||!isDirty(selected)} onClick={discard}>Discard Changes</button><button className="ncm-save-button" disabled={saving||!isDirty(selected)} onClick={()=>void save()}>{saving?'Saving...':'Save Catalog'}</button><button disabled={saving} onClick={()=>void remove()} aria-label="Delete catalog"><Trash2 size={17}/></button></div>}</div>
    {selected&&<div className="ncm-filter"><label htmlFor="ncm-catalog-type">Catalog Type</label><select id="ncm-catalog-type" value={selected.catalogType} onChange={e=>update({...selected,catalogType:e.target.value as CatalogType})}><option value="general">General Shop</option><option value="ripperdoc">Ripperdoc</option><option value="restaurant">Restaurant</option></select></div>}
    <div className="ncm-filter"><span>Browse items</span><select aria-label="Filter category" value={category} onChange={e=>setCategory(e.target.value)}>{categories.map(c=><option key={c} value={c}>{c}</option>)}</select><span>{filtered.length} results</span></div>
    {loading?<p className="ncm-muted">Loading items...</p>:<div className="ncm-grid">{filtered.map(item=><article key={item.id} className={'ncm-item '+(selected?.itemIds.includes(item.id)?'picked':'')}>
     <div className="ncm-item-art">{typeof item.properties?.image==='string' && item.properties.image ? <img src={item.properties.image} alt={item.name} loading="lazy" onError={e=>{e.currentTarget.style.display='none';e.currentTarget.parentElement?.classList.add('ncm-art-missing')}}/> : <Package size={38}/>}<span style={{color:rarityColor(item.rarity),fontWeight:700}}>{item.rarity}</span><button type="button" className="ncm-inspect-trigger" onClick={()=>setInspect(item)} aria-label={'Inspect properties of '+item.name}><Info size={15}/> Details</button></div>
     <div className="ncm-item-body"><strong>{item.name}</strong><small>{item.category} · {variantIds.has(item.id)?'Campaign Variant':item.gm_id?'GM Item':'Global Item'}</small><p>{item.description||'Item available in the master library.'}</p><div className="ncm-item-bottom"><span>{item.price==null?'No base price':'€$ '+Number(item.price).toLocaleString()}</span><button disabled={!selected} onClick={()=>toggle(item.id)} aria-label={(selected?.itemIds.includes(item.id)?'Remove ':'Add ')+item.name}>{selected?.itemIds.includes(item.id)?'✓ Added':'+ Add'}</button></div></div>
    </article>)}</div>}
    {!loading&&!filtered.length&&<p className="ncm-muted">No items match your search.</p>}
   </main>
  </div>}
  {inspect&&<div className="ncm-inspect-backdrop" role="presentation" onMouseDown={event=>{if(event.target===event.currentTarget)setInspect(null)}}>
   <section className="ncm-inspect-panel" role="dialog" aria-modal="true" aria-label={'Item details: '+inspect.name}>
    <div className="ncm-inspect-heading"><div><strong>Technical details</strong></div><button type="button" onClick={()=>setInspect(null)} aria-label="Close item details"><X size={19}/></button></div>
    <h4>Description</h4>
     <p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',lineHeight:1.55}}>{inspect.description||'No description available.'}</p>
     <h4>Additional item properties (JSON)</h4>
    <pre>{JSON.stringify(inspect.properties??{},null,2)}</pre>
    <small>Item ID: {inspect.id}</small>
   </section>
  </div>}
  <footer className="ncm-footer">Catalogs are stored in Supabase only when you click Save Catalog.</footer>
 </div>;
}
