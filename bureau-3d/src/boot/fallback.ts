export const BOOT_TIMEOUT_MS = 4000;

export interface BootState {
  webglFailed: boolean;
  contextLost: boolean;
  bootError: string | null;
  rendered: boolean;
  canvasHeight: number;
  elapsedMs: number;
}

export type FallbackReason = 'webgl' | 'context-lost' | 'boot-error' | 'no-frame' | 'flat-canvas';

declare global {
  interface Window {
    __bureauBoot?: { percent: number };
    __bureauMarkRendered?: () => void;
    __bureauBootProgress?: (percent: number, error?: string | null) => void;
    __bureauBootFail?: (reason: FallbackReason, detail?: string) => void;
  }
}

/** Why the 3D view must give way to the rescue screen. Null means keep waiting or keep drawing. */
export function bootFallbackReason(state: BootState): FallbackReason | null {
  if (state.webglFailed) return 'webgl';
  if (state.contextLost) return 'context-lost';
  if (state.bootError) return 'boot-error';
  if (state.elapsedMs < BOOT_TIMEOUT_MS) return null;
  if (!state.rendered) return 'no-frame';
  if (state.canvasHeight < 2) return 'flat-canvas';
  return null;
}

export function fallbackMessage(reason: FallbackReason): string {
  if (reason === 'webgl') return 'La vue 3D ne peut pas démarrer sur cet appareil.';
  if (reason === 'context-lost') return 'La vue 3D s’est interrompue.';
  if (reason === 'boot-error') return 'Le bureau 3D n’a pas pu démarrer.';
  if (reason === 'flat-canvas') return 'La vue 3D est restée sans hauteur.';
  return 'La vue 3D n’a rien affiché.';
}

export function bootLogLine(percent: number, error: string | null): string {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  if (error) return `Chargement ${clamped}% · ${error}`;
  return `Chargement ${clamped}%`;
}

/** Prefer the laid-out box. A zero height is what left Safari with a black canvas. */
export function viewSize(clientWidth: number, clientHeight: number, innerWidth: number, innerHeight: number): { width: number; height: number } {
  const width = clientWidth > 0 ? clientWidth : innerWidth;
  const height = clientHeight > 0 ? clientHeight : innerHeight;
  return {
    width: Math.max(1, Math.round(width || 1)),
    height: Math.max(1, Math.round(height || 1)),
  };
}
