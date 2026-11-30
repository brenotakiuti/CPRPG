import { useEffect, useState } from 'react';
import { supabase } from './supabase';
type Catalog={id:string;name:string};
type Character={id:string;name:string};
type Display={id:string;name:string;mode:string;recipients:string};
export default function MarketplaceDisplays({campaignId}:{campaignId:string}){
 const [catalogs,setCatalogs]=useState<Catalog[]>([]);
 const [characters,setCharacters]=useState<Character[]>([]);
 const [active,setActive]=useState<Display[]>([]);
 const [catalog,setCatalog]=useState('');
 const [recipients,setRecipients]=useState<string[]>([]);
 const [mode,setMode]=useState<'manual'|'automatic'>('manual');
 const [limited,setLimited]=useState(false);
 const [stock,setStock]=useState(10);
 const [multiplier,setMultiplier]=useState(1);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const refresh=async()=>{
  const [a,b,d]=await Promise.all([
   supabase.from('marketplace_catalogs').select('id,name').eq('campaign_id',campaignId).order('name'),
   supabase.from('characters').select('id,name').eq('campaign_id',campaignId).order('name'),
   supabase.rpc('marketplace_gm_displays',{p_campaign_id:campaignId})
  ]);
  if(a.error||b.error||d.error)setError(a.error?.message||b.error?.message||d.error?.message||'Unable to load displays');
  else {setCatalogs(a.data||[]);setCharacters(b.data||[]);setActive(d.data||[]);}
 };
 useEffect(()=>{void refresh()},[campaignId]);
 const send=async()=>{
  if(!catalog||!recipients.length||busy)return;
  setBusy(true);setError('');
  const {error:e}=await supabase.rpc('marketplace_show_display',{p_campaign_id:campaignId,p_catalog_id:catalog,p_mode:mode,p_recipients:recipients,p_limited:mode==='automatic'&&limited,p_stock:stock,p_price_multiplier:multiplier});
  setBusy(false);
  if(e)setError(e.message);else{setRecipients([]);await refresh();}
 };
 const close=async(id:string)=>{
  setBusy(true);
  const {error:e}=await supabase.rpc('marketplace_close_display',{p_display_id:id});
  setBusy(false);
  if(e)setError(e.message);else await refresh();
 };
 return <section className="market-displays">
  <h2>Player Displays</h2><p>Send a catalog directly to one or more characters. No vendor profile required.</p>
  <div className="market-display-form">
   <label>Catalog<select value={catalog} onChange={e=>setCatalog(e.target.value)}><option value="">Select catalog</option>{catalogs.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
   <fieldset><legend>Recipients</legend>{characters.map(ch=><label key={ch.id}><input type="checkbox" checked={recipients.includes(ch.id)} onChange={e=>setRecipients(old=>e.target.checked?[...old,ch.id]:old.filter(x=>x!==ch.id))}/>{ch.name}</label>)}</fieldset>
   <fieldset><legend>Interaction</legend><label><input type="radio" checked={mode==='manual'} onChange={()=>setMode('manual')}/>GM-managed (inspect only)</label><label><input type="radio" checked={mode==='automatic'} onChange={()=>setMode('automatic')}/>Automated (direct purchases)</label></fieldset>
   {mode==='automatic'&&<><label>Price multiplier<input type="number" min="0" max="100" step="0.05" value={multiplier} onChange={e=>setMultiplier(Number(e.target.value))}/></label><label className="market-display-check"><input type="checkbox" checked={limited} onChange={e=>setLimited(e.target.checked)}/><span>Limited stock</span></label><label className={!limited?'market-stock-disabled':''}>Quantity per item<input type="number" min="0" step="1" value={stock} disabled={!limited} onChange={e=>setStock(Number(e.target.value))}/></label></>}
   <button disabled={busy||!catalog||!recipients.length||!Number.isFinite(multiplier)||multiplier<0||multiplier>100||(limited&&(!Number.isSafeInteger(stock)||stock<0))} onClick={()=>void send()}>Show Catalog</button>
  </div>
  <h3>Active displays</h3>
  {active.length===0&&<p>No active catalogs.</p>}
  {active.map(d=><div className="market-display-active" key={d.id}><div><strong>{d.name}</strong><small>{d.mode==='automatic'?'Automated':'GM-managed'} · {d.recipients}</small></div><button disabled={busy} onClick={()=>void close(d.id)}>Close display</button></div>)}
  {error&&<p role="alert" className="ncm-error">{error}</p>}
 </section>;
}
