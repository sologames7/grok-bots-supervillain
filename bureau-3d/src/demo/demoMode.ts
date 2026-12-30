export const DEMO_STORAGE_KEY = 'bureau-demo';

export interface DemoStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function readDemoWanted(search: string, storage: DemoStorage | null): boolean {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  if (params.get('demo') === '1') return true;
  try {
    return storage?.getItem(DEMO_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeDemoWanted(storage: DemoStorage | null, enabled: boolean): void {
  try {
    storage?.setItem(DEMO_STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // Private mode can refuse storage. The in-memory session still works.
  }
}

export function reconnectDelay(attempt: number, baseMs = 1000, maxMs = 15000): number {
  const step = Math.max(0, Math.floor(attempt));
  return Math.min(maxMs, baseMs * 2 ** step);
}

export interface WakeLockSentinelLike {
  release: () => Promise<void>;
}

export interface WakeLockNavigator {
  wakeLock?: {
    request: (type: 'screen') => Promise<WakeLockSentinelLike>;
  };
}

export async function requestScreenWakeLock(
  nav: WakeLockNavigator | null | undefined
): Promise<WakeLockSentinelLike | null> {
  if (!nav?.wakeLock?.request) return null;
  try {
    return await nav.wakeLock.request('screen');
  } catch {
    return null;
  }
}

export async function releaseScreenWakeLock(sentinel: WakeLockSentinelLike | null): Promise<void> {
  if (!sentinel) return;
  try {
    await sentinel.release();
  } catch {
    // A lock already released by the browser needs no further action.
  }
}
