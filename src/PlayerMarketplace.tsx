import { useCallback, useEffect, useRef, useState } from 'react';
import { ShoppingBag, X, ArrowLeft, Minus, Plus } from 'lucide-react';
import { supabase } from './supabase';
import './PlayerMarketplace.css';
type Item={id:string;name:string;category:string;rarity:string;description:string|null;properties:Record<string,unknown>|null;price:number|null;stock:number|null};
type Display={id:string;name:string;mode:'manual'|'automatic';items:Item[]};
export default function PlayerMarketplace({characterId}:{characterId:string}){
 const [displays,setDisplays]=useState<Display[]>([]);
 const [expanded,setExpanded]=useState(false);
 const [current,setCurrent]=useState('');
 const [item,setItem]=useState('');
 const [quantity,setQuantity]=useState(1);
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 const [transmitting,setTransmitting]=useState(false);
 const [transmissionStep,setTransmissionStep]=useState(0);
 const [transmissionName,setTransmissionName]=useState('');
 const transmissionTimers=useRef<number[]>([]);
 const closedDisplays=useRef(new Set<string>());
 const stopTransmission=()=>{transmissionTimers.current.forEach(window.clearTimeout);transmissionTimers.current=[];setTransmitting(false);};
 const startTransmission=(name:string)=>{
  transmissionTimers.current.forEach(window.clearTimeout);
  transmissionTimers.current=[];
  setTransmissionName(name);setTransmissionStep(0);setTransmitting(true);
  transmissionTimers.current.push(window.setTimeout(()=>setTransmissionStep(1),550));
  transmissionTimers.current.push(window.setTimeout(()=>setTransmissionStep(2),1100));
  transmissionTimers.current.push(window.setTimeout(()=>setTransmitting(false),1750));
 };
 const seen=useRef(new Set<string>());
 const initialized=useRef(false);
 const inFlight=useRef(false);
 const refreshAgain=useRef(false);
 const load=useCallback(async()=>{
  if(inFlight.current){refreshAgain.current=true;return;}
  inFlight.current=true;
  let data: unknown, error: {message:string}|null=null;
  try {({data,error}=await supabase.rpc('marketplace_player_displays',{p_character_id:characterId}));}
  catch(e){error={message:e instanceof Error?e.message:String(e)};}
  finally {inFlight.current=false;}
  if(error){if(navigator.onLine && document.visibilityState==='visible') console.warn('[Marketplace] Refresh failed:',error.message);return;}
  setMessage(previous=>previous==='Purchase complete. Item delivered to inventory.'?previous:'');
  const rows=((data||[]) as Display[]).filter(d=>!closedDisplays.current.has(d.id));
  setDisplays(rows);
  const newRows=rows.filter(d=>!seen.current.has(d.id));
  if(initialized.current&&newRows.length){setCurrent(newRows[0].id);setItem('');setExpanded(true);startTransmission(newRows[0].name);}
  rows.forEach(d=>seen.current.add(d.id));
  initialized.current=true;
  setCurrent(old=>rows.some(d=>d.id===old)?old:rows[0]?.id||'');
  if(!rows.length){setExpanded(false);setItem('');stopTransmission();}
  if(refreshAgain.current){refreshAgain.current=false;queueMicrotask(()=>{void loadRef.current()});}
 },[characterId]);
 const loadRef=useRef(load);
 loadRef.current=load;
 useEffect(()=>{
  seen.current=new Set();initialized.current=false;closedDisplays.current=new Set();
  let mounted=true;
  const refresh=()=>{if(mounted && navigator.onLine)void loadRef.current();};
  const closeDisplay=(id:string)=>{
   closedDisplays.current.add(id);
   setDisplays(previous=>{const remaining=previous.filter(d=>d.id!==id);if(!remaining.length){setExpanded(false);stopTransmission();}return remaining;});
   setCurrent(previous=>previous===id?'':previous);
   setItem('');
  };
  const channel=supabase.channel('marketplace-character-'+characterId)
   .on('postgres_changes',{event:'INSERT',schema:'public',table:'marketplace_display_events',filter:'character_id=eq.'+characterId},payload=>{
    const event=payload.new as {display_id?:string;event_type?:string};
    if(event.event_type==='closed'&&event.display_id){closeDisplay(event.display_id);refresh();}
   })
   .on('postgres_changes',{event:'*',schema:'public',table:'marketplace_display_recipients',filter:'character_id=eq.'+characterId},refresh)
   .on('postgres_changes',{event:'*',schema:'public',table:'marketplace_displays'},payload=>{
    const next=payload.new as {id?:string;active?:boolean};
    if(next.id&&next.active===false)closeDisplay(next.id);
    else refresh();
   })
   .on('postgres_changes',{event:'*',schema:'public',table:'marketplace_display_items'},refresh)
   .subscribe(status=>{if(status==='SUBSCRIBED')refresh();});
  const onFocus=()=>refresh();
  const onVisibility=()=>{if(document.visibilityState==='visible')refresh();};
  const onOnline=()=>refresh();
  window.addEventListener('focus',onFocus);
  window.addEventListener('online',onOnline);
  document.addEventListener('visibilitychange',onVisibility);
  return()=>{
   mounted=false;
   window.removeEventListener('focus',onFocus);
   window.removeEventListener('online',onOnline);
   document.removeEventListener('visibilitychange',onVisibility);
   transmissionTimers.current.forEach(window.clearTimeout);
   void supabase.removeChannel(channel);
  };
 },[characterId]);
 const display=displays.find(d=>d.id===current)||displays[0];
 const selected=display?.items.find(i=>i.id===item);
 const buy=async()=>{
  if(!display||!selected||busy)return;
  setBusy(true);setMessage('');
  const {error}=await supabase.rpc('marketplace_purchase',{p_character_id:characterId,p_display_id:display.id,p_item_id:selected.id,p_quantity:quantity});
  setBusy(false);
  if(error)setMessage(error.message);else{setMessage('Purchase complete. Item delivered to inventory.');setQuantity(1);await load();}
 };
 if(!displays.length)return null;
 return <>
  {!expanded&&<button type="button" className="player-market-bubble" aria-label="Open shopping catalog" onClick={()=>setExpanded(true)}><ShoppingBag size={27}/>{displays.length>1&&<span>{displays.length}</span>}</button>}
  {expanded&&transmitting&&<div className="player-market-transmission" role="status" aria-live="polite"><div className="player-market-transmission-card"><div className="player-market-transmission-eyebrow">GHOST//LINK · SECURE UPLINK</div><div className="player-market-transmission-symbol"><ShoppingBag size={38}/></div><h2>{transmissionStep===0?'INCOMING TRANSMISSION':transmissionStep===1?'MOUNTING REMOTE MARKETPLACE':'CATALOG ONLINE'}</h2><p>{transmissionStep===0?'Establishing vendor uplink...':transmissionStep===1?'Decrypting catalog manifest...':transmissionName}</p><div className="player-market-transmission-progress"><span/></div></div></div>}
  {expanded&&!transmitting&&<div className="player-market-overlay" role="dialog" aria-modal="true" aria-label="Shopping catalog">
   <section className="player-market-panel">
    <header><div><small>GHOST//LINK · MARKETPLACE</small><h2>{display?.name}</h2></div><button aria-label="Minimize catalog" onClick={()=>setExpanded(false)}><Minus size={24}/></button></header>
    {displays.length>1&&<nav className="player-market-tabs">{displays.map(d=><button key={d.id} className={display?.id===d.id?'active':''} onClick={()=>{setCurrent(d.id);setItem('');setMessage('')}}>{d.name}</button>)}</nav>}
    {selected?<div className="player-market-inspect">
      <button className="player-market-back" onClick={()=>{setItem('');setMessage('')}}><ArrowLeft size={18}/> Back to catalog</button>
      {typeof selected.properties?.image==='string'&&<img className="player-market-hero" src={selected.properties.image} alt={selected.name}/>}
      <h3>{selected.name}</h3><small>{selected.category} · {selected.rarity}</small>
      <p>{selected.description||'No description available.'}</p>
      {display?.mode==='automatic'&&<div className="player-market-purchase">
       <strong>€$ {Number(selected.price||0).toLocaleString()}</strong>
       <span>{selected.stock===null?'Unlimited stock':selected.stock+' available'}</span>
       <label>Quantity <input type="number" min="1" max={selected.stock??100} value={quantity} onChange={e=>setQuantity(Number(e.target.value))}/></label>
       <button disabled={busy||!Number.isSafeInteger(quantity)||quantity<1||quantity>100||(selected.stock!==null&&quantity>selected.stock)} onClick={()=>void buy()}><ShoppingBag size={17}/> {busy?'Processing…':'Buy · €$ '+(Number(selected.price||0)*quantity).toLocaleString()}</button>
      </div>}
    </div>:<div className="player-market-list">{display?.items.map(i=><button key={i.id} className="player-market-item" onClick={()=>{setItem(i.id);setQuantity(1);setMessage('')}}>
      {typeof i.properties?.image==='string'?<img src={i.properties.image} alt=""/>:<span className="player-market-noart"><ShoppingBag/></span>}
      <span><strong>{i.name}</strong><small>{i.category} · {i.rarity}</small>{display?.mode==='automatic'&&<b>€$ {Number(i.price||0).toLocaleString()}{i.stock===0?' · SOLD OUT':''}</b>}</span>
      <Plus size={17}/>
     </button>)}</div>}
    {message&&<p role="status" className="player-market-message">{message}</p>}
    <footer><button onClick={()=>setExpanded(false)}><X size={16}/> Minimize</button></footer>
   </section>
  </div>}
 </>;
}
