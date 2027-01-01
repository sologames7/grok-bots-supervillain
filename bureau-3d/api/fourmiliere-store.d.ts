export function normalizeLabel(value: string): string;
export function labelHash(value: string): string;
export function publicPayload(payload: unknown): Record<string, unknown> | null;
export function readFourmiliereEtat(): Promise<Record<string, unknown> | null>;
