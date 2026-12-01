import { useEffect, useRef, useState } from 'react';
import { ArrowDownToLine, ArrowUp, ArrowUpRight, Check, CircleAlert, Expand, Globe2, History, ImagePlus, Images, Layers2, LoaderCircle, MessageSquare, PanelRightClose, PanelRightOpen, Plus, Scan, SlidersHorizontal, X } from 'lucide-react';
import { api, ApiError, type Work } from './api';
import { publicDemo, projectUrl } from './build-mode';
import { ProviderSettings } from './ProviderSettings';
import { ThemeButton } from './Theme';
import { baseView, readDrawerView, toDrawerState } from './view-history';
import { mobilePanelAt, surfaceAt, type MobilePanel, type Surface } from './workspace-location';
import WorkGallery from './WorkGallery';
import { Logo } from './Logo';
import { StudioDialog } from './StudioDialog';
import { isWorking, type Conversation, type StudioImage, type StudioStatus, type Turn } from './studio-types';
import './studio.css';

const seedId = '00000000-0000-4000-8000-000000000001';
const starters = ['画一张植物蓝晒海报', '一起构思一个插画角色', '查找浮世绘的配色参考'];
const path = (id: string) => '/api/agent/conversations/' + id;
const date = (value: string) => new Intl.DateTimeFormat('zh-CN', { month: 'short', day: 'numeric' }).format(new Date(value));
const problem = (e: unknown) => e instanceof Error ? e.message : '本地服务连接中断。';
const uuidPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const validId = (id: string | null) => id && uuidPattern.test(id) ? id : null;
function initialChat() {
  const params = new URLSearchParams(location.search);
  if (params.has('chat')) return validId(params.get('chat'));
  try { return validId(sessionStorage.getItem('drawer-studio-chat')); } catch { return null; }
}
const currentSurface = () => surfaceAt(location.pathname);
const compactQuery = '(max-width: 740px)';
type Panel = 'history' | 'references' | 'settings' | 'zoom' | null;

function TurnView({ turn, reference, last, busy, select, answer }: { turn: Turn; reference?: StudioImage; last: boolean; busy: boolean; select: (image: StudioImage) => void; answer: (text: string) => void }) {
  return <article className="studio-turn">
    <div className="studio-user">{turn.referenceId && <img src={reference?.thumbnailUrl || '/api/works/' + turn.referenceId + '/thumbnail'} alt="本轮参考图"/>}{turn.text}</div>
    <div className="studio-answer"><Logo size={21}/><div>
      {turn.reply && <p>{turn.reply}</p>}
      {isWorking(turn) && <span className="studio-progress" role="status"><LoaderCircle size={14} className="spin"/>{turn.phase === 'drawing' ? '正在绘图…' : turn.phase === 'searching' ? '正在查找参考…' : '正在思考…'}</span>}
      {turn.searchError && <small>{turn.searchError}</small>}
      {turn.sources.length > 0 && <details className="studio-sources"><summary><Globe2 size={13}/>参考来源 · {turn.sources.length}</summary>
        {turn.sources.map(source => <a key={source.url} href={source.url} target="_blank" rel="noreferrer">{source.title}<ArrowUpRight size={12}/></a>)}</details>}
      {turn.work && <button className="studio-result" onClick={() => select(turn.work!)}><img src={turn.work.thumbnailUrl} alt=""/><span>{turn.work.name}<small>{turn.work.width} × {turn.work.height}</small></span><ArrowUpRight size={15}/></button>}
      {turn.choices && last && <div className="studio-choices">{turn.choices.map(choice => <button key={choice} disabled={busy} onClick={() => answer(choice)}>{choice}</button>)}</div>}
      {turn.error && <p role="alert" className="studio-error"><CircleAlert size={15}/>{turn.error}</p>}
    </div></div>
  </article>;
}

