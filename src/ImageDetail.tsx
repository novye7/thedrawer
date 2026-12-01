import {useEffect,useId,useLayoutEffect,useRef,useState,type CSSProperties,type ReactNode} from 'react';
import { Archive, ArchiveRestore, ArrowDownToLine, Heart, ImagePlus, Info, X } from 'lucide-react';
import type {Work} from './api';
import {Logo} from './Logo';
import {ThemeButton} from './Theme';
import {viewerDetailsLayout} from './viewer-details-layout';
import {ViewerImage} from './ViewerImage';

export type ImageDetailProps={work:Work;previous?:()=>void;next?:()=>void;favorite:()=>void;tuck:()=>void;busy:boolean;close?:()=>void;position:number;total:number;onNavigate:(index:number)=>void;detailsOpen:boolean;onOpenDetails:(button:HTMLButtonElement)=>void};

// Both browsing modes share the same image information and local actions.
export function ImageDetail({work,favorite,tuck,busy,close,position,total,onNavigate,detailsOpen,onOpenDetails,details,expanded=false}:ImageDetailProps&{details?:ReactNode;expanded?:boolean}){
  const infoId=useId();
  const [summaryWorkId,setSummaryWorkId]=useState<string|null>(null);
  useEffect(()=>{
    if(!summaryWorkId)return;
    const dismiss=()=>setSummaryWorkId(null);
    window.addEventListener('blur',dismiss);
    window.addEventListener('scroll',dismiss,true);
    window.addEventListener('resize',dismiss);
    return()=>{window.removeEventListener('blur',dismiss);window.removeEventListener('scroll',dismiss,true);window.removeEventListener('resize',dismiss);};
  },[summaryWorkId]);
  const name=useRef<HTMLElement>(null);
  const main=useRef<HTMLDivElement>(null);
  const [viewport,setViewport]=useState({width:0,height:0});
  useLayoutEffect(()=>{
    const element=main.current;if(!details||!element)return;
    const measure=()=>setViewport({width:element.clientWidth,height:element.clientHeight});
    measure();const observer=new ResizeObserver(measure);observer.observe(element);
    return()=>observer.disconnect();
  },[!!details]);
  useLayoutEffect(()=>{
    const text=name.current;if(!text)return;
    const fit=()=>{text.style.fontSize='12px';if(text.scrollWidth>text.clientWidth)text.style.fontSize=`${Math.max(1,Math.floor(120*text.clientWidth/text.scrollWidth)/10)}px`;};
    fit();const observer=new ResizeObserver(fit);observer.observe(text.parentElement!);return()=>observer.disconnect();
  },[work.name]);
  const layout=details?viewerDetailsLayout(viewport,work):null;
  const panelStyle=layout?{
    '--details-left':`${layout.panel.left}px`,'--details-top':`${layout.panel.top}px`,
    '--details-width':`${layout.panel.width}px`,'--details-height':`${layout.panel.height}px`,
  } as CSSProperties:undefined;
  return <>
    <div className="viewer-main" ref={main} data-paired={!!layout} style={panelStyle}>
      <div className="viewer-stage" style={layout?(detailsOpen?layout.image:layout.closedImage):undefined}><ViewerImage work={work}/></div>
      {details}
    </div>
    <div className="viewer-footer" onClick={event=>event.stopPropagation()}>
      <span className="viewer-logo"><Logo size={40}/></span>
      <input type="range" className="detail-progress" aria-label="浏览进度" min={0} max={Math.max(0,total-1)} value={position} disabled={total<2} onChange={event=>onNavigate(Number(event.currentTarget.value))} onKeyDown={event=>{if(event.key.startsWith('Arrow')||event.key==='Home'||event.key==='End')event.stopPropagation();}} style={{'--progress':`${total>1?position/(total-1)*100:100}%`} as import('react').CSSProperties}/>
      <div className="image-name"><span>名称</span><strong ref={name} title={work.name}>{work.name}</strong>
        <div className="image-info-control" data-summary-open={!detailsOpen&&summaryWorkId===work.id}>
          <button className="icon" aria-label="图片信息" title="查看图片详情" aria-describedby={infoId} aria-expanded={detailsOpen} aria-controls={detailsOpen?'work-details-panel':undefined} onPointerEnter={event=>{if(event.pointerType==='mouse'&&!detailsOpen)setSummaryWorkId(work.id);}} onPointerLeave={()=>setSummaryWorkId(null)} onPointerDown={()=>setSummaryWorkId(null)} onBlur={()=>setSummaryWorkId(null)} onClick={event=>{setSummaryWorkId(null);onOpenDetails(event.currentTarget);}}><Info size={18}/></button>
          <div className="image-info-card" id={infoId} role="tooltip">
            <dl className="image-info"><div><dt>分辨率</dt><dd>{work.width} × {work.height}</dd></div>{work.mode==='import'?<div><dt>来源</dt><dd>{work.origin?.pageUrl||work.origin?.url?'网络图片':'本地图片'}</dd></div>:<div><dt>费用</dt><dd>{typeof work.costUsd==='number'&&Number.isFinite(work.costUsd)?`$${work.costUsd.toFixed(4)}`:'未记录'}</dd></div>}</dl>
          </div>
        </div>
      </div>
      <div className="viewer-tools">
        <a className="icon" href={'/?ref=' + work.id} aria-label="在绘图室中修改" title="在绘图室中修改"><ImagePlus size={18}/></a>
        <button className="icon preference-action" disabled={busy} onClick={favorite} aria-label={work.favoriteAt?'取消喜欢':'喜欢'} aria-pressed={!!work.favoriteAt} title={work.favoriteAt?'取消喜欢 · F':'喜欢 · F'}><Heart size={18} fill={work.favoriteAt?'currentColor':'none'}/></button>
        {(close||expanded)&&<ThemeButton/>}
        <button className="icon preference-action" disabled={busy} onClick={tuck} aria-label={work.tuckedAt?'放回原位':'收起'} title={work.tuckedAt?'放回原位 · H':'收起 · H'}>{work.tuckedAt?<ArchiveRestore size={18}/>:<Archive size={18}/>}</button>
        <a className="icon" href={`${work.imageUrl}?download=1`} download aria-label="下载原图" title="下载原图"><ArrowDownToLine size={18}/></a>
        {close&&<button className="icon" onClick={close} aria-label="关闭大图" title="关闭"><X size={20}/></button>}
      </div>
    </div>
  </>;
}
