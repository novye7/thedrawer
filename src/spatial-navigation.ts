export type ImagePosition={id:string;left:number;top:number;right:number;bottom:number};

// Build one total order. Pairwise nearest-neighbor choices can form cycles
// when tall masonry tiles overlap several rows.
function readingOrder(items:ImagePosition[]):ImagePosition[]{
  const sorted=[...items].sort((a,b)=>a.top-b.top||a.left-b.left||a.id.localeCompare(b.id));
  const rows:ImagePosition[][]=[];
  for(const item of sorted){
    const row=rows[rows.length-1];
    if(row&&item.top-row[0].top<=2)row.push(item);
    else rows.push([item]);
  }
  return rows.flatMap(row=>row.sort((a,b)=>a.left-b.left||a.id.localeCompare(b.id)));
}

export function spatialNeighbor(items:ImagePosition[],id:string,key:string):string|null{
  const source=items.find(item=>item.id===id);
  if(!source||!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(key))return null;
  if(key==='ArrowLeft'||key==='ArrowRight'){
    const order=readingOrder(items),index=order.findIndex(item=>item.id===id);
    return order[index+(key==='ArrowRight'?1:-1)]?.id||null;
  }
  const sign=key==='ArrowUp'?-1:1;
  const x=(source.left+source.right)/2,y=(source.top+source.bottom)/2;
  const candidates=items.filter(item=>item.id!==id).map(item=>{
    const dx=(item.left+item.right)/2-x,dy=(item.top+item.bottom)/2-y;
    const forward=dy*sign;
    const overlap=item.left<source.right&&item.right>source.left;
    return {id:item.id,forward,overlap,score:Math.abs(dx)*3+forward};
  }).filter(item=>item.forward>1&&item.overlap).sort((a,b)=>a.score-b.score);
  return candidates[0]?.id||null;
}
