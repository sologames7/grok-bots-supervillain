export const GAMEPAD_DEADZONE = 0.15;

export interface GamepadSnapshot {
  connected: boolean;
  id: string;
  moveX: number;
  moveY: number;
  lookX: number;
  lookY: number;
  lift: number;
  selectPressed: boolean;
  backPressed: boolean;
  cycle: number;
  toggleModePressed: boolean;
  deckPressed: boolean;
  lbPressed: boolean;
  rbPressed: boolean;
}

const EMPTY: GamepadSnapshot = {
  connected: false,
  id: '',
  moveX: 0,
  moveY: 0,
  lookX: 0,
  lookY: 0,
  lift: 0,
  selectPressed: false,
  backPressed: false,
  cycle: 0,
  toggleModePressed: false,
  deckPressed: false,
  lbPressed: false,
  rbPressed: false,
};

export function applyDeadzone(value: number, deadzone = GAMEPAD_DEADZONE): number {
  if (!Number.isFinite(value)) return 0;
  const magnitude = Math.abs(value);
  if (magnitude < deadzone) return 0;
  const scaled = (magnitude - deadzone) / (1 - deadzone);
  return Math.sign(value) * Math.min(1, scaled);
}

function buttonValue(pad: Gamepad, index: number): number {
  const button = pad.buttons[index];
  if (!button) return 0;
  if (typeof button === 'number') return button;
  return button.pressed ? Math.max(button.value, 1) : button.value;
}

function buttonDown(pad: Gamepad, index: number): boolean {
  return buttonValue(pad, index) > 0.5;
}

export function readStandardGamepad(pad: Gamepad | null | undefined): GamepadSnapshot {
  if (!pad) return { ...EMPTY };

  const leftX = applyDeadzone(pad.axes[0] ?? 0);
  const leftY = applyDeadzone(pad.axes[1] ?? 0);
  const rightX = applyDeadzone(pad.axes[2] ?? 0);
  const rightY = applyDeadzone(pad.axes[3] ?? 0);

  const up = Math.max(buttonValue(pad, 7), buttonDown(pad, 5) ? 1 : 0);
  const down = Math.max(buttonValue(pad, 6), buttonDown(pad, 4) ? 1 : 0);

  let cycle = 0;
  if (buttonDown(pad, 15) || buttonDown(pad, 13)) cycle = 1;
  else if (buttonDown(pad, 14) || buttonDown(pad, 12)) cycle = -1;

  return {
    connected: true,
    id: pad.id || 'manette',
    moveX: leftX,
    moveY: leftY,
    lookX: rightX,
    lookY: rightY,
    lift: up - down,
    selectPressed: buttonDown(pad, 0),
    backPressed: buttonDown(pad, 1),
    cycle,
    toggleModePressed: buttonDown(pad, 9),
    deckPressed: buttonDown(pad, 3),
    lbPressed: buttonDown(pad, 4),
    rbPressed: buttonDown(pad, 5),
  };
}

export function pickGamepad(pads: ArrayLike<Gamepad | null> | null | undefined): Gamepad | null {
  if (!pads) return null;
  const list = Array.from(pads as ArrayLike<Gamepad | null>);
  return list.find((pad) => pad && pad.connected && pad.mapping === 'standard')
    ?? list.find((pad) => pad && pad.connected)
    ?? null;
}

export class GamepadInput {
  private previous = { select: false, back: false, toggle: false, deck: false, cycle: 0, lb: false, rb: false };
  private cycleCooldown = 0;
  private connected = false;
  private onConnection: ((connected: boolean, id: string) => void) | null = null;

  constructor() {
    window.addEventListener('gamepadconnected', this.handleConnection);
    window.addEventListener('gamepaddisconnected', this.handleConnection);
  }

  setConnectionHandler(handler: (connected: boolean, id: string) => void): void {
    this.onConnection = handler;
  }

  poll(dt: number): GamepadSnapshot & { selectEdge: boolean; backEdge: boolean; toggleEdge: boolean; deckEdge: boolean; cycleEdge: number; lbEdge: boolean; rbEdge: boolean } {
    const pad = pickGamepad(navigator.getGamepads?.() ?? []);
    const snapshot = readStandardGamepad(pad);
    if (snapshot.connected !== this.connected) {
      this.connected = snapshot.connected;
      this.onConnection?.(snapshot.connected, snapshot.id);
    }

    this.cycleCooldown = Math.max(0, this.cycleCooldown - dt);
    const selectEdge = snapshot.selectPressed && !this.previous.select;
    const backEdge = snapshot.backPressed && !this.previous.back;
    const toggleEdge = snapshot.toggleModePressed && !this.previous.toggle;
    const deckEdge = snapshot.deckPressed && !this.previous.deck;
    const lbEdge = snapshot.lbPressed && !this.previous.lb;
    const rbEdge = snapshot.rbPressed && !this.previous.rb;
    let cycleEdge = 0;
    if (snapshot.cycle !== 0 && (snapshot.cycle !== this.previous.cycle || this.cycleCooldown === 0)) {
      cycleEdge = snapshot.cycle;
      this.cycleCooldown = snapshot.cycle !== this.previous.cycle ? 0.35 : 0.18;
    }

    this.previous = {
      select: snapshot.selectPressed,
      back: snapshot.backPressed,
      toggle: snapshot.toggleModePressed,
      deck: snapshot.deckPressed,
      cycle: snapshot.cycle,
      lb: snapshot.lbPressed,
      rb: snapshot.rbPressed,
    };

    return { ...snapshot, selectEdge, backEdge, toggleEdge, deckEdge, cycleEdge, lbEdge, rbEdge };
  }

  dispose(): void {
    window.removeEventListener('gamepadconnected', this.handleConnection);
    window.removeEventListener('gamepaddisconnected', this.handleConnection);
  }

  private handleConnection = (): void => {
    const pad = pickGamepad(navigator.getGamepads?.() ?? []);
    const connected = Boolean(pad);
    if (connected !== this.connected) {
      this.connected = connected;
      this.onConnection?.(connected, pad?.id ?? '');
    }
  };
}
