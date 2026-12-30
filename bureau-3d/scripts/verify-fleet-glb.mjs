import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { NodeIO } from '@gltf-transform/core';

const glbPath = resolve(process.argv[2] || 'public/models/fleet-stream.glb');
const snapshotPath = resolve(process.argv[3] || 'stream/snapshot.example.json');
const snapshot = JSON.parse(readFileSync(snapshotPath, 'utf8'));
const io = new NodeIO();
const document = await io.read(glbPath);
const nodes = document.getRoot().listNodes();
const names = nodes.map((node) => node.getName());

const missing = [];
for (const bot of snapshot.bots) {
  const name = `bot:${bot.id}`;
  const node = nodes.find((item) => item.getName() === name);
  if (!node) {
    missing.push(name);
    continue;
  }
  const extras = node.getExtras() || {};
  for (const key of ['status', 'task', 'thought', 'pole']) {
    if (!(key in extras)) missing.push(`${name}.${key}`);
  }
}

for (const dispatch of snapshot.dispatches) {
  const name = `dispatch:${dispatch.from}->${dispatch.to}`;
  if (!names.includes(name)) missing.push(name);
}

if (missing.length) {
  console.error('Missing GLB nodes or extras:', missing.join(', '));
  process.exit(1);
}

console.log(`Verified ${snapshot.bots.length} bot nodes and ${snapshot.dispatches.length} dispatches in ${glbPath}`);
