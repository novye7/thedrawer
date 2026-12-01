export type Surface = 'canvas' | 'gallery';
export type MobilePanel = 'chat' | 'visual';

export function surfaceAt(pathname: string): Surface {
  return pathname.replace(/\/$/, '') === '/board' ? 'gallery' : 'canvas';
}

export function mobilePanelAt(pathname: string, state: { mobilePanel?: MobilePanel } | null): MobilePanel {
  if (state?.mobilePanel === 'chat' || state?.mobilePanel === 'visual') return state.mobilePanel;
  return surfaceAt(pathname) === 'gallery' ? 'visual' : 'chat';
}
