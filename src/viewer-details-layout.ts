type Size={width:number;height:number};

// Center the image and its reading panel as one group, without enlarging originals.
export function viewerDetailsLayout(viewport:Size,image:Size){
  if(viewport.width<=600||viewport.height<=0||image.width<=0||image.height<=0)return null;
  const compact=viewport.width<=900;
  const insetX=compact?12:32,insetY=compact?16:32,gap=compact?24:32;
  const availableWidth=viewport.width-2*insetX,availableHeight=viewport.height-2*insetY;
  if(availableWidth<=0||availableHeight<=gap)return null;
  const closedScale=Math.min(1,availableWidth/image.width,availableHeight/image.height);
  const closedWidth=image.width*closedScale,closedHeight=image.height*closedScale;
  const closedImage={left:(viewport.width-closedWidth)/2,top:(viewport.height-closedHeight)/2,width:closedWidth,height:closedHeight};
  const panelWidth=viewport.width*.28;
  const scale=Math.min(1,(availableWidth-panelWidth-gap)/image.width,availableHeight/image.height);
  const width=image.width*scale,height=image.height*scale;
  const left=(viewport.width-width-gap-panelWidth)/2,top=(viewport.height-height)/2;
  return {
    image:{left,top,width,height},
    panel:{left:left+width+gap,top,width:panelWidth,height},
    closedImage,
  };
}
