import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Archive, ArrowLeft, GitBranch, Heart, Images, Image, Maximize2, PanelLeft, PanelLeftClose, RefreshCw } from 'lucide-react';
import type {ReactNode} from 'react';
import {flushSync} from 'react-dom';
import { api, type Board, type Work } from './api';
import './style.css';
import {Masonry} from './Masonry';
import {previewLayout} from './preview-layout';
import {IterationGraph} from './IterationGraph';
import {CollectionPreview} from './CollectionPreview';
import type {Rect} from './preview-layout';
import {ImageDetail,type ImageDetailProps} from './ImageDetail';
import {WorkDetails} from './WorkDetails';
import {SplitBrowser} from './SplitBrowser';
import {spatialNeighbor} from './spatial-navigation';
import {Logo} from './Logo';
import {BoardHeader} from './BoardHeader';
import {createPreviewGesture} from './preview-gesture';
import {ThemeButton} from './Theme';
import {PersonalAlbumCover,LibraryAlbumCover} from './PersonalAlbumCover';
import {libraryWorks,unclassifiedWorks} from './library';
import {PromptComposer} from './PromptComposer';
import {randomGlyphs} from './gibberish';
import {randomWorkIds} from './random-browse';
import {activeWorkOf,baseView,isBaseView,readDrawerView,toDrawerState,validateView} from './view-history';
import type {ViewContext,ViewSnapshot} from './view-history';

function Viewer({notice,details,random=false,...props}:ImageDetailProps&{close:()=>void;notice:ReactNode;details:ReactNode;random?:boolean}) {
  const {previous,next,close,favorite,tuck,busy}=props;
  const ref=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const before=document.activeElement as HTMLElement|null;
    const overflow=document.body.style.overflow;
    document.body.style.overflow='hidden'; ref.current?.focus();
    return()=>{document.body.style.overflow=overflow;before?.focus({preventScroll:true});};
  },[]);
  return <div className="viewer" ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={random?'随机浏览':'图片查看'} onClick={close} onKeyDown={e=>{
    if(e.key==='Escape'){e.stopPropagation();close();}
    if(e.key==='ArrowLeft'){e.preventDefault();previous?.();}
    if(e.key==='ArrowRight'){e.preventDefault();next?.();}
    if(!e.repeat&&!e.metaKey&&!e.ctrlKey&&!e.altKey){
      if(e.key.toLowerCase()==='f'){e.preventDefault();if(!busy)favorite();}
      if(e.key.toLowerCase()==='h'){e.preventDefault();if(!busy)tuck();}
    }
    if(e.key==='Tab'){
      const items=[...(ref.current?.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled),summary,[tabindex="0"]')||[])].filter(element=>!element.closest('[inert]'));
      if(!items?.length)return;
      const first=items[0],last=items[items.length-1];
      const entering=document.activeElement===ref.current||document.activeElement?.matches('.work-details');
      if(e.shiftKey&&(document.activeElement===first||entering)){e.preventDefault();last.focus();}
      else if(!e.shiftKey&&(document.activeElement===last||entering)){e.preventDefault();first.focus();}
    }
  }}>
    <ImageDetail {...props} details={details}/>
    {notice}
  </div>;
}

