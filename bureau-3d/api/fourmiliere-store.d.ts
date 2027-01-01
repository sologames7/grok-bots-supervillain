export function publicPayload(payload: unknown, hashes?: Iterable<string>): { bots: Array<Record<string, unknown>> } | null;
export function readFourmiliereEtat(): Promise<Record<string, unknown> | null>;
