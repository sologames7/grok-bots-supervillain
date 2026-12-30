export const MAX_CONSOLE_TEXT: number;
export const CONSOLE_RATE_LIMIT: number;
export const CONSOLE_RATE_WINDOW_MS: number;
export const BOT_ID_RE: RegExp;

export interface ConsoleMessage {
  id: number;
  botId: string;
  direction: 'in' | 'out';
  text: string;
  createdAt: string;
}

export interface WebhookConfig {
  key: string;
  url: string;
  secret: string;
  connected: boolean;
}

export function stationEnvKey(botId: string): string;
export function webhookConfig(botId: string, env?: NodeJS.ProcessEnv): WebhookConfig;
export function signBody(secret: string, body: string): string;
export function signatureHeader(env?: NodeJS.ProcessEnv): { name: string; prefix: string };
export function validateBotId(botId: unknown): botId is string;
export function validateText(text: unknown): string | null;
export function createRateLimiter(options?: {
  limit?: number;
  windowMs?: number;
  now?: () => number;
}): (key: string) => boolean;
export const consoleRateLimiter: (key: string) => boolean;
export function ensureConsoleTable(client: { query: (sql: string) => Promise<unknown> }): Promise<void>;
export function setConsolePool(pool: unknown): void;
export function insertConsoleMessage(botId: string, direction: 'in' | 'out', text: string): Promise<ConsoleMessage>;
export function listConsoleThread(botId: string): Promise<ConsoleMessage[]>;
export function relayWebhook(
  botId: string,
  text: string,
  env?: NodeJS.ProcessEnv,
  fetchImpl?: typeof fetch
): Promise<{ ok: boolean; reason?: string; status?: number }>;
export function resetConsoleMemory(): void;
