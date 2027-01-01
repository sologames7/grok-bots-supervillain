export const publicSourceHtml: string;
export const publicBuiltDir: string;
export const publicBuiltHtml: string;
export function publicBuiltAsset(filename: string): string | null;
export function readPublicBuiltHtml(): Buffer | null;
