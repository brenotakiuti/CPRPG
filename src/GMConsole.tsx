import { GMCampaignStatsProvider, useGMCampaignStats } from './GMCampaignStats';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useGMArtworkCache } from './useGMArtworkCache';
import { GMControlDock, GMUtilityWindow, type UtilityId } from './GMControlDock';
import { GMCharacterDataProvider, useGMCharacterData } from './GMCharacterData';
import { QRCodeSVG } from 'qrcode.react';
import { Brain, Dumbbell, Eye, Landmark, LayoutDashboard, Settings, LockKeyhole, Copy, Settings2, ScrollText, BookOpen, Package, Users, Wrench, Zap, Slice, ChevronsUpDown, Check } from 'lucide-react';
import type { Campaign } from './CampaignSelection';
import { supabase } from './supabase';
import Bank from './Bank';
import GMInventory from './GMInventory';
import LiveSession from './LiveSession';
import CampaignLogs from './CampaignLogs';
import Ripperdoc from './Ripperdoc';
import GMPhone from './GMPhone';
import GMCallSpotlight from './GMCallSpotlight';
import CombatMaps from './CombatMaps';
import NightCityMarketplace from './NightCityMarketplace';

// Temporary visual thresholds; can later be supplied by campaign stat-tier records.
const DEFAULT_STAT_TIERS = [
  { min: 0, name: 'Basic', color: '#8b95a4' },
  { min: 5, name: 'Trained', color: '#4ade80' },
  { min: 10, name: 'Expert', color: '#32c5c5' },
  { min: 15, name: 'Elite', color: '#bd7bea' },
  { min: 20, name: 'Legendary', color: '#f59e0b' },
] as const;

function statTier(value: number) {
  return [...DEFAULT_STAT_TIERS].reverse().find((tier) => value >= tier.min)
    ?? DEFAULT_STAT_TIERS[0];
}

function StatIcon({ number }: { number: number }) {
  const iconProps = { size: 23, strokeWidth: 1.9, 'aria-hidden': true as const };
  switch (number) {
    case 1: return <Dumbbell {...iconProps} />;
    case 2: return <Zap {...iconProps} />;
    case 3: return <Wrench {...iconProps} />;
    case 4: return <Brain {...iconProps} />;
    case 5: return <Eye {...iconProps} />;
    default: return <span className="gm-stat-number-icon">{number}</span>;
  }
}

type BodyStatDefinition = { id: string; name: string };
const bodyStatDefinitionCache = new Map<string, Promise<BodyStatDefinition[]>>();
function getStatDefinitions(campaignId: string): Promise<BodyStatDefinition[]> {
  const cached = bodyStatDefinitionCache.get(campaignId);
  if (cached) return cached;
  const request = (async () => {
    const { data, error } = await supabase.from('stat_definitions')
      .select('id,name').eq('campaign_id',campaignId);
    if (error) throw error;
    return (data ?? []) as BodyStatDefinition[];
  })();
  bodyStatDefinitionCache.set(campaignId, request);
  void request.catch(() => {
    if (bodyStatDefinitionCache.get(campaignId) === request) bodyStatDefinitionCache.delete(campaignId);
  });
  return request;
}

type GMConsoleProps = {
  campaign: Campaign;
  onSwitchCampaign: () => void;
};

