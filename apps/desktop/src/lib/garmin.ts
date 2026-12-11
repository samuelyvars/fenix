// Wires @fenix/core's Garmin client into the app:
// - HTTP requests through Tauri's HTTP plugin (Rust side, so no CORS blocking)
// - key read from ~/.config/garmin/connect-personal-api-key (Rust command)
// - token stored in the settings table

import { invoke } from "@tauri-apps/api/core";
import { fetch as tauriFetch } from "@tauri-apps/plugin-http";
import { createGarminClient, getSetting, setSetting, type GarminClient } from "@fenix/core";
import { getDb } from "./db";

export type ApiKeyStatus = { exists: boolean; path: string };

export const apiKey = {
  status: () => invoke<ApiKeyStatus>("api_key_status"),
  read: () => invoke<string>("read_api_key"),
  save: (key: string) => invoke<void>("save_api_key", { key }),
};

let client: GarminClient | null = null;

export async function getGarminClient(): Promise<GarminClient> {
  if (client) return client;
  const { db } = await getDb();
  client = createGarminClient({
    fetch: (url, init) => tauriFetch(url, init),
    getApiKey: apiKey.read,
    tokenStore: {
      load: () => getSetting(db, "garminToken"),
      save: (token) => setSetting(db, "garminToken", token),
    },
  });
  return client;
}

/** Call when the key changes: the in-memory token is no longer valid. */
export function resetGarminClient() {
  client = null;
}
