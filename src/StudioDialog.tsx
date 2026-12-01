import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

export function StudioDialog({ title, large = false, children, close }: { title: string; large?: boolean; children: ReactNode; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog.showModal();
    return () => {
      dialog.close();
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);
  return <dialog className={'studio-dialog' + (large ? ' large' : '')} ref={ref} aria-label={title}
    onCancel={e => { e.preventDefault(); close(); }} onClick={e => { if (e.target === ref.current) close(); }}>
    <section>
      <header><h2>{title}</h2><button className="studio-icon" aria-label="关闭" onClick={close}><X size={18}/></button></header>
      {children}
    </section>
  </dialog>;
}
