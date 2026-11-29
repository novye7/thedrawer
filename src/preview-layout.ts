export type Rect={left:number;top:number;right:number;bottom:number};

// Fit an uncropped image into the largest free rectangle beside its thumbnail.
export function previewLayout(tile:Rect,viewport:{width:number;height:number},ratio:number):{left:number;top:number;width:number;height:number;side:string}|null{
  const margin=16,gap=20;
  const right=viewport.width-margin,bottom=viewport.height-margin;
  const spaces=[
    {left:Math.max(margin,tile.right+gap),top:margin,right,bottom,side:'right'},
    {left:margin,top:margin,right:Math.min(right,tile.left-gap),bottom,side:'left'},
    {left:margin,top:Math.max(margin,tile.bottom+gap),right,bottom,side:'bottom'},
    {left:margin,top:margin,right,bottom:Math.min(bottom,tile.top-gap),side:'top'},
  ];
  const aspect=Number.isFinite(ratio)&&ratio>0?ratio:1;
  const clamp=(value:number,min:number,max:number)=>Math.max(min,Math.min(max,value));
  const choices=spaces.filter(space=>space.right>space.left&&space.bottom>space.top).map(space=>{
    const width=Math.min(space.right-space.left,(space.bottom-space.top)*aspect),height=width/aspect;
    let left=clamp((tile.left+tile.right-width)/2,space.left,space.right-width);
    let top=clamp((tile.top+tile.bottom-height)/2,space.top,space.bottom-height);
    if(space.side==='right')left=space.left;
    if(space.side==='left')left=space.right-width;
    if(space.side==='bottom')top=space.top;
    if(space.side==='top')top=space.bottom-height;
    return {left,top,width,height,side:space.side};
  });
  return choices.sort((a,b)=>b.width*b.height-a.width*a.height)[0]||null;
}
