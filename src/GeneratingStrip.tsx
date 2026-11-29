import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';

const GLYPH_POOL = '○◆△□●◇▽☉⊕⊗※〄〆〇亠人八冂刀力匕又口土女宀广彳心戈户手日月木止毋比毛氏水火爪片牙犬玉瓦甘生用田疋白皮皿目矢石示禾穴立竹米糸网羊羽老耳肉臣自至舌舟色虫血行衣見角言谷貝走足身車辛酉里金長門阜雨青非面革音頁風飛食首香馬骨高鬼魚鳥鹿黑齿龙ドフミヘソシラタヌネアゥィェォャュョッ0123456789';
const rand = (n: number) => Math.floor(Math.random() * n);

type Floater = { id: number; char: string; dur: number; delay: number; top: number; opacity: number; size: number; rot: number; reverse: boolean };

export function GeneratingStrip({ name, startedAt, leaving, loading=false, extra=0 }:
  { name: string; startedAt: string; leaving?: boolean; loading?:boolean; extra?:number }) {
  const reduced = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches, []);
  const scatter = (char: string, id: number): Floater => ({
    id, char,
    dur: 7 + Math.random() * 6,
    delay: -Math.random() * 12,
    top: 4 + Math.random() * 28,
    opacity: 0.55 + Math.random() * 0.4,
    size: 12 + Math.random() * 6,
    rot: -14 + Math.random() * 28,
    reverse: Math.random() < 0.5,
  });
  const floaters = useMemo<Floater[]>(() => Array.from({ length: 16 }, (_, id) => {
    const f = scatter(GLYPH_POOL[rand(GLYPH_POOL.length)], id);
    f.opacity = 0.1 + Math.random() * 0.4;
    f.size = 10 + Math.random() * 7;
    return f;
  }), [startedAt]);
  const nameFloaters = useMemo<Floater[]>(() => [...name].map((char, id) => scatter(char, id)), [name, startedAt]);
  const timeLane = useMemo(() => ({ dur: 9 + Math.random() * 5, delay: -Math.random() * 12, top: 10 + Math.random() * 18, reverse: Math.random() < 0.5 }), [startedAt]);
  // Each timer character gets its own random tilt and vertical nudge, so the readout is not a level line.
  const timeOffsets = useMemo(() => Array.from({ length: 8 }, () => ({ rot: -12 + Math.random() * 24, dy: -2 + Math.random() * 5 })), [startedAt]);
  const [elapsed, setElapsed] = useState(() => Math.max(0, (Date.now() - Date.parse(startedAt)) / 1000));
  const [glitch, setGlitch] = useState(-1);
  const glitchTimer = useRef<number | undefined>(undefined);
  useEffect(() => {
    setElapsed(Math.max(0, (Date.now() - Date.parse(startedAt)) / 1000));
    const tick = window.setInterval(() => setElapsed(Math.max(0, (Date.now() - Date.parse(startedAt)) / 1000)), 100);
    return () => window.clearInterval(tick);
  }, [startedAt]);
  useEffect(() => {
    if (reduced || nameFloaters.length < 1) return;
    const swap = window.setInterval(() => {
      setGlitch(rand(nameFloaters.length));
      glitchTimer.current = window.setTimeout(() => setGlitch(-1), 150);
    }, 900);
    return () => { window.clearInterval(swap); window.clearTimeout(glitchTimer.current); };
  }, [nameFloaters, reduced]);
  const vars = (f: Floater) => ({
    '--dur': `${f.dur}s`, '--delay': `${f.delay}s`, '--top': `${f.top}px`,
    '--opacity': f.opacity, '--size': `${f.size}px`, '--rot': `${f.rot}deg`,
  }) as CSSProperties;
  // Other concurrent drawings are counted, not named: only the head job animates.
  const suffix = extra > 0 ? `等 ${extra + 1} 张` : '';
  const label = `${loading?'正在加载图片':`正在生成图片 ${name}${suffix}`} ${elapsed.toFixed(1)}秒`;
  if (reduced) return <div className="generating-strip" data-leaving={leaving} role="status" aria-label={label}>
    <span className="generating-static">{name}{extra>0?` +${extra}`:''} · {elapsed.toFixed(1)}s</span>
  </div>;
  return <div className="generating-strip" data-leaving={leaving} role="status" aria-label={label}>
    {floaters.map(f => <span key={`b${f.id}`} className="generating-glyph" data-reverse={f.reverse} style={vars(f)}>{f.char}</span>)}
    {nameFloaters.map((f, i) => <span key={`n${f.id}`} className="generating-glyph generating-char" data-reverse={f.reverse} style={vars(f)}>{i === glitch ? GLYPH_POOL[rand(GLYPH_POOL.length)] : f.char}</span>)}
    {extra > 0 && <span className="generating-glyph generating-extra" data-reverse={timeLane.reverse} style={{
      '--dur': `${timeLane.dur}s`, '--delay': `${timeLane.delay}s`, '--top': `${timeLane.top}px`,
      '--opacity': 0.7, '--size': '12px', '--rot': '0deg',
    } as CSSProperties}>{`+${extra}`}</span>}
    <span className="generating-glyph" data-reverse={timeLane.reverse} style={{
      '--dur': `${timeLane.dur}s`, '--delay': `${timeLane.delay}s`, '--top': `${timeLane.top}px`,
      '--opacity': 0.85, '--size': '12px', '--rot': '0deg',
    } as CSSProperties}><span className="generating-time">{`${elapsed.toFixed(1)}s`.split('').map((char, index) => {
      const offset = timeOffsets[index % timeOffsets.length];
      return <span key={index} style={{ transform: `rotate(${offset.rot}deg) translateY(${offset.dy}px)` }}>{char}</span>;
    })}</span></span>
  </div>;
}
