export function publicPayload(payload: unknown): { bots: Array<Record<string, unknown>> } | null;
export function readFourmiliereEtat(): Promise<Record<string, unknown> | null>;
