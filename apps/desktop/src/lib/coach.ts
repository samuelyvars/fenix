import { invoke } from "@tauri-apps/api/core";

export type CoachStatus = {
  available: boolean;
  signedIn: boolean;
  bundled: boolean;
  registered: boolean;
  connected: boolean;
};

export const coach = {
  status: () => invoke<CoachStatus>("coach_status"),
  connect: () => invoke<CoachStatus>("connect_coach"),
  disconnect: () => invoke<CoachStatus>("disconnect_coach"),
  openChatGPT: () => invoke<void>("open_chatgpt"),
};
