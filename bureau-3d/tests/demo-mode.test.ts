import { describe, expect, it } from 'vitest';
import {
  DEMO_STORAGE_KEY,
  readDemoWanted,
  reconnectDelay,
  releaseScreenWakeLock,
  requestScreenWakeLock,
  writeDemoWanted,
} from '../src/demo/demoMode';

function memoryStorage(initial: Record<string, string> = {}) {
  const data = { ...initial };
  return {
    getItem(key: string) {
      return data[key] ?? null;
    },
    setItem(key: string, value: string) {
      data[key] = value;
    },
    data,
  };
}

describe('demo mode', () => {
  it('remembers the demo flag and lets ?demo=1 open it', () => {
    const storage = memoryStorage();
    expect(readDemoWanted('', storage)).toBe(false);
    writeDemoWanted(storage, true);
    expect(storage.data[DEMO_STORAGE_KEY]).toBe('1');
    expect(readDemoWanted('', storage)).toBe(true);
    writeDemoWanted(storage, false);
    expect(readDemoWanted('', storage)).toBe(false);
    expect(readDemoWanted('?demo=1', storage)).toBe(true);
  });

  it('backs off stream reconnects and caps the delay', () => {
    expect(reconnectDelay(0)).toBe(1000);
    expect(reconnectDelay(1)).toBe(2000);
    expect(reconnectDelay(2)).toBe(4000);
    expect(reconnectDelay(8)).toBe(15000);
  });

  it('falls back silently when the wake lock API is missing or refused', async () => {
    expect(await requestScreenWakeLock({})).toBeNull();
    expect(await requestScreenWakeLock({
      wakeLock: {
        request: async () => {
          throw new Error('denied');
        },
      },
    })).toBeNull();

    let released = false;
    const sentinel = await requestScreenWakeLock({
      wakeLock: {
        request: async (type) => {
          expect(type).toBe('screen');
          return {
            release: async () => {
              released = true;
            },
          };
        },
      },
    });
    expect(sentinel).not.toBeNull();
    await releaseScreenWakeLock(sentinel);
    expect(released).toBe(true);
  });
});
