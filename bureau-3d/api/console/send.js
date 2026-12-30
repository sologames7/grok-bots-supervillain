import { handleConsoleRequest } from '../console-handler.js';
import { loadPublishedFleet, sendJson } from '../fleet-store.js';
import { tokenOk, viewerOk } from './auth.js';

export default async function handler(req, res) {
  if (req.method && req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }
  const { fleet } = await loadPublishedFleet();
  const result = await handleConsoleRequest({
    method: 'POST',
    pathname: '/api/console/send',
    body: req.body || {},
    tokenOk: tokenOk(req),
    viewerOk: await viewerOk(req),
    stations: fleet.agents.map((agent) => ({ id: agent.id, label: agent.label })),
    rateKey: req.headers?.['x-forwarded-for'] || 'serverless',
  });
  sendJson(res, result.status, result.body);
}
