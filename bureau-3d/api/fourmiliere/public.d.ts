export function publicFourmilierePayload(now?: number): Promise<{
  exemple: boolean;
  bots: Array<{ nom: string; pole: string; etat: 'actif' | 'au repos'; depuis: '<10 min' | '<1 h' | 'plus' }>;
}>;
