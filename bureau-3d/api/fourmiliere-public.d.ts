export const PUBLIC_BOT_FIELDS: ['nom', 'pole', 'actif_aujourdhui'];
export function publicFourmiliereEnabled(env?: Record<string, string | undefined>): boolean;
export function isPublicFourmiliereDirectPath(pathname: string): boolean;
export function isPublicFourmiliereAssetPath(pathname: string): boolean;
export function publicFourmiliereIds(env?: Record<string, string | undefined>): string[];
export function parisCalendarDate(now?: number): string;
export function publicSnapshotDate(now?: number): string;
export function activeOnSnapshot(
  bot: { updated_at?: string; status?: string; etat?: string; actif_aujourdhui?: boolean },
  snapshotDate: string,
  now?: number
): boolean;
export function sanitizePublicFourmiliere(
  payload: unknown,
  now?: number,
  ids?: string[]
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
