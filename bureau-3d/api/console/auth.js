import { getIdentity } from '../../cursor/identity.ts';

export function tokenOk(req) {
  const token = process.env.FLEET_SYNC_TOKEN || '';
  if (!token) return false;
  const header = req.headers?.authorization || req.headers?.Authorization || '';
  const [type, value] = String(header).split(' ');
  return type === 'Bearer' && value === token;
}

export async function viewerOk(req) {
  if (tokenOk(req)) return true;
  try {
    const identity = await getIdentity(req);
    return Boolean(identity?.verified);
  } catch {
    return false;
  }
}
