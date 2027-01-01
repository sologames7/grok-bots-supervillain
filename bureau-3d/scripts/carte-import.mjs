#!/usr/bin/env node
// Usage: node scripts/carte-import.mjs ./enigmes.prive.json
// The file stays local. Answers may be clear text in `reponse`; only the hash is stored.
import { readFile } from 'node:fs/promises';
import { upsertEnigmes } from '../api/carte-store.js';

const file = process.argv[2];
if (!file) {
  console.error('Usage: node scripts/carte-import.mjs <file.json>');
  process.exit(1);
}

const catalog = JSON.parse(await readFile(file, 'utf8'));
if (!Array.isArray(catalog.merchants)) {
  console.error('Le fichier doit contenir merchants[].');
  process.exit(1);
}

const count = await upsertEnigmes(catalog);
console.log(`carte-import: ${count} énigmes enregistrées`);
