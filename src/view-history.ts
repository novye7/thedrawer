export type ViewSnapshot={albumId:string|null;selectedId:string|null;selectedGroupId:string|null;browseId:string|null;randomIds?:string[]};
export type DrawerState={drawer:true;view?:ViewSnapshot};
export type ViewContext={hasBoard:boolean;workIds:Set<string>;visibleIds:Set<string>;albums:Map<string,Set<string>>};

export function baseView():ViewSnapshot{
  return {albumId:null,selectedId:null,selectedGroupId:null,browseId:null};
}

export function toDrawerState(view:ViewSnapshot):DrawerState{
  return {drawer:true,view};
}

// Snapshots ride in history.state; malformed entries degrade toward the base view instead of throwing.
export function readDrawerView(state:unknown):ViewSnapshot|null{
  if(typeof state!=='object'||state===null||(state as{drawer?:unknown}).drawer!==true)return null;
  return coerceView((state as{view?:unknown}).view);
}

export function coerceView(raw:unknown):ViewSnapshot|null{
  if(typeof raw!=='object'||raw===null)return null;
  const record=raw as Record<string,unknown>;
  const id=(value:unknown)=>typeof value==='string'&&value?value:null;
  const randomIds=Array.isArray(record.randomIds)?[...new Set(record.randomIds.flatMap(value=>id(value)?[id(value)!]:[]))]:[];
  return {albumId:id(record.albumId),selectedId:id(record.selectedId),selectedGroupId:id(record.selectedGroupId),browseId:id(record.browseId),...(randomIds.length?{randomIds}:{})};
}

// Degrade stale snapshots against live board data: an unknown album collapses to the
// board, a missing work loses the viewer, a foreign browse id falls back to auto-select.
export function validateView(view:ViewSnapshot,ctx:ViewContext):ViewSnapshot{
  if(!ctx.hasBoard)return view;
  if(view.albumId!==null&&!ctx.albums.has(view.albumId))return baseView();
  let{selectedGroupId,selectedId,browseId}=view;
  if(selectedGroupId!==null&&!ctx.albums.has(selectedGroupId))selectedGroupId=null;
  if(selectedId!==null){
    // 收起 works stay reachable only through their own album, never from the board.
    const scope=selectedGroupId!==null?ctx.albums.get(selectedGroupId)!:view.albumId!==null?ctx.albums.get(view.albumId)!:ctx.visibleIds;
    if(!ctx.workIds.has(selectedId)||!scope.has(selectedId)){selectedId=null;selectedGroupId=null;}
  }
  if(view.albumId!==null&&browseId!==null&&!ctx.albums.get(view.albumId)!.has(browseId))browseId=null;
  const randomIds=view.randomIds?.filter(id=>ctx.visibleIds.has(id)&&ctx.workIds.has(id));
  return {albumId:view.albumId,selectedId,selectedGroupId,browseId,...(view.albumId===null&&selectedGroupId===null&&selectedId&&randomIds?.includes(selectedId)?{randomIds}:{})};
}

export function isBaseView(view:ViewSnapshot):boolean{
  return view.albumId===null&&view.selectedId===null;
}

// Mirrors App's activeWorkRef so agents keep seeing "the last clicked image".
export function activeWorkOf(view:ViewSnapshot,browseMode:'board'|'expanded'):string|null{
  return view.selectedId||(browseMode==='expanded'&&view.albumId!==null?view.browseId:null);
}
