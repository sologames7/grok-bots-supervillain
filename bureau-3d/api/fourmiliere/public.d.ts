export function publicFourmilierePayload(
  now?: number,
  env?: Record<string, string | undefined>,
  readRow?: () => Promise<Record<string, unknown> | null>,
  hashes?: Iterable<string>
): Promise<{
  exemple: boolean;
  date_instantane: string;
  bots: Array<{ nom: string; pole: string; actif_aujourdhui: boolean }>;
}>;
