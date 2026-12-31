export interface GareConsigne {
  text: string;
  bot: string;
  status: string;
}

export interface GareBoard {
  moteur1_eur: number | null;
  usage_cost: number | null;
  consignes: GareConsigne[];
  pending_decisions: number;
  updated_at: string | null;
}

export function emptyBoard(): GareBoard;
export function normalizeBoard(input: unknown): GareBoard | null;
export function ensureGareTable(client: { query: (sql: string, params?: unknown[]) => Promise<unknown> }): Promise<void>;
export function setGarePool(pool: unknown): void;
export function readGareBoard(): Promise<GareBoard>;
export function writeGareBoard(input: unknown): Promise<GareBoard | null>;
export function resetGareMemory(): void;
export function handleGareBoardRequest(input: {
  method: string;
  tokenOk?: boolean;
  body?: unknown;
}): Promise<{ status: number; body: GareBoard | { error: string } }>;
