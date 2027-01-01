import * as THREE from 'three';
import { answerMatches } from './answer';
import { exampleCatalog, merchantProgress, parseCatalog, shouldOpenFinal, type CarteCatalog, type CarteMerchant } from './catalog';
import { allLit, yinYangCurves } from './yinyang';
import { viewSize } from '../boot/fallback';
import './carte.css';

const DEMO_KEY = 'carte-demo-progress';
const root = document.getElementById('carte');
if (!root) throw new Error('Carte root missing');
const host = root;

const params = new URLSearchParams(window.location.search);
const demo = params.get('demo') === '1';

const hud = document.createElement('div');
hud.className = 'hud';
const progressEl = document.createElement('strong');
const badge = document.createElement('span');
badge.className = 'badge';
badge.textContent = 'EXEMPLE';
badge.hidden = true;
hud.append(progressEl, badge);
document.body.appendChild(hud);

const card = document.createElement('div');
card.className = 'card';
card.hidden = true;
card.innerHTML = '<button type="button" class="close">Fermer</button><h2></h2><p></p><form><input autocomplete="off" enterkeyhint="done" /><button type="submit">Répondre</button></form><p class="hint"></p>';
document.body.appendChild(card);

const finale = document.createElement('div');
finale.className = 'finale';
finale.hidden = true;
document.body.appendChild(finale);

const skip = document.createElement('button');
skip.type = 'button';
skip.className = 'demo-skip';
skip.textContent = 'Tout allumer';
skip.hidden = !demo;
document.body.appendChild(skip);

const size = viewSize(host.clientWidth, host.clientHeight, window.innerWidth, window.innerHeight);
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'low-power' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.setSize(size.width, size.height);
host.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8a6844);
const camera = new THREE.OrthographicCamera(-12, 12, 12, -12, 0.1, 80);
camera.position.set(0, 22, 0.01);
camera.lookAt(0, 0, 0);

function fitCamera(): void {
  const next = viewSize(host.clientWidth, host.clientHeight, window.innerWidth, window.innerHeight);
  renderer.setSize(next.width, next.height);
  const aspect = next.width / Math.max(next.height, 1);
  const mapHalf = 12;
  if (aspect >= 1) {
    camera.top = mapHalf;
    camera.bottom = -mapHalf;
    camera.left = -mapHalf * aspect;
    camera.right = mapHalf * aspect;
  } else {
    camera.left = -mapHalf;
    camera.right = mapHalf;
    camera.top = mapHalf / aspect;
    camera.bottom = -mapHalf / aspect;
  }
  camera.updateProjectionMatrix();
}
fitCamera();
window.addEventListener('resize', fitCamera);

const terrain = new THREE.Mesh(
  new THREE.PlaneGeometry(24, 24, 28, 28),
  new THREE.MeshLambertMaterial({ vertexColors: true })
);
terrain.rotation.x = -Math.PI / 2;
const positions = terrain.geometry.getAttribute('position');
const colors = new Float32Array(positions.count * 3);
for (let i = 0; i < positions.count; i += 1) {
  const x = positions.getX(i);
  const y = positions.getY(i);
  const height = Math.sin(x * 0.45) * Math.cos(y * 0.38) * 0.35 + Math.sin((x + y) * 0.2) * 0.15;
  positions.setZ(i, height);
  const shade = 0.42 + height * 0.25;
  colors[i * 3] = 0.55 * shade + 0.18;
  colors[i * 3 + 1] = 0.42 * shade + 0.12;
  colors[i * 3 + 2] = 0.24 * shade + 0.06;
}
terrain.geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
terrain.geometry.computeVertexNormals();
scene.add(terrain);
scene.add(new THREE.HemisphereLight(0xfff4e0, 0x3a2a1c, 1.15));
const sun = new THREE.DirectionalLight(0xffe2b8, 0.7);
sun.position.set(6, 12, 4);
scene.add(sun);

interface PointView {
  merchant: CarteMerchant;
  mesh: THREE.Mesh;
  glow: THREE.Sprite;
  phase: number;
}

const merchants = new Map<string, THREE.Group>();
const points: PointView[] = [];
const curveGroup = new THREE.Group();
scene.add(curveGroup);