function GMConsoleContent({
  campaign,
  onSwitchCampaign,
}: GMConsoleProps) {
  useGMArtworkCache();
  const sharedCharacterData = useGMCharacterData();
  const [page, setPage] = useState<'live' | 'overview' | 'bank' | 'characters' | 'inventory' | 'ripperdoc' | 'logs' | 'phone' | 'combat' | 'market'>(() => {
    const saved = sessionStorage.getItem('gm-page:' + campaign.id);
    return saved === 'map-editor' ? 'combat' : saved === 'live' || saved === 'logs' || saved === 'phone' || saved === 'combat' || saved === 'market' ? saved : 'phone';
  });
  // Mount data-heavy tools on first visit, then retain their data and Realtime subscriptions.
  const [visitedTools, setVisitedTools] = useState<string[]>(() => {
    const saved = sessionStorage.getItem('gm-page:' + campaign.id) ?? 'phone';
    return ['live', 'bank', 'logs', 'inventory', 'ripperdoc', 'phone', 'combat', 'market', 'map-editor'].includes(saved) ? [saved === 'map-editor' ? 'combat' : saved] : [];
  });
  const openPage = (next: typeof page) => {
    if (next === 'bank' || next === 'inventory' || next === 'ripperdoc' || next === 'characters' || next === 'overview') {
      openUtility(next);
      return;
    }
    if(next!==page){window.history.pushState({...window.history.state,gmPage:next,gmWindows:utilityRef.current},'');setPage(next);}
    if (['live', 'bank', 'logs', 'inventory', 'ripperdoc', 'phone', 'combat', 'market'].includes(next)) {
      setVisitedTools(previous => previous.includes(next) ? previous : [...previous, next]);
    }
  };
  const [appSwitcherOpen, setAppSwitcherOpen] = useState(false);
  const [pageBeforeLogs, setPageBeforeLogs] = useState<Exclude<typeof page, 'logs'>>('phone');
  const openLogs = () => {
    if (page !== 'logs') setPageBeforeLogs(page);
    openPage('logs');
  };
  const closeLogs = () => { if(window.history.state?.gmPage==='logs')window.history.back();else openPage(pageBeforeLogs); };
  const [utilityWindows, setUtilityWindows] = useState<UtilityId[]>([]);
  const utilityRef=useRef<UtilityId[]>([]);
  const [exitPrompt,setExitPrompt]=useState(false);
  const windowHistoryKey='gm-window-history:'+campaign.id;
  const navigationInitialized=useRef(false);
  useEffect(()=>{
    utilityRef.current=utilityWindows;
    sessionStorage.setItem(windowHistoryKey,JSON.stringify(utilityWindows));
  },[utilityWindows,windowHistoryKey]);
  useEffect(()=>{
    if(navigationInitialized.current)return;
    navigationInitialized.current=true;
    // Keep an application-owned history boundary behind the active view.
    const existing=window.history.state;
    if(!existing?.gmBoundary){
      window.history.replaceState({...existing,gmBoundary:true,gmPage:page},'');
      window.history.pushState({...existing,gmBoundary:false,gmPage:page,gmWindows:[]},'');
    }
    const onPop=(event:PopStateEvent)=>{
      if(event.state?.gmBoundary){
        setExitPrompt(true);
        window.history.pushState({...event.state,gmBoundary:false,gmPage:page,gmWindows:utilityRef.current},'');
        return;
      }
      const target=Array.isArray(event.state?.gmWindows)?event.state.gmWindows as UtilityId[]:[];
      utilityRef.current=target;
      setUtilityWindows(target);
      setFocusedUtility(target.length?target[target.length-1]:null);
    };
    window.addEventListener('popstate',onPop);
    return()=>window.removeEventListener('popstate',onPop);
  },[]);
  const [focusedUtility, setFocusedUtility] = useState<UtilityId | null>(null);
  const openUtility = (id: UtilityId) => {
    const next=utilityRef.current.filter(x=>x!==id).concat(id);
    utilityRef.current=next;
    window.history.pushState({...window.history.state,gmWindows:next,gmPage:page},'');
    setUtilityWindows(next);
    setFocusedUtility(id);
    if (['bank', 'inventory', 'ripperdoc'].includes(id)) setVisitedTools(previous => previous.includes(id) ? previous : [...previous, id]);
  };
  const closeUtility = (id: UtilityId) => {
    const next=utilityRef.current.filter(item=>item!==id);
    utilityRef.current=next;
    window.history.replaceState({...window.history.state,gmWindows:next},'');
    setUtilityWindows(next);
    setFocusedUtility(previous => previous === id ? null : previous);
  };
  const utilityWindow = (id: UtilityId, children: ReactNode) => utilityWindows.includes(id) ? (
    <GMUtilityWindow key={id} title={{bank:'Bank',ripperdoc:'Ripperdoc',inventory:'Inventory',overview:'Campaign Settings',characters:'Characters'}[id]} active={focusedUtility === id} onFocus={() => setFocusedUtility(id)} onClose={() => closeUtility(id)} offset={utilityWindows.indexOf(id)}>{children}</GMUtilityWindow>
  ) : null;
  const [tacticalTab, setTacticalTab] = useState<'broadcast' | 'editor' | 'shared'>(() => {
    const saved=sessionStorage.getItem('gm-tactical-tab:'+campaign.id);
    return saved==='editor'||saved==='shared'?saved:'broadcast';
  });
  const selectTacticalTab=(next:'broadcast'|'editor'|'shared')=>{
    if(next===tacticalTab)return;
    window.history.pushState({...window.history.state,gmPage:'combat',gmTacticalTab:next,gmWindows:utilityRef.current},'');
    setTacticalTab(next);
    if(next==='editor')setEditorVisited(true);
  };
  useEffect(()=>{sessionStorage.setItem('gm-tactical-tab:'+campaign.id,tacticalTab);},[campaign.id,tacticalTab]);
  useEffect(()=>{
    if(window.history.state?.gmPage===undefined)window.history.replaceState({...window.history.state,gmPage:page,gmTacticalTab:tacticalTab,gmWindows:utilityRef.current},'');
    const onPop=(event:PopStateEvent)=>{
      if(event.state?.gmBoundary)return;
      const next=event.state?.gmPage;
      if(['live','overview','bank','characters','inventory','ripperdoc','logs','phone','combat','market'].includes(next)){
        setPage(next);
        setVisitedTools(old=>old.includes(next)?old:[...old,next]);
      }
      const tactical=event.state?.gmTacticalTab;
      if(tactical==='broadcast'||tactical==='editor'||tactical==='shared'){
        setTacticalTab(tactical);
        if(tactical==='editor')setEditorVisited(true);
      }
    };
    window.addEventListener('popstate',onPop);
    return()=>window.removeEventListener('popstate',onPop);
  },[]);

  const [editorVisited, setEditorVisited] = useState(() => sessionStorage.getItem('gm-tactical-tab:'+campaign.id)==='editor');
  const [sharedDisplayToken,setSharedDisplayToken] = useState('');
  const [sharedDisplayError,setSharedDisplayError] = useState('');
  useEffect(()=>{
    let active=true;
    void supabase.rpc('ensure_tactical_shared_display',{p_campaign_id:campaign.id}).then(({data,error})=>{
      if(!active)return;
      if(error)setSharedDisplayError(error.message);
      else setSharedDisplayToken(String(data||''));
    });
    return ()=>{active=false};
  },[campaign.id]);
  const sharedDisplayLink=sharedDisplayToken ? window.location.origin+window.location.pathname+'#shared='+sharedDisplayToken : '';

  const [phoneUnread, setPhoneUnread] = useState(0);
  const refreshPhoneUnread = useCallback(async () => {
    const result = await supabase.rpc('phone_gm_unread', { p_campaign_id: campaign.id });
    if (result.error) {
      console.warn('[Ghost//Link] GM unread count unavailable:', result.error.message);
      return;
    }
    const rows = (result.data || []) as Array<{ unread_count: number }>;
    setPhoneUnread(rows.reduce((sum, row) => sum + Number(row.unread_count || 0), 0));
  }, [campaign.id]);
  useEffect(() => {
    void refreshPhoneUnread();
    const channel = supabase.channel('gm-phone-badge-' + campaign.id)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'phone_messages', filter: 'campaign_id=eq.' + campaign.id }, () => { void refreshPhoneUnread(); })
      .subscribe();
    const focus = () => { void refreshPhoneUnread(); };
    window.addEventListener('focus', focus);
    return () => { window.removeEventListener('focus', focus); void supabase.removeChannel(channel); };
  }, [campaign.id, refreshPhoneUnread]);
  const [selectedId, setSelectedId] = useState(() => sessionStorage.getItem('gm-selected-character:' + campaign.id) || '');
  const [detailTab, setDetailTab] = useState<'stats' | 'cyberware' | 'inventory' | 'access'>(() => {
    const saved = sessionStorage.getItem('gm-character-tab:' + campaign.id);
    return saved === 'cyberware' || saved === 'inventory' || saved === 'access' ? saved : 'stats';
  });
  const [search, setSearch] = useState('');

  type CharacterOption = {
    id: string;
    name: string;
    player_id: string | null;
    balance: number;
    body: number | null;
    current_hp: number | null;
  };

  const [characters, setCharacters] = useState<CharacterOption[]>([]);
  const {byCharacter:sharedStats,loading:statsLoading,error:statsError}=useGMCampaignStats();
  const [invitations, setInvitations] = useState<Record<string, string>>({});

  const [inviteMessage, setInviteMessage] = useState('');
  const [resettingCharacterId, setResettingCharacterId] = useState<string | null>(null);

  const [creationQrVisible, setCreationQrVisible] = useState(false);
  const [creationQrSeconds, setCreationQrSeconds] = useState(30);
  const [creationToken, setCreationToken] = useState('');
  const [creationEnabled, setCreationEnabled] = useState(false);
  const [creationSaving, setCreationSaving] = useState(false);
  const [creationError, setCreationError] = useState('');
  const [startingPoints, setStartingPoints] = useState(30);
  const [startingMoney, setStartingMoney] = useState('0');
  const [rulesLoading, setRulesLoading] = useState(true);
  const [rulesSaving, setRulesSaving] = useState(false);
  const [rulesMessage, setRulesMessage] = useState('');

  useEffect(() => {
    let active = true;
    setCreationQrVisible(false);
    setCreationToken('');
    setCreationEnabled(false);
    setCreationError('');
    async function loadSettings() {
      const { data, error } = await supabase.rpc('get_character_creation_settings', {
        p_campaign_id: campaign.id,
      });
      if (!active) return;
      if (error) setCreationError(error.message);
      else if (data?.[0]) {
        setCreationToken(data[0].creation_token);
        setCreationEnabled(data[0].creation_enabled);
      }
    }
    void loadSettings();
    return () => { active = false; };
  }, [campaign.id]);

  useEffect(() => {
    let active = true;
    setRulesLoading(true);
    setRulesMessage('');
    async function loadRules() {
      const { data, error } = await supabase.from('campaigns')
        .select('starting_attribute_points, starting_money')
        .eq('id', campaign.id).single();
      if (!active) return;
      if (error) setRulesMessage(error.message);
      else {
        setStartingPoints(data.starting_attribute_points);
        setStartingMoney(String(data.starting_money));
      }
      setRulesLoading(false);
    }
    void loadRules();
    return () => { active = false; };
  }, [campaign.id]);

  async function saveCreationRules() {
    const amount = Number(startingMoney);
    if (rulesSaving || rulesLoading || !Number.isInteger(startingPoints) ||
      startingPoints < 15 || startingPoints > 100 ||
      !/^\d+$/.test(startingMoney.trim()) || !Number.isSafeInteger(amount) || amount < 0) return;
    setRulesSaving(true);
    setRulesMessage('');
    const { data, error } = await supabase.from('campaigns')
      .update({ starting_attribute_points: startingPoints, starting_money: amount })
      .eq('id', campaign.id).eq('gm_id', campaign.gm_id)
      .select('starting_attribute_points, starting_money').single();
    if (error) setRulesMessage(error.message);
    else {
      setStartingPoints(data.starting_attribute_points);
      setStartingMoney(String(data.starting_money));
      setRulesMessage('Settings saved. New characters will use these values.');
    }
    setRulesSaving(false);
  }

  async function toggleCreation() {
    if (!creationToken || creationSaving) return;
    setCreationSaving(true);
    setCreationError('');
    const { data, error } = await supabase.rpc('set_character_creation_enabled', {
      p_campaign_id: campaign.id,
      p_enabled: !creationEnabled,
    });
    if (error) setCreationError(error.message);
    else setCreationEnabled(data);
    setCreationSaving(false);
  }

  // Creation QR is intentionally temporary; the reusable link remains available to the GM.
  useEffect(() => {
    if (!creationQrVisible) return;
    const expiresAt = Date.now() + 30000;
    const interval = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000));
      setCreationQrSeconds(remaining);
      if (remaining === 0) setCreationQrVisible(false);
    }, 250);
    return () => clearInterval(interval);
  }, [creationQrVisible]);

  function toggleCreationQr() {
    if (!creationQrVisible) setCreationQrSeconds(30);
    setCreationQrVisible(previous => !previous);
  }

  const creationLink = creationToken
    ? window.location.origin + window.location.pathname + window.location.search + '#create=' + creationToken
    : '';


  useEffect(() => {
    let active = true;

    async function loadCharacters() {
      const { data, error } = await supabase
        .from('characters')
        .select('id, name, player_id, balance')
        .eq('campaign_id', campaign.id)
        .order('name');

      if (!active) return;

      if (error) {
        setInviteMessage(error.message);
      } else {
        const rows = data ?? [];
        // HP is optional: an unapplied migration must never hide the roster.
        setCharacters(previous => rows.map(row => {
          const existing = previous.find(character => character.id === row.id);
          return { ...row, body: existing?.body ?? null, current_hp: existing?.current_hp ?? null };
        }));
        const { data: hpValues, error: hpError } = await supabase
          .from('characters')
          .select('id, current_hp')
          .eq('campaign_id', campaign.id);
        if (!active) return;
        const hpByCharacter = new Map((hpError ? [] : hpValues ?? []).map(row => [row.id, row.current_hp]));
        // Resolve BODY through the same stat definitions used by the Characters page.
        // Do not rely on a PostgREST embedded join, which may fail under RLS.
        let bodyByCharacter = new Map<string, number>();
        let bodyError: string | null = null;
        try {
          const definitions = await getStatDefinitions(campaign.id);
          const bodyDefinition = definitions.find(d => d.name.trim().toLowerCase() === 'body');
          if (bodyDefinition) {
            const { data: bodyValues, error: valuesError } = await supabase
              .from('character_stats')
              .select('character_id, value')
              .eq('campaign_id', campaign.id)
              .eq('stat_id', bodyDefinition.id);
            if (valuesError) throw valuesError;
            bodyByCharacter = new Map((bodyValues ?? []).map(row => [row.character_id, Number(row.value)]));
          } else {
            bodyError = 'BODY definition not found';
          }
        } catch (err) {
          bodyError = err instanceof Error ? err.message : 'Unable to load BODY';
        }
        if (!active) return;
        if (hpError) console.warn('[GM] HP loading:', hpError.message);
        if (bodyError) console.warn('[GM] BODY loading:', bodyError);
        setCharacters(previous => rows.map(row => {
          const existing = previous.find(character => character.id === row.id);
          return {
            ...row,
            body: bodyError ? (existing?.body ?? null) : (bodyByCharacter.get(row.id) ?? existing?.body ?? null),
            current_hp: hpError ? (existing?.current_hp ?? null) : (hpByCharacter.get(row.id) == null ? null : Number(hpByCharacter.get(row.id))),
          };
        }));
        // Once claimed, an invitation is no longer usable; hide its old link.
        setInvitations((previous) => {
          const next = { ...previous };
          for (const character of data ?? []) {
            if (character.player_id) delete next[character.id];
          }
          return next;
        });
      }
    }

    // Listen to successful database assignments, not merely link visits.
    const channel = supabase
      .channel(`gm-character-assignments-${campaign.id}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'characters',
          filter: `campaign_id=eq.${campaign.id}`,
        },
        () => {
          void loadCharacters();
        }
      )
      .subscribe();

    // Fetch after subscribing to minimize the claim-between-steps race.
    void loadCharacters();

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [campaign.id]);

  async function generateInvitation(characterId: string) {
    setInviteMessage('');

    const { data: token, error } = await supabase.rpc(
      'create_character_invitation',
      { p_character_id: characterId }
    );

    if (error) {
      setInviteMessage(error.message);
      return;
    }

    const url = new URL(window.location.href);
    url.hash = `player=${token}`;

    setInvitations((previous) => ({
      ...previous,
      [characterId]: url.toString(),
    }));
  }

  async function resetPlayerAccess(characterId: string, characterName: string) {
    if (!window.confirm(
      `Revoke access to ${characterName}? The previous player will lose access. You can generate a new invitation later.`
    )) return;

    setInviteMessage('');
    setResettingCharacterId(characterId);

    try {
      // Revoke access only; invitation generation remains a separate GM action.
      const { error } = await supabase.rpc(
        'reset_character_player_access',
        { p_character_id: characterId }
      );

      if (error) {
        setInviteMessage(error.message);
        return;
      }
      setCharacters((previous) =>
        previous.map((character) =>
          character.id === characterId ? { ...character, player_id: null } : character
        )
      );
      setInvitations((previous) => {
        const next = { ...previous };
        delete next[characterId];
        return next;
      });
      // Keep successful revocations in the developer console, not the GM UI.
      console.debug('[GM Console] Player access revoked', { characterId, characterName });
    } catch {
      setInviteMessage('Could not reset player access. Please try again.');
    } finally {
      setResettingCharacterId(null);
    }
  }

  useEffect(() => {
    sessionStorage.setItem('gm-page:' + campaign.id, page);
  }, [page, campaign.id]);
  useEffect(() => { sessionStorage.setItem('gm-selected-character:' + campaign.id, selectedId); }, [campaign.id, selectedId]);
  useEffect(() => { sessionStorage.setItem('gm-character-tab:' + campaign.id, detailTab); }, [campaign.id, detailTab]);

  const selected = characters.find((c) => c.id === selectedId) ?? characters[0];
  const stats = selected ? (sharedStats[selected.id] ?? []) : [];

  const visible = characters.filter((c) => c.name.toLowerCase().includes(search.toLowerCase()));
  const navigation = [
    { id: 'live', label: 'Live Session', icon: LayoutDashboard },
    { id: 'characters', label: 'Characters', icon: Users },
    { id: 'bank', label: 'Bank', icon: Landmark },
    { id: 'inventory', label: 'Inventory', icon: Package },
    { id: 'phone', label: 'Ghost//Link', icon: null },
    { id: 'ripperdoc', label: 'Ripperdoc', icon: Slice },
    { id: 'combat', label: 'Tactical//Feed', icon: null },
    { id: 'overview', label: 'Campaign Settings', icon: Settings },
  ] as const;
  const creationControls = (
    <div className="gm-invitations-layout">
      <section className="gm-invitations-access" aria-label="Character creation access">
        <div className="gm-invitations-access-header">
          <div>
            <h3>Character Creation Access</h3>
            <p>Share this link to let players create a new character.</p>
          </div>
          <div className="creation-toggle-group">
            <span>{creationEnabled ? 'Enabled' : 'Disabled'}</span>
            <button type="button" className={creationEnabled ? 'creation-switch is-enabled' : 'creation-switch'}
              role="switch" aria-checked={creationEnabled} aria-label="Enable character creation"
              disabled={!creationToken || creationSaving} onClick={() => void toggleCreation()}>
              <span className="creation-switch-thumb" />
            </button>
          </div>
        </div>
        <label className="gm-invitations-link-label" htmlFor="gm-creation-link">INVITATION LINK</label>
        <div className="creation-link-row">
          <input id="gm-creation-link" readOnly aria-label="Character creation link" value={creationLink}
            placeholder="Loading link..." title={creationLink} />
          <button type="button" className="creation-copy-button" aria-label="Copy character creation link"
            title="Copy character creation link" disabled={!creationLink}
            onClick={() => void navigator.clipboard.writeText(creationLink)}>
            <Copy size={18} aria-hidden="true" />
          </button>
        </div>
        <p className="gm-invitations-link-help">Anyone with this link can create a character while access is enabled.</p>
        <button type="button" className="gm-invitations-qr-toggle" disabled={!creationLink || !creationEnabled}
          onClick={toggleCreationQr}>
          {creationQrVisible ? 'Hide QR Code' : 'Show QR Code'}
        </button>
        {creationError && <p className="creation-error" role="alert">{creationError}</p>}
      </section>
      <section className="gm-invitations-qr" aria-label="QR Code">
        <h3>QR Code</h3>
        <div className="gm-invitations-qr-body">
          <div className="gm-invitations-qr-image">
            {creationQrVisible && creationEnabled && creationLink ? (
              <QRCodeSVG value={creationLink} size={126} marginSize={2} bgColor="#ffffff" fgColor="#111111" />
            ) : (
              <LockKeyhole size={38} strokeWidth={1.6} aria-label="QR code locked" />
            )}
          </div>
          <div className="gm-invitations-qr-countdown" aria-live="off">
            {creationQrVisible && creationEnabled && creationLink ? `00:${String(creationQrSeconds).padStart(2, '0')}` : '\u00a0'}
          </div>
        </div>
      </section>
    </div>
  );

  const charactersContent = (
        <div className="gm-characters-layout">
          <aside className="gm-roster">
            <div className="gm-roster-heading"><strong>Roster</strong><span>{characters.length}</span></div>
            <input aria-label="Search characters" placeholder="Search..." value={search}
              onChange={(e) => setSearch(e.target.value)} />
            {visible.map((character) => (
              <button type="button" key={character.id}
                className={selected?.id === character.id ? 'gm-roster-card selected' : 'gm-roster-card'}
                onClick={() => { setSelectedId(character.id); setDetailTab('stats'); setInviteMessage(''); }}>
                <span className="gm-roster-card-top">
                  <span className="gm-avatar" aria-hidden="true">♙</span>
                  <span><strong>{character.name}</strong><small>Character</small></span>
                </span>
                <small className={character.player_id ? 'gm-assigned' : 'gm-unassigned'}>
                  {character.player_id ? '● Assigned to player' : '○ Unassigned'}
                </small>
              </button>
            ))}
            {visible.length === 0 && <p className="gm-muted">No matching characters.</p>}
          </aside>
          <main className="gm-character-details">
            {selected ? (
              <>
                <div className="gm-character-header">
                  <div><h2>{selected.name}</h2><p>Character</p></div>
                  <div className="gm-character-header-actions">
                    <strong className="gm-character-balance-value">{selected.balance.toLocaleString('en-US')} E$</strong>
                    <small className={selected.player_id ? 'gm-assigned' : 'gm-unassigned'}>{selected.player_id ? '● Assigned to player' : '○ Unassigned'}</small>
                  </div>
                </div>
                <div className="gm-detail-tabs" role="tablist" aria-label="Character details">
                  {(['stats', 'cyberware', 'inventory', 'access'] as const).map(tab => (
                    <button key={tab} role="tab" aria-selected={detailTab === tab} className={detailTab === tab ? 'selected' : ''}
                      onClick={() => setDetailTab(tab)}>{tab[0].toUpperCase() + tab.slice(1)}</button>
                  ))}
                </div>
                {detailTab === 'stats' && (
                  <div className="gm-character-stats">
                    {statsLoading ? <p className="gm-muted">Loading stats...</p>
                      : statsError ? <p className="gm-stats-error" role="alert">{statsError}</p>
                      : stats.length === 0 ? <p className="gm-muted">No stats assigned to this character yet.</p>
                      : <div className="gm-stats-list">
                          {stats.map((stat) => {
                            const tier = statTier(stat.value);
                            const maximum = Math.max(stat.maxValue, 1);
                            const percent = Math.max(0, Math.min(100, (stat.value / maximum) * 100));
                            return (
                              <div className="gm-stat-row" key={stat.id}>
                                <div className="gm-stat-row-main">
                                  <div className="gm-stat-icon"><StatIcon number={stat.statNumber} /></div>
                                  <div className="gm-stat-label">
                                    <strong>{stat.name}</strong>
                                    {stat.description && <small>{stat.description}</small>}
                                  </div>
                                  <div className="gm-stat-value" style={{ color: tier.color }}>
                                    <strong>{stat.value}</strong>
                                    <small>{tier.name}</small>
                                  </div>
                                </div>
                                <div className="gm-stat-track" role="meter" aria-label={stat.name}
                                  aria-valuemin={0} aria-valuemax={maximum}
                                  aria-valuenow={Math.max(0, Math.min(maximum, stat.value))}
                                  aria-valuetext={`${stat.value} — ${tier.name}`}>
                                  <div className="gm-stat-fill" style={{ width: `${percent}%`, backgroundColor: tier.color }} />
                                </div>
                              </div>
                            );
                          })}
                        </div>}
                  </div>
                )}
                {detailTab === 'cyberware' && <div className="gm-character-stats">{sharedCharacterData.loading ? <p className="gm-muted">Loading cyberware...</p> : sharedCharacterData.error ? <p role="alert">{sharedCharacterData.error}</p> : sharedCharacterData.cyberware.filter(entry => entry.character_id === selected.id).length === 0 ? <p className="gm-empty-detail">No cyberware installed</p> : <div className="gm-character-simple-list">{sharedCharacterData.cyberware.filter(entry => entry.character_id === selected.id).map(entry => <div className="gm-character-simple-row" key={entry.id}><div className="gm-character-simple-description"><strong>{entry.name}</strong>{entry.description && <small>{entry.description}</small>}{entry.position_id && <small>{entry.position_id}</small>}</div></div>)}</div>}</div>}
                {detailTab === 'inventory' && <div className="gm-character-stats">{sharedCharacterData.loading ? <p className="gm-muted">Loading inventory...</p> : sharedCharacterData.error ? <p role="alert">{sharedCharacterData.error}</p> : sharedCharacterData.inventory.filter(entry => entry.character_id === selected.id).length === 0 ? <p className="gm-empty-detail">Inventory is empty</p> : <div className="gm-character-simple-list">{sharedCharacterData.inventory.filter(entry => entry.character_id === selected.id).map(entry => { const item = sharedCharacterData.items.find(item => item.id === entry.item_id); return <div className="gm-character-simple-row" key={entry.id}><div className="gm-character-simple-description"><strong>{item?.name ?? 'Unknown item'}</strong><small>{item?.category ?? ''}{entry.equipped_slot ? ' · Equipped: ' + entry.equipped_slot : ''}</small></div><span className="gm-character-simple-quantity">× {entry.quantity}</span></div> })}</div>}</div>}
                {detailTab === 'access' && (
                  <section className="gm-character-access-tab" aria-label="Player access">
                    <div className="gm-character-access-heading">
                      <strong>Player Access</strong>
                      <small className={selected.player_id ? 'gm-assigned' : 'gm-unassigned'}>{selected.player_id ? 'Assigned to player' : 'Unassigned'}</small>
                    </div>
                    <div className="gm-character-access-body">
                      <div className="gm-character-access-qr" aria-label={invitations[selected.id] && !selected.player_id ? 'Character invitation QR code' : 'No active invitation'}>
                        {invitations[selected.id] && !selected.player_id
                          ? <QRCodeSVG value={invitations[selected.id]} size={176} marginSize={2} bgColor="#ffffff" fgColor="#111111" />
                          : <span aria-hidden="true">?</span>}
                      </div>
                      <label className="gm-character-access-link-label" htmlFor="gm-character-invite-link">INVITATION LINK</label>
                      <div className="gm-character-access-link-row">
                        <input id="gm-character-invite-link" readOnly aria-label="Character invitation" value={!selected.player_id ? (invitations[selected.id] || '') : ''} placeholder="Not generated" />
                        <button type="button" aria-label="Copy character invitation link" title="Copy character invitation link"
                          disabled={selected.player_id !== null || !invitations[selected.id]}
                          onClick={() => void navigator.clipboard.writeText(invitations[selected.id])}><Copy size={20} aria-hidden="true" /></button>
                      </div>
                      <div className="gm-character-access-buttons">
                        <button type="button" className="gm-character-access-generate" disabled={Boolean(selected.player_id) || Boolean(invitations[selected.id])}
                          onClick={() => void generateInvitation(selected.id)}>Generate Invitation</button>
                        <button type="button" className="gm-character-access-reset" disabled={!selected.player_id || resettingCharacterId !== null}
                          onClick={() => void resetPlayerAccess(selected.id, selected.name)}>Reset Access</button>
                      </div>
                      {inviteMessage && <p className="transfer-message" role="alert">{inviteMessage}</p>}
                    </div>
                  </section>
                )}
              </>
            ) : <p className="gm-muted">No characters in this campaign yet.</p>}
          </main>
        </div>
      );

  const campaignSettingsContent = (
        <div className="gm-dashboard-panel gm-overview">
          <section className="gm-campaign-identity"><h3>Campaign</h3><strong>{campaign.name}</strong><small>GM control system · Active campaign</small></section>
          <section className="gm-campaign-shortcuts"><h3>Campaign tools</h3><p>Open other GM tools without the old top navigation.</p><div>{navigation.filter(item=>item.id!=='phone'&&item.id!=='combat'&&item.id!=='overview').map(item=><button type="button" key={item.id} onClick={()=>{if(item.id==='live'){openPage('live')}else{openUtility(item.id as UtilityId)}}}>{item.icon&&<item.icon size={17}/>} {item.label}</button>)}<button type="button" onClick={()=>{openLogs();closeUtility('overview')}}><ScrollText size={17}/> Logs</button></div></section>
          {creationControls}
          <section className="gm-invitations-settings" aria-label="Character creation settings">
            <div className="gm-invitations-settings-heading">
              <h3><Settings2 size={18} aria-hidden="true" /> Character Creation Settings</h3>
              <p>Starting conditions for new characters in this campaign.</p>
            </div>
            <div className="gm-invitations-settings-fields">
              <label>
                <span>Attribute Point Pool</span>
                <div className="gm-invitations-points-row">
                  <input type="range" min="15" max="100" value={startingPoints}
                    disabled={rulesLoading || rulesSaving}
                    onChange={e => { setStartingPoints(Number(e.target.value)); setRulesMessage(''); }} />
                  <strong>{startingPoints}</strong>
                </div>
                <small>Total points available across five attributes.</small>
              </label>
              <label>
                <span>Starting Money</span>
                <div className="gm-invitations-money-row">
                  <input type="number" min="0" step="1" value={startingMoney}
                    disabled={rulesLoading || rulesSaving}
                    onChange={e => { setStartingMoney(e.target.value); setRulesMessage(''); }} />
                  <strong>E$</strong>
                </div>
                <small>Initial balance assigned when a character is created.</small>
              </label>
            </div>
            <div className="gm-invitations-settings-footer">
              {rulesMessage && <p role="status">{rulesMessage}</p>}
              <button type="button" disabled={rulesLoading || rulesSaving ||
                !/^\d+$/.test(startingMoney.trim()) ||
                !Number.isSafeInteger(Number(startingMoney)) || Number(startingMoney) < 0}
                onClick={() => void saveCreationRules()}>
                {rulesSaving ? 'Saving...' : 'Save Settings'}
              </button>
            </div>
          </section>
          <section className="gm-invitations-controls">
            <div><h3>Campaign Controls</h3><p>Switch campaigns or end your GM session</p></div>
            <div className="gm-account-actions">
              <button onClick={onSwitchCampaign}>Switch Campaign</button>
              <button onClick={() => void supabase.auth.signOut()}>Log Out</button>
            </div>
          </section>
        </div>
      );
  return (
    <div className="gm-dashboard">
      <header className="gm-app-header">
        <div className="gm-app-switcher">
          <button type="button" className="gm-app-switcher-trigger" aria-label="Switch application" aria-expanded={appSwitcherOpen} onClick={()=>setAppSwitcherOpen(v=>!v)}>
            <img src={page==='market'?'/night-city-marketplace-icon.svg':page==='combat'?'/tactical-feed-icon.svg':'/ghost-link-icon.svg'} alt="" />
            <span className="gm-app-brand-copy"><strong>{page==='market'?'NIGHT CITY MARKETPLACE':page==='combat'?'TACTICAL//FEED':'GHOST//LINK'}</strong><small>{page==='market'?'INDEPENDENT MARKETPLACE PLATFORM':page==='combat'?'A GHOST//LINK SYSTEMS DIVISION':'GM COMMUNICATIONS WORKSTATION'}</small></span>
            <ChevronsUpDown size={17} aria-hidden="true"/>
          </button>
          {appSwitcherOpen && <div className="gm-app-switcher-menu" role="menu" aria-label="Applications">
            {([{id:'phone',name:'Ghost//Link',desc:'Communications workstation',image:'/ghost-link-icon.svg'},{id:'combat',name:'Tactical//Feed',desc:'Combat management',image:'/tactical-feed-icon.svg'},{id:'market',name:'Night City Marketplace',desc:'Catalog management',image:'/night-city-marketplace-icon.svg'}] as const).map(app=><button key={app.id} type="button" role="menuitem" onClick={()=>{openPage(app.id);setAppSwitcherOpen(false)}}><img src={app.image} alt=""/><span><strong>{app.name}{app.id==='phone' && phoneUnread>0 && <b className="gm-app-unread" aria-label={`${phoneUnread} unread messages`}>{phoneUnread>99?'99+':phoneUnread}</b>}</strong><small>{app.desc}</small></span>{page===app.id&&<Check size={17}/>}</button>)}
          </div>}
        </div>
        <div className="gm-app-header-actions">
          <button type="button" className="gm-app-log-button" onClick={page === 'logs' ? closeLogs : openLogs} title={page === 'logs' ? "Return to previous page" : "Campaign Logs"} aria-label="Campaign Logs"><ScrollText size={19}/><span>{page === 'logs' ? 'Back' : 'Log'}</span></button><a className="gm-app-log-button" href="/handbook/" target="_blank" rel="noopener noreferrer" title="Game Master's Handbook" aria-label="Open Game Master's Handbook"><BookOpen size={19}/><span>Book</span></a>
          <span className="gm-app-online">● <span>GM ONLINE</span></span>
        </div>
      </header>
      {page !== 'phone' && page !== 'combat' && page !== 'market' && <h2 className="gm-page-title">
        {(() => {
          const current = page === 'logs' ? {id:'logs',label:'Logs',icon:ScrollText} : navigation.find((item) => item.id === page)!;
          return <>{current.icon ? <current.icon size={19} strokeWidth={1.9} aria-hidden="true" /> : null}{current.label}</>;
        })()}
      </h2>}
      {<div style={{ display: page === 'live' ? undefined : 'none' }}><LiveSession campaignId={campaign.id} characters={characters} onHPChanged={(id, hp) => setCharacters(previous => previous.map(c => c.id === id ? { ...c, current_hp: hp } : c))} onBalanceChanged={(id, balance) => setCharacters(previous => previous.map(c => c.id === id ? { ...c, balance } : c))} /></div>}
      {exitPrompt&&<div className="ncm-inspect-backdrop" role="presentation"><section className="ncm-inspect-panel" role="dialog" aria-modal="true" aria-label="Leave application"><h3>Leave the RPG app?</h3><p>Use the browser tab controls to close this tab, or stay in your session.</p><button type="button" onClick={()=>setExitPrompt(false)}>Stay in app</button></section></div>}
      {utilityWindows.includes('bank') && utilityWindow('bank', <div className="gm-dashboard-panel"><Bank campaignId={campaign.id} /></div>)}
      {visitedTools.includes('logs') && <div style={{ display: page === 'logs' ? undefined : 'none' }}><button type="button" className="gm-logs-return" onClick={closeLogs}>← Back to {pageBeforeLogs === 'combat' ? 'Tactical//Feed' : pageBeforeLogs === 'phone' ? 'Ghost//Link' : 'previous page'}</button><CampaignLogs campaignId={campaign.id} characters={characters} /></div>}
      {utilityWindows.includes('inventory') && utilityWindow('inventory', <GMInventory campaignId={campaign.id} />)}
      {visitedTools.includes('market') && <div style={{display:page==='market'?undefined:'none'}}><NightCityMarketplace campaignName={campaign.name} campaignId={campaign.id}/></div>}
      {visitedTools.includes('phone') && <div style={{ display: page === 'phone' ? undefined : 'none' }}><GMPhone campaignId={campaign.id} onRead={refreshPhoneUnread} /></div>}
      {utilityWindows.includes('ripperdoc') && utilityWindow('ripperdoc', <Ripperdoc characters={characters} campaignId={campaign.id} />)}
      {visitedTools.includes('combat') && <div style={{ display: page === 'combat' ? undefined : 'none' }}>
        
        <div className="gm-tactical-mode-tabs" role="tablist" aria-label="Tactical Feed mode">
          <button type="button" role="tab" aria-selected={tacticalTab === 'broadcast'} className={tacticalTab === 'broadcast' ? 'active' : ''} onClick={() => selectTacticalTab('broadcast')}>Map Broadcast</button>
          <button type="button" role="tab" aria-selected={tacticalTab === 'editor'} className={tacticalTab === 'editor' ? 'active' : ''} onClick={() => selectTacticalTab('editor')}>Map Editor</button>
          <button type="button" role="tab" aria-selected={tacticalTab === 'shared'} className={tacticalTab === 'shared' ? 'active' : ''} onClick={() => selectTacticalTab('shared')}>Shared Display</button>
        </div>
        <div role="tabpanel" aria-label="Map Broadcast" style={{ display: tacticalTab === 'broadcast' ? undefined : 'none' }}><CombatMaps key={'combat-'+campaign.id} campaignId={campaign.id} mode="combat" /></div>
        {editorVisited && <div role="tabpanel" aria-label="Map Editor" style={{ display: tacticalTab === 'editor' ? undefined : 'none' }}><CombatMaps key={'editor-'+campaign.id} campaignId={campaign.id} mode="editor" /></div>}
        <div role="tabpanel" aria-label="Shared Display" style={{ display: tacticalTab === 'shared' ? undefined : 'none' }}>
          <section className="gm-shared-display-panel" aria-label="Shared Tactical Display">
            <h2>Shared Tactical Display</h2>
            <p>Open Tactical//Feed on an unregistered device.</p>
            <div className="gm-shared-display-qr" aria-label="QR code placeholder">
              {sharedDisplayLink ? <QRCodeSVG value={sharedDisplayLink} size={184} marginSize={2} bgColor="#ffffff" fgColor="#111111" /> : <><LockKeyhole size={42} strokeWidth={1.5} aria-hidden="true" /><span>QR code unavailable</span></>}
            </div>
            <label htmlFor="gm-shared-display-link">Display link</label>
            <div className="gm-shared-display-link-row">
              <input id="gm-shared-display-link" type="text" readOnly value={sharedDisplayLink} placeholder="Link not yet available" aria-label="Shared display link" />
              <button type="button" disabled={!sharedDisplayLink} onClick={()=>void navigator.clipboard.writeText(sharedDisplayLink)} aria-label="Copy shared display link" title="Copy shared display link"><Copy size={18} aria-hidden="true" /> Copy</button>
            </div>
            <p className="gm-shared-display-note">{sharedDisplayError || 'This link opens the live shared map without requiring a login. Anyone with the link can move player markers.'}</p>
          </section>
        </div>
      </div>}
      <GMControlDock open={utilityWindows} onOpen={openUtility} />
      {utilityWindow('overview', campaignSettingsContent)}
      {utilityWindow('characters', charactersContent)}
      <GMCallSpotlight campaignId={campaign.id} />
    </div>
  );
}

export default function GMConsole(props: GMConsoleProps) {
  return <GMCharacterDataProvider campaignId={props.campaign.id}><GMCampaignStatsProvider campaignId={props.campaign.id}><GMConsoleContent {...props}/></GMCampaignStatsProvider></GMCharacterDataProvider>;
}
