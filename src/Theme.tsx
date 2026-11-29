import {createContext,useContext,useEffect,useLayoutEffect,useState,type ReactNode} from 'react';
import {Moon,Sun,SunMoon} from 'lucide-react';

type Mode='auto'|'light'|'dark';
const ThemeContext=createContext<{mode:Mode;cycle:()=>void}>({mode:'auto',cycle:()=>{}});
export function ThemeProvider({children}:{children:ReactNode}){
  const [mode,setMode]=useState<Mode>(()=>{
    try{const saved=localStorage.getItem('drawer-theme');return saved==='light'||saved==='dark'?saved:'auto';}catch{return 'auto';}
  });
  const [systemDark,setSystemDark]=useState(()=>matchMedia('(prefers-color-scheme: dark)').matches);
  useEffect(()=>{
    const media=matchMedia('(prefers-color-scheme: dark)');
    const change=()=>setSystemDark(media.matches);
    change();media.addEventListener('change',change);
    return()=>media.removeEventListener('change',change);
  },[]);
  useLayoutEffect(()=>{
    const resolved=mode==='auto'?(systemDark?'dark':'light'):mode;
    document.documentElement.dataset.theme=resolved;
    document.documentElement.dataset.themeMode=mode;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content',resolved==='dark'?'#171819':'#f4f4f4');
    try{localStorage.setItem('drawer-theme',mode);}catch{/* Keep the selected theme for this visit. */}
  },[mode,systemDark]);
  return <ThemeContext.Provider value={{mode,cycle:()=>setMode(value=>value==='auto'?'light':value==='light'?'dark':'auto')}}>{children}</ThemeContext.Provider>;
}
export function ThemeButton(){
  const {mode,cycle}=useContext(ThemeContext);
  const label=mode==='auto'?'跟随系统':mode==='light'?'亮色':'深色';
  const next=mode==='auto'?'亮色':mode==='light'?'深色':'跟随系统';
  const Icon=mode==='auto'?SunMoon:mode==='light'?Sun:Moon;
  return <button type="button" className="icon theme-toggle" aria-label={`主题：${label}，切换为${next}`} title={`主题：${label} · 点击切换为${next}`} onClick={cycle}><Icon size={18}/></button>;
}