function glowTexture(): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const gradient = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    gradient.addColorStop(0, 'rgba(255, 214, 120, 0.95)');
    gradient.addColorStop(1, 'rgba(255, 214, 120, 0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 64, 64);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
const glowMap = glowTexture();

function placeMerchant(merchant: CarteMerchant, index: number): void {
  const group = new THREE.Group();
  const post = merchant.poste ?? { x: Math.cos(index) * 8.5, y: Math.sin(index) * 8.5 };
  group.position.set(post.x, 0.2, post.y);
  const mark = new THREE.Mesh(
    new THREE.CylinderGeometry(0.72, 0.72, 0.16, 12),
    new THREE.MeshLambertMaterial({ color: 0xf0c36a })
  );
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32, 0.4, 0.85, 8),
    new THREE.MeshLambertMaterial({ color: 0x6b3f24 })
  );
  body.position.y = 0.5;
  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.3, 10, 8),
    new THREE.MeshLambertMaterial({ color: 0xe2c2a0 })
  );
  head.position.y = 1.05;
  group.add(mark, body, head);
  group.userData.merchantId = merchant.id;
  scene.add(group);
  merchants.set(merchant.id, group);

  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.22, 8, 6),
    new THREE.MeshLambertMaterial({ color: 0x3a322c, emissive: 0x000000 })
  );
  mesh.position.set(merchant.lieu.x, 0.28, merchant.lieu.y);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowMap, transparent: true, depthWrite: false, opacity: 0 }));
  glow.scale.set(1.1, 1.1, 1);
  glow.position.copy(mesh.position);
  scene.add(mesh, glow);
  points.push({ merchant, mesh, glow, phase: index * 0.7 });
}

let catalog: CarteCatalog = exampleCatalog();
let solved = new Set<string>();
let openId: string | null = null;
let reveal = 0;
let finaleOn = false;

function paintProgress(): void {
  const progress = merchantProgress(solved, catalog.merchants);
  progressEl.textContent = `${progress.done}/${progress.total}`;
  badge.hidden = !catalog.exemple;
}

function lightPoint(id: string): void {
  const point = points.find((entry) => entry.merchant.id === id);
  if (!point) return;
  const material = point.mesh.material as THREE.MeshLambertMaterial;
  material.color.setHex(0xf0c36a);
  material.emissive.setHex(0xc9842a);
  point.glow.material.opacity = 0.85;
}

function buildCurves(): THREE.Line[] {
  const curves = yinYangCurves();
  const make = (line: { x: number; y: number }[]) => {
    const geometry = new THREE.BufferGeometry().setFromPoints(line.map((point) => new THREE.Vector3(point.x, 0.22, point.y)));
    const drawn = new THREE.Line(geometry, new THREE.LineBasicMaterial({ color: 0xf6e2b0 }));
    drawn.geometry.setDrawRange(0, 0);
    curveGroup.add(drawn);
    return drawn;
  };
  return [make(curves.outer), make(curves.sCurve)];
}
let curveLines: THREE.Line[] = [];

function openMerchant(id: string): void {
  const merchant = catalog.merchants.find((entry) => entry.id === id);
  if (!merchant) return;
  openId = id;
  card.hidden = false;
  card.querySelector('h2')!.textContent = merchant.nom;
  card.querySelector('p')!.textContent = merchant.enigme;
  card.querySelector('.hint')!.textContent = solved.has(id) ? 'Déjà allumé' : '';
  const input = card.querySelector('input') as HTMLInputElement;
  input.value = '';
  input.focus();
}

