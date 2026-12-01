import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Logo } from './Logo';
import {GeneratingStrip} from './GeneratingStrip';
import {ThemeButton} from './Theme';
import {ClipboardCopy,ClipboardPaste,MessageSquare,Shuffle} from 'lucide-react';
import type {Job} from './api';

const GLYPHS = '○◆△□●◇▽☉⊕⊗※〄〆〇亠人八冂刀力匕又口土女宀广彳心戈户手日月木止水火爪片牙犬玉瓦甘生用田白皮皿目矢石示禾穴立竹米糸网羊羽老耳肉臣自舌舟色虫血行衣角言谷貝走足身車辛酉里金長門阜雨青非面革音頁風飛食馬骨高鬼魚鳥鹿黑齿龙ドフミヘソシラタヌネアゥィェォャュョッ가나다라마바사아자차카타파하ㄱㄴㄷㄹㅁㅂㅅㅇㅈㅊㅋㅌㅍㅎабвгдежзийклмнопрстуфхцчшщъыьэюяαβγδεζηθικλμνξοπρστυφχψωאבגדהוזחטיכלמנסעפצקרשת0123456789+×÷=≠≈∞°§';
const WORDS = ['地球', '涂鸦', '地图', '世界', '万象', '众相', '图志', '山川', '星野', '夜航', 'earth', 'doodle', 'map', 'world', 'atlas', 'orbit', 'terra', 'monde', 'terre', 'tierra', 'mundo', 'welt', 'wereld', 'värld', 'verden', 'мiр', 'схема', 'планета', '세계', '낙서', '지도', 'ちきゅう', 'せかい', 'らくがき', 'ちず', 'γη', 'κόσμος', 'χάρτης', 'أرض', 'عالم', 'خريطة', 'पृथ्वी', 'दुनिया', 'नक्शा', 'ప్రపంచం', 'భూమి', 'โลก', 'แผนที่', 'trái đất', 'thế giới', 'dunia', 'peta', 'ulimwengu', 'dunia', 'עולם', 'מפה', 'dünya', 'harita', 'maailma', 'kartta', 'világ', ' térkép', 'świat', 'mapa', 'svět', 'země', 'orbis', 'mundus', 'pacha', 'bhumi', 'gueto'];
const FRAGS = ['eart…', 'doo·dle', '…terra', 'мi…р', '세…계', 'ちきゅ…', 'γ…ης', 'أر…ض', 'पृथ्व…', 'โล…ก', 'ma…p', 'or…bis', '地…球', '涂…鸦', '地__图', '世_界', '-duce', 'wor-', 'kart-', 'зем…', '낙…서', 'харт?'];
const rand = (n: number) => Math.floor(Math.random() * n);

type Scatter = { kind: 'glyph' | 'word' | 'frag' | 'logo'; char: string; left: number; top: number; size: number; rot: number; opacity: number; delay: number; fromLeft: boolean };

export function BoardHeader({job,extra=0,loading=false,onCopyPrompt,onOpenComposer,onRandomBrowse,canRandomBrowse}:{job:Job|null;extra?:number;loading?:boolean;onCopyPrompt:()=>void;onOpenComposer:()=>void;onRandomBrowse:()=>void;canRandomBrowse:boolean}) {
  const [displayJob,setDisplayJob]=useState(job);
  const [displayLoading,setDisplayLoading]=useState(loading);
  const [loadedAt]=useState(()=>new Date().toISOString());
  useEffect(()=>{
    if(job){setDisplayJob(job);setDisplayLoading(false);return;}
    if(loading){setDisplayLoading(true);return;}
    const timer=setTimeout(()=>{setDisplayJob(null);setDisplayLoading(false);},450);
    return()=>clearTimeout(timer);
  },[job?.id,loading]);
  const active=!!job||loading;
  const visible=!!displayJob||displayLoading;
  const [seed, setSeed] = useState(0);
  const items = useMemo<Scatter[]>(() => {
    const count = 26;
    return Array.from({ length: count }, (_, i) => {
      const roll = Math.random();
      const kind: Scatter['kind'] = roll < 0.12 ? 'logo' : roll < 0.42 ? 'word' : roll < 0.55 ? 'frag' : 'glyph';
      const char = kind === 'word' ? WORDS[rand(WORDS.length)] : kind === 'frag' ? FRAGS[rand(FRAGS.length)] : GLYPHS[rand(GLYPHS.length)];
      return {
        kind, char,
        left: (i + 0.12 + Math.random() * 0.66) / count * 100,
        top: 4 + Math.random() * 40,
        size: kind === 'logo' ? 10 + Math.random() * 9 : kind === 'word' || kind === 'frag' ? 10 + Math.random() * 3 : 9 + Math.random() * 11,
        rot: -12 + Math.random() * 24,
        opacity: kind === 'word' ? 0.45 + Math.random() * 0.3 : kind === 'logo' ? 0.25 + Math.random() * 0.4 : 0.14 + Math.random() * 0.4,
        delay: Math.random() * 0.7,
        fromLeft: Math.random() < 0.5,
      };
    });
  }, [seed]);
  return <div className="board-header" data-active={active}><button type="button" className="board-header-refresh" aria-label="换一批乱码排版" title="换一批乱码排版" onClick={() => setSeed(seed + 1)}>
    <Logo size={60} />
    <div className="board-header-scatter">
      <div className="board-header-idle" aria-hidden="true">{items.map((s, i) => <span key={`${seed}-${i}`} className="board-header-glyph" data-from-left={s.fromLeft} style={{
        left: `${s.left}%`, top: `${s.top}px`, fontSize: `${s.size}px`,
        '--rot': `${s.rot}deg`, '--op': s.opacity, '--delay': `${s.delay}s`,
      } as CSSProperties}>{s.kind === 'logo' ? <Logo size={Math.round(s.size)} /> : s.char}</span>)}</div>
      {visible&&<GeneratingStrip key={displayJob?.id||'loading'} name={displayJob?.name||displayJob?.prompt.replace(/[\n\r]/g,' ').slice(0,12)||'加载图片'} startedAt={displayJob?.createdAt||loadedAt} loading={displayLoading} leaving={!active} extra={extra}/>}
    </div>
  </button><div className="board-header-actions">
    <a className="icon" href="/" aria-label="打开绘图室" title="打开绘图室"><MessageSquare size={18}/></a>
    <button type="button" className="icon" aria-label="复制建图指令" title="复制建图指令，粘贴到 ChatGPT" onClick={onCopyPrompt}><ClipboardCopy size={18}/></button>
    <button type="button" className="icon" aria-label="粘贴提示词生成" title="粘贴 ChatGPT 给出的批量提示词" onClick={onOpenComposer}><ClipboardPaste size={18}/></button>
    <button type="button" className="icon" aria-label="随机浏览" title="全局随机浏览" disabled={!canRandomBrowse} onClick={onRandomBrowse}><Shuffle size={18}/></button>
    <ThemeButton/>
  </div></div>;
}
