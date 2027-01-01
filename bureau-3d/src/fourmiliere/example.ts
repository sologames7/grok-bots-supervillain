import exemple from './exemple.json';
import { parseFourmiliere, type FourmiliereEtat } from './model';

/** Example timestamps are relative to the moment of the fallback, never the fixture date. */
export function freshExample(now = Date.now()): FourmiliereEtat {
  const parsed = parseFourmiliere(exemple, true);
  if (!parsed) throw new Error('EXEMPLE invalide');
  return {
    generated_at: new Date(now).toISOString(),
    exemple: true,
    bots: parsed.bots.map((bot, index) => ({
      ...bot,
      updated_at: new Date(now - (index + 1) * 60_000).toISOString(),
    })),
  };
}
