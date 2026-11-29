import { useEffect, useMemo, useRef, useState } from 'react';
import { ClipboardPaste, X } from 'lucide-react';
import { api, type BatchRun, type BatchSubmitResponse } from './api';
import { parseDraft, type Draft } from './batch-draft';
import { randomGlyphs } from './gibberish';

const runLabels: Record<string, string> = { running: '生成中', succeeded: '已完成', failed: '失败', 'not-submitted': '待生成', waiting: '等待中' };

export function PromptComposer({albumTitles,onClose,onOpenAlbum}:{albumTitles:string[];onClose:()=>void;onOpenAlbum:(groupId:string)=>void}){
  const ref=useRef<HTMLDivElement>(null);
  const [text,setText]=useState('');
  const [placeholder]=useState(()=>randomGlyphs(48));
  const [submitting,setSubmitting]=useState(false);
  const [submitError,setSubmitError]=useState<string|null>(null);
  const [batchId,setBatchId]=useState<string|null>(null);
  const [submitted,setSubmitted]=useState<Draft|null>(null);
  const [run,setRun]=useState<BatchRun|null>(null);
  useEffect(()=>{
    const before=document.activeElement as HTMLElement|null;
    const overflow=document.body.style.overflow, paddingRight=document.body.style.paddingRight;
    // Locking the page hides the scrollbar; pad the body by its width so the board does not shift.
    const gutter=window.innerWidth-document.documentElement.clientWidth;
    document.body.style.overflow='hidden';
    if(gutter>0)document.body.style.paddingRight=`${gutter}px`;
    ref.current?.focus();
    return()=>{document.body.style.overflow=overflow;document.body.style.paddingRight=paddingRight;before?.focus();};
  },[]);
  const parsed=useMemo(()=>text.trim()?parseDraft(text):null,[text]);
  const merged=parsed?.ok&&albumTitles.includes(parsed.draft.title);
  useEffect(()=>{
    if(!batchId)return;
    let cancelled=false;
    async function poll(){
      try{const state=await api<BatchRun>(`/api/batches/${batchId}`);if(!cancelled)setRun(state);}
      catch(error){if(!cancelled)setSubmitError(error instanceof Error?error.message:'读取进度失败。');}
    }
    void poll();
    const timer=setInterval(poll,2000);
    return()=>{cancelled=true;clearInterval(timer);};
  },[batchId]);
  const total=submitted?.requests.length||0;
  const succeeded=run?.items.filter(item=>item.status==='succeeded').length||0;
  const finished=run?.status==='completed';
  const failed=run?.status==='attention';
  async function submit(draft:Draft){
    setSubmitting(true);setSubmitError(null);
    try{
      const body={title:draft.title,...(draft.intent?{intent:draft.intent}:{}),requests:draft.requests};
      const result=await api<BatchSubmitResponse>('/api/batches',{method:'POST',body:JSON.stringify(body)});
      setSubmitted(draft);setBatchId(result.batchId);
    }catch(error){setSubmitError(error instanceof Error?error.message:'提交失败，请重试。');}
    finally{setSubmitting(false);}
  }
  const running=Boolean(batchId)&&!finished&&!failed;
  return <div className="prompt-composer" ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label="粘贴提示词生成" onKeyDown={event=>{
    if(event.key==='Escape'){event.stopPropagation();onClose();}
    if(event.key==='Tab'){
      const items=ref.current?.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled),textarea:not(:disabled)');
      if(!items?.length)return;
      const first=items[0],last=items[items.length-1];
      if(event.shiftKey&&(document.activeElement===first||document.activeElement===ref.current)){event.preventDefault();last.focus();}
      else if(!event.shiftKey&&(document.activeElement===last||document.activeElement===ref.current)){event.preventDefault();first.focus();}
    }
  }}>
    <div className="composer-panel">
      <div className="composer-head"><span className="composer-mark" aria-hidden="true"><ClipboardPaste size={16}/></span><button className="icon" aria-label="关闭" title="关闭" onClick={onClose}><X size={16}/></button></div>
      {!batchId&&<>
        <textarea className="composer-field" autoFocus value={text} onChange={event=>setText(event.target.value)} placeholder={placeholder}/>
        {parsed&&!parsed.ok&&<div className="composer-error" role="alert">{parsed.error}</div>}
        {parsed?.ok&&<div className="composer-preview">
          <div className="composer-summary">《{parsed.draft.title}》 · {parsed.draft.requests.length} 张 · {merged?'并入已有图册':'新建图册'}</div>
          <ul className="composer-list">{parsed.draft.requests.map((request,index)=><li key={index}><span>{request.name}</span><small>{request.ratio}</small></li>)}</ul>
          {parsed.warnings.length>0&&<div className="composer-hint">{parsed.warnings.join(' ')}</div>}
        </div>}
        {submitError&&<div className="composer-error" role="alert">{submitError}</div>}
        <div className="composer-actions"><button className="composer-primary" disabled={!parsed?.ok||submitting} onClick={()=>parsed?.ok&&void submit(parsed.draft)}>{submitting?'提交中…':'开始生成'}</button></div>
      </>}
      {batchId&&<>
        <div className="composer-summary">《{submitted?.title||'批次'}》 · {running?`生成中 ${succeeded}/${total}`:finished?`已完成 ${total} 张`:'生成中断'}</div>
        <ul className="composer-list">{submitted?.requests.map((request,index)=>{
          const item=run?.items[index];
          return <li key={index} data-status={item?.status||'pending'}><span>{request.name}</span><small>{item?.status?runLabels[item.status]||item.status:'待生成'}</small></li>;
        })}</ul>
        {finished&&<div className="composer-hint">已放入图册《{submitted?.title}》。</div>}
        {(failed||run?.error)&&<div className="composer-error" role="alert">{run?.error||'有图片生成失败，批次已暂停；其余可稍后用 CLI 续跑。'}</div>}
        <div className="composer-actions">
          {finished&&<button className="composer-primary" onClick={()=>{onOpenAlbum(batchId);onClose();}}>打开图册</button>}
          <button className="composer-secondary" disabled={running} onClick={onClose}>{running?'生成中…':'关闭'}</button>
        </div>
      </>}
    </div>
  </div>;
}
