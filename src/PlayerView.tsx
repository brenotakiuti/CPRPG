import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from './supabase';
import { HeartPulse, Wallet, Send, Package, Dices, Crosshair, Swords, ArrowLeft, Utensils, BriefcaseMedical, UserRound, Backpack, Wifi, WifiOff, RadioTower, History, Bug, BookOpen, Copy, Trash2, Info, AlertTriangle } from 'lucide-react';
import './PlayerView.css';
import { ArtworkZoomButton } from './ArtworkViewer';
import PlayerLogs from './PlayerLogs';
import PlayerSpotlights from './PlayerSpotlights';
import PlayerMarketplace from './PlayerMarketplace';
import DiceSpotlight from './DiceSpotlight';
import PlayerStats from './PlayerStats';
import PlayerTransfers from './PlayerTransfers';
import PlayerLoading from './PlayerLoading';
import PlayerPhone from './PlayerPhone';
import PlayerTacticalFeed from './PlayerTacticalFeed';
import PlayerCallSpotlight from './PlayerCallSpotlight';
import HudNotification, { type HudNotice } from './HudNotification';
import { usePlayerCyberware } from './usePlayerCyberware';

type PlayerCharacter = {
  id: string;
  name: string;
  balance: number;
  current_hp: number | null;
};


type InventoryEntry = {
  id: string;
  item_id: string;
  quantity: number;
  equipped_slot: string | null;
  instance_data: Record<string, unknown>;
};
type CatalogEntry = {
  id: string;
  name: string;
  category: string;
  rarity: string;
  description: string | null;
  properties: Record<string, unknown>;
};

const inventoryMuted: React.CSSProperties = { color: '#8996a5', fontSize: 12 };
const inventoryAction: React.CSSProperties = { flex: 1, padding: '11px 8px', background: '#e8bd4a', border: 0, borderRadius: 5, color: '#10151d', fontWeight: 700, cursor: 'pointer' };
function inventoryIcon(category: string) {
  switch (category.toLowerCase()) {
    case 'weapon': return '⌖';
    case 'armor': return '◇';
    case 'cyberware': return '◈';
    case 'quickhack': return '▣';
    case 'consumable': return '+';
    default: return '□';
  }
}
const rarityColors: Record<string, string> = { Common: '#aab4c2', Rare: '#6caeff', Epic: '#c08aff', Legendary: '#f0c55c' };
function consumableIcon(item?: CatalogEntry) {
  if (item?.category !== 'Consumable') return null;
  return item.properties?.subtype === 'food' ? Utensils : item.properties?.subtype === 'medical' ? BriefcaseMedical : null;
}
type PlayerInventoryData = { entries: InventoryEntry[]; catalog: Record<string, CatalogEntry>; loading: boolean; error: string; refresh: () => Promise<void> };

function usePlayerInventory(characterId: string | null): PlayerInventoryData {
  const [entries, setEntries] = useState<InventoryEntry[]>([]);
  const [catalog, setCatalog] = useState<Record<string, CatalogEntry>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const versionRef = useRef(0);
  const catalogRef = useRef<Record<string, CatalogEntry>>({});
  const refresh = useCallback(async () => {
    if (!characterId) return;
    const version = ++versionRef.current;
    const { data, error: readError } = await supabase.from('character_inventory')
      .select('id, item_id, quantity, equipped_slot, instance_data').eq('character_id', characterId).order('created_at');
    if (version !== versionRef.current) return;
    if (readError) { setError(readError.message); setLoading(false); return; }
    const rows = (data ?? []) as InventoryEntry[];
    const missingIds = [...new Set(rows.map(row => row.item_id))].filter(id => !catalogRef.current[id]);
    if (missingIds.length) {
      const { data: itemRows, error: itemError } = await supabase.from('items')
        .select('id, name, category, rarity, description, properties').in('id', missingIds);
      if (version !== versionRef.current) return;
      if (itemError) {
        // Keep previously loaded entries and catalog visible on a transient failure.
        setEntries(rows); setError(itemError.message); setLoading(false); return;
      }
      catalogRef.current = {
        ...catalogRef.current,
        ...Object.fromEntries(((itemRows ?? []) as CatalogEntry[]).map(item => [item.id, item])),
      };
    }
    if (version !== versionRef.current) return;
    setEntries(rows); setCatalog(catalogRef.current); setError(''); setLoading(false);
  }, [characterId]);
  useEffect(() => {
    ++versionRef.current; catalogRef.current = {}; setEntries([]); setCatalog({}); setError(''); setLoading(true);
    if (!characterId) return;
    void refresh();
    const channel = supabase.channel('player-shared-inventory-' + characterId)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'character_inventory', filter: 'character_id=eq.' + characterId }, () => { void refresh(); }).subscribe();
    return () => { ++versionRef.current; void supabase.removeChannel(channel); };
  }, [characterId, refresh]);
  return { entries, catalog, loading, error, refresh };
}

