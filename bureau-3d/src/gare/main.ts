import './gare.css';
import { applyEvent, type FleetSnapshot, type StreamEvent } from '../../stream/schema';
import { requestScreenWakeLock, releaseScreenWakeLock, type WakeLockSentinelLike } from '../demo/demoMode';
import { boardToneLabel, mapBoardTone, shouldAlertPending, worstTone, type BoardTone } from './status';

interface Consigne {
  text: string;
  bot: string;
  status: string;
}

interface BoardPayload {
  moteur1_eur: number | null;
  usage_cost: number | null;
  consignes: Consigne[];
  pending_decisions: number;
  updated_at: string | null;
}

const root = document.getElementById('gare');
if (!root) throw new Error('Gare root missing');

const demo = new URLSearchParams(window.location.search).get('demo') === '1';

const figures = document.createElement('div');
figures.className = 'gare-top';
const moteur = figure('Moteur 1 (€)');
const usage = figure('Coût d\'usage flotte');
figures.append(moteur.box, usage.box);

const meta = document.createElement('div');
meta.className = 'gare-meta';
const clock = document.createElement('span');
const badge = document.createElement('span');
if (demo) {
  badge.className = 'gare-demo';
  badge.textContent = 'Démo';
}
meta.append(clock, badge);

const rows = document.createElement('div');
rows.className = 'gare-rows';

const ticker = document.createElement('section');
ticker.className = 'gare-ticker';
const tickerTitle = document.createElement('h2');
tickerTitle.textContent = 'Dernières consignes';
const tickerLine = document.createElement('p');
tickerLine.textContent = '—';
ticker.append(tickerTitle, tickerLine);

const flash = document.createElement('div');
flash.className = 'gare-flash';

const unlock = document.createElement('button');
unlock.type = 'button';
unlock.className = 'gare-unlock';
unlock.textContent = 'Toucher pour activer le son';

root.append(figures, meta, rows, ticker, flash, unlock);

let snapshot: FleetSnapshot | null = null;
let board: BoardPayload = emptyBoard();
let previousPending: number | null = null;
let audio: AudioContext | null = null;
let wakeLock: WakeLockSentinelLike | null = null;
let tickerIndex = 0;
let source: EventSource | null = null;

function figure(label: string): { box: HTMLElement; value: HTMLElement } {
  const box = document.createElement('div');
  box.className = 'gare-figure';
  const span = document.createElement('span');
  span.textContent = label;
  const value = document.createElement('strong');
  value.textContent = '—';
  box.append(span, value);
  return { box, value };
}

function emptyBoard(): BoardPayload {
  return {
    moteur1_eur: null,
    usage_cost: null,
    consignes: [],
    pending_decisions: 0,
    updated_at: null,
  };
}

function formatFigure(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—';
  return value.toLocaleString('fr-FR', { maximumFractionDigits: 2 });
}

function demoSnapshot(): FleetSnapshot {
  return {
    version: 1,
    ts: new Date().toISOString(),
    bots: [
      { id: 'Bot_01', label: 'Bot 01', status: 'working', task: 'Lot exemple', thought: null, pole: 'Atelier', color: 'violet' },
      { id: 'Bot_02', label: 'Bot 02', status: 'idle', task: null, thought: null, pole: 'Veille', color: 'blue' },
      { id: 'Bot_03', label: 'Bot 03', status: 'blocked', task: 'Attente exemple', thought: null, pole: 'Relais', color: 'orange' },
      { id: 'Bot_04', label: 'Bot 04', status: 'working', task: 'Contrôle exemple', thought: null, pole: 'Atelier', color: 'violet' },
      { id: 'Bot_07', label: 'Bot 07', status: 'idle', task: null, thought: null, pole: 'Veille', color: 'blue' },
    ],
    dispatches: [],
  };
}

function demoBoard(pending: number): BoardPayload {
  return {
    moteur1_eur: 12.5,
    usage_cost: 3.25,
    pending_decisions: pending,
    updated_at: new Date().toISOString(),
    consignes: [
      { text: 'Exemple : relire le lot 12', bot: 'Bot 02', status: 'idle' },
      { text: 'Exemple : reprendre le contrôle', bot: 'Bot 04', status: 'working' },
      { text: 'Exemple : décision en attente', bot: 'Bot 03', status: 'blocked' },
    ],
  };
}

function renderRows(): void {
  rows.replaceChildren();
  const bots = snapshot?.bots ?? [];
  const poles = new Map<string, typeof bots>();
  for (const bot of bots) {
    const pole = bot.pole?.trim() || 'Sans pôle';
    const list = poles.get(pole) ?? [];
    list.push(bot);
    poles.set(pole, list);
  }
  for (const [pole, members] of poles) {
    const tone = worstTone(members.map((bot) => mapBoardTone(bot.status)));
    rows.append(row(pole, tone, true));
    for (const bot of members) {
      rows.append(row(bot.label || bot.id, mapBoardTone(bot.status), false));
    }
  }
  if (!bots.length) {
    const empty = document.createElement('p');
    empty.textContent = '—';
    rows.append(empty);
  }
}

