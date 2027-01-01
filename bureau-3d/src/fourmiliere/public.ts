import { sanitizePublicFourmiliere } from '../../api/fourmiliere-public.js';
import { freshExample } from './example';
import './fourmiliere.css';

const root = document.getElementById('fourmiliere');
if (!root) throw new Error('Fourmilière root missing');
const host = root;
const demo = new URLSearchParams(window.location.search).get('demo') === '1';

const ANT = '<svg class="ant" viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="8" r="4" fill="currentColor"/><ellipse cx="16" cy="16" rx="5" ry="4" fill="currentColor"/><ellipse cx="16" cy="24" rx="6" ry="5" fill="currentColor"/><path d="M10 14 L4 10 M22 14 L28 10 M9 18 L3 20 M23 18 L29 20 M11 24 L6 28 M21 24 L26 28" stroke="currentColor" stroke-width="1.6" fill="none"/></svg>';

type PublicEtat = ReturnType<typeof sanitizePublicFourmiliere>;

function exampleEtat(): PublicEtat {
  return sanitizePublicFourmiliere(freshExample(Date.now()));
}

async function loadEtat(): Promise<PublicEtat> {
  if (demo) return exampleEtat();
  try {
    const response = await fetch('/api/fourmiliere/public', { cache: 'no-store' });
    if (response.ok) return sanitizePublicFourmiliere(await response.json());
  } catch {
    // The labelled example stays visible when the public snapshot is missing.
  }
  return exampleEtat();
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char] || char));
}

function render(etat: PublicEtat): void {
  const active = etat.bots.filter((bot) => bot.etat === 'actif').length;
  const rows = etat.bots.map((bot) => {
    const working = bot.etat === 'actif';
    const color = working ? '#e0b15a' : '#8d8174';
    const klass = working ? 'ant working' : 'ant idle';
    const detail = [bot.pole, bot.etat, bot.depuis].filter(Boolean).join(' · ');
    return `<li class="row"><span style="color:${color}">${ANT.replace('class="ant"', `class="${klass}"`)}</span><div><div class="name">${escapeHtml(bot.nom)}</div><div class="detail">${escapeHtml(detail)}</div></div></li>`;
  }).join('');
  const badge = etat.exemple || demo ? '<span class="badge">EXEMPLE</span>' : '';
  host.innerHTML = `<header><h1>${active} actives</h1>${badge}</header><ul class="list">${rows}</ul><footer class="public-foot">Une fourmiliere de bots, construite par Solo</footer>`;
}

async function refresh(): Promise<void> {
  render(await loadEtat());
}

void refresh();
window.setInterval(() => { void refresh(); }, demo ? 1800 : 30_000);