export function DrawingStudio() {
  const [id, setId] = useState(() => initialChat() || crypto.randomUUID());
  const [status, setStatus] = useState<StudioStatus | null>(null);
  const [thread, setThread] = useState<Conversation | null>(null);
  const [works, setWorks] = useState<StudioImage[]>([]);
  const [draft, setDraft] = useState('');
  const [reference, setReference] = useState<string | null>(() => validId(new URLSearchParams(location.search).get('ref')));
  const [preview, setPreview] = useState<StudioImage | null>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [surface, setSurface] = useState<Surface>(currentSurface);
  const [mobile, setMobile] = useState<MobilePanel>(() => mobilePanelAt(location.pathname, history.state));
  const [compact, setCompact] = useState(() => matchMedia(compactQuery).matches);
  const [chatOpen, setChatOpen] = useState(() => {
    try { return localStorage.getItem('drawer-chat-open') !== 'false'; } catch { return true; }
  });
  const chatVisible = compact ? mobile === 'chat' : chatOpen;
  const galleryView = useRef(readDrawerView(history.state) || baseView());
  const [galleryVisited, setGalleryVisited] = useState(() => currentSurface() === 'gallery');
  useEffect(() => {
    const media = matchMedia(compactQuery);
    const resize = () => setCompact(media.matches);
    media.addEventListener('change', resize);
    return () => media.removeEventListener('change', resize);
  }, []);
  useEffect(() => {
    try { localStorage.setItem('drawer-chat-open', String(chatOpen)); } catch { /* Session only. */ }
  }, [chatOpen]);
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const input = useRef<HTMLTextAreaElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const activeId = useRef(id);
  const sendLock = useRef(false);
  const pending = useRef<{ id: string; text: string; referenceId: string | null } | null>(null);
  const stayAtBottom = useRef(true);
  const turns = thread?.turns || [];
  const last = turns.at(-1);
  const busy = sending || loading || isWorking(last);
  const images = turns.flatMap(t => t.work ? [t.work] : []);
  const available = [...new Map([...images.slice().reverse(), ...works].map(work => [work.id, work])).values()];
  const attached = available.find(w => w.id === reference);
  const example = works.find(work => work.id === seedId);
  const canvas = preview || attached || images.at(-1) || example;
  const isExample = canvas === example && !attached && !preview && !images.length;
  const updateUrl = (chat: string | null, ref: string | null = null) => {
    const url = new URL(location.href);
    url.searchParams.delete('chat'); url.searchParams.delete('ref');
    if (chat) url.searchParams.set('chat', chat);
    if (ref) url.searchParams.set('ref', ref);
    history.replaceState(history.state, '', url);
    try {
      if (chat) sessionStorage.setItem('drawer-studio-chat', chat);
      else sessionStorage.removeItem('drawer-studio-chat');
    } catch { /* The URL also restores the current conversation. */ }
  };
  useEffect(() => {
    let current = true;
    Promise.all([api<StudioStatus>('/api/agent'), api<{ works: Work[] }>('/api/works')]).then(([info, library]) => {
      if (current) { setStatus(info); setWorks(library.works); }
    }).catch(e => { if (current) setError(problem(e)); });
    return () => { current = false; };
  }, []);
  useEffect(() => {
    let current = true;
    const requested = initialChat();
    if (!requested) { setLoading(false); return; }
    api<Conversation>(path(id)).then(data => {
      if (current) { setThread(data); updateUrl(id, validId(new URLSearchParams(location.search).get('ref'))); }
    }).catch(e => {
      if (!current) return;
      if (e instanceof ApiError && e.status === 404) {
        updateUrl(null); if (!publicDemo) setError(problem(e));
      } else setError(problem(e));
    }).finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [id]);
  // Browser navigation changes the visual surface while the current conversation stays mounted.
  useEffect(() => {
    function restore() {
      const next = currentSurface();
      setSurface(next); setMobile(mobilePanelAt(location.pathname, history.state));
      if (next === 'gallery') setGalleryVisited(true);
      updateUrl(thread || sending ? id : null, reference);
    }
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, [id, !!thread, sending, reference]);
  function chooseSurface(next: Surface) {
    if (next !== currentSurface() || (compact && mobile === 'chat')) {
      const url = new URL(location.href);
      url.pathname = next === 'gallery' ? '/board' : '/';
      history.pushState({ ...toDrawerState(galleryView.current), galleryStep: false, mobilePanel: 'visual' }, '', url);
    }
    if (next === 'gallery') setGalleryVisited(true);
    setSurface(next); setMobile('visual');
  }
  function openChat() {
    if (compact && mobile !== 'chat') history.pushState({ ...history.state, galleryStep: false, mobilePanel: 'chat' }, '');
    setChatOpen(true); setMobile('chat');
    requestAnimationFrame(() => input.current?.focus({ preventScroll: true }));
  }
  const waiting = isWorking(last);
  useEffect(() => {
    if (!waiting) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const data = await api<Conversation>(path(id));
        if (stopped) return;
        setThread(data); setError('');
        if (!isWorking(data.turns.at(-1))) return;
      } catch { if (!stopped) setError('连接中断，正在重新连接…'); }
      if (!stopped) timer = setTimeout(refresh, 900);
    }
    timer = setTimeout(refresh, 350);
    return () => { stopped = true; clearTimeout(timer); };
  }, [id, waiting]);
  useEffect(() => {
    const el = log.current;
    if (el && stayAtBottom.current) el.scrollTop = el.scrollHeight;
  }, [id, turns.length, last?.phase, last?.work?.id, mobile]);

  function switchChat(next?: string) {
    const chat = next || crypto.randomUUID();
    activeId.current = chat; pending.current = null; sendLock.current = false;
    setLoading(!!next); setSending(false); setThread(null); setDraft(''); setReference(null); setPreview(null);
    setError(''); setPanel(null); openChat(); stayAtBottom.current = true;
    updateUrl(next || null); setId(chat);
    requestAnimationFrame(() => input.current?.focus());
  }
  async function openPanel(next: Panel) {
    setPanel(next);
    try {
      if (next === 'history' || next === 'settings') setStatus(await api<StudioStatus>('/api/agent'));
      if (next === 'references') setWorks((await api<{ works: Work[] }>('/api/works')).works);
    } catch (e) { setError(problem(e)); }
  }
  async function submit(value: string) {
    const text = value.trim();
    if (!text || busy || sendLock.current) return;
    sendLock.current = true; setSending(true); setError(''); setPreview(null);
    stayAtBottom.current = true;
    if (!pending.current || pending.current.text !== text || pending.current.referenceId !== reference) {
      pending.current = { id: crypto.randomUUID(), text, referenceId: reference };
    }
    const request = pending.current;
    try {
      updateUrl(id, reference);
      const data = await api<Conversation>(path(id) + '/turns', { method: 'POST', body: JSON.stringify(request) });
      if (activeId.current !== id) return;
      setThread(data); setDraft(''); setReference(null); updateUrl(id); pending.current = null;
    } catch (e) {
      if (activeId.current !== id) return;
      setError(problem(e));
      if (!(e instanceof ApiError) || e.status === 409) {
        try {
          const recovered = await api<Conversation>(path(id));
          if (activeId.current !== id) return;
          setThread(recovered);
          if (recovered.turns.some(turn => turn.id === request.id)) {
            setDraft(''); setReference(null); updateUrl(id); setError(''); pending.current = null;
          }
        } catch { /* The same message ID remains available for a manual retry. */ }
      }
    } finally { if (activeId.current === id) { sendLock.current = false; setSending(false); } }
  }
  function removeReference() {
    setReference(null);
    updateUrl(thread ? id : null);
  }
  function useReference(image: StudioImage) {
    updateUrl(thread ? id : null, image.id);
    setWorks(current => current.some(w => w.id === image.id) ? current : [image, ...current]);
    setReference(image.id); setPreview(null); setPanel(null); openChat();
  }
  const button = (label: string, icon: React.ReactNode, click: () => void, disabled = false) =>
    <button type="button" className="studio-icon" aria-label={label} title={label} onClick={click} disabled={disabled}>{icon}</button>;
  return <main className="studio" data-panel={mobile} data-chat-open={chatOpen}>
    <header className="studio-header">
      <div className="studio-brand">
        <Logo size={38}/><strong>The Drawer</strong>{publicDemo && <span className="demo-mark">Demo</span>}
        <a className="studio-repo" href={projectUrl} target="_blank" rel="noreferrer" aria-label="The Drawer 的 GitHub 仓库" title="GitHub 仓库"/>
      </div>
      <nav className="studio-navigation" aria-label="工作区">
        <button className="mobile-chat-tab" aria-pressed={mobile === 'chat'} onClick={openChat}><MessageSquare size={15}/>对话</button>
        <button aria-pressed={surface === 'canvas' && (!compact || mobile === 'visual')} onClick={() => chooseSurface('canvas')}><Scan size={15}/>画布</button>
        <button aria-pressed={surface === 'gallery' && (!compact || mobile === 'visual')} onClick={() => chooseSurface('gallery')}><Images size={15}/>画册</button>
      </nav>
      <div className="studio-tools"><button className="studio-chat-toggle" aria-controls="studio-chat" aria-expanded={chatOpen} onClick={() => chatOpen ? setChatOpen(false) : openChat()}>
        {chatOpen ? <PanelRightClose size={16}/> : <PanelRightOpen size={16}/>}<span>{chatOpen ? '收起对话' : '展开对话'}</span>
      </button>{!publicDemo && button('服务配置', <SlidersHorizontal size={17}/>, () => void openPanel('settings'))}<ThemeButton/></div>
    </header>
    <div className="studio-workspace">
      <div className="studio-visual">
      <section className="studio-canvas" aria-label="画布" hidden={surface !== 'canvas'}>
        <header className="studio-section-heading"><h2><Scan size={16}/>画布</h2>{canvas && button('放大作品', <Expand size={16}/>, () => setPanel('zoom'))}</header>
        <div className="studio-mat">
          {canvas ? <button key={canvas.id} className="studio-print" onClick={() => setPanel('zoom')} aria-label={'放大 ' + canvas.name}><img alt={canvas.name} src={canvas.imageUrl}/></button> : <Layers2 className="studio-blank-icon" size={38} strokeWidth={1}/>}
          {last?.phase === 'drawing' && <div className="studio-drawing" role="status"><LoaderCircle size={14} className="spin"/>正在绘图</div>}
        </div>
        {canvas && <footer className="studio-caption"><div><h3>{canvas.name}</h3><small>{isExample && '示例作品 · '}{canvas.width} × {canvas.height}</small></div><div>
          {button('用作参考图', <ImagePlus size={17}/>, () => useReference(canvas))}
          <a className="studio-icon" href={canvas.imageUrl + '?download=1'} download aria-label="下载原图" title="下载原图"><ArrowDownToLine size={17}/></a>
        </div></footer>}
      </section>
      {galleryVisited && <section className="studio-gallery" aria-label="画册" hidden={surface !== 'gallery'}>
        <WorkGallery onViewChange={view => { galleryView.current = view; }} active={surface === 'gallery' && (!compact || mobile === 'visual')} onUseReference={useReference}/>
      </section>}
      </div>
      <section id="studio-chat" className="studio-chat" aria-label="创作对话" inert={!chatVisible}>
        <header className="studio-section-heading"><h1>{thread?.title || '创作对话'}</h1><div>
          {button('历史对话', <History size={17}/>, () => void openPanel('history'))}
          {button('新对话', <Plus size={18}/>, () => switchChat(), !turns.length && !draft && !reference && !error)}
        </div></header>
        <div className="studio-log" ref={log} onScroll={e => { const el = e.currentTarget; stayAtBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 70; }} role="log" aria-label="对话记录" aria-live="polite">
          {!turns.length && !loading && <div className="studio-empty"><Logo size={44}/><h2>{publicDemo ? '一起做张蓝晒。' : '想画点什么？'}</h2>
            <div className="studio-starters">{(publicDemo ? ['试画一枝蕨叶', '看看蓝晒的参考资料'] : starters).map(text => <button key={text} onClick={() => { if (publicDemo) void submit(text); else { setDraft(text); input.current?.focus(); } }}>{text}<ArrowUpRight size={13}/></button>)}</div>
          </div>}
          {turns.map((turn, i) => <TurnView key={turn.id} turn={turn} reference={available.find(w => w.id === turn.referenceId)} last={i === turns.length - 1} busy={busy} answer={text => void submit(text)} select={work => { setPreview(work); chooseSurface('canvas'); }}/>)}
        </div>
        <div className="studio-compose-area">
          {error && <p className="studio-error" role="alert">{error}</p>}
          {status && !status.model && <button className="studio-config-notice" onClick={() => void openPanel('settings')}>配置对话模型以开始创作 <ArrowUpRight size={13}/></button>}
          {publicDemo ? <div className="demo-dock">
            {attached && <div className="studio-attached"><img src={attached.thumbnailUrl} alt=""/><span>{attached.name}</span>{button('移除参考图', <X size={13}/>, removeReference)}</div>}
            {attached && <button className="demo-next" disabled={busy} onClick={() => void submit(attached.width > attached.height ? '做成竖幅海报' : '改成横幅，左侧留白')}>以此图试另一种构图 <ArrowUpRight size={14}/></button>}
            <footer><p>互动演示使用预置作品，选择保存在当前标签页。</p>
              <a className="demo-install" href={projectUrl + '#本地使用'} target="_blank" rel="noreferrer">本地使用<ArrowUpRight size={13}/></a>
            </footer>
          </div> : <form className="studio-compose" onSubmit={e => { e.preventDefault(); void submit(draft); }}>
            {reference && <div className="studio-attached">{attached && <img src={attached.thumbnailUrl} alt=""/>}<span>{attached?.name || '参考图'}</span>{button('移除参考图', <X size={13}/>, removeReference)}</div>}
            <textarea aria-label="创作想法" placeholder={last?.phase === 'question' ? '回答 Agent，或补充想法…' : turns.length ? '继续聊，或告诉我怎么改…' : '描述你想画的画面…'} value={draft} ref={input}
              maxLength={4000} rows={2} onChange={e => setDraft(e.target.value)} onKeyDown={e => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.nativeEvent.keyCode !== 229) { e.preventDefault(); void submit(draft); }
              }}/>
            <div className="studio-compose-tools"><button type="button" className="studio-attach" onClick={() => void openPanel('references')}><ImagePlus size={16}/>参考图</button>
              <button className="studio-send" type="submit" disabled={busy || !status?.model || !draft.trim()} aria-label="发送" title="发送">{busy && !loading ? <LoaderCircle className="spin" size={17}/> : <ArrowUp size={19}/>}</button></div>
          </form>}
        </div>
      </section>
    </div>
    {panel && <StudioDialog title={{ history: '历史对话', references: '选择参考图', settings: '服务配置', zoom: canvas?.name || '画布' }[panel]} large={panel === 'zoom'} close={() => setPanel(null)}>
      {panel === 'zoom' && canvas && <img className="studio-full-image" src={canvas.imageUrl} alt={canvas.name}/>}
      {panel === 'history' && <div className="studio-history">{!status?.conversations.length && <p>还没有保存的对话。</p>}{status?.conversations.map(c => <button key={c.id} onClick={() => c.id === id ? setPanel(null) : switchChat(c.id)}><MessageSquare size={15}/><span>{c.title}</span><small>{date(c.updatedAt)}</small></button>)}</div>}
      {panel === 'references' && <div className="studio-picker">{!available.length && <p>作品看板中暂无图片。</p>}{available.map(w => <button key={w.id} aria-pressed={reference === w.id} title={w.name} onClick={() => useReference(w)}><img src={w.thumbnailUrl} alt="" loading="lazy"/><span>{w.name}</span>{reference === w.id && <Check size={14}/>}</button>)}</div>}
      {panel === 'settings' && <ProviderSettings onSave={async () => { setStatus(await api<StudioStatus>('/api/agent')); setPanel(null); }}/>}
    </StudioDialog>}
  </main>;
}
