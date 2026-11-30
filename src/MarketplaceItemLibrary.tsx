import { useEffect, useMemo, useState } from 'react';
import { Package, Plus, Trash2 } from 'lucide-react';
import { supabase } from './supabase';
import './MarketplaceItemLibrary.css';

export type LibraryItem = {
 id:string; gm_id:string|null; name:string; description:string|null;
 category:string; rarity:string; price:number|null; properties:Record<string,unknown>|null;
};
type Form = {name:string;description:string;category:string;rarity:string;price:string;image:string;subtype:string;gmNotes:string;otherProperties:string};
const toForm=(item:LibraryItem):Form=>({
 name:item.name,description:item.description??'',category:item.category,rarity:item.rarity,
 price:String(item.price??0),image:typeof item.properties?.image==='string'?item.properties.image:'',
 subtype:typeof item.properties?.subtype==='string'?item.properties.subtype:'',
 gmNotes:typeof item.properties?.gm_notes==='string'?item.properties.gm_notes:'',
 otherProperties:JSON.stringify(Object.fromEntries(Object.entries(item.properties??{}).filter(([k])=>!['image','subtype','gm_notes'].includes(k))),null,2)
});
const blank:Form={name:'',description:'',category:'Consumable',rarity:'Common',price:'0',image:'',subtype:'',gmNotes:'',otherProperties:'{}'};
export default function MarketplaceItemLibrary({campaignId,onItemsChanged}:{campaignId:string;onItemsChanged:()=>void}){
 const [items,setItems]=useState<LibraryItem[]>([]);
 const [gmId,setGmId]=useState<string|null>(null);
 const [variants,setVariants]=useState<Record<string,string>>({});
 const [selectedId,setSelectedId]=useState<string|null>(null);
 const [creating,setCreating]=useState(false);
 const [form,setForm]=useState<Form>(blank);
 const [baseline,setBaseline]=useState<Form>(blank);
 const [search,setSearch]=useState('');
 const [category,setCategory]=useState('All');
 const [loading,setLoading]=useState(true);
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 const selected=items.find(i=>i.id===selectedId);
 const editable=creating||!!selected&&selected.gm_id===gmId&&gmId!==null;
 const isVariant=!!selected&&!!variants[selected.id];
 const dirty=creating||JSON.stringify(form)!==JSON.stringify(baseline);
 const load=async()=>{
  const [{data:{user},error:authError},{data,error}]=await Promise.all([
   supabase.auth.getUser(),
   supabase.from('items').select('id,gm_id,name,description,category,rarity,price,properties').order('name')
  ]);
  setGmId(user?.id??null);
  if(authError||error)setMessage(authError?.message??error?.message??'Unable to load items');
  else setItems((data??[]) as LibraryItem[]);
  const {data:variantRows,error:variantError}=await supabase.from('marketplace_item_variants').select('item_id,base_item_id').eq('campaign_id',campaignId);
  if(variantError)setMessage('Unable to load variants: '+variantError.message);
  else setVariants(Object.fromEntries((variantRows??[]).map(v=>[v.item_id,v.base_item_id])));
  setLoading(false);
 };
 useEffect(()=>{void load()},[campaignId]);
 useEffect(()=>{
  if(!dirty)return;
  const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue='';};
  window.addEventListener('beforeunload',warn);
  return()=>window.removeEventListener('beforeunload',warn);
 },[dirty]);
 const confirmLeave=()=>!dirty||window.confirm('Discard unsaved item changes?');
 const choose=(item:LibraryItem)=>{
  if(!confirmLeave())return;
  setCreating(false);setSelectedId(item.id);
  const next=toForm(item);setForm(next);setBaseline(next);setMessage('');
 };
 const create=()=>{
  if(!confirmLeave())return;
  setCreating(true);setSelectedId(null);setForm({...blank});setBaseline({...blank});setMessage('');
 };
 const discard=()=>{
  if(!confirmLeave())return;
  if(creating){setCreating(false);setForm({...blank});setSelectedId(null);}
  else setForm({...baseline});
  setMessage('');
 };
 const change=(key:keyof Form,value:string)=>setForm(old=>({...old,[key]:value}));
 const save=async()=>{
  if(!editable||busy)return;
  if(!form.name.trim()||!form.category.trim()||!form.rarity.trim()){setMessage('Name, category and rarity are required.');return;}
  const price=Number(form.price);
  if(!Number.isFinite(price)||price<0){setMessage('Price must be a non-negative number.');return;}
  let otherProperties:Record<string,unknown>;
  try{
   const parsed:unknown=JSON.parse(form.otherProperties);
   if(parsed===null||typeof parsed!=='object'||Array.isArray(parsed)){setMessage('Other properties must be a JSON object (for example, {"nourishment": 2}).');return;}
   if(Object.keys(parsed).some(k=>['image','subtype','gm_notes'].includes(k))){setMessage('Edit image, subtype and gm_notes using their dedicated fields, not the JSON editor.');return;}
   otherProperties=parsed as Record<string,unknown>;
  }catch{setMessage('Invalid JSON in Other item properties. Correct it before saving.');return;}
  setBusy(true);setMessage('');
  const properties:Record<string,unknown>={...otherProperties};
  if(form.image.trim())properties.image=form.image.trim();else delete properties.image;
  if(form.subtype.trim())properties.subtype=form.subtype.trim();else delete properties.subtype;
  if(form.gmNotes.trim())properties.gm_notes=form.gmNotes;else delete properties.gm_notes;
  const payload={name:form.name.trim(),description:form.description,category:form.category.trim(),rarity:form.rarity.trim(),price,properties};
  const result=creating
   ?await supabase.from('items').insert({...payload,gm_id:gmId}).select('id,gm_id,name,description,category,rarity,price,properties').single()
   :await supabase.from('items').update(payload).eq('id',selectedId!).eq('gm_id',gmId!).select('id,gm_id,name,description,category,rarity,price,properties').single();
  setBusy(false);
  if(result.error||!result.data){setMessage('Save failed: '+(result.error?.message??'No item returned'));return;}
  const saved=result.data as LibraryItem;
  setItems(old=>[...old.filter(i=>i.id!==saved.id),saved].sort((a,b)=>a.name.localeCompare(b.name)));
  setCreating(false);setSelectedId(saved.id);setForm(toForm(saved));setBaseline(toForm(saved));setMessage('Item saved.');onItemsChanged();
 };
 const createVariant=async()=>{
  if(!selected||busy||isVariant||!confirmLeave())return;
  setBusy(true);setMessage('');
  const {data,error}=await supabase.rpc('marketplace_create_item_variant',{p_campaign_id:campaignId,p_base_item_id:selected.id});
  if(error||!data){setMessage('Unable to create variant: '+(error?.message??'No ID returned'));setBusy(false);return;}
  const {data:item,error:readError}=await supabase.from('items').select('id,gm_id,name,description,category,rarity,price,properties').eq('id',data).single();
  setBusy(false);
  if(readError||!item){setMessage('Variant created, but could not load it: '+(readError?.message??''));await load();return;}
  const next=item as LibraryItem;
  setItems(old=>[...old,next].sort((a,b)=>a.name.localeCompare(b.name)));
  setVariants(old=>({...old,[next.id]:selected.id}));
  setCreating(false);setSelectedId(next.id);setForm(toForm(next));setBaseline(toForm(next));
  setMessage('Campaign variant created. Customize it and click Save Item.');onItemsChanged();
 };
 const remove=async()=>{
  if(!selected||!editable||creating||busy)return;
  if(!window.confirm('Permanently delete this item? It may also be removed from catalogs and inventories.'))return;
  setBusy(true);
  if(isVariant){
   const {error:unlinkError}=await supabase.from('marketplace_item_variants').delete().eq('item_id',selected.id);
   if(unlinkError){setBusy(false);setMessage('Delete failed: '+unlinkError.message);return;}
  }
  const {data,error}=await supabase.from('items').delete().eq('id',selected.id).eq('gm_id',gmId!).select('id');
  setBusy(false);
  if(error||!data?.length){setMessage('Delete failed: '+(error?.message??'Item could not be deleted'));return;}
  setItems(old=>old.filter(i=>i.id!==selected.id));setVariants(old=>{const next={...old};delete next[selected.id];return next});setSelectedId(null);setForm({...blank});setBaseline({...blank});setMessage('Item deleted.');onItemsChanged();
 };
 const categories=useMemo(()=>['All',...new Set(items.map(i=>i.category))], [items]);
 const visible=items.filter(i=>(category==='All'||i.category===category)&&
  (i.name+' '+i.category+' '+(i.properties?.subtype??'')).toLowerCase().includes(search.toLowerCase()));
 return <section className="ncm-library">
  <div className="ncm-library-toolbar"><div><h2>Item Library</h2><p>Master items and campaign variants · Originals remain unchanged</p></div><button onClick={create}><Plus size={17}/> Create Item</button></div>
  {message&&<p className="ncm-library-message" role="status">{message}</p>}
  <div className="ncm-library-layout">
   <aside className="ncm-library-list">
    <input aria-label="Search library" placeholder="Search items..." value={search} onChange={e=>setSearch(e.target.value)}/>
    <select aria-label="Filter library category" value={category} onChange={e=>setCategory(e.target.value)}>{categories.map(c=><option key={c}>{c}</option>)}</select>
    {loading?<p>Loading items...</p>:visible.map(item=><button key={item.id} className={selectedId===item.id?'active':''} onClick={()=>choose(item)}>
     {typeof item.properties?.image==='string'?<img src={item.properties.image} alt=""/>:<Package size={24}/>}
     <span><strong>{item.name}</strong><small>{item.category} · {variants[item.id]?'Campaign Variant':item.gm_id?'GM item':'Global'}</small></span>
    </button>)}
   </aside>
   <main className="ncm-library-editor">
    {!creating&&!selected?<p>Select an item or create a new one.</p>:<>
     <div className="ncm-library-editor-head"><div><h3>{creating?'New Item':selected?.name}</h3><small>{creating?'Unsaved new item':isVariant?'Campaign Variant · Editable':editable?'GM-owned item · Editable':'Original · Read-only'}{dirty?' · Unsaved changes':''}</small></div>
      <div className="ncm-library-actions">{selected&&!creating&&!isVariant&&<button disabled={busy} onClick={()=>void createVariant()}>Create Campaign Variant</button>}{editable&&<><button disabled={!dirty||busy} onClick={discard}>Discard</button><button className="primary" disabled={!dirty||busy} onClick={()=>void save()}>{busy?'Saving...':'Save Item'}</button></>}{editable&&!creating&&<button aria-label="Delete item" disabled={busy} onClick={()=>void remove()}><Trash2 size={17}/></button>}</div>
     </div>
     {form.image&&<div className="ncm-library-art"><img src={form.image} alt={form.name}/></div>}
     <div className="ncm-library-fields">
      <label>Name<input disabled={!editable} maxLength={120} value={form.name} onChange={e=>change('name',e.target.value)}/></label>
      <label>Category<input disabled={!editable} value={form.category} onChange={e=>change('category',e.target.value)}/></label>
      <label>Subtype<input disabled={!editable} value={form.subtype} onChange={e=>change('subtype',e.target.value)}/></label>
      <label>Rarity<input disabled={!editable} value={form.rarity} onChange={e=>change('rarity',e.target.value)}/></label>
      <label>Base Price (E$)<input type="number" min="0" disabled={!editable} value={form.price} onChange={e=>change('price',e.target.value)}/></label>
      <label>Artwork URL / path<input disabled={!editable} value={form.image} onChange={e=>change('image',e.target.value)}/></label>
      <label className="wide">Description<textarea disabled={!editable} rows={4} value={form.description} onChange={e=>change('description',e.target.value)}/></label>
      <label className="wide">GM Notes <small>Private mechanical effects and reminders · not shown to players</small><textarea disabled={!editable} rows={4} placeholder="Recover 1 health block&#10;Recover 4 RAM" value={form.gmNotes} onChange={e=>change('gmNotes',e.target.value)}/></label>
     </div>
     <details className="ncm-library-properties"><summary>Other item properties (JSON)</summary><p>Additional properties only. Edit image, subtype and GM notes above. JSON must be an object.</p><textarea aria-label="Other item properties JSON" spellCheck={false} rows={8} disabled={!editable} value={form.otherProperties} onChange={e=>change('otherProperties',e.target.value)} style={{width:'100%',fontFamily:'monospace',resize:'vertical'}}/></details>
    </>}
   </main>
  </div>
 </section>;
}
