import { describe, expect, it } from 'vitest';
import { mapFlotteStatus, normalizeFlotteEtat, pollDelay } from '../src/flotte/etat';
import { moveFromKeys, walkButtonsFromPad } from '../src/walk/input';
import { ROOMS, nextRoomId, officeColliders, orderBotsForDesks, roomForPole, spawnFacesDesks, walkableFloors, insideAny } from '../src/walk/rooms';
import { readStandardGamepad } from '../src/components/GamepadInput';

describe('flotte status mapping', () => {
  it('maps working, idle, blocked, and waiting on the owner', () => {
    expect(mapFlotteStatus('working')).toBe('working');
    expect(mapFlotteStatus('active')).toBe('working');
    expect(mapFlotteStatus('idle')).toBe('idle');
    expect(mapFlotteStatus('blocked')).toBe('blocked');
    expect(mapFlotteStatus('waiting_owner')).toBe('waiting_owner');
    expect(mapFlotteStatus('awaiting_owner')).toBe('waiting_owner');
  });

  it('normalizes a QG payload and a fleet snapshot', () => {
    const qg = normalizeFlotteEtat({
      bots: [{ id: 'Bot_01', name: 'Bot 01', pole: 'Création', status: 'working', task: 'Lot', updated_at: 't' }],
    }, 'qg');
    expect(qg?.bots[0]).toMatchObject({ id: 'Bot_01', name: 'Bot 01', status: 'working', task: 'Lot' });

    const snap = normalizeFlotteEtat({
      bots: [{ id: 'Bot_02', label: 'Bot 02', pole: 'Veille', status: 'idle', task: null }],
    }, 'snapshot');
    expect(snap?.bots[0].name).toBe('Bot 02');
    expect(snap?.source).toBe('snapshot');
  });

  it('backs off the poll after failures', () => {
    expect(pollDelay(0)).toBe(12000);
    expect(pollDelay(1)).toBe(24000);
    expect(pollDelay(4)).toBe(45000);
  });
});

describe('walk input mapping', () => {
  it('maps ZQSD and WASD onto the same axes', () => {
    expect(moveFromKeys(['KeyZ'])).toEqual({ forward: 1, strafe: 0 });
    expect(moveFromKeys(['KeyW'])).toEqual({ forward: 1, strafe: 0 });
    expect(moveFromKeys(['KeyQ'])).toEqual({ forward: 0, strafe: -1 });
    expect(moveFromKeys(['KeyA'])).toEqual({ forward: 0, strafe: -1 });
    expect(moveFromKeys(['KeyS', 'KeyD'])).toEqual({ forward: -1, strafe: 1 });
  });

  it('maps the standard pad: A, B, Y, LB, RB, Start', () => {
    expect(walkButtonsFromPad({ select: true, back: false, deck: false, start: false, lb: false, rb: false }).interact).toBe(true);
    expect(walkButtonsFromPad({ select: false, back: true, deck: false, start: false, lb: false, rb: false }).back).toBe(true);
    expect(walkButtonsFromPad({ select: false, back: false, deck: true, start: false, lb: false, rb: false }).deck).toBe(true);
    expect(walkButtonsFromPad({ select: false, back: false, deck: false, start: true, lb: false, rb: false }).menu).toBe(true);
    expect(walkButtonsFromPad({ select: false, back: false, deck: false, start: false, lb: true, rb: false }).roomCycle).toBe(-1);
    expect(walkButtonsFromPad({ select: false, back: false, deck: false, start: false, lb: false, rb: true }).roomCycle).toBe(1);
  });

  it('reads LB and RB from a standard pad without dropping A and Start', () => {
    const buttons = Array.from({ length: 16 }, () => ({ pressed: false, value: 0, touched: false }));
    buttons[0] = { pressed: true, value: 1, touched: true };
    buttons[4] = { pressed: true, value: 1, touched: true };
    buttons[9] = { pressed: true, value: 1, touched: true };
    const pad = {
      id: 'test',
      index: 0,
      connected: true,
      mapping: 'standard',
      axes: [0, 0, 0, 0],
      buttons,
      timestamp: 0,
    } as unknown as Gamepad;
    const snapshot = readStandardGamepad(pad);
    expect(snapshot.selectPressed).toBe(true);
    expect(snapshot.lbPressed).toBe(true);
    expect(snapshot.toggleModePressed).toBe(true);
  });
});

describe('room config', () => {
  it('lists the walk route and keeps a GLB slot on every room', () => {
    expect(ROOMS.map((room) => room.id)).toEqual([
      'command',
      'main',
      'hold',
      'machines',
      'creation',
      'admin',
      'vision',
      'sante',
      'generic',
    ]);
    for (const room of ROOMS) {
      expect(room.glb).toBeNull();
      expect(room.transform).toHaveProperty('rotationY');
    }
    expect(nextRoomId('command', 1)).toBe('main');
    expect(nextRoomId('command', -1)).toBe('generic');
  });

  it('spawns pole rooms on the visitor side, facing the desks', () => {
    for (const room of ROOMS) {
      if (room.desks.length === 0) continue;
      expect(spawnFacesDesks(room)).toBe(true);
    }
  });

  it('places known poles and leaves the command spawn on a walkable floor', () => {
    expect(orderBotsForDesks([
      { id: 'a', pole: 'Veille', status: 'idle' },
      { id: 'b', pole: 'Veille', status: 'working' },
    ]).map((bot) => bot.id)).toEqual(['b', 'a']);
    expect(roomForPole('Atelier')).toBe('creation');
    expect(roomForPole('Santé')).toBe('sante');
    expect(roomForPole('Autre')).toBe('generic');
    const command = ROOMS.find((room) => room.id === 'command');
    expect(command).toBeTruthy();
    expect(insideAny(command!.spawn.x, command!.spawn.z, walkableFloors())).toBe(true);
    for (const room of ROOMS) {
      expect(insideAny(room.spawn.x, room.spawn.z, walkableFloors())).toBe(true);
    }
    const route = [
      [3.15, 13.4],
      [3.2, 11.6],
      [3.1, 10.2],
      [1.8, 8.2],
      [1.8, 5.2],
      [1.8, -2.2],
      [0, -6.4],
      [0, -9.6],
      [0, -12.2],
      [0, -16.0],
      [5.2, -18.4],
      [7.1, -18.4],
      [9.4, -18.4],
    ] as const;
    const walls = officeColliders();
    for (const [x, z] of route) {
      expect(insideAny(x, z, walkableFloors())).toBe(true);
      expect(walls.some((wall) => x > wall.minX && x < wall.maxX && z > wall.minZ && z < wall.maxZ)).toBe(false);
    }
  });
});
