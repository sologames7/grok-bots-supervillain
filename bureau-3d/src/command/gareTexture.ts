import type { FleetSnapshot } from '../../stream/schema';
import { boardToneLabel, mapBoardTone, worstTone } from '../gare/status';

export interface GareTextureBoard {
  moteur1_eur: number | null;
  usage_cost: number | null;
  consignes: Array<{ text: string; bot: string; status: string }>;
  pending_decisions: number;
}

export function demoGareSnapshot(): FleetSnapshot {
  return {
    version: 1,
    ts: new Date().toISOString(),
    bots: [
      { id: 'Bot_01', label: 'Bot 01', status: 'working', task: 'Lot exemple', thought: null, pole: 'Atelier', color: 'violet' },
      { id: 'Bot_02', label: 'Bot 02', status: 'idle', task: null, thought: null, pole: 'Veille', color: 'blue' },
      { id: 'Bot_03', label: 'Bot 03', status: 'blocked', task: 'Attente exemple', thought: null, pole: 'Relais', color: 'orange' },
      { id: 'Bot_04', label: 'Bot 04', status: 'working', task: 'Contrôle exemple', thought: null, pole: 'Atelier', color: 'violet' },
    ],
    dispatches: [],
  };
}

export function demoGareBoard(): GareTextureBoard {
  return {
    moteur1_eur: 12.5,
    usage_cost: 3.25,
    pending_decisions: 1,
    consignes: [
      { text: 'Exemple : relire le lot 12', bot: 'Bot 02', status: 'idle' },
      { text: 'Exemple : reprendre le contrôle', bot: 'Bot 04', status: 'working' },
    ],
  };
}

function figure(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—';
  return value.toLocaleString('fr-FR', { maximumFractionDigits: 2 });
}

export function paintGareBoard(
  canvas: HTMLCanvasElement,
  snapshot: FleetSnapshot,
  board: GareTextureBoard,
  demo: boolean
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const width = canvas.width;
  const height = canvas.height;
  ctx.fillStyle = '#05070c';
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = '#f5d76e';
  ctx.font = '700 28px sans-serif';
  ctx.fillText('MOTEUR 1 (€)', 28, 42);
  ctx.fillText("COÛT D'USAGE FLOTTE", width / 2 + 12, 42);
  ctx.fillStyle = '#fff8dc';
  ctx.font = '700 54px sans-serif';
  ctx.fillText(figure(board.moteur1_eur), 28, 98);
  ctx.fillText(figure(board.usage_cost), width / 2 + 12, 98);
  if (demo) {
    ctx.fillStyle = '#f5d76e';
    ctx.fillRect(width - 118, 18, 90, 32);
    ctx.fillStyle = '#05070c';
    ctx.font = '700 20px sans-serif';
    ctx.fillText('Démo', width - 100, 41);
  }

  const poles = new Map<string, FleetSnapshot['bots']>();
  for (const bot of snapshot.bots) {
    const pole = bot.pole?.trim() || 'Sans pôle';
    const list = poles.get(pole) ?? [];
    list.push(bot);
    poles.set(pole, list);
  }

  let y = 128;
  for (const [pole, members] of poles) {
    if (y > height - 70) break;
    const tone = worstTone(members.map((bot) => mapBoardTone(bot.status)));
    paintRow(ctx, 24, y, width - 48, pole.toUpperCase(), boardToneLabel(tone), tone, true);
    y += 36;
    for (const bot of members) {
      if (y > height - 70) break;
      paintRow(ctx, 40, y, width - 64, bot.label || bot.id, boardToneLabel(mapBoardTone(bot.status)), mapBoardTone(bot.status), false);
      y += 30;
    }
  }

  ctx.fillStyle = '#10141c';
  ctx.fillRect(0, height - 52, width, 52);
  ctx.fillStyle = '#f5d76e';
  ctx.font = '700 18px sans-serif';
  ctx.fillText('DERNIÈRES CONSIGNES', 24, height - 28);
  const consigne = board.consignes[0];
  ctx.fillStyle = '#f4f1e6';
  ctx.font = '20px sans-serif';
  ctx.fillText(consigne ? `${consigne.text} · ${consigne.bot}` : '—', 250, height - 27);
}

function paintRow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  name: string,
  state: string,
  tone: 'moving' | 'waiting' | 'blocked',
  pole: boolean
): void {
  const color = tone === 'moving' ? '#22c55e' : tone === 'blocked' ? '#ef4444' : '#f59e0b';
  ctx.fillStyle = pole ? '#151b27' : '#0c1018';
  ctx.fillRect(x, y, width, pole ? 32 : 26);
  ctx.fillStyle = color;
  ctx.fillRect(x, y, 8, pole ? 32 : 26);
  ctx.fillStyle = '#f4f1e6';
  ctx.font = pole ? '700 22px sans-serif' : '20px sans-serif';
  ctx.fillText(name, x + 18, y + (pole ? 23 : 19));
  ctx.fillStyle = color;
  ctx.font = '700 16px sans-serif';
  ctx.fillText(state.toUpperCase(), x + width - 130, y + (pole ? 22 : 18));
}