function PlayerInventory({ inventory, onBack, initialSelectedId = null, onSelect }: { inventory: PlayerInventoryData; onBack: () => void; initialSelectedId?: string | null; onSelect: (id: string | null) => void }) {
  const { entries, catalog, loading, error, refresh } = inventory;
  const [actionError, setActionError] = useState('');
  const selectedId = initialSelectedId;
  const setSelectedId = onSelect;
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!loading && selectedId && !entries.some(row => row.id === selectedId)) setSelectedId(null);
  }, [entries, loading, selectedId, setSelectedId]);
  const selected = entries.find(row => row.id === selectedId);
  const item = selected ? catalog[selected.item_id] : undefined;
  const properties = (item?.properties ?? {}) as Record<string, any>;
  const attack = properties.attack ?? {};
  const magazine = properties.magazine ?? {};
  const imagePath = typeof properties.image === 'string' ? properties.image : null;
  async function changeSlot(slot: string | null) {
    if (!selected || busy) return;
    setBusy(true);
    const { error: equipError } = await supabase.rpc('equip_character_item', { p_inventory_id: selected.id, p_slot: slot });
    if (equipError) setActionError(equipError.message);
    else { setActionError(''); await refresh(); }
    setBusy(false);
  }
  async function useConsumable() {
    if (!selected || item?.category !== 'Consumable' || busy) return;
    setBusy(true);
    setActionError('');
    const { error: useError } = await supabase.rpc('consume_character_item', { p_inventory_id: selected.id });
    if (useError) setActionError(useError.message);
    else await refresh();
    setBusy(false);
  }
  return <section style={{ background: '#10151d', color: '#f0f2f5', borderRadius: 10, padding: '16px 14px', minHeight: 300 }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24 }}>
      <button type="button" onClick={() => selectedId ? setSelectedId(null) : onBack()} aria-label={selectedId ? 'Back to inventory' : 'Back to dashboard'}
        style={{ background: '#202e3e', border: '1px solid #405268', borderRadius: 6, color: '#e8bd4a', cursor: 'pointer', fontSize: 13, fontWeight: 700, padding: '9px 12px', display: 'inline-flex', alignItems: 'center', gap: 7 }}><ArrowLeft size={19} strokeWidth={2} aria-hidden="true" />Back</button>
      <h2 style={{ margin: 0, fontSize: 23, fontWeight: 600 }}>{selectedId ? 'Item details' : 'Inventory'}</h2>
    </div>
    {(error || actionError) && <p role="alert" style={{ color: '#ffb3b3', fontSize: 13 }}>{actionError || error}</p>}
    {!selectedId ? <>
      <p style={{ ...inventoryMuted, margin: '0 0 12px' }}>{!loading ? entries.length + (entries.length === 1 ? ' item' : ' items') : ''}</p>
      {!loading && entries.length === 0 && <p style={inventoryMuted}>No items in inventory.</p>}
      {loading && <PlayerLoading message="Retrieving inventory..." />}
      {!loading && <div style={{ background: '#14202c', border: '1px solid #354556', borderRadius: 8, padding: '4px 12px' }}>
      {[...entries].sort((a, b) => {
        const itemA = catalog[a.item_id];
        const itemB = catalog[b.item_id];
        const group = (item?: CatalogEntry) => {
          if (item?.category === 'Weapon') return 0;
          if (item?.category === 'Consumable' && item.properties?.subtype === 'medical') return 1;
          if (item?.category === 'Consumable' && item.properties?.subtype === 'food') return 2;
          return 3;
        };
        const groupDifference = group(itemA) - group(itemB);
        if (groupDifference) return groupDifference;
        const categoryDifference = (itemA?.category ?? '').localeCompare(itemB?.category ?? '', undefined, { sensitivity: 'base' });
        if (group(itemA) === 3 && categoryDifference) return categoryDifference;
        return (itemA?.name ?? 'Unknown item').localeCompare(itemB?.name ?? 'Unknown item', undefined, { sensitivity: 'base' }) || a.id.localeCompare(b.id);
      }).map(entry => {
        const catalogItem = catalog[entry.item_id];
        const CategoryIcon = consumableIcon(catalogItem);
        const rarityColor = rarityColors[catalogItem?.rarity ?? ''] ?? '#8996a5';
        return <button key={entry.id} type="button" onClick={() => setSelectedId(entry.id)}
          style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', padding: '13px 0', background: 'transparent', color: '#f0f2f5', border: 0, borderBottom: '1px solid #303a47', textAlign: 'left', cursor: 'pointer' }}>
          <span aria-hidden="true" style={{ width: 42, height: 42, flexShrink: 0, borderRadius: 6, display: 'grid', placeItems: 'center', background: '#1b2430', color: '#e8bd4a', fontSize: 22 }}>{CategoryIcon ? <CategoryIcon size={21} strokeWidth={1.8} /> : inventoryIcon(catalogItem?.category ?? '')}</span>
          <span style={{ flex: 1, minWidth: 0 }}><strong style={{ display: 'block', fontSize: 14 }}>{catalogItem?.name ?? 'Unknown item'}</strong>
            <span style={{ ...inventoryMuted, display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}><span style={{ width: 6, height: 6, borderRadius: '50%', background: rarityColor }} /><span style={{ color: rarityColor }}>{catalogItem?.rarity ?? 'Common'}</span> · {catalogItem?.category === 'Consumable' ? (catalogItem.properties?.subtype === 'food' ? 'Food' : 'Medical') : (catalogItem?.properties?.weapon_class as string ?? catalogItem?.category ?? 'Item')}{' · ×' + entry.quantity}</span></span>
          {entry.equipped_slot && <span style={{ color: '#e8bd4a', fontSize: 10 }}>EQUIPPED</span>}
          <span aria-hidden="true" style={{ color: '#8996a5' }}>›</span>
        </button>;
      })}
      </div>}
    </> : selected ? <>
      <h3 style={{ margin: '0 0 4px', fontSize: 25, fontWeight: 600 }}>{item?.name ?? 'Unknown item'}</h3>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginBottom: 16 }}>
        <span style={inventoryMuted}>{item?.properties?.weapon_class as string ?? (item?.category === 'Consumable' ? (properties.subtype === 'food' ? 'Food · Consumable' : 'Medical · Consumable') : item?.category ?? 'Item')} · <span style={{ color: rarityColors[item?.rarity ?? ''] ?? '#8996a5' }}>● {item?.rarity ?? ''}</span></span>
        {selected.equipped_slot && <span style={{ color: '#e8bd4a', fontSize: 12 }}>Equipped</span>}
      </div>
      {imagePath && <div style={{ background: '#151d28', borderRadius: 8, padding: 8, marginBottom: 16, display: 'grid', placeItems: 'center', minHeight: 150, position: 'relative' }}>
        <img src={imagePath} alt={item?.name ?? 'Item artwork'} style={{ width: '100%', maxHeight: 220, objectFit: 'contain' }}/>
        <ArtworkZoomButton src={imagePath} alt={item?.name ?? 'Item'} />
      </div>}
      {item?.description && <p className="item-description-text" style={{ fontSize: 13, color: '#aab4c2', lineHeight: 1.6, margin: '0 0 18px' }}>{item.description}</p>}
      {item?.category === 'Weapon' && <>
        <div style={{ borderTop: '1px solid #303a47', paddingTop: 14, marginBottom: 12, color: '#8996a5', fontSize: 11 }}>WEAPON STATS</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 16, marginBottom: 18 }}>
          {[
            ['ATTACK', String(attack.dice ?? properties.attack_dice ?? '—') + 'd6'],
            ['HIT', String(attack.accuracy_threshold ?? properties.accuracy_threshold ?? '—') + '+'],
            ['DAMAGE', String(attack.damage_per_success ?? properties.damage_per_success ?? '—')],
            ['MAGAZINE', String(selected.instance_data?.remaining_attacks ?? '—') + ' / ' + String(magazine.capacity ?? properties.magazine_capacity ?? '—')],
            ['ACTION COST', String(attack.action_cost ?? properties.action_cost ?? '—')],
            ['RELOAD COST', String(magazine.reload_cost ?? properties.reload_cost ?? '—')]
          ].map(([label, value]) => <div key={label}><div style={{ ...inventoryMuted, fontSize: 10, marginBottom: 4 }}>{label}</div><strong>{value}</strong></div>)}
        </div>
        <div style={{ borderTop: '1px solid #303a47', paddingTop: 16, marginBottom: 9, color: '#8996a5', fontSize: 12 }}>EQUIP TO</div>
        <div style={{ display: 'flex', gap: 8 }}>
          {(['weapon_1', 'weapon_2'] as const).map((slot, index) => <button key={slot} type="button" disabled={busy || selected.equipped_slot === slot}
            onClick={() => void changeSlot(slot)} style={{ ...inventoryAction, opacity: busy || selected.equipped_slot === slot ? .5 : 1 }}>
            {selected.equipped_slot === slot ? 'Equipped ' : 'Slot '}{index + 1}
          </button>)}
        </div>
        {selected.equipped_slot && <button type="button" disabled={busy} onClick={() => void changeSlot(null)}
          style={{ background: '#241c24', border: '1px solid #b66a72', borderRadius: 6, color: '#ffb3b3', cursor: busy ? 'not-allowed' : 'pointer', fontWeight: 700, padding: '11px 12px', width: '100%', marginTop: 12 }}>⊖ Unequip weapon</button>}
      </>}
      {item?.category === 'Consumable' && <>
        {properties.subtype === 'food' && <div style={{ borderTop: '1px solid #303a47', paddingTop: 14, marginBottom: 12, display: 'flex', justifyContent: 'space-between', fontSize: 13 }}><span style={inventoryMuted}>NOURISHMENT</span><strong>{String(properties.nourishment ?? '—')}</strong></div>}
        <div style={{ borderTop: '1px solid #303a47', paddingTop: 14, marginBottom: 14, display: 'flex', justifyContent: 'space-between', fontSize: 13 }}><span style={inventoryMuted}>QUANTITY</span><strong>{selected.quantity}</strong></div>
        <button type="button" disabled={busy || selected.quantity < 1} onClick={() => void useConsumable()} style={{ ...inventoryAction, width: '100%', opacity: busy ? 0.6 : 1 }}>{busy ? 'Using…' : 'Use item'}</button>
      </>}
      {item?.category !== 'Weapon' && item?.category !== 'Consumable' && <p style={inventoryMuted}>Item actions for this category will be added later.</p>}
    </> : <p style={inventoryMuted}>Item no longer available. <button onClick={() => setSelectedId(null)}>Back to inventory</button></p>}
  </section>;
}


