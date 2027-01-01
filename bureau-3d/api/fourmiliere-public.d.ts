export const PUBLIC_BOT_FIELDS: ['nom', 'pole', 'actif_aujourdhui'];
export function publicFourmiliereEnabled(env?: Record<string, string | undefined>): boolean;
export function isPublicFourmiliereDirectPath(pathname: string): boolean;
export function isPublicFourmiliereAssetPath(pathname: string): boolean;
export function publicFourmiliereIds(env?: Record<string, string | undefined>): string[];
export function parisCalendarDate(now?: number): string;
export function publicSnapshotDate(now?: number): string;
export function parisDateMinus(now?: number, days?: number): string;
export function publicSnapshotDateAllowed(date: string, now?: number): boolean;
export function isPublicGroupEntry(item: unknown): boolean;
export function publicEntryAllowed(item: unknown, hashes?: Iterable<string>): boolean;
export function publishStoredPublicSnapshot(
  row: unknown,
  now?: number,
  ids?: string[],
  hashes?: Iterable<string>
): {
  exemple: boolean;
  date_instantane: string;
  bots: Array<{ nom: string; pole: string; actif_aujourdhui: boolean }>;
} | null;
export function sanitizePublicFourmiliere(
  payload: unknown,
  now?: number
): {
  exemple: boolean;
  date_instantane: string;
  bots: Array<{ nom: string; pole: string; actif_aujourdhui: boolean }>;
};
export function readPublicFourmiliere(
  payload: unknown,
  now?: number
): {
  exemple: boolean;
  date_instantane: string;
  bots: Array<{ nom: string; pole: string; actif_aujourdhui: boolean }>;
};
