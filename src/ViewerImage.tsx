import {useEffect,useLayoutEffect,useState} from 'react';

type ImageSource={imageUrl:string;name:string};

export function ViewerImage({work}:{work:ImageSource}){
  const [current,setCurrent]=useState<ImageSource>(work);
  const [outgoing,setOutgoing]=useState<ImageSource|null>(null);
  useLayoutEffect(()=>{
    if(current.imageUrl===work.imageUrl&&current.name===work.name)return;
    let cancelled=false;
    const pending=new Image();
    const reveal=()=>{
      if(cancelled)return;
      setOutgoing(current);setCurrent({imageUrl:work.imageUrl,name:work.name});
    };
    pending.onload=reveal;pending.onerror=reveal;pending.src=work.imageUrl;
    if(pending.complete)reveal();
    return()=>{cancelled=true;pending.onload=null;pending.onerror=null;};
  },[work.imageUrl,work.name,current]);
  useEffect(()=>{
    if(!outgoing)return;
    const timer=setTimeout(()=>setOutgoing(null),320);
    return()=>clearTimeout(timer);
  },[outgoing]);
  return <>
    <img key={current.imageUrl} className="original" src={current.imageUrl} alt={current.name} onClick={event=>event.stopPropagation()}/>
    {outgoing&&<img key={`out-${outgoing.imageUrl}`} className="viewer-image-out" src={outgoing.imageUrl} alt="" aria-hidden="true"/>}
  </>;
}