function PlayerLoadout({ inventory, onInspect, onInventory }: { inventory: PlayerInventoryData; onInspect: (inventoryId: string) => void; onInventory: () => void }) {
  const { entries, catalog, loading, error } = inventory;
  if (loading) return <section className="player-card" aria-label="Loadout"><div className="player-section-heading"><span>LOADOUT</span></div><PlayerLoading message="Retrieving equipment..." /></section>;
  if (error && entries.length === 0) return <section className="player-card" aria-label="Loadout"><div className="player-section-heading"><span>LOADOUT</span></div><p role="alert">{error}</p></section>;
  const equipped = entries.filter(row => row.equipped_slot === 'weapon_1' || row.equipped_slot === 'weapon_2');
  return <section className="player-card" aria-label="Loadout" style={{ padding: 16 }}>
    <div className="player-section-heading" style={{ marginBottom: 12 }}>
      <span>LOADOUT</span><strong style={{ color: '#9baebe', fontSize: 11 }}>{equipped.length} / 2 EQUIPPED</strong>
    </div>
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
      {(['weapon_1', 'weapon_2'] as const).map((slot, index) => {
        const entry = equipped.find(row => row.equipped_slot === slot);
        const item = entry ? catalog[entry.item_id] : undefined;
        const properties = (item?.properties ?? {}) as Record<string, any>;
        const image = properties.image;
        const attack = properties.attack ?? {};
        const magazine = properties.magazine ?? {};
        const remaining = entry?.instance_data?.remaining_attacks;
        const ammo = typeof remaining === 'number' ? remaining : magazine.capacity;
        const stats = [
          { label: 'Attack dice', value: typeof attack.dice === 'number' ? attack.dice + 'd6' : '—', Icon: Dices },
          { label: 'Hit threshold', value: typeof attack.accuracy_threshold === 'number' ? attack.accuracy_threshold + '+' : '—', Icon: Crosshair },
          { label: 'Damage per success', value: typeof attack.damage_per_success === 'number' ? String(attack.damage_per_success) : '—', Icon: Swords },
        ];
        return <button key={slot} type="button" onClick={() => entry ? onInspect(entry.id) : onInventory()}
          aria-label={entry ? 'Inspect ' + (item?.name ?? 'equipped weapon') : 'Open inventory to equip weapon in slot ' + (index + 1)}
          style={{ background: '#101a26', border: '1px solid #354556', borderRadius: 6, color: '#e6edf5', padding: 9, cursor: 'pointer', minWidth: 0, textAlign: 'left' }}>
          <div style={{ width: '100%', aspectRatio: '4 / 3', display: 'grid', placeItems: 'center', overflow: 'hidden' }}>
            {typeof image === 'string' && image ? <img src={image} alt="" style={{ display: 'block', width: '100%', height: '100%', objectFit: 'contain', objectPosition: 'center' }} /> :
              <span aria-hidden="true" style={{ color: '#697d91', fontSize: 30 }}>{entry ? '⌖' : '+'}</span>}
          </div>
          {entry ? <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 4, marginTop: 3 }}>
            {stats.map(({ label, value, Icon }) => <div key={label} title={label} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 0, minWidth: 0 }}>
              <div style={{ width: 24, height: 24, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Icon size={18} color="#e8bd4a" strokeWidth={2} aria-hidden="true" />
              </div>
              <span style={{ fontSize: 11, fontWeight: 600, lineHeight: '15px', fontVariantNumeric: 'tabular-nums' }}>{value}</span>
            </div>)}
            <div title="Remaining ammunition / magazine capacity" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 0, minWidth: 0 }}>
              <div style={{ width: 24, height: 24, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <svg viewBox="0 0 32 24" width="23" height="20" fill="none" stroke="#e8bd4a" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  {[9, 16, 23].map(x => <path key={x} d={`M${x-2.5} 9 V7 C${x-2.5} 4.8 ${x-1.4} 3.1 ${x} 3.1 C${x+1.4} 3.1 ${x+2.5} 4.8 ${x+2.5} 7 V9 M${x-2.5} 9 H${x+2.5} V21 H${x-2.5} Z M${x-2.5} 18 H${x+2.5}`} />)}
                </svg>
              </div>
              <span style={{ fontSize: 11, fontWeight: 600, lineHeight: '15px', fontVariantNumeric: 'tabular-nums' }}>{ammo ?? '—'}/{magazine.capacity ?? '—'}</span>
            </div>
          </div> : <div style={{ marginTop: 7, textAlign: 'center', color: '#9baebe', fontSize: 11 }}>Empty slot 0{index + 1}</div>}
        </button>;
      })}
    </div>
  </section>;
}

type PlayerViewProps = {
  token: string | null;
};

