export const PUBLIC_BOT_FIELDS: ['nom', 'pole', 'etat', 'depuis'];
export function publicFourmiliereEnabled(env?: Record<string, string | undefined>): boolean;
export function timeBucket(value: unknown, now?: number): '<10 min' | '<1 h' | 'plus';
export function sanitizePublicFourmiliere(
  payload: unknown,
  now?: number,
  hashes?: Iterable<string>
): {
  exemple: boolean;
  bots: Array<{ nom: string; pole: string; etat: 'actif' | 'au repos'; depuis: '<10 min' | '<1 h' | 'plus' }>;
};
