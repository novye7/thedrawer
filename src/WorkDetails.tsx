import {useEffect,useId,useLayoutEffect,useRef,useState} from 'react';
import {ArrowUpRight,Check,Copy,X} from 'lucide-react';
import type {Work} from './api';
import {workFacts,workTime} from './work-info';

export function WorkDetails({work,source,open,onShowSource,onClose}:{work:Work;source?:Work;open:boolean;onShowSource:(work:Work)=>void;onClose:()=>void}){
  const titleId=useId(),panel=useRef<HTMLElement>(null);
  const [copyResult,setCopyResult]=useState<{id:string;field:'prompt'|'intent';ok:boolean}|null>(null);
  useLayoutEffect(()=>{if(open)panel.current?.focus({preventScroll:true});},[open]);
  useLayoutEffect(()=>{if(open)panel.current?.scrollTo(0,0);},[work.id,open]);
  useEffect(()=>{
    if(!open)return;
    function escape(event:KeyboardEvent){
      if(event.key!=='Escape')return;
      event.preventDefault();event.stopImmediatePropagation();onClose();
    }
    // Consume Escape before the fullscreen viewer or album history handles it.
    const pane=panel.current?.closest<HTMLElement>('.gallery-frame');
    pane?.addEventListener('keydown',escape,true);
    return()=>pane?.removeEventListener('keydown',escape,true);
  },[open,onClose]);
  async function copyText(field:'prompt'|'intent'){
    const text=work[field];if(!text)return;
    try{await navigator.clipboard.writeText(text);setCopyResult({id:work.id,field,ok:true});}
    catch{setCopyResult({id:work.id,field,ok:false});}
  }
  function textSection(field:'prompt'|'intent',label:string){
    const result=copyResult?.id===work.id&&copyResult.field===field?copyResult:null;
    const action=field==='prompt'?'复制 Prompt':'复制原始想法';
    return <section className={`work-details-${field}`}><div className="work-details-section-heading"><h3>{label}</h3>{work[field]&&<button className="work-details-copy" aria-label={result?.ok?`${label}已复制`:action} title={action} onClick={()=>void copyText(field)}>{result?.ok?<Check size={14}/>:<Copy size={14}/>}</button>}</div>
      {work[field]?<pre>{work[field]}</pre>:<p className="work-details-muted">未记录 {label}</p>}
      <span className="work-details-copy-status" role="status">{result?(result.ok?`${label}已复制`:'复制失败，请选中文本复制'):''}</span>
    </section>;
  }
  const imported=work.mode==='import';
  const originUrl=work.origin?.pageUrl||work.origin?.url;
  return <aside id="work-details-panel" className="work-details" data-open={open} inert={!open} aria-hidden={!open} ref={panel} tabIndex={-1} aria-labelledby={titleId} onClick={event=>event.stopPropagation()} onKeyDown={event=>{
    // Scroll the reading surface without sending vertical keys to the image grid.
    if(['ArrowUp','ArrowDown','Home','End','PageUp','PageDown'].includes(event.key)){
      event.preventDefault();event.stopPropagation();
      const element=event.currentTarget;
      if(event.key==='Home'||event.key==='End')element.scrollTo(0,event.key==='Home'?0:element.scrollHeight);
      else element.scrollBy(0,(event.key==='ArrowUp'||event.key==='PageUp'?-1:1)*(event.key.startsWith('Page')?element.clientHeight*.8:40));
    }
    // Changing images can remove the focused source/intent control.
    if(['ArrowLeft','ArrowRight'].includes(event.key)&&!event.metaKey&&!event.ctrlKey&&!event.altKey)panel.current?.focus({preventScroll:true});
  }}>
    <header className="work-details-header"><div className="work-details-title"><h2 id={titleId}>{work.name}</h2><p className="work-details-time">{imported?'导入于':'生成于'} {workTime(imported?work.importedAt||work.createdAt:work.createdAt)}</p></div><button className="icon" aria-label="关闭图片详情" title="关闭详情 · Esc" onClick={onClose}><X size={18}/></button></header>
    <div className="work-details-body">
      {!imported&&textSection('prompt','Prompt')}
      {!imported&&work.intent&&textSection('intent','原始想法')}
      <section><h3>{imported?'原图信息':'生成信息'}</h3><dl className="work-details-facts">{workFacts(work).map(fact=><div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}</dl></section>
      {imported&&<section><h3>来源</h3>{originUrl?<a className="work-details-origin" href={originUrl} target="_blank" rel="noreferrer">{originUrl}<ArrowUpRight size={14}/></a>:<p>本地图片</p>}{work.origin?.note&&<p className="work-details-note">{work.origin.note}</p>}</section>}
      {work.sourceId&&<section><h3>参考图片</h3>{source?<button className="work-details-source" onClick={()=>{panel.current?.focus({preventScroll:true});onShowSource(source);}} aria-label={`查看参考图片 ${source.name}`}><img src={source.thumbnailUrl} alt=""/><span>{source.name}</span><ArrowUpRight size={16}/></button>:<p className="work-details-muted">参考图片已不可用</p>}</section>}
    </div>
  </aside>;
}
