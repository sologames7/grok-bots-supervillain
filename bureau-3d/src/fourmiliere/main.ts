import { freshExample } from './example';
import {
  activeCount,
  ageLabel,
  antView,
  diffFil,
  parseFourmiliere,
  syncPaused,
  visibleBots,
  type FilLigne,
  type FourmiliereEtat,
} from './model';
import './fourmiliere.css';

const root = document.getElementById('fourmiliere');
if (!root) throw new Error('Fourmilière root missing');
const host = root;
const demo = new URLSearchParams(window.location.search).get('demo') === '1';

const ANT = '<svg class="ant" viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="8" r="4" fill="currentColor"/><ellipse cx="16" cy="16" rx="5" ry="4" fill="currentColor"/><ellipse cx="16" cy="24" rx="6" ry="5" fill="currentColor"/><path d="M10 14 L4 10 M22 14 L28 10 M9 18 L3 20 M23 18 L29 20 M11 24 L6 28 M21 24 L26 28" stroke="currentColor" stroke-width="1.6" fill="none"/></svg>';

let previous: FourmiliereEtat | null = null;
let fil: FilLigne[] = [];
let demoTick = 0;

function exampleEtat(now: number): FourmiliereEtat {
  const fresh = freshExample(now);
  if (demoTick > 0) {
    const target = fresh.bots.find((bot) => bot.id === 'bot-04');
    if (target) {
      target.status = 'idle';
      target.verbe = undefined;
      target.updated_at = fresh.generated_at;
    }
  }
  return fresh;
}

async function loadEtat(): Promise<FourmiliereEtat> {
  if (demo) return exampleEtat(Date.now());
  try {
    const response = await fetch('/api/flotte/etat', { cache: 'no-store' });
    if (response.ok) {
      const parsed = parseFourmiliere(await response.json(), false);
      if (parsed && parsed.bots.length > 0) return parsed;
    }
  } catch {
    // Example data stays visible when the live row is missing.
  }
  return exampleEtat(Date.now());
}

function render(etat: FourmiliereEtat): void {
  const now = Date.now();
  const rows = visibleBots(etat.bots, false).map((bot) => {
    const view = antView(bot);
    const bits = bot.nomSeul
      ? [ageLabel(bot.updated_at, now)]
      : [bot.pole, bot.status === 'idle' ? 'en pause' : bot.verbe, ageLabel(bot.updated_at, now)].filter(Boolean);
    return `<li class="row"><span style="color:${view.color}">${ANT.replace('class="ant"', `class="${view.className}"`)}</span><div><div class="name">${escapeHtml(bot.name)}</div><div class="detail">${escapeHtml(bits.join(' · '))}</div></div></li>`;
  }).join('');
  const warn = syncPaused(etat.generated_at, now, etat.exemple) ? '<p class="warn">synchro en pause</p>' : '';
  const badge = etat.exemple ? '<span class="badge">EXEMPLE</span>' : '';
  const lines = fil.length ? fil.slice(-8).map((line) => `<p>${escapeHtml(line.text)}</p>`).join('') : '<p>fil en attente</p>';
  host.innerHTML = `<header><h1>${activeCount(etat.bots)} actives</h1>${badge}</header><p class="meta">mis à jour ${ageLabel(etat.generated_at, now)}</p>${warn}<ul class="list">${rows}</ul><div class="fil" aria-live="polite">${lines}</div>`;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char] || char));
}

async function refresh(): Promise<void> {
  const etat = await loadEtat();
  fil = [...fil, ...diffFil(previous, etat)].slice(-12);
  previous = etat;
  render(etat);
}

void refresh();
window.setInterval(() => {
  if (demo) demoTick += 1;
  void refresh();
}, demo ? 1800 : 30_000);

let frames = 0;
let started = performance.now();
function meter(now: number): void {
  frames += 1;
  if (now - started >= 1000) {
    host.dataset.fps = String(Math.round((frames * 1000) / (now - started)));
    frames = 0;
    started = now;
  }
  requestAnimationFrame(meter);
}
requestAnimationFrame(meter);
