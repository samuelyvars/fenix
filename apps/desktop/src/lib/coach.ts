import { invoke } from "@tauri-apps/api/core";
import type { AiProvider } from "@fenix/core";

export type CoachStatus = {
  available: boolean;
  desktopAvailable: boolean;
  signedIn: boolean;
  bundled: boolean;
  registered: boolean;
  connected: boolean;
  configurationError?: string | null;
};

export const coach = {
  status: (provider: AiProvider) => invoke<CoachStatus>("coach_status", { provider }),
  connect: (provider: AiProvider) => invoke<CoachStatus>("connect_coach", { provider }),
  disconnect: (provider: AiProvider) => invoke<CoachStatus>("disconnect_coach", { provider }),
  openChatGPT: () => invoke<void>("open_chatgpt"),
};
