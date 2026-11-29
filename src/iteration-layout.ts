type Version={id:string;sourceId?:string|null};
export const NODE_WIDTH=176,NODE_HEIGHT=152;
const COLUMN_GAP=88,ROW_GAP=24,PADDING=24;

// Every image has at most one source; lay out its visible forest without
// inventing connections to hidden ancestors or ordering branches as a chain.
export function iterationLayout(works:Version[]){
  const ids=new Set(works.map(work=>work.id));
  const children=new Map<string,Version[]>();
  for(const work of works)if(work.sourceId&&ids.has(work.sourceId)&&work.sourceId!==work.id){
    children.set(work.sourceId,[...(children.get(work.sourceId)||[]),work]);
  }
  const nodes:{id:string;x:number;y:number;depth:number}[]=[],edges:{source:string;target:string}[]=[];
  const visited=new Set<string>();let row=0;
  function place(work:Version,depth:number):number{
    visited.add(work.id);
    const descendants=(children.get(work.id)||[]).filter(child=>!visited.has(child.id));
    const centers:number[]=[];
    for(const child of descendants){
      if(visited.has(child.id))continue;
      centers.push(place(child,depth+1));edges.push({source:work.id,target:child.id});
    }
    const center=centers.length?(centers[0]+centers[centers.length-1])/2:PADDING+NODE_HEIGHT/2+(row++)*(NODE_HEIGHT+ROW_GAP);
    nodes.push({id:work.id,x:PADDING+depth*(NODE_WIDTH+COLUMN_GAP),y:center-NODE_HEIGHT/2,depth});
    return center;
  }
  const roots=works.filter(work=>!work.sourceId||!ids.has(work.sourceId)||work.sourceId===work.id);
  for(const work of [...roots,...works])if(!visited.has(work.id))place(work,0);
  // DOM order follows the user's group order, independent of visual placement.
  nodes.sort((a,b)=>works.findIndex(work=>work.id===a.id)-works.findIndex(work=>work.id===b.id));
  return {nodes,edges,width:Math.max(0,...nodes.map(node=>node.x+NODE_WIDTH))+PADDING,height:Math.max(0,...nodes.map(node=>node.y+NODE_HEIGHT))+PADDING};
}
