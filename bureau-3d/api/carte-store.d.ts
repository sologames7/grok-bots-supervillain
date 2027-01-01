export function normalizeAnswer(value: string): string;
export function hashAnswer(value: string): string;
export function readCatalog(): Promise<{
  exemple: boolean;
  final: { titre: string };
  merchants: Array<{
    id: string;
    nom: string;
    enigme: string;
    reponse_hash: string;
    lieu: { x: number; y: number };
    poste?: { x: number; y: number };
  }>;
}>;
export function readProgress(userId: string): Promise<string[]>;
export function solveMerchant(userId: string, merchantId: string, answer: string): Promise<{ ok: boolean; reason?: string; solved?: string[]; exemple?: boolean }>;
export function upsertEnigmes(catalog: unknown): Promise<number>;
