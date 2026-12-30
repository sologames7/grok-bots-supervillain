import {
  consoleRateLimiter,
  insertConsoleMessage,
  listConsoleThread,
  relayWebhook,
  validateBotId,
  validateText,
  webhookConfig,
} from './console-store.js';

export async function handleConsoleRequest({
  method,
  pathname,
  query = {},
  body = null,
  viewerOk = false,
  tokenOk = false,
  stations = [],
  rateKey = 'local',
  limiter = consoleRateLimiter,
  relay = relayWebhook,
}) {
  const stationIds = new Set(stations.map((station) => station.id));

  if (pathname === '/api/console/stations' && method === 'GET') {
    if (!viewerOk && !tokenOk) return { status: 401, body: { error: 'Unauthorized' } };
    return {
      status: 200,
      body: {
        stations: stations.map((station) => ({
          id: station.id,
          label: station.label || station.id,
          connected: webhookConfig(station.id).connected,
        })),
      },
    };
  }

  if (pathname === '/api/console/thread' && method === 'GET') {
    if (!viewerOk && !tokenOk) return { status: 401, body: { error: 'Unauthorized' } };
    const botId = query.botId;
    if (!validateBotId(botId)) return { status: 400, body: { error: 'Invalid bot' } };
    if (!stationIds.has(botId)) return { status: 404, body: { error: 'Unknown bot' } };
    return { status: 200, body: { messages: await listConsoleThread(botId) } };
  }

  if (pathname === '/api/console/send' && method === 'POST') {
    if (!viewerOk && !tokenOk) return { status: 401, body: { error: 'Unauthorized' } };
    const botId = body?.botId;
    const text = validateText(body?.text);
    if (!validateBotId(botId) || !text) return { status: 400, body: { error: 'Invalid message' } };
    if (!stationIds.has(botId)) return { status: 404, body: { error: 'Unknown bot' } };
    if (!limiter(rateKey)) return { status: 429, body: { error: 'Rate limited' } };
    if (!webhookConfig(botId).connected) return { status: 409, body: { error: 'pas encore branché' } };
    const message = await insertConsoleMessage(botId, 'out', text);
    const delivered = await relay(botId, text);
    if (!delivered.ok) return { status: 502, body: { error: 'Webhook failed', message } };
    return { status: 200, body: { message } };
  }

  if (pathname === '/api/console/reply' && method === 'POST') {
    if (!tokenOk) return { status: 401, body: { error: 'Unauthorized' } };
    const botId = body?.botId;
    const text = validateText(body?.text);
    if (!validateBotId(botId) || !text) return { status: 400, body: { error: 'Invalid message' } };
    if (!stationIds.has(botId)) return { status: 404, body: { error: 'Unknown bot' } };
    const message = await insertConsoleMessage(botId, 'in', text);
    return { status: 200, body: { message } };
  }

  if (pathname.startsWith('/api/console/')) return { status: 405, body: { error: 'Method not allowed' } };
  return null;
}