function row(name: string, tone: BoardTone, pole: boolean): HTMLElement {
  const el = document.createElement('div');
  el.className = `gare-row ${tone}${pole ? ' pole' : ' bot'}`;
  const label = document.createElement('div');
  label.className = 'gare-name';
  label.textContent = name;
  const state = document.createElement('div');
  state.className = 'gare-state';
  state.textContent = boardToneLabel(tone);
  el.append(label, state);
  return el;
}

function renderBoard(next: BoardPayload): void {
  board = next;
  moteur.value.textContent = formatFigure(next.moteur1_eur);
  usage.value.textContent = formatFigure(next.usage_cost);
  if (shouldAlertPending(previousPending, next.pending_decisions)) {
    flash.classList.remove('on');
    void flash.offsetWidth;
    flash.classList.add('on');
    beep();
  }
  previousPending = next.pending_decisions;
  showConsigne();
}

function showConsigne(): void {
  const items = board.consignes;
  if (!items.length) {
    tickerLine.textContent = '—';
    return;
  }
  const item = items[tickerIndex % items.length];
  tickerIndex += 1;
  tickerLine.textContent = `${item.text} · ${item.bot} · ${item.status}`;
}

function beep(): void {
  if (!audio) return;
  const now = audio.currentTime;
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = 'square';
  osc.frequency.setValueAtTime(880, now);
  osc.frequency.setValueAtTime(660, now + 0.12);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.18, now + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
  osc.connect(gain);
  gain.connect(audio.destination);
  osc.start(now);
  osc.stop(now + 0.3);
}

async function unlockAudio(): Promise<void> {
  const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) {
    unlock.remove();
    return;
  }
  audio = new Ctor();
  if (audio.state === 'suspended') await audio.resume();
  unlock.remove();
}

async function holdScreen(): Promise<void> {
  if (document.visibilityState !== 'visible') return;
  wakeLock = await requestScreenWakeLock(navigator);
}

async function loadSnapshot(): Promise<void> {
  if (demo) {
    snapshot = demoSnapshot();
    renderRows();
    return;
  }
  try {
    const response = await fetch('/api/fleet/snapshot', { cache: 'no-store' });
    if (!response.ok) throw new Error('snapshot');
    snapshot = await response.json() as FleetSnapshot;
  } catch {
    try {
      const fallback = await fetch('/data/fleet-stream.example.json', { cache: 'no-store' });
      snapshot = await fallback.json() as FleetSnapshot;
    } catch {
      snapshot = { version: 1, ts: new Date().toISOString(), bots: [], dispatches: [] };
    }
  }
  renderRows();
}

async function loadBoard(): Promise<void> {
  if (demo) return;
  try {
    const response = await fetch('/api/gare/board', { cache: 'no-store' });
    if (!response.ok) throw new Error('board');
    renderBoard(await response.json() as BoardPayload);
  } catch {
    renderBoard(emptyBoard());
  }
}

function connectStream(): void {
  if (demo) return;
  source?.close();
  source = new EventSource('/api/fleet/stream?mode=delta');
  source.addEventListener('snapshot', (event) => {
    try {
      snapshot = JSON.parse((event as MessageEvent).data) as FleetSnapshot;
      renderRows();
    } catch {
      // Keep the last readable snapshot.
    }
  });
  source.addEventListener('delta', (event) => {
    if (!snapshot) return;
    try {
      snapshot = applyEvent(snapshot, JSON.parse((event as MessageEvent).data) as StreamEvent);
      renderRows();
    } catch {
      // Ignore a malformed delta.
    }
  });
  source.onerror = () => {
    source?.close();
    window.setTimeout(connectStream, 2000);
  };
}

unlock.addEventListener('click', () => {
  void unlockAudio();
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') void holdScreen();
});

function tickClock(): void {
  clock.textContent = new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

tickClock();
window.setInterval(tickClock, 1000);
window.setInterval(showConsigne, 4000);
window.setInterval(() => {
  void loadBoard();
}, 4000);

void holdScreen();
void loadSnapshot().then(() => {
  connectStream();
  if (demo) {
    renderBoard(demoBoard(0));
    window.setTimeout(() => renderBoard(demoBoard(1)), 2800);
    return;
  }
  void loadBoard();
});

window.addEventListener('pagehide', () => {
  source?.close();
  void releaseScreenWakeLock(wakeLock);
});
