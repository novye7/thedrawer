import {useId,useMemo,type ReactNode} from 'react';
import type {Work} from './api';
import {iterationLayout,NODE_WIDTH,NODE_HEIGHT} from './iteration-layout';

export function IterationGraph({works,renderImage}:{works:Work[];renderImage:(work:Work)=>ReactNode}){
  const layout=useMemo(()=>iterationLayout(works),[works]);
  const positions=new Map(layout.nodes.map(node=>[node.id,node]));
  const marker=`arrow-${useId().replace(/:/g,'')}`;
  return <div className="lineage-viewport" role="region" aria-label="图片迭代关系图" tabIndex={0}>
    <div className="lineage-canvas" style={{width:layout.width,height:layout.height}}>
      <svg className="lineage-connections" width={layout.width} height={layout.height} aria-hidden="true">
        <defs><marker id={marker} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M 0 1 L 7 4 L 0 7" fill="none" stroke="currentColor" strokeWidth="1.2"/></marker></defs>
        {layout.edges.map(edge=>{
          const source=positions.get(edge.source)!,target=positions.get(edge.target)!;
          const x=source.x+NODE_WIDTH,y=source.y+NODE_HEIGHT/2,endX=target.x-8,endY=target.y+NODE_HEIGHT/2,bend=(x+endX)/2;
          return <path key={edge.target} data-source={edge.source} data-target={edge.target} d={`M ${x} ${y} H ${bend} V ${endY} H ${endX}`} markerEnd={`url(#${marker})`}/>;
        })}
      </svg>
      {works.map((work,index)=>{
        const position=positions.get(work.id)!,parent=works.findIndex(item=>item.id===work.sourceId);
        return <div className="lineage-node" key={work.id} data-work-id={work.id} style={{left:position.x,top:position.y,width:NODE_WIDTH,height:NODE_HEIGHT}} role="group" aria-label={`v${index+1}${parent>=0?`，来源 v${parent+1}`:''}，${work.name}`}>
          {renderImage(work)}<div className="lineage-caption"><span>v{index+1}</span><span title={work.name}>{work.name}</span></div>
        </div>;
      })}
    </div>
  </div>;
}
