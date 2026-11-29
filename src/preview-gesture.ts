type Point = {x:number;y:number;time:number};

// Three deliberate strokes, including two reversals, within one short gesture.
// Sampling only after 16px of movement prevents small pointer jitter from counting.
export function createPreviewGesture(start:Point){
  let origin=start,last=start,direction:{x:number;y:number}|null=null;
  let distance=0,reversals=0,triggered=false;
  return (point:Point)=>{
    if(triggered)return true;
    if(point.time-origin.time>1600||point.time-last.time>450){
      // Keep the resting position so the first stroke after a pause still counts.
      origin={...last,time:point.time};last=origin;direction=null;distance=0;reversals=0;
    }
    const x=point.x-last.x,y=point.y-last.y,length=Math.hypot(x,y);
    if(length<16)return false;
    const next={x:x/length,y:y/length};
    if(direction&&direction.x*next.x+direction.y*next.y<-.35)reversals++;
    direction=next;distance+=length;last=point;
    triggered=reversals>=2&&distance>=100;
    return triggered;
  };
}
