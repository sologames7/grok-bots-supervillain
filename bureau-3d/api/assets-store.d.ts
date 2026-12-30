export interface AssetItem {
  name: string;
  size: number;
  date: string;
  type: string;
}

export function safeAssetName(rawName: unknown): string | null;
export function listAssets(rawDir?: string): AssetItem[];
export function resolveAssetFile(rawName: unknown, rawDir?: string): string | null;
