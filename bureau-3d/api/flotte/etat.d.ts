import type { IncomingMessage, ServerResponse } from 'node:http';

export default function handler(
  req: IncomingMessage | { method?: string; headers: Record<string, string> },
  res: ServerResponse | { statusCode: number; setHeader(name: string, value: string): void; end(body?: string): void }
): Promise<void>;
