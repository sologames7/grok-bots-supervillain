export function normalizeAnswer(value: string): string;
export function hashAnswer(value: string): string;
export function hashesEqual(left: string, right: string): boolean;
export function allowAttempt(userId: string, now?: number): boolean;
export function resetAttempts(): void;
export function setCatalogForTests(catalog: unknown): void;
export function readCatalog(): Promise<{
  exemple: boolean;
  final: { titre: string; enigme?: string; reponse_hash?: string };
  merchants: Array<{
    id: string;
    nom: string;
    enigme: string;
    reponse_hash: string;
    lieu: { x: number; y: number };
    poste?: { x: number; y: number };
  }>;
}>;
export function publicCatalog(userId: string): Promise<{
  exemple: boolean;
  merchants: Array<{
    id: string;
    nom: string;
    enigme: string;
    lieu: { x: number; y: number };
    resolu: boolean;
  }>;
  final: { titre: string; final_disponible: boolean; enigme?: string; resolu: boolean };
}>;
export function readProgress(userId: string): Promise<string[]>;
export function verifyAnswer(userId: string, merchantId: string, answer: string): Promise<{ ok: boolean }>;
export function solveMerchant(userId: string, merchantId: string, answer: string): Promise<{ ok: boolean }>;
export function upsertEnigmes(catalog: unknown): Promise<number>;
