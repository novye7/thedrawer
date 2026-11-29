import {useEffect,useLayoutEffect,useRef,type ReactNode} from 'react';
import type {Work} from './api';
import {spatialNeighbor} from './spatial-navigation';

export function SplitBrowser({works,selected,onSelect,children,detail,details,detailsOpen}:{works:Work[];selected:Work;onSelect:(work:Work)=>void;children:ReactNode;detail:ReactNode;details:ReactNode;detailsOpen:boolean}){
  const gallery=useRef<HTMLDivElement>(null),selectedId=useRef(selected.id);
  const root=useRef<HTMLDivElement>(null);
  const scrollBefore=useRef(0);
  selectedId.current=selected.id;
  useLayoutEffect(()=>{
    if(!detailsOpen)return;
    // The expanded frame covers the page, so the board behind it must stop scrolling.
    const overflow=document.body.style.overflow;
    document.body.style.overflow='hidden';
    return()=>{document.body.style.overflow=overflow;};
  },[detailsOpen]);
  useLayoutEffect(()=>{
    if(!detailsOpen&&gallery.current){
      gallery.current.scrollTop=scrollBefore.current;
      gallery.current.querySelector(`[data-work-id="${selected.id}"]`)?.scrollIntoView({block:'nearest',inline:'nearest'});
    }
  },[detailsOpen]);
  useEffect(()=>{gallery.current?.querySelector(`[data-work-id="${selected.id}"]`)?.scrollIntoView({block:'nearest',inline:'nearest'});},[selected.id]);
  useEffect(()=>{
    function navigate(event:KeyboardEvent){
      if(event.metaKey||event.ctrlKey||event.altKey||!event.key.startsWith('Arrow'))return;
      if((event.target as HTMLElement)?.closest('textarea,select,[contenteditable=true],input:not([type=range])'))return;
      const positions=[...(gallery.current?.querySelectorAll<HTMLElement>('.tile[data-work-id]')||[])].map(element=>({id:element.dataset.workId!,...(element.closest('.masonry-slot')||element.parentElement!).getBoundingClientRect().toJSON()}));
      const id=spatialNeighbor(positions,selectedId.current,event.key);
      event.preventDefault();
      const work=works.find(item=>item.id===id);if(work){selectedId.current=work.id;onSelect(work);}
    }
    window.addEventListener('keydown',navigate);return()=>window.removeEventListener('keydown',navigate);
  },[works,selected.id,onSelect]);
  // The expanded frame is pure CSS grid, so every column keeps its size and place across
  // images; only the picture inside the middle column rescales to fit it.
  return <div className="split-browser" ref={root} data-details-open={detailsOpen} role={detailsOpen?'dialog':undefined} aria-modal={detailsOpen||undefined} aria-label={detailsOpen?'图册详情浏览':undefined} onKeyDown={event=>{
    if(!detailsOpen||event.key!=='Tab')return;
    const items=[...(root.current?.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled),[tabindex="0"]')||[])].filter(element=>!element.closest('[inert]'));
    if(!items.length)return;
    const first=items[0],last=items[items.length-1];
    if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
    else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
  }}>
    <div className="split-gallery" ref={gallery} aria-label="展开浏览图片" onScroll={event=>{if(!detailsOpen)scrollBefore.current=event.currentTarget.scrollTop;}}>{children}</div>
    <section className="split-detail" aria-label="图片详情">{detail}</section>
    <div className="split-info">{details}</div>
  </div>;
}
