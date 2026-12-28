type StateListener<T> = (value: T) => void;

export function useState<T>(initial: T): [() => T, (value: T | ((prev: T) => T)) => void] {
  let state = initial;
  const listeners = new Set<StateListener<T>>();

  const getState = () => state;
  const setState = (value: T | ((prev: T) => T)) => {
    state = typeof value === 'function' ? (value as (prev: T) => T)(state) : value;
    listeners.forEach((fn) => fn(state));
  };

  return [getState, setState];
}

export function useEffect(effect: () => void | (() => void), _deps?: unknown[]): void {
  effect();
}

export function useCallback<T extends (...args: unknown[]) => unknown>(fn: T, _deps?: unknown[]): T {
  return fn;
}

export function useRef<T>(initial: T): { current: T } {
  return { current: initial };
}