export default function App(){
  const [board,setBoard]=useState<Board|null>(null);
  const [offline,setOffline]=useState(false);
  const [selectedId,setSelectedId]=useState<string|null>(null);
  const selectedIdRef=useRef(selectedId);
  selectedIdRef.current=selectedId;
  const [albumId,setAlbumId]=useState<string|null>(null);
  const scrollAlbumRef=useRef<string|null>(null);
  const scrollPositions=useRef(new Map<string|null,{left:number;top:number}>());
  const pendingScrollRef=useRef<{left:number;top:number}|null>(null);
  useLayoutEffect(()=>{
    const position=pendingScrollRef.current;
    pendingScrollRef.current=null;
    if(!position)return;
    const restore=()=>window.scrollTo({...position,behavior:'instant'});
    restore();
    // Masonry measures on mount; restore again after that synchronous layout update.
    const frame=requestAnimationFrame(restore);
    return()=>cancelAnimationFrame(frame);
  },[albumId]);
  const [selectedGroupId,setSelectedGroupId]=useState<string|null>(null);
  const [detailsOpen,setDetailsOpen]=useState(false);
  const detailsTrigger=useRef<HTMLButtonElement|null>(null);
  const detailsTransition=useRef<ViewTransition|null>(null);
  // A View Transition already animates the layout swap, so the overlay's own entrance
  // animation is suppressed while it is the one carrying the change; the two running
  // together would scale the frame back to nothing and flash the board through it.
  function changeDetails(open:boolean,after?:()=>void){
    const update=()=>{flushSync(()=>setDetailsOpen(open));after?.();};
    const supportsTransition=!selectedId&&!!document.startViewTransition&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const previous=detailsTransition.current;detailsTransition.current=null;
    if(supportsTransition){
      document.documentElement.dataset.detailsMotion='transition';
      const transition=document.startViewTransition(update);
      detailsTransition.current=transition;
      void transition.finished.finally(()=>{
        if(detailsTransition.current===transition)detailsTransition.current=null;
      });
    }else{
      delete document.documentElement.dataset.detailsMotion;
      update();
    }
    previous?.skipTransition();
  }
  function closeDetails(){
    changeDetails(false,()=>{
      const trigger=detailsTrigger.current;
      if(trigger?.isConnected&&!trigger.closest('[inert]'))trigger.focus({preventScroll:true});
      else document.querySelector<HTMLElement>('.viewer')?.focus({preventScroll:true});
    });
  }
  function openDetails(button:HTMLButtonElement){
    if(detailsOpen){closeDetails();return;}
    stopPreview();detailsTrigger.current=button;changeDetails(true);
  }
  const [randomIds,setRandomIds]=useState<string[]|undefined>();
  const randomIdsRef=useRef(randomIds);
  randomIdsRef.current=randomIds;
  const [browseMode,setBrowseMode]=useState<'board'|'expanded'>(()=>{try{return localStorage.getItem('drawer-browse-mode-v2')==='board'?'board':'expanded';}catch{return 'expanded';}});
  useEffect(()=>{try{localStorage.setItem('drawer-browse-mode-v2',browseMode);}catch{/* Retain the mode in memory when storage is unavailable. */}},[browseMode]);
  const browseModeRef=useRef(browseMode);
  browseModeRef.current=browseMode;
  // History traversal helpers read live data through refs so the popstate listener never resubscribes.
  const viewCtx=useRef<ViewContext>({hasBoard:false,workIds:new Set(),visibleIds:new Set(),albums:new Map()});
  const settlingRef=useRef(false);
  const settleTimerRef=useRef<ReturnType<typeof setTimeout>|null>(null);
  const pendingRestoreRef=useRef<ViewSnapshot|null>(null);
  const lastSyncedRef=useRef<string|null>(null);
  const modeTransition=useRef<ViewTransition|null>(null);
  function toggleBrowseMode(){
    stopPreview();
    const update=()=>flushSync(()=>setBrowseMode(mode=>mode==='expanded'?'board':'expanded'));
    modeTransition.current?.skipTransition();
    if(document.startViewTransition&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches)modeTransition.current=document.startViewTransition(update);
    else update();
  }
  const [browseId,setBrowseId]=useState<string|null>(null);
  const activeWorkRef=useRef<string|null>(null);
  const selectionQueue=useRef(Promise.resolve());
  function syncSelection(workId:string|null){
    setSelectionError(false);
    selectionQueue.current=selectionQueue.current.catch(()=>{}).then(async()=>{
      try{await api('/api/selection',{method:'POST',body:JSON.stringify({workId})});lastSyncedRef.current=workId;}catch{setSelectionError(true);}
    });
  }
  const [selectionError,setSelectionError]=useState(false);
  const [preferenceBusy,setPreferenceBusy]=useState(false);
  const preferencePending=useRef(false);
  const boardEpoch=useRef(0);
  const [notice,setNotice]=useState<{message:string;undo?:{id:string;tucked:boolean}}|null>(null);
  const noticeTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
  function notify(value:NonNullable<typeof notice>){
    if(noticeTimer.current!==null)clearTimeout(noticeTimer.current);
    setNotice(value);noticeTimer.current=setTimeout(()=>setNotice(null),6000);
  }
  useEffect(()=>()=>{if(noticeTimer.current!==null)clearTimeout(noticeTimer.current);},[]);
  const [composerOpen,setComposerOpen]=useState(false);
  const promptBrief=useRef<string|null>(null);
  // Prefetch the copy instruction so the click handler can write to the clipboard synchronously.
  useEffect(()=>{let cancelled=false;api<{prompt:string}>('/api/prompt-brief').then(result=>{if(!cancelled)promptBrief.current=result.prompt;}).catch(()=>{});return()=>{cancelled=true;};},[]);
  const [previewId,setPreviewId]=useState<string|null>(null);
  const [previewPosition,setPreviewPosition]=useState<ReturnType<typeof previewLayout>>(null);
  const [collectionPeek,setCollectionPeek]=useState<{id:string;cover:Rect}|null>(null);
  const collectionGesture=useRef<{id:string;move:ReturnType<typeof createPreviewGesture>}|null>(null);
  const previewSession=useRef(false);
  const previewAnchor=useRef<HTMLElement|null>(null),activePreviewId=useRef<string|null>(null);
  const previewExitTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const previewSwitchTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
  function clearPreviewTimers(){
    if(previewExitTimer.current!==null)clearTimeout(previewExitTimer.current);
    if(previewSwitchTimer.current!==null)clearTimeout(previewSwitchTimer.current);
    previewExitTimer.current=null;previewSwitchTimer.current=null;
  }
  const stopPreview=useCallback(()=>{
    collectionGesture.current=null;
    clearPreviewTimers();previewSession.current=false;previewAnchor.current=null;activePreviewId.current=null;
    setPreviewId(null);setPreviewPosition(null);setCollectionPeek(null);
  },[]);
  function startPreview(work:Work,wrapper:HTMLElement,pointerType='mouse',continuous=true){
    if(pointerType!=='mouse'||selectedId||(browseMode==='expanded'&&!!albumId)||!window.matchMedia('(any-hover: hover)').matches)return;
    clearPreviewTimers();
    const bounds=wrapper.getBoundingClientRect();
    const position=previewLayout({left:bounds.left-5,top:bounds.top-5,right:bounds.right+5,bottom:bounds.bottom+5},{width:window.innerWidth,height:window.innerHeight},work.width/work.height);
    if(position){previewAnchor.current=wrapper;activePreviewId.current=work.id;previewSession.current=continuous;setCollectionPeek(null);setPreviewPosition(position);setPreviewId(work.id);}
  }
  function continuePreview(work:Work,wrapper:HTMLElement,pointerType:string){
    if(pointerType!=='mouse'||!previewSession.current)return;
    clearPreviewTimers();
    // Ignore thumbnails crossed in passing, but keep the current preview visible.
    previewSwitchTimer.current=setTimeout(()=>{
      previewSwitchTimer.current=null;
      if(previewSession.current&&wrapper.isConnected)startPreview(work,wrapper);
    },90);
  }
  function leavePreview(){
    clearPreviewTimers();
    // A short grace period bridges masonry gutters without restarting from the button.
    if(previewSession.current)previewExitTimer.current=setTimeout(stopPreview,450);
    else stopPreview();
  }
  useEffect(()=>{
    window.addEventListener('scroll',stopPreview,true);
    window.addEventListener('blur',stopPreview);
    window.addEventListener('resize',stopPreview);
    return()=>{
      window.removeEventListener('scroll',stopPreview,true);
      window.removeEventListener('blur',stopPreview);
      window.removeEventListener('resize',stopPreview);
      clearPreviewTimers();
    };
  },[stopPreview]);
  // Seed browser history with a same-document buffer entry so the trackpad back
  // gesture can be intercepted: swiping back at the board re-traps instead of
  // leaving the app, and swiping back inside walks the view stack.
  useEffect(()=>{
    history.scrollRestoration='manual';
    function onPopState(event:PopStateEvent){
      if(settleTimerRef.current!==null){clearTimeout(settleTimerRef.current);settleTimerRef.current=null;}
      settlingRef.current=false;
      const view=readDrawerView(event.state);
      if(view)applyView(view);
      else{
        const fallback=baseView();
        applyView(fallback);
        history.pushState(toDrawerState(fallback),'');
      }
    }
    window.addEventListener('popstate',onPopState);
    const current=history.state as{drawer?:boolean}|null;
    if(!current?.drawer){
      history.replaceState({drawer:true},'');
      history.pushState(toDrawerState(baseView()),'');
    }else{
      // Reload or BFCache restore: adopt the entry's snapshot once board data arrives.
      const restored=readDrawerView(history.state);
      if(restored&&!isBaseView(restored))pendingRestoreRef.current=restored;
    }
    return()=>window.removeEventListener('popstate',onPopState);
  },[]);
  useEffect(()=>{
    if(!board||!pendingRestoreRef.current)return;
    const restored=pendingRestoreRef.current;
    pendingRestoreRef.current=null;
    applyView(restored);
  },[board]);
  useEffect(()=>{
    function escape(event:KeyboardEvent){
      if(event.key!=='Escape')return;
      if(previewId||collectionPeek){stopPreview();return;}
      if(selectedId||albumId)goBack();
    }
    window.addEventListener('keydown',escape);
    return()=>window.removeEventListener('keydown',escape);
  },[selectedId,albumId,previewId,collectionPeek,stopPreview,browseMode]);
  useEffect(()=>{
    let disposed=false; let timer:ReturnType<typeof setTimeout>;
    async function poll(){
      const epoch=boardEpoch.current;
      try{const data=await api<Board>('/api/board');if(!disposed){if(epoch===boardEpoch.current&&!preferencePending.current)setBoard(data);setOffline(false);}}
      catch{if(!disposed)setOffline(true);}
      if(!disposed)timer=setTimeout(poll,2000);
    }
    void poll();return()=>{disposed=true;clearTimeout(timer);};
  },[]);
  const allWorks=board?.works.filter(work=>!work.trashedAt)||[];
  const works=allWorks.filter(work=>!work.tuckedAt);
  const specialAlbums=[
    {id:'@library',title:'图库',kind:'album' as const,works:libraryWorks(allWorks)},
    {id:'@favorites',title:'喜欢',kind:'album' as const,works:allWorks.filter(work=>work.favoriteAt).sort((a,b)=>b.favoriteAt!.localeCompare(a.favoriteAt!))},
    {id:'@tucked',title:'归档',kind:'album' as const,works:allWorks.filter(work=>work.tuckedAt).sort((a,b)=>b.tuckedAt!.localeCompare(a.tuckedAt!))},
  ];
  const presentation=board?.presentation||{mode:'gallery',groups:[],updatedAt:null};
  const workMap=new Map(allWorks.map(work=>[work.id,work]));
  const groups=presentation.groups.map(group=>({...group,kind:group.kind||(presentation.mode==='iterations'?'iterations':'album'),works:group.workIds.flatMap(id=>workMap.has(id)&&!workMap.get(id)!.tuckedAt?[workMap.get(id)!]:[])})).filter(group=>group.works.length||group.id===albumId);
  const covered=new Set(presentation.mode==='gallery'?[]:groups.flatMap(group=>group.workIds));
  const savedUnclassified=groups.find(group=>group.id==='unclassified');
  const unclassified={id:'unclassified',title:'未分类',kind:'album' as const,workIds:savedUnclassified?.workIds||[],works:unclassifiedWorks(allWorks,covered,savedUnclassified?.workIds)};
  const systemAlbums=[...specialAlbums,unclassified];
  viewCtx.current={hasBoard:!!board,workIds:new Set(allWorks.map(work=>work.id)),visibleIds:new Set(works.map(work=>work.id)),albums:new Map([...groups.filter(group=>group.id!=='unclassified'),...systemAlbums].map(group=>[group.id,new Set(group.works.map(work=>work.id))]))};
  const album=systemAlbums.find(group=>group.id===albumId)||groups.find(group=>group.id===albumId);
  const peekGroup=systemAlbums.find(group=>group.id===collectionPeek?.id)||groups.find(group=>group.id===collectionPeek?.id);
  const selectedGroup=systemAlbums.find(group=>group.id===selectedGroupId)||groups.find(group=>group.id===selectedGroupId);
  const randomWorks=randomIds?.flatMap(id=>{const work=workMap.get(id);return work&&!work.tuckedAt?[work]:[];});
  const navigation=randomWorks||(selectedId?selectedGroup?.works:undefined)||album?.works||works;
  const index=navigation.findIndex(work=>work.id===selectedId),selected=navigation[index];
  const browseWorks=album?.works||works;
  const browseIndex=Math.max(0,browseWorks.findIndex(work=>work.id===browseId));
  const browseWork=browseWorks[browseIndex];
  const infoWork=selected||(album&&browseMode==='expanded'?browseWork:undefined);
  useEffect(()=>{if(!infoWork)setDetailsOpen(false);},[!!infoWork]);
  activeWorkRef.current=selectedId||(browseMode==='expanded'&&album?browseWork?.id||null:null);
  useEffect(()=>{
    if(albumId&&browseMode==='expanded'&&!selectedId&&browseWork&&browseWork.id!==browseId)selectExpanded(browseWork);
  },[albumId,browseMode,selectedId,browseWork?.id,browseId]);
  useEffect(()=>{
    if(!albumId||browseMode!=='expanded'||selectedId||!browseWork)return;
    function shortcut(event:KeyboardEvent){
      if(event.metaKey||event.ctrlKey||event.altKey||event.repeat)return;
      if((event.target as HTMLElement)?.closest('input,textarea,select,[contenteditable=true]'))return;
      if(event.key.toLowerCase()==='f'){event.preventDefault();void savePreference(browseWork,{favorite:!browseWork.favoriteAt});}
      if(event.key.toLowerCase()==='h'){event.preventDefault();void savePreference(browseWork,{tucked:!browseWork.tuckedAt});}
    }
    window.addEventListener('keydown',shortcut);return()=>window.removeEventListener('keydown',shortcut);
  },[browseMode,selectedId,browseWork,browseIndex,board,albumId]);
  // Board data first arriving is not a reorganization; only real presentation changes reset the view.
  const prevUpdatedAtRef=useRef<string|null>(null);
  useEffect(()=>{
    const previous=prevUpdatedAtRef.current;
    prevUpdatedAtRef.current=presentation.updatedAt;
    if(previous===null||pendingRestoreRef.current)return;
    applyView(baseView());
  },[presentation.updatedAt]);
  useEffect(()=>{stopPreview();},[albumId,stopPreview]);
  useEffect(()=>{
    if(!previewId||selectedId)return;
    function navigatePreview(event:KeyboardEvent){
      if(!['ArrowLeft','ArrowRight'].includes(event.key)||event.metaKey||event.ctrlKey||event.altKey)return;
      if((event.target as HTMLElement)?.closest('input,textarea,select,[contenteditable=true]'))return;
      const anchor=previewAnchor.current,id=activePreviewId.current;
      if(!anchor?.isConnected||!id)return;
      event.preventDefault();clearPreviewTimers();
      const positions=[...document.querySelectorAll<HTMLElement>('.board .tile[data-work-id]')].map(element=>({id:element.dataset.workId!,...(element.closest('.masonry-slot')||element.parentElement!).getBoundingClientRect().toJSON()}));
      const target=spatialNeighbor(positions,id,event.key),work=target?workMap.get(target):null;
      // Keep the floating image anchored to the hovered button even when the
      // next thumbnail is offscreen; keyboard browsing must not scroll it away.
      if(work)startPreview(work,anchor,'mouse',previewSession.current);
    }
    window.addEventListener('keydown',navigatePreview);
    return()=>window.removeEventListener('keydown',navigatePreview);
  },[previewId,selectedId,board,browseMode,albumId]);
  const runningJob=board?.jobs.find(job=>job.status==='running')||null;
  const running=Boolean(runningJob);
  // The strip animates the head job; the rest are surfaced as a count.
  const extraRunning=runningJob?(board?.runningJobIds??board?.jobs.filter(job=>job.status==='running').map(job=>job.id)??[]).filter(id=>id!==runningJob.id).length:0;
  // All writes to view-level states go through these helpers so browser
  // history and React state stay one stack. Discarded during a settling back()
  // to keep a late popstate from desyncing the UI from the history entry.
  function setViewStates(view:ViewSnapshot,fresh=false){
    if(view.albumId!==scrollAlbumRef.current){
      // Capture before React replaces the board and the browser clamps its scroll.
      scrollPositions.current.set(scrollAlbumRef.current,{left:window.scrollX,top:window.scrollY});
      pendingScrollRef.current=(!fresh&&scrollPositions.current.get(view.albumId))||{left:0,top:0};
      scrollAlbumRef.current=view.albumId;
    }
    setAlbumId(view.albumId);setSelectedGroupId(view.selectedGroupId);setSelectedId(view.selectedId);setBrowseId(view.browseId);setRandomIds(view.randomIds);
  }
  function pushView(view:ViewSnapshot){
    if(settlingRef.current)return;
    stopPreview();
    setViewStates(view,true);
    history.pushState(toDrawerState(view),'');
  }
  function replaceView(view:ViewSnapshot){
    if(settlingRef.current)return;
    stopPreview();
    setViewStates(view);
    history.replaceState(toDrawerState(view),'');
  }
  function applyView(view:ViewSnapshot){
    const valid=validateView(view,viewCtx.current);
    stopPreview();
    setViewStates(valid);
    history.replaceState(toDrawerState(valid),'');
    // The backend's selectedWorkId deliberately survives leaving a view; only ever update it, never clear.
    const active=activeWorkOf(valid,browseModeRef.current);
    if(active&&active!==lastSyncedRef.current)syncSelection(active);
  }
  function goBack(){
    if(settlingRef.current)return;
    if(!albumId&&!selectedId)return;
    settlingRef.current=true;
    settleTimerRef.current=setTimeout(()=>{settlingRef.current=false;settleTimerRef.current=null;},350);
    history.back();
  }
  function openViewer(work:Work,groupId?:string){
    pushView({albumId,selectedId:work.id,selectedGroupId:groupId||null,browseId:work.id});
    syncSelection(work.id);
  }
  function openRandomBrowse(){
    if(settlingRef.current)return;
    const ids=randomWorkIds(works);
    if(!ids.length)return;
    pushView({albumId:null,selectedId:ids[0],selectedGroupId:null,browseId:ids[0],randomIds:ids});
    syncSelection(ids[0]);
  }
  function showReference(work:Work){
    pushView({albumId:null,selectedId:work.id,selectedGroupId:work.tuckedAt?'@tucked':null,browseId:work.id});
    syncSelection(work.id);
  }
  function chooseWithin(work:Work,groupId?:string){
    replaceView({albumId,selectedId:work.id,selectedGroupId:groupId||null,browseId:work.id,...(randomIds?{randomIds}:{})});
    syncSelection(work.id);
  }
  function selectExpanded(work:Work){replaceView({albumId,selectedId:null,selectedGroupId:null,browseId:work.id});syncSelection(work.id);}
  async function savePreference(work:Work,change:{favorite?:boolean;tucked?:boolean},undo=false){
    if(preferencePending.current)return;
    preferencePending.current=true;setPreferenceBusy(true);boardEpoch.current++;
    const browsing=selectedId?(selectedGroupId||albumId):albumId;
    try{
      const updated=await api<Work>(`/api/works/${work.id}/preferences`,{method:'PATCH',body:JSON.stringify(change)});
      boardEpoch.current++;
      setBoard(current=>current?{...current,works:current.works.map(item=>item.id===updated.id?updated:item)}:current);
      const removed=(change.tucked===true&&browsing!=='@favorites'&&browsing!=='@tucked')||(change.tucked===false&&browsing==='@tucked')||(change.favorite===false&&browsing==='@favorites');
      if(activeWorkRef.current===work.id&&removed){
        const remaining=navigation.filter(item=>item.id!==work.id);
        const following=remaining[Math.min(selectedId?index:browseIndex,remaining.length-1)];
        if(following){if(selectedIdRef.current)chooseWithin(following,selectedGroupId||undefined);else selectExpanded(following);}
        else{replaceView({albumId,selectedId:null,selectedGroupId:null,browseId:null});syncSelection(null);}
      }
      // Return to the restored image only if this random visit is still open.
      if(undo&&change.tucked===false&&randomIds?.includes(updated.id)&&randomIdsRef.current===randomIds&&selectedIdRef.current)chooseWithin(updated);
      if(change.tucked!==undefined)notify({message:change.tucked?'已收起':'已放回原位',...(!undo?{undo:{id:work.id,tucked:!change.tucked}}:{})});
    }catch{notify({message:'操作未保存，请重试。'});}
    finally{preferencePending.current=false;setPreferenceBusy(false);}
  }
  async function copyText(value:string){
    try{await navigator.clipboard.writeText(value);return true;}
    catch{
      try{const field=document.createElement('textarea');field.value=value;field.setAttribute('readonly','');field.style.position='fixed';field.style.opacity='0';document.body.appendChild(field);field.select();const ok=document.execCommand('copy');field.remove();return ok;}catch{return false;}
    }
  }
  async function copyPrompt(){
    let text=promptBrief.current;
    if(!text){try{text=(await api<{prompt:string}>('/api/prompt-brief')).prompt;promptBrief.current=text;}catch{notify({message:'复制失败：本地服务未响应。'});return;}}
    notify({message:(await copyText(text))?`已复制 ${randomGlyphs()}`:'复制失败，请手动复制。'});
  }
  const albumTitles=[...new Set(presentation.groups.map(group=>group.title).filter(Boolean))];
  async function openAlbumFromComposer(groupId:string){
    try{setBoard(await api<Board>('/api/board'));}catch{/* The board poll will catch up shortly. */}
    pushView({albumId:groupId,selectedId:null,selectedGroupId:null,browseId:null});
  }
  function undoPreference(button:HTMLButtonElement){
    const undo=notice?.undo,work=undo&&workMap.get(undo.id);
    if(!undo||!work)return;
    // Undo replaces the notice and removes its focused button; keep arrows in the viewer.
    button.closest<HTMLElement>('.viewer')?.focus({preventScroll:true});
    void savePreference(work,{tucked:undo.tucked},true);
  }
  const noticeView=notice&&<div className="preference-notice" role="status" onClick={event=>event.stopPropagation()}><span>{notice.message}</span>{notice.undo&&<button disabled={preferenceBusy} onClick={event=>undoPreference(event.currentTarget)}>撤销</button>}</div>;
  function tile(work:Work,groupId?:string){const expanded=browseMode==='expanded'&&!!album;return <div className="tile-wrapper" key={work.id} data-preview-source={previewId===work.id} onPointerEnter={event=>continuePreview(work,event.currentTarget,event.pointerType)} onPointerLeave={leavePreview}>
    <button className="tile" data-work-id={work.id} aria-label={`查看 ${work.name}`} aria-pressed={expanded?browseWork?.id===work.id:undefined} onClick={()=>expanded?selectExpanded(work):openViewer(work,groupId)}><img src={work.thumbnailUrl} width={work.width} height={work.height} alt={work.name} loading="lazy"/></button>
    {!expanded&&<button className="preview-trigger" aria-label={`展开预览 ${work.name}`} onPointerEnter={event=>startPreview(work,event.currentTarget.parentElement!,event.pointerType)} onFocus={event=>startPreview(work,event.currentTarget.parentElement!,'mouse',false)} onBlur={stopPreview} onClick={()=>openViewer(work,groupId)}><Maximize2 size={14}/></button>}
  </div>;}
  type SectionGroup=(typeof groups)[number];
  function previewCollection(group:{id:string;works:Work[]},element:HTMLElement,pointerType='mouse'){
    if(!group.works.length||pointerType!=='mouse'||!window.matchMedia('(any-hover: hover)').matches)return;
    stopPreview();const bounds=element.getBoundingClientRect();
    setCollectionPeek({id:group.id,cover:{left:bounds.left,top:bounds.top,right:bounds.right,bottom:bounds.bottom}});
  }
  function collectionCard(group:Pick<SectionGroup,'id'|'title'|'kind'|'works'>){
    const personal=group.id==='@favorites'||group.id==='@tucked';
    const emptyLibrary=group.id==='@library'&&!group.works.length;
    const iterations=group.kind==='iterations';
    return <button className={`collection-card ${iterations?'iteration-card':'album-card'} ${personal?'personal-collection':''}`}  aria-label={`打开${iterations?'迭代':'图册'} ${group.title}`} onPointerLeave={stopPreview} onClick={()=>{pushView({albumId:group.id,selectedId:null,selectedGroupId:null,browseId:null});}}>
      <div className="collection-cover" onPointerEnter={event=>{
        stopPreview();
        if(event.pointerType==='mouse')collectionGesture.current={id:group.id,move:createPreviewGesture({x:event.clientX,y:event.clientY,time:event.timeStamp})};
      }} onPointerMove={event=>{
        if(event.pointerType!=='mouse'||collectionPeek?.id===group.id)return;
        const point={x:event.clientX,y:event.clientY,time:event.timeStamp};
        if(collectionGesture.current?.id!==group.id)collectionGesture.current={id:group.id,move:createPreviewGesture(point)};
        if(collectionGesture.current.move(point))previewCollection(group,event.currentTarget,event.pointerType);
      }} onPointerLeave={stopPreview} onPointerCancel={stopPreview}>{personal?<PersonalAlbumCover favorite={group.id==='@favorites'}/>:emptyLibrary?<LibraryAlbumCover/>:group.works.slice(0,3).reverse().map(work=><img key={work.id} src={work.thumbnailUrl} alt=""/>)}<span className="collection-badge">{personal?(group.id==='@favorites'?<Heart size={12}/>:<Archive size={12}/>):iterations?<GitBranch size={12}/>:<Images size={12}/>}<span>{group.works.length}</span></span></div>
      <div className="collection-caption">{group.title}</div>
    </button>;
  }
  function galleryItems(images:Work[],groupId?:string){return images.map(work=>({id:work.id,ratio:work.width/work.height,extra:0,scattered:true,node:tile(work,groupId)}));}
  const boardItems:Array<{id:string;ratio:number;extra?:number;scattered?:boolean;node:ReactNode}>=presentation.mode==='gallery'?[]:groups.filter(group=>group.works.length&&group.id!==unclassified.id).map(group=>({
    id:group.id,ratio:group.kind==='single'?group.works[0].width/group.works[0].height:4/3,
    extra:group.kind==='single'?0:38,scattered:group.kind==='single',node:group.kind==='single'?tile(group.works[0],group.id):collectionCard(group)
  }));
  boardItems.push({id:unclassified.id,ratio:4/3,extra:38,node:collectionCard(unclassified)});
  boardItems.push(...specialAlbums.map(group=>({id:group.id,ratio:4/3,extra:38,node:collectionCard(group)})));
  const expandedDetails=!!album&&browseMode==='expanded'&&!selected&&detailsOpen;
  const collectionImages=album&&(album.kind==='iterations'&&!expandedDetails?<IterationGraph works={album.works} renderImage={work=>tile(work,album.id)}/>:<Masonry items={galleryItems(album.works,album.id)} compact={expandedDetails}/>);
  const detailsView=infoWork&&<WorkDetails work={infoWork} source={infoWork.sourceId?workMap.get(infoWork.sourceId):undefined} open={detailsOpen} onShowSource={showReference} onClose={closeDetails}/>;
  const expandedContent=browseWork&&<SplitBrowser works={browseWorks} selected={browseWork} onSelect={selectExpanded} details={!selected&&detailsView} detailsOpen={!selected&&detailsOpen} detail={<ImageDetail work={browseWork} position={browseIndex} total={browseWorks.length} onNavigate={index=>selectExpanded(browseWorks[index])} favorite={()=>void savePreference(browseWork,{favorite:!browseWork.favoriteAt})} tuck={()=>void savePreference(browseWork,{tucked:!browseWork.tuckedAt})} busy={preferenceBusy} detailsOpen={detailsOpen} onOpenDetails={openDetails} expanded={expandedDetails}/>}>{collectionImages}</SplitBrowser>;
  return <>
    <main className="board" data-collection-preview={!!collectionPeek} data-previewing={!selected&&!!previewId&&!!previewPosition&&workMap.has(previewId)} aria-label="图片看板" inert={!!selected||composerOpen} onPointerLeave={stopPreview}>
      {!album&&!selected&&<BoardHeader job={runningJob} extra={extraRunning} loading={!board&&!offline} onCopyPrompt={()=>void copyPrompt()} onOpenComposer={()=>setComposerOpen(true)} onRandomBrowse={openRandomBrowse} canRandomBrowse={works.length>0}/>}
      {album?<div className="collection-detail" data-expanded={browseMode==='expanded'}>
        <div className="album-heading" inert={expandedDetails}><button className="icon" aria-label="返回看板" title="返回看板" onClick={goBack}><ArrowLeft size={16}/></button><Logo size={28}/><span>{album.title}</span><small>{album.works.length}</small>{album.kind==='iterations'&&<GitBranch size={12}/>}<div className="collection-mode"><ThemeButton/><button className="icon" aria-label={browseMode==='expanded'?'收起展开浏览':'展开浏览'} aria-pressed={browseMode==='expanded'} title={browseMode==='expanded'?'收起展开浏览':'展开浏览'} onClick={toggleBrowseMode}>{browseMode==='expanded'?<PanelLeftClose size={16}/>:<PanelLeft size={16}/>}</button></div></div>
        {browseMode==='expanded'?expandedContent:<div className="collection-content">{collectionImages}</div>}
        {!album.works.length&&<div className="collection-empty" role="status" aria-label="画册暂无图片">{album.id==='@library'?<Images size={28} strokeWidth={1}/>:album.id==='@favorites'?<Heart size={28} strokeWidth={1}/>:<Archive size={28} strokeWidth={1}/>}</div>}
      </div>:board&&<div><Masonry items={boardItems}/></div>}
      {board&&!boardItems.length&&!running&&<div className="empty" role="status" aria-label="暂无图片"><Image size={28} strokeWidth={1}/></div>}
    </main>
    {!selected&&noticeView}
    {offline&&<button className="icon connection" aria-label="连接中断，点击重新连接" title="连接中断，点击重新连接" onClick={()=>window.location.reload()}><RefreshCw size={16}/></button>}
    {selectionError&&<div className="error" role="alert">图片选择未同步，请重新选择。</div>}
    {!selected&&collectionPeek&&peekGroup&&<CollectionPreview works={peekGroup.works} kind={peekGroup.kind} cover={collectionPeek.cover} coverImage={!peekGroup.id.startsWith('@favorites')&&!peekGroup.id.startsWith('@tucked')}/>}
    {!selected&&previewId&&previewPosition&&workMap.has(previewId)&&<div className="hover-preview" data-side={previewPosition.side} style={{left:previewPosition.left,top:previewPosition.top,width:previewPosition.width,height:previewPosition.height}} aria-hidden="true"><img src={workMap.get(previewId)!.imageUrl} alt=""/></div>}
    {selected&&<Viewer work={selected} random={!!randomIds} position={index} total={navigation.length} onNavigate={index=>chooseWithin(navigation[index],selectedGroupId||undefined)} previous={index>0?()=>chooseWithin(navigation[index-1],selectedGroupId||undefined):undefined} next={index<navigation.length-1?()=>chooseWithin(navigation[index+1],selectedGroupId||undefined):undefined} close={goBack} favorite={()=>void savePreference(selected,{favorite:!selected.favoriteAt})} tuck={()=>void savePreference(selected,{tucked:!selected.tuckedAt})} busy={preferenceBusy} notice={noticeView} details={detailsView} detailsOpen={detailsOpen} onOpenDetails={openDetails}/>}
    {composerOpen&&<PromptComposer albumTitles={albumTitles} onClose={()=>setComposerOpen(false)} onOpenAlbum={id=>void openAlbumFromComposer(id)}/>}
  </>;
}
