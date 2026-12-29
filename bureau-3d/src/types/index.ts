export * from './fleet';
export type { SceneNode, StationPosition, CameraPreset } from './scene';
export { CAMERA_PRESETS, FALLBACK_POSITIONS, ZONE_POSITIONS, generateDynamicPosition } from './scene';
export {
  DEFAULT_MII,
  ZONE_COLORS,
  POLE_COLORS,
  normalizeFleet,
  isArchived,
  isPoleColor,
  poleHex,
  bioBaseLines,
  bioExploits,
  teamExploitCount,
  isFreshBot,
} from './fleet';
export type { PoleColor, AgentBio, AgentExploit } from './fleet';
