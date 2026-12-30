import { handleConsoleRequest } from '../console-handler.js';
import { loadPublishedFleet, sendJson } from '../fleet-store.js';
import { tokenOk, viewerOk } from './auth.js';

export default async function handler(req, res) {
  if (req.method && req.method !== 'GET') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }
  const { fleet } = await loadPublishedFleet();
  const result = await handleConsoleRequest({
    method: 'GET',
    pathname: '/api/console/thread',
    query: { botId: String(req.query?.botId || '') },
    tokenOk: tokenOk(req),
    viewerOk: await viewerOk(req),
    stations: fleet.agents.map((agent) => ({ id: agent.id, label: agent.label })),
  });
  sendJson(res, result.status, result.body);
}
