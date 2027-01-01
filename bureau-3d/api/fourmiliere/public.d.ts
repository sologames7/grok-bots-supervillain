export function resetPublicFourmiliereSnapshot(): void;
export function publicFourmilierePayload(now?: number): Promise<{
  exemple: boolean;
  date_instantane: string;
  bots: Array<{ nom: string; pole: string; actif_aujourdhui: boolean }>;
}>;
