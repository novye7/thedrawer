import {useEffect,useLayoutEffect,useRef,type KeyboardEvent,type ReactNode} from 'react';
import type {Work} from './api';
import {spatialNeighbor} from './spatial-navigation';

export function SplitBrowser({works,selected,onSelect,children,detail,details,detailsOpen}:{works:Work[];selected:Work;onSelect:(work:Work)=>void;children:ReactNode;detail:ReactNode;details:ReactNode;detailsOpen:boolean}){
  const gallery=useRef<HTMLDivElement>(null),selectedId=useRef(selected.id);
  const scrollBefore=useRef(0);
  selectedId.current=selected.id;
  useLayoutEffect(()=>{
    if(!detailsOpen&&gallery.current){
      gallery.current.scrollTop=scrollBefore.current;
      gallery.current.querySelector(`[data-work-id="${selected.id}"]`)?.scrollIntoView({block:'nearest',inline:'nearest'});
    }
  },[detailsOpen]);
  useEffect(()=>{gallery.current?.querySelector(`[data-work-id="${selected.id}"]`)?.scrollIntoView({block:'nearest',inline:'nearest'});},[selected.id]);
  function navigate(event:KeyboardEvent<HTMLDivElement>){
    if(event.defaultPrevented||event.metaKey||event.ctrlKey||event.altKey||!event.key.startsWith('Arrow'))return;
    if((event.target as HTMLElement).closest('input,textarea,select,[contenteditable=true]'))return;
    const positions=[...(gallery.current?.querySelectorAll<HTMLElement>('.tile[data-work-id]')||[])].map(element=>({id:element.dataset.workId!,...(element.closest('.masonry-slot')||element.parentElement!).getBoundingClientRect().toJSON()}));
    const id=spatialNeighbor(positions,selectedId.current,event.key);
    event.preventDefault();
    const work=works.find(item=>item.id===id);if(work){selectedId.current=work.id;onSelect(work);}
  }
  // The expanded frame is pure CSS grid, so every column keeps its size and place across
  // images; only the picture inside the middle column rescales to fit it.
  return <div className="split-browser" onKeyDown={navigate} data-details-open={detailsOpen} role="region" aria-label="图册浏览">
    <div className="split-gallery" ref={gallery} aria-label="展开浏览图片" onScroll={event=>{if(!detailsOpen)scrollBefore.current=event.currentTarget.scrollTop;}}>{children}</div>
    <section className="split-detail" aria-label="图片详情">{detail}</section>
    <div className="split-info">{details}</div>
  </div>;
}