export default function PlayerView({ token }: PlayerViewProps) {
  const [character, setCharacter] = useState<PlayerCharacter | null>(null);
  const inventoryData = usePlayerInventory(character?.id ?? null);
  const cyberwareData = usePlayerCyberware(character?.id ?? null);
  const [body, setBody] = useState<number | null>(null);
  const [diceOpen, setDiceOpen] = useState(false);
  type PlayerScreen = { inventory: boolean; selected: string | null; logs: boolean; stats?: boolean; diagnostics?: boolean; statsView?: 'map' | 'list'; statsPosition?: string | null; transfer?: 'money' | 'item' | null; phone?: boolean; tactical?: boolean };
  const screenKey = 'player-screen:' + (token ?? 'current');
  function restoreScreen(): PlayerScreen {
    try {
      const value = JSON.parse(sessionStorage.getItem(screenKey) || 'null');
      return { inventory: value?.inventory === true, selected: typeof value?.selected === 'string' ? value.selected : null, logs: value?.logs === true, stats: value?.stats === true, statsView: value?.statsView === 'list' ? 'list' : 'map', statsPosition: typeof value?.statsPosition === 'string' ? value.statsPosition : null, diagnostics: value?.diagnostics === true, phone: value?.phone === true, tactical: value?.tactical === true, transfer: value?.transfer === 'money' || value?.transfer === 'item' ? value.transfer : null };
    } catch { return { inventory: false, selected: null, logs: false, diagnostics: false }; }
  }
  const [initialScreen] = useState(restoreScreen);
  const [logsOpen, setLogsOpen] = useState(initialScreen.logs);
  const [statsOpen, setStatsOpen] = useState(initialScreen.stats === true);
  const [statsView, setStatsView] = useState<'map' | 'list'>(initialScreen.statsView ?? 'map');
  const [statsPosition, setStatsPosition] = useState<string | null>(initialScreen.statsPosition ?? null);
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(initialScreen.diagnostics === true);
  const [inventoryOpen, setInventoryOpen] = useState(initialScreen.inventory);
  const [phoneOpen, setPhoneOpen] = useState(initialScreen.phone === true);
  const [tacticalOpen, setTacticalOpen] = useState(initialScreen.tactical === true);
  const [tacticalVisited, setTacticalVisited] = useState(initialScreen.tactical === true);
  const [transferOpen, setTransferOpen] = useState<'money' | 'item' | null>(initialScreen.transfer ?? null);
  const [inventorySelection, setInventorySelection] = useState<string | null>(initialScreen.selected);
  const [inventoryVisited, setInventoryVisited] = useState(initialScreen.inventory);
  const [logsVisited, setLogsVisited] = useState(initialScreen.logs);
  const navRef = useRef<PlayerScreen>(initialScreen);
  const navigationKey = useRef('player-navigation:' + (token ?? 'current'));
  const pendingStatsTab = useRef<'map' | 'list' | null>(null);
  function applyScreen(next: PlayerScreen) {
    navRef.current = next;
    sessionStorage.setItem(screenKey, JSON.stringify(next));
    setInventoryOpen(next.inventory);
    setTransferOpen(next.transfer ?? null);
    setPhoneOpen(next.phone === true);
    setTacticalOpen(next.tactical === true);
    if (next.tactical) setTacticalVisited(true);
    setInventorySelection(next.selected);
    setLogsOpen(next.logs);
    setStatsOpen(next.stats === true);
    setStatsView(next.statsView ?? 'map');
    setStatsPosition(next.statsPosition ?? null);
    setDiagnosticsOpen(next.diagnostics === true);
    if (next.inventory) setInventoryVisited(true);
    if (next.logs) setLogsVisited(true);
  }
  function updateStats(view: 'map' | 'list', position: string | null) {
    const current = navRef.current;
    if (!current.stats || (current.statsView ?? 'map') === view && (current.statsPosition ?? null) === position) return;
    // Changing tabs is not a history step. If a detail is open, collapse it
    // back to the base Stats entry before switching tabs.
    if (current.statsPosition && !position && view !== (current.statsView ?? 'map')) {
      pendingStatsTab.current = view;
      window.history.back();
      return;
    }
    const next = { ...current, statsView: view, statsPosition: position };
    if (position && !current.statsPosition) {
      navigate(next);
    } else if (!position && current.statsPosition) {
      window.history.back();
    } else {
      applyScreen(next);
      window.history.replaceState({ ...window.history.state, playerNavigationKey: navigationKey.current, playerScreen: next }, '');
    }
  }
  function navigate(next: PlayerScreen) {
    applyScreen(next);
    window.history.pushState({ ...window.history.state, playerNavigationKey: navigationKey.current, playerScreen: next }, '');
    if (next.transfer || next.phone || next.tactical) window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }
  function goBack() {
    if (navRef.current.logs || navRef.current.diagnostics || navRef.current.stats || navRef.current.selected || navRef.current.inventory || navRef.current.transfer || navRef.current.phone || navRef.current.tactical) window.history.back();
  }
  useEffect(() => {
    // A hard refresh loses React state but may retain browser history. If the
    // restored view has no matching history entry, create a dashboard anchor
    // so the in-app Back control cannot unexpectedly leave the application.
    const existing=window.history.state;
    if(existing?.playerNavigationKey!==navigationKey.current){
      const current=navRef.current;
      const nested=Boolean(current.logs||current.diagnostics||current.stats||current.inventory||current.transfer||current.phone||current.tactical);
      if(nested){
        const base:PlayerScreen={inventory:false,selected:null,logs:false,diagnostics:false};
        window.history.replaceState({...existing,playerNavigationKey:navigationKey.current,playerScreen:base},'');
        window.history.pushState({...existing,playerNavigationKey:navigationKey.current,playerScreen:current},'');
      }else{
        window.history.replaceState({...existing,playerNavigationKey:navigationKey.current,playerScreen:current},'');
      }
    }
    const onPopState = (event: PopStateEvent) => {
      const next = event.state?.playerNavigationKey === navigationKey.current
        ? event.state.playerScreen as PlayerScreen
        : { inventory: false, selected: null, logs: false, diagnostics: false };
      if (pendingStatsTab.current && next.stats) {
        const tab = pendingStatsTab.current;
        pendingStatsTab.current = null;
        const base = { ...next, statsView: tab, statsPosition: null };
        applyScreen(base);
        window.history.replaceState({ ...window.history.state, playerNavigationKey: navigationKey.current, playerScreen: base }, '');
      } else {
        pendingStatsTab.current = null;
        applyScreen(next);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);
  function openInventory(selected: string | null = null) {
    if (selected) navigate({ inventory: true, selected, logs: false });
    else navigate({ inventory: true, selected: null, logs: false });
  }
  function selectInventoryItem(id: string | null) {
    if (id) navigate({ inventory: true, selected: id, logs: false });
    else goBack();
  }
  type DiagnosticEntry = { time: string; source: string; message: string; severity?: 'info' | 'warning' | 'error'; hint?: string };
  const diagnosticKey = 'player-diagnostics';
  const [diagnostics, setDiagnostics] = useState<DiagnosticEntry[]>(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(diagnosticKey) || '[]');
      return Array.isArray(stored) ? stored.slice(-50) : [];
    } catch { return []; }
  });
  const recordDiagnostic = useCallback((source: string, detail: unknown, severity: DiagnosticEntry['severity'] = 'error', hint?: string) => {
    const message = detail instanceof Error ? detail.message : String(detail ?? 'Unknown error');
    const entry: DiagnosticEntry = { time: new Date().toISOString(), source, message, severity, hint };
    setDiagnostics(previous => {
      const next = [...previous, entry].slice(-50);
      try { localStorage.setItem(diagnosticKey, JSON.stringify(next)); } catch { /* Storage unavailable */ }
      return next;
    });
  }, []);
  useEffect(() => {
    const onError = (event: ErrorEvent) => recordDiagnostic('Browser error', event.message);
    const onRejection = (event: PromiseRejectionEvent) => recordDiagnostic('Unhandled promise', event.reason);
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
    };
  }, [recordDiagnostic]);
  const [feedCampaignId, setFeedCampaignId] = useState<string | null>(null);
  const [hudMessage, setHudMessage] = useState<HudNotice | null>(null);
  const hudQueue = useRef<HudNotice[]>([]);
  const [hudPending, setHudPending] = useState(0);
  const hudVisibleIds = useRef(new Set<string>());
  const hudStackInitialized = useRef(false);
  const [phoneUnread, setPhoneUnread] = useState(0);
  const phoneOpenRef = useRef(false);
  const phoneKnown = useRef(new Set<string>());
  const hudSeen = useRef(new Set<string>());
  const hudSince = useRef('');
  const hudStorageKey = feedCampaignId && character ? `player-hud-v1-${feedCampaignId}-${character.id}` : '';
  const hudStorageRef = useRef('');
  const hudCurrent = useRef<HudNotice | null>(null);
  const hudRecovering = useRef(false);
  const hudWrite = () => {
    if (!hudStorageRef.current) return;
    try {
      localStorage.setItem(hudStorageRef.current, JSON.stringify({
        since: hudSince.current,
        current: hudCurrent.current,
        queue: hudQueue.current,
        seen: [...hudSeen.current].slice(-2000),
      }));
    } catch { /* Storage can be unavailable or full; campaign logs remain authoritative. */ }
  };
  const enqueueHud = (notices: Array<HudNotice & { created_at?: string }>) => {
    const fresh = notices.filter(notice => {
      if (hudSeen.current.has(notice.id)) return false;
      hudSeen.current.add(notice.id);
      return true;
    });
    if (!fresh.length) return;
    // Only the pending cards are reordered; the visible card never jumps.
    hudQueue.current.push(...fresh.sort((a, b) => (a.created_at || '').localeCompare(b.created_at || '')));
    hudQueue.current.sort((a, b) => ((a as HudNotice & { created_at?: string }).created_at || '').localeCompare((b as HudNotice & { created_at?: string }).created_at || ''));
    setHudPending(hudQueue.current.length);
    if (!hudActive.current) showNextHudMessage();
    hudWrite();
  };

  const hudActive = useRef(false);
  const [hudOffset, setHudOffset] = useState(0);
  const [hudDismissing, setHudDismissing] = useState(false);
  const hudGesture = useRef<{ startX: number; pointerId: number } | null>(null);
  const hudPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (hudDismissing) return;
    hudGesture.current = { startX: event.clientX, pointerId: event.pointerId };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const hudPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (hudGesture.current?.pointerId !== event.pointerId || hudDismissing) return;
    setHudOffset(event.clientX - hudGesture.current.startX);
  };
  const hudPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    if (hudGesture.current?.pointerId !== event.pointerId) return;
    const delta = event.clientX - hudGesture.current.startX;
    hudGesture.current = null;
    if (Math.abs(delta) >= 65) {
      setHudOffset(delta);
      setHudDismissing(true);
      requestAnimationFrame(() => setHudOffset(delta < 0 ? -window.innerWidth : window.innerWidth));
    } else setHudOffset(0);
  };
  const hudPointerCancel = () => { hudGesture.current = null; if (!hudDismissing) setHudOffset(0); };
  const finishHudDismiss = (event: React.TransitionEvent<HTMLDivElement>) => {
    if (event.propertyName !== 'transform' || !hudDismissing) return;
    setHudOffset(0);
    setHudDismissing(false);
    showNextHudMessage();
    hudWrite();
  };

  // The HUD consumes persisted events, independent of their producing system.
  // One notification stays visible until the player swipes it away.
  function showNextHudMessage() {
    const next = hudQueue.current.shift();
    setHudPending(hudQueue.current.length);
    if (!next) {
      hudActive.current = false;
      setHudMessage(null);
      hudCurrent.current = null;
      hudWrite();
      return;
    }
    hudActive.current = true;
    hudCurrent.current = next;
    setHudMessage(next);
    hudWrite();

  }

  useEffect(() => {
    if (!feedCampaignId || !character || !hudStorageKey) return;
    let alive = true;
    hudStorageRef.current = hudStorageKey;
    hudQueue.current = [];
    hudVisibleIds.current.clear();
    hudStackInitialized.current = false;
    hudSeen.current = new Set();
    hudCurrent.current = null;
    hudActive.current = false;
    setHudMessage(null);
    setHudPending(0);
    const initialSince = new Date().toISOString();
    hudSince.current = initialSince;
    try {
      const saved = JSON.parse(localStorage.getItem(hudStorageKey) || 'null') as {
        since?: string; current?: HudNotice; queue?: HudNotice[]; seen?: string[];
      } | null;
      if (saved && typeof saved.since === 'string' && !Number.isNaN(Date.parse(saved.since))) {
        hudSince.current = saved.since;
        hudSeen.current = new Set(Array.isArray(saved.seen) ? saved.seen.filter(id => typeof id === 'string') : []);
        const pending = [saved.current, ...(Array.isArray(saved.queue) ? saved.queue : [])]
          .filter((item): item is HudNotice => !!item && typeof item.id === 'string' && typeof item.text === 'string');
        hudQueue.current = pending;
        showNextHudMessage();
      }
    } catch { /* Invalid storage is treated as a fresh device. */ }
    hudWrite();

    const validEvent = (event: { audience?: string; character_id?: string | null; category?: string; message?: string }) => {
      if (!(event.audience === 'campaign' || (event.audience === 'character' && event.character_id === character.id))) return false;
      if (event.category !== 'system' && event.category !== 'text') return false;
      const message = event.message?.trim();
      if (!message) return false;
      // These events already have dedicated result/health displays on the player's screen.
      if (/^(?:TAROT REVEALED|TAROT CARD|FORTUNE REVEALED):/i.test(message)) return false;
      if (/^HEALTH [+-]\d+ HP$/i.test(message)) return false;
      if (/^GHOST\/\/LINK CALL:/i.test(message)) return false;
      if (/\[UNAPPROVED\]/i.test(message) && event.character_id === character.id) return false;
      return true;
    };

    const recover = async () => {
      if (!alive || hudRecovering.current) return;
      hudRecovering.current = true;
      try {
        // Read forward from the device's first HUD activation, not the whole campaign.
        // A bounded page loop avoids silently dropping busy periods.
        let cursor = hudSince.current;
        for (let page = 0; page < 30 && alive; page++) {
          const { data, error } = await supabase.from('campaign_events')
            .select('id,character_id,audience,category,message,created_at')
            .eq('campaign_id', feedCampaignId)
            .or(`audience.eq.campaign,and(audience.eq.character,character_id.eq.${character.id})`)
            .gte('created_at', cursor)
            .order('created_at', { ascending: true })
            .order('id', { ascending: true })
            .limit(500);
          if (error) { console.warn('[Campaign HUD] Recovery:', error.message); break; }
          const rows = data || [];
          enqueueHud(rows.filter(validEvent).map(row => ({
            id: row.id, text: row.message.trim().replace(/\\s+/g, ' '), created_at: row.created_at,
          })));
          if (rows.length < 500) break;
          const last = rows[rows.length - 1];
          // Avoid skipping events sharing a timestamp; deduplication handles overlap.
          if (last.created_at === cursor) break;
          cursor = last.created_at;
        }
        // Ghost//Link history is accessed through the same authorized RPCs as the phone UI.
        const identity = await supabase.rpc('phone_ensure_player_identity', { p_character_id: character.id });
        if (!alive || identity.error) return;
        const threads = await supabase.rpc('phone_threads', { p_character_id: character.id });
        if (!alive || threads.error) return;
        const recovered: Array<HudNotice & { created_at: string }> = [];
        for (const thread of (threads.data || []) as Array<{ conversation_id: string; other_label: string }>) {
          if (!alive) return;
          const result = await supabase.rpc('phone_read_messages', { p_conversation_id: thread.conversation_id, p_limit: 100 });
          if (result.error) continue;
          for (const msg of (result.data || []) as Array<{ message_id: string; sender_identity_id: string; body: string; created_at: string }>) {
            if (msg.sender_identity_id === identity.data || msg.created_at < hudSince.current) continue;
            recovered.push({ id: 'phone:' + msg.message_id, kind: 'ghostlink', sender: thread.other_label,
              text: msg.body.trim().replace(/\\s+/g, ' ').slice(0, 110), created_at: msg.created_at });
          }
        }
        if (alive) enqueueHud(recovered);
        // A small overlap protects events written while recovery was running.
        if (alive) { hudSince.current = new Date(Date.now() - 60000).toISOString(); hudWrite(); }
      } finally { hudRecovering.current = false; }
    };
    const channel = supabase.channel('campaign-events-' + feedCampaignId + '-' + character.id)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'campaign_events',
        filter: 'campaign_id=eq.' + feedCampaignId }, ({ new: event }) => {
        if (!alive || !validEvent(event)) return;
        enqueueHud([{ id: typeof event.id === 'string' ? event.id : crypto.randomUUID(),
          text: (event.message as string).trim().replace(/\\s+/g, ' '), created_at: event.created_at as string }]);
      })
      .subscribe((status, error) => {
        if (status === 'SUBSCRIBED') void recover();
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT')
          console.warn('[Campaign HUD] Event subscription problem:', error ?? status);
      });
    const onReturn = () => { if (document.visibilityState === 'visible') void recover(); };
    const onOnline = () => { void recover(); };
    document.addEventListener('visibilitychange', onReturn);
    window.addEventListener('focus', onReturn);
    window.addEventListener('online', onOnline);
    return () => {
      alive = false;
      hudWrite();
      hudStorageRef.current = '';
      hudQueue.current = [];
      hudActive.current = false;
      hudCurrent.current = null;
      hudRecovering.current = false;
      setHudMessage(null);
      setHudPending(0);
      setHudOffset(0);
      setHudDismissing(false);
      hudGesture.current = null;
      document.removeEventListener('visibilitychange', onReturn);
      window.removeEventListener('focus', onReturn);
      window.removeEventListener('online', onOnline);
      void supabase.removeChannel(channel);
    };
  }, [feedCampaignId, character?.id, hudStorageKey]);
  // Track cards already shown so only newly exposed rear cards slide into the stack.
  useEffect(() => {
    if (!hudMessage) return;
    hudVisibleIds.current.add(hudMessage.id);
    hudQueue.current.slice(0, 2).forEach(notice => hudVisibleIds.current.add(notice.id));
    hudStackInitialized.current = true;
  }, [hudMessage, hudPending]);

  // Keep phone notifications separate from campaign_events while sharing the HUD queue.
  useEffect(() => {
    if (!character?.id || !feedCampaignId) return;
    let alive = true;
    phoneKnown.current.clear();
    const updateUnread = async () => {
      const result = await supabase.rpc('phone_threads', { p_character_id: character.id });
      if (!alive || result.error) return;
      const rows = (result.data || []) as Array<{ unread_count: number }>;
      setPhoneUnread(rows.reduce((sum, row) => sum + Number(row.unread_count || 0), 0));
    };
    const initialize = async () => {
      const identity = await supabase.rpc('phone_ensure_player_identity', { p_character_id: character.id });
      if (!alive || identity.error) return;
      const selfId = identity.data as string;
      await updateUnread();
      const channel = supabase.channel('player-phone-hud-' + character.id)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'phone_messages', filter: 'campaign_id=eq.' + feedCampaignId }, async ({ new: message }) => {
          if (!alive || message.sender_identity_id === selfId || typeof message.id !== 'string' || phoneKnown.current.has(message.id)) return;
          phoneKnown.current.add(message.id);
          const result = await supabase.rpc('phone_threads', { p_character_id: character.id });
          if (!alive || result.error) return;
          const threads = (result.data || []) as Array<{ conversation_id: string; other_label: string; unread_count: number }>;
          setPhoneUnread(threads.reduce((sum, row) => sum + Number(row.unread_count || 0), 0));
          const thread = threads.find(row => row.conversation_id === message.conversation_id);
          if (!thread || phoneOpenRef.current) return;
          const body = typeof message.body === 'string' ? message.body.trim().replace(/\\s+/g, ' ') : '';
          enqueueHud([{ id: 'phone:' + message.id, kind: 'ghostlink', sender: thread.other_label, text: body.slice(0, 110), created_at: message.created_at as string }]);
        }).subscribe();
      return channel;
    };
    let channel: ReturnType<typeof supabase.channel> | undefined;
    void initialize().then(value => { if (!alive && value) void supabase.removeChannel(value); else channel = value; }).catch(error => console.warn('[Ghost//Link HUD]', error));
    const refresh = () => { void updateUnread(); };
    window.addEventListener('focus', refresh);
    return () => { alive = false; window.removeEventListener('focus', refresh); if (channel) void supabase.removeChannel(channel); };
  }, [feedCampaignId, character?.id]);
  phoneOpenRef.current = Boolean(navRef.current.phone);
  const characterLoaded = useRef(false);
  const [message, setMessage] = useState('Connecting...');
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    let active = true;
    let subscribedCharacterId: string | null = null;
    let loadingCharacter = false;
    let idle = document.visibilityState === 'hidden';
    let refreshAfterLoad = false;
    let characterChannel: ReturnType<typeof supabase.channel> | null = null;
    let statsChannel: ReturnType<typeof supabase.channel> | null = null;
    let cachedCampaignId: string | null = null;
    let cachedBodyId: string | null = null;
    let definitionsLoaded = false;
    let assignedId: string | null = null;
    let pendingHP: number | null = null;
    let hpTimer: ReturnType<typeof setTimeout> | null = null;
    let lastHPUpdate = 0;
    const flushHP = () => {
      if (hpTimer) clearTimeout(hpTimer);
      hpTimer = null;
      if (pendingHP === null) return;
      const value = pendingHP;
      pendingHP = null;
      lastHPUpdate = Date.now();
      setCharacter(previous => previous?.id === assignedId ? { ...previous, current_hp: value } : previous);
    };
    const queueHP = (value: number | null) => {
      if (value === null) {
        if (hpTimer) clearTimeout(hpTimer);
        hpTimer = null;
        pendingHP = null;
        setCharacter(previous => previous?.id === assignedId ? { ...previous, current_hp: null } : previous);
        return;
      }
      pendingHP = value;
      if (hpTimer) return;
      const wait = Math.max(0, 400 - (Date.now() - lastHPUpdate));
      if (wait === 0) flushHP();
      else hpTimer = setTimeout(flushHP, wait);
    };
    const onOffline = () => { if (active) { setConnected(false); recordDiagnostic('Network', 'Browser went offline'); } };
    window.addEventListener('offline', onOffline);
    const suspend = () => {
      if (idle) return;
      idle = true;
      recordDiagnostic('App lifecycle / visibilitychange', 'Browser hidden; character synchronization suspended.', 'info', 'Expected when switching apps or turning the screen off.');
      flushHP();
      if (statsChannel) { const previous = statsChannel; statsChannel = null; void supabase.removeChannel(previous); }
      if (characterChannel) {
        const previous = characterChannel;
        characterChannel = null;
        subscribedCharacterId = null;
        void supabase.removeChannel(previous);
      }
    };
    const onOnline = () => { if (active && !idle) void loadCharacter(); };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        suspend();
      } else if (document.visibilityState === 'visible') {
        const wasIdle = idle;
        idle = false;
        if (wasIdle) recordDiagnostic('App lifecycle / visibilitychange', 'Browser visible; character synchronization resuming.', 'info', 'Expected after returning to the browser.');
        if (loadingCharacter) refreshAfterLoad = true;
        else if (characterLoaded.current) void loadCharacter();
      }
    };
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisibilityChange);

    async function connectPlayer() {
      // Reuse the existing anonymous account if possible.
      const { data: sessionData, error: sessionError } =
        await supabase.auth.getSession();

      if (!active) return;

      if (sessionError) {
        recordDiagnostic('Auth session', sessionError.message);
        setMessage(sessionError.message);
        return;
      }

      let session = sessionData.session;

      if (!session) {
        const { data, error } = await supabase.auth.signInAnonymously();

        if (!active) return;

        if (error) {
          recordDiagnostic('Anonymous sign-in', error.message);
          setMessage(error.message);
          return;
        }

        session = data.session;
      }

      if (!session) {
        recordDiagnostic('Auth session', 'Could not establish a player session');
        setMessage('Could not establish a player session.');
        return;
      }

      if (!session.user.is_anonymous) {
        setMessage(
          'This browser is signed in with a regular account. ' +
            'Open the invitation in a separate browser or private window.'
        );
        return;
      }

      if (token) {
        const { error } = await supabase.rpc('claim_character', {
          p_token: token,
        });

        if (!active) return;

        if (error) {
          recordDiagnostic('Claim character', error.message);
          setMessage(error.message);
          return;
        }

        // Remove the one-time token from the address bar.
        window.history.replaceState(
          null,
          '',
          window.location.pathname + window.location.search + '#player'
        );
      }

      await loadCharacter();
    }

    async function loadCharacter() {
      if (loadingCharacter || idle || !navigator.onLine) return;
      loadingCharacter = true;
      try {
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (!active) return;
      if (userError || !userData.user) {
        recordDiagnostic('Character loader / supabase.auth.getUser()', userError?.message ?? 'No authenticated user', 'warning', 'May occur while connectivity recovers after returning to the browser. Check whether subsequent synchronization succeeds.');
        setConnected(false);
        return;
      }
      const { data, error } = await supabase
        .from('characters')
        .select('id, name, balance')
        .eq('player_id', userData.user.id)
        .maybeSingle();

      if (!active) return;

      if (error) {
        recordDiagnostic('Character loader / characters.select()', error.message, 'warning', 'A temporary network failure can cause this. Cached character data remains visible while the app retries.');
        setConnected(false);
        // A network failure is not evidence that character access was revoked.
        // Keep the last successfully loaded dashboard visible while retrying.
        setMessage(error.message);
      } else if (!data) {
        setConnected(false);
        // A GM may revoke access while this browser remains signed in.
        setCharacter(null);
        setFeedCampaignId(null);
        recordDiagnostic('Load character', 'No character assigned');
        setMessage('No character assigned. Ask your GM for a new invitation.');
      } else {
        // Read HP separately so older databases can still show the character.
        const { data: hpData, error: hpError } = await supabase.from('characters')
          .select('current_hp').eq('id', data.id).maybeSingle();
        if (!active) return;
        if (hpError) { recordDiagnostic('Load HP', hpError.message); console.warn('[Player] HP:', hpError.message); }
        if (assignedId !== data.id) {
          assignedId = data.id;
          if (hpTimer) clearTimeout(hpTimer);
          hpTimer = null;
          pendingHP = null;
          lastHPUpdate = 0;
          cachedCampaignId = null;
          cachedBodyId = null;
          definitionsLoaded = false;
          setBody(null);
        }
        setCharacter(previous => ({
          ...data,
          current_hp: previous && previous.id === data.id ? previous.current_hp
            : (hpError || hpData?.current_hp == null ? null : Number(hpData.current_hp)),
        }));
        if (!hpError) queueHP(hpData?.current_hp == null ? null : Number(hpData.current_hp));

        // Cache campaign and stat definitions for the character session.
        if (!cachedCampaignId) {
          const { data: campaignRow, error: campaignError } = await supabase
            .from('characters').select('campaign_id').eq('id', data.id).maybeSingle();
          if (!active) return;
          if (campaignError) recordDiagnostic('Load campaign', campaignError.message);
          else { cachedCampaignId = campaignRow?.campaign_id ?? null; setFeedCampaignId(cachedCampaignId); }
        }
        if (cachedCampaignId && !definitionsLoaded) {
          const { data: definitions, error: definitionError } = await supabase
            .from('stat_definitions').select('id, name').eq('campaign_id', cachedCampaignId);
          if (!active) return;
          if (definitionError) recordDiagnostic('Load stat definitions', definitionError.message);
          else {
            cachedBodyId = (definitions ?? []).find(d => d.name.trim().toLowerCase() === 'body')?.id ?? null;
            definitionsLoaded = true;
          }
        }
        if (cachedBodyId) {
          const { data: bodyRow, error: bodyError } = await supabase.from('character_stats')
            .select('value').eq('character_id', data.id).eq('stat_id', cachedBodyId).maybeSingle();
          if (!active) return;
          if (bodyError) recordDiagnostic('Load BODY', bodyError.message);
          else setBody(bodyRow ? Number(bodyRow.value) : null);
        }
        // Subscribe once per assigned character. Realtime updates arrive after the
        // GM's debounced database write, rather than waiting for the next poll.
        if (!idle && subscribedCharacterId !== data.id) {
          if (characterChannel) void supabase.removeChannel(characterChannel);
          subscribedCharacterId = data.id;
          characterChannel = supabase.channel('player-character-' + data.id)
            .on('postgres_changes', {
              event: 'UPDATE', schema: 'public', table: 'characters',
              filter: 'id=eq.' + data.id,
            }, payload => {
              if (!active) return;
              console.info('[Player Realtime] UPDATE received', {
                characterId: data.id,
                eventType: payload.eventType,
                currentHP: payload.new?.current_hp,
                balance: payload.new?.balance,
              });
              const row = payload.new as Partial<PlayerCharacter>;
              if (row.current_hp !== undefined) queueHP(row.current_hp == null ? null : Number(row.current_hp));
              setCharacter(previous => {
                if (!previous || previous.id !== data.id) return previous;
                return {
                  ...previous,
                  ...(typeof row.name === 'string' ? { name: row.name } : {}),
                  ...(typeof row.balance === 'number' ? { balance: row.balance } : {}),
                };
              });
            })
            .subscribe((status, error) => {
              if (!active) return;
              console.info('[Player Realtime] Channel status:', status, {
                characterId: data.id,
                ...(error ? { error: error.message } : {}),
              });
              if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
                if (!idle && document.visibilityState === 'visible') recordDiagnostic('Character Realtime / subscribe()', error?.message ?? status, 'warning', 'WebSocket interruptions can occur during network changes. If they persist while the app is visible, investigate connectivity.');
                console.warn('[Player Realtime] Subscription problem; reconnect refresh available', error);
              }
            });
        }
        if (!idle && cachedBodyId && !statsChannel) {
          statsChannel = supabase.channel('player-body-' + data.id)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'character_stats', filter: 'character_id=eq.' + data.id }, payload => {
              if (!active || idle || payload.eventType === 'DELETE') return;
              const row = payload.new as { stat_id?: string; value?: number | null };
              if (row.stat_id === cachedBodyId) setBody(row.value == null ? null : Number(row.value));
            }).subscribe((status, error) => {
              if ((status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') && !idle)
                recordDiagnostic('BODY Realtime / subscribe()', error?.message ?? status, 'warning');
            });
        }
        setConnected(navigator.onLine);
        setMessage('');
      }
      characterLoaded.current = true;
      } catch (failure) {
        if (active) {
          recordDiagnostic('Load character exception', failure);
          setConnected(false);
        }
      } finally {
        loadingCharacter = false;
        if (active && !idle && refreshAfterLoad) {
          refreshAfterLoad = false;
          void loadCharacter();
        }
      }
    }

    void connectPlayer();

    // Realtime updates live data; visibility and online events recover missed updates.
    return () => {
      active = false;
      if (hpTimer) clearTimeout(hpTimer);
      if (statsChannel) void supabase.removeChannel(statsChannel);
      if (characterChannel) void supabase.removeChannel(characterChannel);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [token, recordDiagnostic]);

  const maximum = body === null ? null : 10 + 5 * body;
  const hp = character?.current_hp ?? null;
  const percentage = maximum && hp !== null ? Math.max(0, Math.min(100, hp / maximum * 100)) : null;
  const healthLevel = percentage === null ? 'unknown' : percentage <= 25 ? 'critical' : percentage <= 50 ? 'low' : percentage <= 75 ? 'moderate' : 'healthy';

  return (
    <main className="player-terminal">
      {hudMessage && <div className="player-toast-stack" role="status" aria-live="polite">
        {hudQueue.current.slice(0, 2).map((notice, index) => {
          const advance = hudDismissing ? 1 : Math.min(1, Math.abs(hudOffset) / 110);
          const depth = index + 1 - advance;
          const entering = index === 1 && hudStackInitialized.current && !hudVisibleIds.current.has(notice.id);
          return <div key={notice.id}
            className={"player-toast-layer player-toast-queued" + (entering ? " player-toast-back-enter" : "")}
            style={{ transform: `translate(${depth * 8}px, ${-depth * 10}px)`, zIndex: 2 - index,
              filter: `brightness(${1 - depth * .13})` }}
            aria-hidden="true"><HudNotification notice={notice} queued={Math.max(0, hudPending - index - 1)} /></div>;
        })}
        <div className={"player-hud-feed" + (hudDismissing ? " player-hud-dismissing" : "")}
          key={hudMessage.id} style={{ transform: `translateX(${hudOffset}px)` }}
          onPointerDown={hudPointerDown} onPointerMove={hudPointerMove}
          onPointerUp={hudPointerUp} onPointerCancel={hudPointerCancel}
          onTransitionEnd={finishHudDismiss}><HudNotification notice={hudMessage} queued={hudPending} /></div>
      </div>}
      <div className="player-shell">
        <header className="player-card player-header">
          <div className="player-header-top"><span>NIGHT CITY // 2077</span><div className="player-header-actions"><RadioTower size={16} aria-hidden="true" /><button type="button" className="player-logs-trigger" aria-label="Open personal logs" title="Personal logs" disabled={!character || !feedCampaignId} onClick={() => { if (character && feedCampaignId) navigate({ ...navRef.current, logs: true, diagnostics: false }); }}><History size={19} aria-hidden="true" /></button><button type="button" className="player-logs-trigger" aria-label="Open diagnostics" title="Diagnostics" onClick={() => { if (!navRef.current.diagnostics) navigate({ inventory: false, selected: null, logs: false, diagnostics: true }); }}><Bug size={19} aria-hidden="true" /></button><a className="player-logs-trigger" href="/handbook/" target="_blank" rel="noopener noreferrer" aria-label="Open Game Master's Handbook" title="Game Master's Handbook" style={{display:'inline-flex',alignItems:'center',justifyContent:'center',textDecoration:'none'}}><BookOpen size={19} aria-hidden="true" /></a></div></div>
          <h1>{character?.name ?? 'PLAYER TERMINAL'}</h1>
          <p>CHARACTER DASHBOARD</p>
        </header>
        {!diagnosticsOpen && character && phoneOpen && <PlayerPhone characterId={character.id} onBack={goBack} />}
        {character && tacticalVisited && <div style={{ display: tacticalOpen && !diagnosticsOpen ? undefined : 'none' }}><PlayerTacticalFeed active={tacticalOpen && !diagnosticsOpen} characterId={character.id} onBack={goBack} onDice={() => setDiceOpen(true)}
          renderStats={onClose => <PlayerStats onBack={onClose} cyberware={cyberwareData} view={statsView} selectedPosition={statsPosition} onNavigate={(view,position)=>{setStatsView(view);setStatsPosition(position)}} />}
          renderInventory={onClose => <PlayerInventory inventory={inventoryData} onBack={onClose} onSelect={id=>setInventorySelection(id)} initialSelectedId={inventorySelection} />}
          onOpenInventory={() => setInventorySelection(null)} currentHp={hp} maxHp={maximum} weapons={(['weapon_1','weapon_2'] as const).map(slot => {
          const entry=inventoryData.entries.find(row=>row.equipped_slot===slot);
          const item=entry?inventoryData.catalog[entry.item_id]:undefined;
          const properties=item?.properties??{};
          const attack=(properties.attack??{}) as Record<string,unknown>;
          const magazine=(properties.magazine??{}) as Record<string,unknown>;
          const remaining=entry?.instance_data?.remaining_attacks;
          return entry&&item?{name:item.name,type:String(properties.weapon_class??'Weapon'),dice:typeof attack.dice==='number'?attack.dice+'d6':'—',accuracy:typeof attack.accuracy_threshold==='number'?attack.accuracy_threshold+'+':'—',damage:typeof attack.damage_per_success==='number'?String(attack.damage_per_success):'—',ammo:(typeof remaining==='number'?remaining:magazine.capacity)===undefined?'—':String(typeof remaining==='number'?remaining:magazine.capacity)+'/'+String(magazine.capacity??'—')}:null;
        }).filter((weapon):weapon is NonNullable<typeof weapon>=>weapon!==null)} /></div>}
        {!diagnosticsOpen && character && transferOpen && <PlayerTransfers key={transferOpen + character.id} kind={transferOpen} character={character} inventory={inventoryData} onBack={goBack} />}
        {!diagnosticsOpen && character && statsOpen && <PlayerStats onBack={goBack} cyberware={cyberwareData} view={statsView} selectedPosition={statsPosition} onNavigate={updateStats} />}
        {!diagnosticsOpen && character && inventoryVisited && <div style={{ display: inventoryOpen && !statsOpen && !transferOpen && !phoneOpen && !tacticalOpen ? undefined : 'none' }}><PlayerInventory inventory={inventoryData} initialSelectedId={inventorySelection} onBack={goBack} onSelect={selectInventoryItem} /></div>}
        {!diagnosticsOpen && character ? (
          <div style={{ display: inventoryOpen || statsOpen || transferOpen || phoneOpen || tacticalOpen ? 'none' : 'flex', flexDirection: 'column', gap: 12 }}>
            <section className="player-card player-health" aria-label="Character health">
              <div className="player-section-heading"><span><HeartPulse size={19} aria-hidden="true" /> HEALTH</span><strong>{hp !== null && maximum !== null ? `${hp} / ${maximum} HP` : 'HP unavailable'}</strong></div>
              <div className="player-hp-track" role="progressbar" aria-label="HP" aria-valuemin={0} aria-valuemax={maximum ?? 100} aria-valuenow={hp ?? 0}>
                <div className={`player-hp-fill ${healthLevel}`} style={{ width: `${percentage ?? 0}%` }} />
              </div>
              <div className="player-health-meta"><span>BODY {body ?? '—'}</span><span>{percentage === null ? 'AWAITING DATA' : `${Math.round(percentage)}% REMAINING`}</span></div>
            </section>
            <div className="player-quick-grid">
              <section className="player-card player-quick-card">
                <div className="player-quick-label"><Wallet size={18} aria-hidden="true" /> BALANCE</div>
                <strong className="player-balance">{Number(character.balance).toLocaleString('en-US')} E$</strong>
              </section>
              <section className="player-card player-quick-card">
                <div className="player-quick-label"><Dices size={18} aria-hidden="true" /> DICE</div>
                <button type="button" className="player-dice-placeholder" onClick={() => setDiceOpen(true)}><Dices size={17} aria-hidden="true" /> ROLL</button>
              </section>
            </div>
            <PlayerLoadout inventory={inventoryData} onInspect={id => openInventory(id)} onInventory={() => openInventory()} />
            <section className="player-card player-navigation">
              <h2>CHARACTER</h2>
              <div className="player-nav-grid">
                <button type="button" className="player-nav-tile" onClick={() => navigate({ inventory: false, selected: null, logs: false, stats: true })} style={{ cursor: "pointer", font: "inherit" }}><UserRound size={24} aria-hidden="true" /><span>STATS</span></button>
                <button type="button" className="player-nav-tile" onClick={() => openInventory()} style={{ cursor: "pointer", font: "inherit" }}><Backpack size={24} aria-hidden="true" /><span>INVENTORY</span></button>
                <button type="button" className="player-nav-tile" onClick={() => navigate({ inventory: false, selected: null, logs: false, phone: true })} style={{ cursor: "pointer", font: "inherit" }}><span className="player-phone-icon"><img src="/ghost-link-icon.svg" width={30} height={30} alt="" aria-hidden="true" />{phoneUnread > 0 && <b className="player-phone-unread">{phoneUnread > 99 ? "99+" : phoneUnread}</b>}</span><span>GHOST//LINK</span></button>
                <button type="button" className="player-nav-tile" onClick={() => navigate({ inventory: false, selected: null, logs: false, tactical: true })} style={{ cursor: "pointer", font: "inherit" }}><span className="player-phone-icon"><img src="/tactical-feed-icon.svg" width={30} height={30} alt="" aria-hidden="true" /></span><span>TACTICAL//FEED</span></button>
                <button type="button" className="player-nav-tile" onClick={() => navigate({ inventory: false, selected: null, logs: false, transfer: "money" })} style={{ cursor: "pointer", font: "inherit" }}><Send size={24} aria-hidden="true" /><span>SEND MONEY</span></button>
                <button type="button" className="player-nav-tile" onClick={() => navigate({ inventory: false, selected: null, logs: false, transfer: "item" })} style={{ cursor: "pointer", font: "inherit" }}><Package size={24} aria-hidden="true" /><span>SEND ITEM</span></button>
              </div>
            </section>
            <footer className="player-footer"><span className={connected ? "player-online" : "player-offline"}>{connected ? <Wifi size={14} aria-hidden="true" /> : <WifiOff size={14} aria-hidden="true" />}{connected ? "CONNECTED" : "DISCONNECTED"}</span><span>PLAYER TERMINAL</span></footer>
          </div>
        ) : !diagnosticsOpen ? <section className="player-card player-message" role="status">{!character && (!message || message === 'Connecting...') ? <PlayerLoading message="Connecting to Night City..." /> : message}</section> : null}

      </div>
      {diagnosticsOpen && <div className="player-logs-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) goBack(); }}>
        <section className="player-logs-dialog" role="dialog" aria-modal="true" aria-label="Diagnostics">
          <header className="player-logs-heading">
            <div><h2><Bug size={20} aria-hidden="true" /> DIAGNOSTICS</h2><p>Connection and application history · last 50 entries</p></div>
          </header>
          <div className="player-diagnostics-actions">
            <button type="button" className="player-diagnostics-icon" aria-label="Copy diagnostic logs" title="Copy diagnostic logs" onClick={() => void navigator.clipboard.writeText(diagnostics.map(entry => `[${entry.time}] [${entry.severity ?? 'error'}] ${entry.source}: ${entry.message}${entry.hint ? ' — ' + entry.hint : ''}`).join('\\n'))}><Copy size={18} aria-hidden="true" /></button>
            <button type="button" className="player-diagnostics-icon player-diagnostics-clear" aria-label="Clear diagnostic logs" title="Clear diagnostic logs" onClick={() => { if (!window.confirm('Clear all diagnostic logs from this device?')) return; setDiagnostics([]); try { localStorage.removeItem(diagnosticKey); } catch { /* Storage unavailable */ } }}><Trash2 size={18} aria-hidden="true" /></button>
          </div>
          <div className="player-logs-list">
            {diagnostics.length === 0 ? <p className="player-logs-empty">No diagnostic events recorded yet.</p> : [...diagnostics].reverse().map((entry, index) => <article className="player-logs-entry" key={`${entry.time}-${index}`}>
              <span className="player-logs-icon" style={{ color: entry.severity === 'info' ? '#7fd2dc' : entry.severity === 'warning' ? '#e9c04c' : '#ff9b9b' }}>
                {entry.severity === 'info' ? <Info size={18} /> : entry.severity === 'warning' ? <AlertTriangle size={18} /> : <Bug size={18} />}
              </span>
              <div className="player-logs-entry-body">
                <p>{entry.message}</p>
                <span style={{ display: 'block', overflowWrap: 'anywhere' }}>{entry.source} · {entry.severity ?? 'error'}</span>
                {entry.hint && <p style={{ color: '#9bb0c0', marginTop: 7 }}>{entry.hint}</p>}
              </div>
              <time dateTime={entry.time} title={new Date(entry.time).toLocaleString()}>{new Date(entry.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>
            </article>)}
          </div>
          <footer className="player-logs-footer"><span>{diagnostics.length} entries stored on this device</span><button type="button" onClick={goBack}>Close</button></footer>
        </section>
      </div>}
      {diceOpen && character && !diagnosticsOpen && <DiceSpotlight characterId={character.id} campaignId={feedCampaignId} onClose={() => setDiceOpen(false)} />}
      {!diagnosticsOpen && character && feedCampaignId && <PlayerSpotlights campaignId={feedCampaignId} characterId={character.id} />}
      {!diagnosticsOpen && character && feedCampaignId && <PlayerMarketplace characterId={character.id} />}
      {character && feedCampaignId && <PlayerCallSpotlight characterId={character.id} />}
      {!diagnosticsOpen && logsVisited && character && feedCampaignId && <div style={{ display: logsOpen ? undefined : 'none' }}><PlayerLogs campaignId={feedCampaignId} characterId={character.id} onClose={goBack} /></div>}
    </main>
  );
}