async function submitAnswer(answer: string): Promise<void> {
  const hint = card.querySelector('.hint')!;
  if (openId === 'final') {
    const response = await fetch('/api/carte/verifier', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: 'final', reponse: answer }),
    });
    const body = response.ok ? await response.json() as { ok?: boolean } : { ok: false };
    if (body.ok !== true) {
      hint.textContent = 'Pas encore';
      return;
    }
    catalog.final.resolu = true;
    hint.textContent = 'La quête s’ouvre';
    window.setTimeout(() => startReveal(), 700);
    return;
  }
  const merchant = catalog.merchants.find((entry) => entry.id === openId);
  if (!merchant) return;
  let ok = false;
  if (demo) {
    ok = Boolean(merchant.reponse_hash) && await answerMatches(answer, merchant.reponse_hash!);
  } else {
    const response = await fetch('/api/carte/verifier', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: merchant.id, reponse: answer }),
    });
    const body = response.ok ? await response.json() as { ok?: boolean } : { ok: false };
    ok = body.ok === true;
  }
  if (!ok) {
    hint.textContent = 'Pas encore';
    return;
  }
  solved.add(merchant.id);
  if (demo) localStorage.setItem(DEMO_KEY, JSON.stringify([...solved]));
  lightPoint(merchant.id);
  hint.textContent = 'Le lieu s’allume';
  paintProgress();
  const solvedId = merchant.id;
  window.setTimeout(() => {
    if (openId === solvedId) {
      card.hidden = true;
      openId = null;
    }
  }, 700);
  if (allLit(solved, catalog.merchants.map((entry) => entry.id))) await unlockFinal();
}

async function refreshCatalog(): Promise<void> {
  if (demo) return;
  const response = await fetch('/api/carte/enigmes', { cache: 'no-store' });
  if (!response.ok) return;
  const parsed = parseCatalog(await response.json(), false);
  if (parsed) catalog = parsed;
}

async function unlockFinal(): Promise<void> {
  await refreshCatalog();
  if (shouldOpenFinal(catalog.final)) {
    openFinal();
    return;
  }
  startReveal();
}

function openFinal(): void {
  openId = 'final';
  card.hidden = false;
  card.querySelector('h2')!.textContent = catalog.final.titre;
  card.querySelector('p')!.textContent = catalog.final.enigme || '';
  card.querySelector('.hint')!.textContent = '';
  const input = card.querySelector('input') as HTMLInputElement;
  input.value = '';
  input.focus();
}

function startReveal(): void {
  if (reveal > 0 || finaleOn) return;
  card.hidden = true;
  openId = null;
  reveal = 0.001;
  if (curveLines.length === 0) curveLines = buildCurves();
}

card.querySelector('form')!.addEventListener('submit', (event) => {
  event.preventDefault();
  const input = card.querySelector('input') as HTMLInputElement;
  void submitAnswer(input.value);
});
card.querySelector('.close')!.addEventListener('click', () => {
  card.hidden = true;
  openId = null;
});

skip.addEventListener('click', () => {
  for (const merchant of catalog.merchants) {
    solved.add(merchant.id);
    lightPoint(merchant.id);
  }
  if (demo) localStorage.setItem(DEMO_KEY, JSON.stringify([...solved]));
  paintProgress();
  void unlockFinal();
});

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let drag: { x: number; y: number; moved: boolean } | null = null;
let pinch = 0;

function panBy(dx: number, dy: number): void {
  const span = (camera.top - camera.bottom) / camera.zoom;
  camera.position.x -= (dx / renderer.domElement.clientHeight) * span;
  camera.position.z -= (dy / renderer.domElement.clientHeight) * span;
}

function zoomBy(factor: number): void {
  camera.zoom = Math.min(2.8, Math.max(0.55, camera.zoom * factor));
  camera.updateProjectionMatrix();
}

renderer.domElement.addEventListener('pointerdown', (event) => {
  drag = { x: event.clientX, y: event.clientY, moved: false };
});
renderer.domElement.addEventListener('pointermove', (event) => {
  if (!drag) return;
  const dx = event.clientX - drag.x;
  const dy = event.clientY - drag.y;
  if (Math.hypot(dx, dy) > 6) drag.moved = true;
  if (drag.moved) panBy(dx, dy);
  drag.x = event.clientX;
  drag.y = event.clientY;
});
renderer.domElement.addEventListener('pointerup', (event) => {
  const wasDrag = drag?.moved;
  drag = null;
  if (wasDrag) return;
  const rect = renderer.domElement.getBoundingClientRect();
  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects([...merchants.values()], true);
  const id = hits[0]?.object.parent?.userData.merchantId as string | undefined;
  if (id) openMerchant(id);
});
renderer.domElement.addEventListener('wheel', (event) => {
  event.preventDefault();
  zoomBy(event.deltaY > 0 ? 0.92 : 1.08);
}, { passive: false });
renderer.domElement.addEventListener('touchstart', (event) => {
  if (event.touches.length === 2) {
    pinch = Math.hypot(
      event.touches[0].clientX - event.touches[1].clientX,
      event.touches[0].clientY - event.touches[1].clientY
    );
  }
}, { passive: true });
renderer.domElement.addEventListener('touchmove', (event) => {
  if (event.touches.length !== 2 || pinch <= 0) return;
  const next = Math.hypot(
    event.touches[0].clientX - event.touches[1].clientX,
    event.touches[0].clientY - event.touches[1].clientY
  );
  zoomBy(next / pinch);
  pinch = next;
}, { passive: true });

