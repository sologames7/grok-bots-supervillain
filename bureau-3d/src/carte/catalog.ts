import exemple from './exemple.json';

export interface CarteLieu {
  x: number;
  y: number;
}

export interface CarteMerchant {
  id: string;
  nom: string;
  enigme: string;
  reponse_hash?: string;
  lieu: CarteLieu;
  poste?: CarteLieu;
  resolu?: boolean;
}

export interface CarteCatalog {
  merchants: CarteMerchant[];
  final: { titre: string; enigme?: string; resolu?: boolean; final_disponible?: boolean };
  exemple: boolean;
}

const HASH = /^[a-f0-9]{64}$/;

function lieu(value: unknown): CarteLieu | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as { x?: unknown; y?: unknown };
  const x = typeof raw.x === 'number' ? raw.x : Number(raw.x);
  const y = typeof raw.y === 'number' ? raw.y : Number(raw.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { x, y };
}

export function parseCatalog(payload: unknown, exempleMode: boolean): CarteCatalog | null {
  if (!payload || typeof payload !== 'object') return null;
  const raw = payload as { merchants?: unknown; final?: { titre?: unknown; enigme?: unknown; resolu?: unknown; final_disponible?: unknown }; exemple?: unknown };
  if (!Array.isArray(raw.merchants) || raw.merchants.length === 0) return null;
  const merchants: CarteMerchant[] = [];
  for (const entry of raw.merchants) {
    if (!entry || typeof entry !== 'object') return null;
    const row = entry as Record<string, unknown>;
    const id = typeof row.id === 'string' ? row.id.trim() : '';
    const nom = typeof row.nom === 'string' ? row.nom.trim() : '';
    const enigme = typeof row.enigme === 'string' ? row.enigme.trim() : '';
    const hash = typeof row.reponse_hash === 'string' ? row.reponse_hash.trim().toLowerCase() : '';
    const point = lieu(row.lieu);
    if (!id || !nom || !enigme || !point) return null;
    if (exempleMode && !HASH.test(hash)) return null;
    const poste = lieu(row.poste) ?? undefined;
    merchants.push({
      id,
      nom,
      enigme,
      lieu: point,
      poste,
      resolu: row.resolu === true,
      ...(exempleMode ? { reponse_hash: hash } : {}),
    });
  }
  const titre = typeof raw.final?.titre === 'string' && raw.final.titre.trim() ? raw.final.titre.trim() : 'Quête finale';
  const finalEnigme = typeof raw.final?.enigme === 'string' ? raw.final.enigme.trim() : '';
  return {
    merchants,
    final: {
      titre,
      final_disponible: raw.final?.final_disponible === true,
      ...(finalEnigme ? { enigme: finalEnigme } : {}),
      resolu: raw.final?.resolu === true,
    },
    exemple: exempleMode || raw.exemple === true,
  };
}

export function exampleCatalog(): CarteCatalog {
  const parsed = parseCatalog(exemple, true);
  if (!parsed) throw new Error('Catalogue EXEMPLE invalide');
  return parsed;
}

/** The counter follows merchants only. The final riddle has its own state. */
export function merchantProgress(solved: Iterable<string>, merchants: Array<{ id: string }>): { done: number; total: number } {
  const ids = new Set(merchants.map((merchant) => merchant.id));
  let done = 0;
  for (const id of solved) {
    if (ids.has(id)) done += 1;
  }
  return { done, total: merchants.length };
}

/** Open the final question only when the server says a final hash exists. */
export function shouldOpenFinal(final: { final_disponible?: boolean; enigme?: string; resolu?: boolean }): boolean {
  return final.final_disponible === true && Boolean(final.enigme) && final.resolu !== true;
}

/** Empty or unreachable private rows fall back to the labelled example catalog. */
export function catalogOrExample(rows: unknown): CarteCatalog {
  const parsed = parseCatalog(rows, false);
  return parsed ?? exampleCatalog();
}
