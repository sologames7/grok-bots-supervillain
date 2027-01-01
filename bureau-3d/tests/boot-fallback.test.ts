import { describe, expect, it } from 'vitest';
import { bootFallbackReason, bootLogLine, fallbackMessage, viewSize } from '../src/boot/fallback';

const healthy = {
  webglFailed: false,
  contextLost: false,
  bootError: null,
  rendered: true,
  canvasHeight: 844,
  elapsedMs: 1200,
};

describe('boot fallback trigger', () => {
  it('stays quiet while the first frame can still arrive', () => {
    expect(bootFallbackReason({ ...healthy, rendered: false, elapsedMs: 3999 })).toBeNull();
    expect(bootFallbackReason(healthy)).toBeNull();
  });

  it('falls back when WebGL fails, the context is lost, or boot throws', () => {
    expect(bootFallbackReason({ ...healthy, webglFailed: true, rendered: false })).toBe('webgl');
    expect(bootFallbackReason({ ...healthy, contextLost: true })).toBe('context-lost');
    expect(bootFallbackReason({ ...healthy, bootError: 'module', rendered: false, elapsedMs: 10 })).toBe('boot-error');
  });

  it('falls back after 4 s when no frame rendered or the canvas has no height', () => {
    expect(bootFallbackReason({ ...healthy, rendered: false, elapsedMs: 4000 })).toBe('no-frame');
    expect(bootFallbackReason({ ...healthy, canvasHeight: 0, elapsedMs: 4000 })).toBe('flat-canvas');
    expect(bootFallbackReason({ ...healthy, canvasHeight: 0, elapsedMs: 500 })).toBeNull();
  });

  it('names the rescue message and the boot log line', () => {
    expect(fallbackMessage('webgl')).toContain('3D');
    expect(bootLogLine(42, null)).toBe('Chargement 42%');
    expect(bootLogLine(10, 'GLB')).toBe('Chargement 10% · GLB');
  });

  it('replaces a zero viewer size with the window size', () => {
    expect(viewSize(0, 0, 390, 844)).toEqual({ width: 390, height: 844 });
    expect(viewSize(374, 0, 390, 844)).toEqual({ width: 374, height: 844 });
    expect(viewSize(390, 844, 390, 844)).toEqual({ width: 390, height: 844 });
  });
});
