import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { snapshotFromFleet } from '../stream/schema.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const fleet = JSON.parse(readFileSync(resolve(root, 'public/data/fleet.example.json'), 'utf8'));
const snapshot = snapshotFromFleet(fleet);
const out = resolve(root, 'stream/snapshot.example.json');
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, `${JSON.stringify(snapshot, null, 2)}\n`);
console.log(out);
