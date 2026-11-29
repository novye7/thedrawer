export function PersonalAlbumCover({favorite}:{favorite:boolean}){
  return <div className={`personal-cover personal-cover-${favorite?'favorite':'archive'}`} aria-hidden="true">
    <svg viewBox="0 0 240 180" fill="none">
      {favorite?<>
        <path d="M0 36H240M0 72H240M0 108H240M0 144H240M48 0V180M96 0V180M144 0V180M192 0V180" stroke="currentColor" opacity=".08"/>
        <rect x="72" y="34" width="96" height="112" stroke="currentColor" opacity=".3"/>
        <path d="M120 119L92 92C69 69 99 48 120 72C141 48 171 69 148 92Z" fill="currentColor" opacity=".8"/>
        <path d="M97 132H143" stroke="currentColor" opacity=".45"/>
        <circle cx="22" cy="22" r="3" fill="currentColor"/>
      </>:<>
        <path d="M0 30H240M0 150H240" stroke="currentColor" opacity=".15"/>
        <path d="M72 44H168V140H72ZM65 36H175V53H65Z" fill="currentColor" opacity=".15"/>
        <path d="M72 53H168V140H72ZM65 36H175V53H65ZM72 96H168M106 69H134V78H106ZM106 112H134V121H106Z" stroke="currentColor" strokeWidth="2"/>
        <path d="M22 18H34V30H22Z" fill="currentColor" opacity=".6"/>
      </>}
    </svg>
  </div>;
}

export function LibraryAlbumCover(){
  return <div className="personal-cover personal-cover-library" aria-hidden="true">
    <svg viewBox="0 0 240 180" fill="none">
      <path d="M62 48H166V132H62Z" stroke="currentColor" opacity=".25"/>
      <path d="M74 38H178V122H74Z" fill="currentColor" opacity=".08"/>
      <path d="M74 38H178V122H74Z" stroke="currentColor"/>
      <circle cx="102" cy="64" r="9" fill="currentColor" opacity=".55"/>
      <path d="M75 106L107 81L129 99L150 74L177 106" stroke="currentColor" strokeWidth="2"/>
      <path d="M100 146H140" stroke="currentColor" opacity=".4"/>
    </svg>
  </div>;
}