function pollGamepad(dt: number): void {
  const pad = navigator.getGamepads?.()[0];
  if (!pad) return;
  const x = Math.abs(pad.axes[0] ?? 0) > 0.18 ? pad.axes[0] : 0;
  const y = Math.abs(pad.axes[1] ?? 0) > 0.18 ? pad.axes[1] : 0;
  if (x || y) {
    camera.position.x += x * dt * 8;
    camera.position.z += y * dt * 8;
  }
  const zoomIn = pad.buttons[7]?.value ?? 0;
  const zoomOut = pad.buttons[6]?.value ?? 0;
  if (zoomIn > 0.2) zoomBy(1 + dt * zoomIn);
  if (zoomOut > 0.2) zoomBy(1 - dt * 0.6 * zoomOut);
}

async function boot(): Promise<void> {
  if (!demo) {
    try {
      const response = await fetch('/api/carte/enigmes', { cache: 'no-store' });
      if (response.ok) {
        const payload = await response.json() as { exemple?: boolean };
        const parsed = payload.exemple ? exampleCatalog() : parseCatalog(payload, false);
        if (parsed) catalog = parsed;
      }
    } catch {
      catalog = exampleCatalog();
    }
    try {
      const response = await fetch('/api/carte/progress', { cache: 'no-store' });
      if (response.ok) {
        const body = await response.json() as { solved?: string[] };
        const ids = body.solved ?? [];
        solved = new Set(ids.filter((id) => id !== 'final'));
        if (ids.includes('final')) catalog.final.resolu = true;
      }
    } catch {
      solved = new Set();
    }
  } else {
    catalog = exampleCatalog();
    try {
      solved = new Set(JSON.parse(localStorage.getItem(DEMO_KEY) || '[]') as string[]);
    } catch {
      solved = new Set();
    }
  }
  catalog.merchants.forEach((merchant, index) => placeMerchant(merchant, index));
  for (const merchant of catalog.merchants) {
    if (merchant.resolu) solved.add(merchant.id);
  }
  for (const id of solved) lightPoint(id);
  paintProgress();
  if (allLit(solved, catalog.merchants.map((merchant) => merchant.id))) await unlockFinal();
}

const clock = new THREE.Clock();
let lastA = false;
function frame(): void {
  const dt = Math.min(clock.getDelta(), 0.05);
  const time = clock.elapsedTime;
  pollGamepad(dt);
  const pad = navigator.getGamepads?.()[0];
  const pressed = Boolean(pad?.buttons[0]?.pressed);
  if (pressed && !lastA && card.hidden) {
    const first = catalog.merchants.find((merchant) => !solved.has(merchant.id)) ?? catalog.merchants[0];
    if (first) openMerchant(first.id);
  }
  lastA = pressed;

  for (const point of points) {
    if (!solved.has(point.merchant.id)) continue;
    const wave = 0.5 + 0.5 * Math.sin(time * Math.PI * 2 * 1.1 + point.phase);
    const material = point.mesh.material as THREE.MeshLambertMaterial;
    material.emissiveIntensity = 0.45 + wave * 0.4;
    point.glow.material.opacity = 0.45 + wave * 0.4;
  }

  if (reveal > 0 && reveal < 1) {
    reveal = Math.min(1, reveal + dt / 2);
    for (const line of curveLines) {
      const count = line.geometry.getAttribute('position').count;
      line.geometry.setDrawRange(0, Math.max(2, Math.floor(count * reveal)));
    }
    if (reveal >= 1) {
      finaleOn = true;
      finale.hidden = false;
      finale.textContent = catalog.final.titre;
    }
  }
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

void boot().then(() => frame());
