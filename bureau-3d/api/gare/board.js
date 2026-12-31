import { handleGareBoardRequest } from '../gare-store.js';
import { sendJson } from '../fleet-store.js';
import { tokenOk } from '../console/auth.js';

export default async function handler(req, res) {
  const method = req.method || 'GET';
  const result = await handleGareBoardRequest({
    method,
    tokenOk: tokenOk(req),
    body: req.body || {},
  });
  sendJson(res, result.status, result.body);
}
