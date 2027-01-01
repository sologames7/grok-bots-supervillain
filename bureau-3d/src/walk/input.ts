export interface MoveAxes {
  forward: number;
  strafe: number;
}

/** AZERTY ZQSD and QWERTY WASD, using KeyboardEvent.code. */
export function moveFromKeys(codes: Iterable<string>): MoveAxes {
  const keys = codes instanceof Set ? codes : new Set(codes);
  let forward = 0;
  let strafe = 0;
  if (keys.has('KeyW') || keys.has('KeyZ')) forward += 1;
  if (keys.has('KeyS')) forward -= 1;
  if (keys.has('KeyD')) strafe += 1;
  if (keys.has('KeyA') || keys.has('KeyQ')) strafe -= 1;
  return { forward, strafe };
}

export interface WalkButtons {
  interact: boolean;
  back: boolean;
  deck: boolean;
  menu: boolean;
  roomCycle: number;
}

/** Standard mapping: A interact, B back, Y deck, LB/RB rooms, Start menu. */
export function walkButtonsFromPad(buttons: { select: boolean; back: boolean; deck: boolean; start: boolean; lb: boolean; rb: boolean }): WalkButtons {
  let roomCycle = 0;
  if (buttons.rb) roomCycle = 1;
  else if (buttons.lb) roomCycle = -1;
  return {
    interact: buttons.select,
    back: buttons.back,
    deck: buttons.deck,
    menu: buttons.start,
    roomCycle,
  };
}
