/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_FLEET_DATA_URL?: string;
  readonly VITE_POLL_INTERVAL_MS?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
