import { readPublicFourmiliere, sanitizePublicFourmiliere } from '../../api/fourmiliere-public.js';
import { freshExample } from './example';
import './fourmiliere.css';

const root = document.getElementById('fourmiliere');
if (!root) throw new Error('Fourmilière root missing');
const host = root;
const demo = new URLSearchParams(window.location.search).get('demo') === '1';

const ANT = '<svg class="ant" viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="8" r="4" fill="currentColor"/><ellipse cx="16" cy="16" rx="5" ry="4" fill="currentColor"/><ellipse cx="16" cy="24" rx="6" ry="5" fill="currentColor"/><path d="M10 14 L4 10 M22 14 L28 10 M9 18 L3 20 M23 18 L29 20 M11 24 L6 28 M21 24 L26 28" stroke="currentColor" stroke-width="1.6" fill="none"/></svg>';

type PublicEtat = ReturnType<typeof readPublicFourmiliere>;

function exampleEtat(): PublicEtat {
  return sanitizePublicFourmiliere(freshExample(Date.now()));
}

async function loadEtat(): Promise<PublicEtat> {
  if (demo) return exampleEtat();
  try {
    const response = await fetch('/api/fourmiliere/public');
    if (response.ok) return readPublicFourmiliere(await response.json());
  } catch {
    // The labelled example stays visible when the public snapshot is missing.
  }
  return exampleEtat();
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char] || char));
}

function render(etat: PublicEtat): void {
  const active = etat.bots.filter((bot) => bot.actif_aujourdhui).length;
  const rows = etat.bots.map((bot) => {
    const working = bot.actif_aujourdhui;
    const color = working ? '#e0b15a' : '#8d8174';
    const klass = working ? 'ant working' : 'ant idle';
    const detail = [bot.pole, working ? 'actif aujourd’hui' : 'au repos'].filter(Boolean).join(' · ');
    return `<li class="row"><span style="color:${color}">${ANT.replace('class="ant"', `class="${klass}"`)}</span><div><div class="name">${escapeHtml(bot.nom)}</div><div class="detail">${escapeHtml(detail)}</div></div></li>`;
  }).join('');
  const badge = etat.exemple || demo ? '<span class="badge">EXEMPLE</span>' : '';
  host.innerHTML = `<header><h1>${active} actives</h1>${badge}<p class="detail">Instantané du ${escapeHtml(etat.date_instantane)}</p></header><ul class="list">${rows}</ul><footer class="public-foot">Une fourmiliere de bots, construite par Solo</footer>`;
}

void loadEtat().then(render);
