export const PROTECTED_HASHES: string[];
export function normalizeLabel(value: string): string;
export function labelHash(value: string): string;
export function isProtectedName(value: string, hashes?: Iterable<string>): boolean;
