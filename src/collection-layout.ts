import type {Rect} from './preview-layout';

export function collectionLayout(cover:Rect,viewport:{width:number;height:number},ratios:number[]){
  const target=Math.max(190,Math.min(300,Math.sqrt(viewport.width*viewport.height/(ratios.length+2))));
  const columns=Math.max(1,Math.floor(viewport.width/target)),rows=Math.max(1,Math.floor(viewport.height/(target*.8)));
  const cellWidth=viewport.width/columns,cellHeight=viewport.height/rows;
  const cells:{left:number;top:number}[]=[];
  for(let row=0;row<rows;row++)for(let col=0;col<columns;col++){
    const left=col*cellWidth,top=row*cellHeight;
    if(left<cover.right+16&&left+cellWidth>cover.left-16&&top<cover.bottom+16&&top+cellHeight>cover.top-16)continue;
    cells.push({left,top});
  }
  const overflow=ratios.length>cells.length;
  const count=Math.min(ratios.length,Math.max(0,cells.length-(overflow?1:0)));
  const positions=ratios.slice(0,count).map((ratio,index)=>{
    const cell=cells[Math.floor(index*cells.length/Math.max(1,count+(overflow?1:0)))];
    const width=Math.min(cellWidth-40,(cellHeight-40)*ratio),height=width/ratio;
    return {left:cell.left+(cellWidth-width)/2,top:cell.top+(cellHeight-height)/2,width,height,rotation:((index*7)%11)-5};
  });
  const last=cells[cells.length-1];
  return {positions,omitted:ratios.length-count,ellipsis:overflow&&last?{left:last.left+cellWidth/2,top:last.top+cellHeight/2}:null};
}

export function collectionRegion(cover:Rect,viewport:{width:number;height:number},ratio?:number){
  const margin=20,gap=24;
  return [
    {left:cover.right+gap,top:margin,width:viewport.width-margin-cover.right-gap,height:viewport.height-2*margin},
    {left:margin,top:margin,width:cover.left-gap-margin,height:viewport.height-2*margin},
    {left:margin,top:cover.bottom+gap,width:viewport.width-2*margin,height:viewport.height-margin-cover.bottom-gap},
    {left:margin,top:margin,width:viewport.width-2*margin,height:cover.top-gap-margin},
  ].filter(region=>region.width>0&&region.height>0).sort((a,b)=>{
    const area=(region:typeof a)=>ratio?Math.min(region.width,region.height*ratio)**2/ratio:region.width*region.height;
    return area(b)-area(a);
  })[0]||null;
}
