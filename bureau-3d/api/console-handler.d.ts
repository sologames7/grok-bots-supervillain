export function handleConsoleRequest(input: {
  method: string;
  pathname: string;
  query?: Record<string, string>;
  body?: { botId?: string; text?: string } | null;
  viewerOk?: boolean;
  tokenOk?: boolean;
  stations?: Array<{ id: string; label?: string }>;
  rateKey?: string;
  limiter?: (key: string) => boolean;
  relay?: (botId: string, text: string) => Promise<{ ok: boolean }>;
}): Promise<{ status: number; body: Record<string, unknown> } | null>;
