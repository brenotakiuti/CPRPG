import { useEffect, useMemo, useState } from 'react';
import { BookOpen, Boxes, Monitor, Search, Plus, Trash2, ShoppingCart, Package } from 'lucide-react';
import { supabase } from './supabase';
import './NightCityMarketplace.css';

type Item = { id:string; name:string; category:string; rarity:string; price:number|null; description:string|null; properties:Record<string,unknown>|null };
type Draft = { id:string; name:string; itemIds:string[] };
export default function NightCityMarketplace({campaignName}:{campaignName:string}){
 const [tab,setTab]=useState<'catalogs'|'items'|'displays'>('catalogs');
 const [items,setItems]=useState<Item[]>([]);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState('');
 const [query,setQuery]=useState('');
 const [category,setCategory]=useState('All');
 const [drafts,setDrafts]=useState<Draft[]>([]);
 const [active,setActive]=useState<string|null>(null);
 const [editing,setEditing]=useState(false);
 useEffect(()=>{
  let alive=true;
  void supabase.from('items').select('id,name,category,rarity,price,description,properties').order('name').then(({data,error:loadError})=>{
   if(!alive)return;
   setItems((data??[]) as Item[]);
   setError(loadError?.message??'');
   setLoading(false);
  });
  return()=>{alive=false};
 },[]);
 const selected=drafts.find(d=>d.id===active);
 const categories=useMemo(()=>['All',...new Set(items.map(i=>i.category).filter(Boolean))], [items]);
 const filtered=items.filter(i=>(category==='All'||i.category===category)&&
  (i.name+' '+i.category+' '+i.rarity).toLowerCase().includes(query.toLowerCase()));
 const update=(next:Draft)=>setDrafts(old=>old.map(d=>d.id===next.id?next:d));
 const create=()=>{
  const id=crypto.randomUUID();
  setDrafts(old=>[...old,{id,name:'New Catalog',itemIds:[]}]);
  setActive(id);setEditing(true);setTab('catalogs');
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
   <button className={tab==='catalogs'?'active':''} onClick={()=>setTab('catalogs')}><BookOpen size={20}/> Catalog Management</button>
   <button className={tab==='items'?'active':''} onClick={()=>setTab('items')}><Boxes size={20}/> Item Library <small>Coming soon</small></button>
   <button className={tab==='displays'?'active':''} onClick={()=>setTab('displays')}><Monitor size={20}/> Displays <small>Coming soon</small></button>
  </nav>
  {tab!=='catalogs'?<section className="ncm-placeholder"><Monitor size={44}/><h2>{tab==='items'?'Item Library':'Player Displays'}</h2><p>This section will be implemented in a later stage.</p><button onClick={()=>setTab('catalogs')}>Back to Catalog Management</button></section>:
  <div className="ncm-layout">
   <aside className="ncm-sidebar">
    <h3>YOUR CATALOGS <span>{drafts.length}</span></h3>
    <button className="ncm-create" onClick={create}><Plus size={18}/> Create Catalog</button>
    {drafts.map(d=><button key={d.id} className={'ncm-catalog-link '+(active===d.id?'selected':'')} onClick={()=>{setActive(d.id);setEditing(false)}}><BookOpen size={17}/><span>{d.name}<small>{d.itemIds.length} items</small></span></button>)}
    {!drafts.length&&<p className="ncm-muted">No catalogs yet. Create one to start selecting items.</p>}
    <div className="ncm-sidebar-tip">Catalogs are reusable item selections. Pricing, stock and player displays will be configured separately.</div>
   </aside>
   <main className="ncm-main">
    <div className="ncm-banner"><div><small>WELCOME TO THE MARKETPLACE</small><h1>Build catalogs for your campaign</h1><p>Choose items once. Reuse your selection for stores, vendors and vending machines.</p><button onClick={create}><Plus size={17}/> New Catalog</button></div><ShoppingCart size={110} strokeWidth={1.2}/></div>
    {error&&<p className="ncm-error" role="alert">{error}</p>}
    <div className="ncm-section-head"><div>{selected ? (editing ? <input className="ncm-inline-name" autoFocus aria-label="Catalog name" value={selected.name} onChange={e=>update({...selected,name:e.target.value})} onBlur={()=>setEditing(false)} onKeyDown={e=>{if(e.key==='Enter'||e.key==='Escape')e.currentTarget.blur()}} maxLength={80}/> : <h2 className="ncm-editable-title" title="Click to rename catalog" onClick={()=>setEditing(true)}>{selected.name}</h2>) : <h2>Catalog Management</h2>}<p>{selected?'Select items from the library below. Click the title to rename.':'Start with a catalog, then add items from your master library.'}</p></div>{selected&&<div className="ncm-head-actions"><button onClick={()=>{setDrafts(old=>old.filter(d=>d.id!==active));setActive(null);setEditing(false)}} aria-label="Delete draft catalog"><Trash2 size={17}/></button></div>}</div>
    <div className="ncm-filter"><span>Browse items</span><select aria-label="Filter category" value={category} onChange={e=>setCategory(e.target.value)}>{categories.map(c=><option key={c} value={c}>{c}</option>)}</select><span>{filtered.length} results</span></div>
    {loading?<p className="ncm-muted">Loading items...</p>:<div className="ncm-grid">{filtered.map(item=><article key={item.id} className={'ncm-item '+(selected?.itemIds.includes(item.id)?'picked':'')}>
     <div className="ncm-item-art">{typeof item.properties?.image==='string' && item.properties.image ? <img src={item.properties.image} alt={item.name} loading="lazy" onError={e=>{e.currentTarget.style.display='none';e.currentTarget.parentElement?.classList.add('ncm-art-missing')}}/> : <Package size={38}/>}<span>{item.rarity}</span></div>
     <div className="ncm-item-body"><strong>{item.name}</strong><small>{item.category}</small><p>{item.description||'Item available in the master library.'}</p><div className="ncm-item-bottom"><span>{item.price==null?'No base price':'€$ '+Number(item.price).toLocaleString()}</span><button disabled={!selected} onClick={()=>toggle(item.id)} aria-label={(selected?.itemIds.includes(item.id)?'Remove ':'Add ')+item.name}>{selected?.itemIds.includes(item.id)?'✓ Added':'+ Add'}</button></div></div>
    </article>)}</div>}
    {!loading&&!filtered.length&&<p className="ncm-muted">No items match your search.</p>}
   </main>
  </div>}
  <footer className="ncm-footer">Preview workspace · Catalog changes are local drafts and are not saved to Supabase yet.</footer>
 </div>;
}
