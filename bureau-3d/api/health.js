import { loadPublishedFleet, sendJson } from './fleet-store.js';

export default async function handler(_req, res) {
  const { health } = await loadPublishedFleet();
  sendJson(res, 200, health);
}
