/**
 * Command deck placement, relative to the boat deck frame.
 *
 * The handoff uses Blender stern = -Y, which is glTF +Z.
 * This boat also puts the stern on +Z (the bow cone sits on -Z),
 * so the specified translation keeps its sign.
 *
 * The handoff deck top is -0.16. This boat's deck top is 0.54.
 * The root rises by that difference so the base still meets the deck.
 */
export const HANDOFF_DECK_TOP = -0.16;
export const BOAT_DECK_TOP = 0.54;
export const COMMAND_DECK_Z = 15.55;
export const COMMAND_DECK_ROTATION_Y = Math.PI;

export const STERN_PLATFORM = {
  minX: -8.5,
  maxX: 8.5,
  minZ: 11.2,
  maxZ: 21.2,
  top: BOAT_DECK_TOP,
};

export function commandDeckPosition(): [number, number, number] {
  return [0, BOAT_DECK_TOP - HANDOFF_DECK_TOP, COMMAND_DECK_Z];
}

export function sternPlatformSize(): { width: number; height: number; depth: number; x: number; y: number; z: number } {
  const height = 0.16;
  return {
    width: STERN_PLATFORM.maxX - STERN_PLATFORM.minX,
    height,
    depth: STERN_PLATFORM.maxZ - STERN_PLATFORM.minZ,
    x: (STERN_PLATFORM.minX + STERN_PLATFORM.maxX) / 2,
    y: STERN_PLATFORM.top - height / 2,
    z: (STERN_PLATFORM.minZ + STERN_PLATFORM.maxZ) / 2,
  };
}

/** Aft raft slot that would sit inside the command-deck footprint. */
export function raftOverlapsCommandDeck(x: number, z: number): boolean {
  return Math.abs(x) <= 7.2 && z >= 11.6 && z <= 19.5;
}
