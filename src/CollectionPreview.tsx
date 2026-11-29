import type {Work} from './api';
import type {Rect} from './preview-layout';
import {collectionLayout,collectionRegion} from './collection-layout';
import {iterationLayout} from './iteration-layout';
import {IterationGraph} from './IterationGraph';

export function CollectionPreview({works,kind,cover,coverImage=true}:{works:Work[];kind:string;cover:Rect;coverImage?:boolean}){
  const viewport={width:window.innerWidth,height:window.innerHeight};
  if(kind==='iterations'){
    const full=iterationLayout(works);
    const region=collectionRegion(cover,viewport,full.width/(full.height+32));if(!region)return null;
    let visible=works;
    while(visible.length>1){
      const layout=iterationLayout(visible);
      if(Math.min(region.width/layout.width,(region.height-32)/layout.height)>=.55)break;
      visible=visible.slice(0,-1);
    }
    const layout=iterationLayout(visible),scale=Math.min(1,region.width/layout.width,(region.height-32)/layout.height);
    return <div className="collection-peek graph-peek" aria-hidden="true" inert style={region}>
      <div style={{width:layout.width*scale,height:layout.height*scale,margin:'auto'}}><div style={{width:layout.width,transform:`scale(${scale})`,transformOrigin:'top left'}}><IterationGraph works={visible} renderImage={work=><img className="peek-node-image" src={work.thumbnailUrl} alt=""/>}/></div></div>
      {visible.length<works.length&&<div className="peek-ellipsis">…</div>}
    </div>;
  }
  // The first work is already visible as the cover, so spread its companions.
  const images=coverImage?works.slice(1):works,layout=collectionLayout(cover,viewport,images.map(work=>work.width/work.height));
  return <div className="collection-peek album-peek" aria-hidden="true" inert>
    {layout.positions.map((position,index)=><img key={images[index].id} src={images[index].thumbnailUrl} alt="" style={{left:position.left,top:position.top,width:position.width,height:position.height,transform:`rotate(${position.rotation}deg)`,animationDelay:`${index*18}ms`}}/>)}
    {layout.ellipsis&&<span className="peek-ellipsis" style={layout.ellipsis}>…</span>}
  </div>;
}
