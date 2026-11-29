import {useLayoutEffect,useRef,useState,type CSSProperties,type ReactNode} from 'react';

// Stable per-card offsets keep the collage still during polling and resizing.
function cardStyle(id:string):CSSProperties{
  let hash=2166136261;
  for(const character of id)hash=Math.imul(hash^character.charCodeAt(0),16777619)>>>0;
  return {'--card-x':`${hash%17-8}px`,'--card-y':`${(hash>>>8)%17-8}px`,'--card-angle':`${((hash>>>16)%101-50)/10}deg`} as CSSProperties;
}

// Pack by estimated rendered height so mixed image ratios retain a waterfall.
export function Masonry({items,compact=false}:{items:{id:string;ratio:number;extra?:number;scattered?:boolean;node:ReactNode}[];compact?:boolean}){
  const ref=useRef<HTMLDivElement>(null),[width,setWidth]=useState(0);
  useLayoutEffect(()=>{
    const observer=new ResizeObserver(([entry])=>setWidth(entry.contentRect.width));
    if(ref.current){
      setWidth(ref.current.getBoundingClientRect().width);
      observer.observe(ref.current);
    }
    return()=>observer.disconnect();
  },[]);
  const scattered=items.some(item=>item.scattered),gap=compact?16:scattered?32:16,inset=compact?12:scattered?24:0;
  const available=Math.max(1,Math.min(compact?2:6,Math.floor((width-inset+gap)/(compact?88:width<600?180:220))));
  const count=Math.max(1,Math.min(available,items.length));
  const columnWidth=Math.max(1,Math.min(compact?100:220,(width-inset-gap*(count-1))/count));
  const columns:Array<typeof items>=Array.from({length:count},()=>[]),heights=Array(count).fill(0);
  for(const item of items){
    const index=heights.indexOf(Math.min(...heights));
    columns[index].push(item);heights[index]+=columnWidth/item.ratio+(item.extra||0)+gap;
  }
  return <div className="masonry" data-scattered={scattered} data-compact={compact} ref={ref}><div className="masonry-columns" style={{width:Math.max(0,columnWidth*count+gap*(count-1))}}>{columns.map((column,i)=><div className="masonry-column" key={i}>{column.map(item=><div className="masonry-slot" key={item.id}><div className={item.scattered?'masonry-card':'masonry-object'} style={item.scattered?cardStyle(item.id):undefined}>{item.node}</div></div>)}</div>)}</div></div>;
}
