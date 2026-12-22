export type AiProvider = "openai" | "claude";
export type AiPreference = AiProvider | "auto";

export const AI_PROVIDERS = {
  openai: { name: "GPT", client: "ChatGPT / Codex", model: "gpt-6.1-terra", label: "GPT-6.1 Terra", effort: "high" },
  claude: { name: "Claude", client: "Claude Code", model: "sonnet", label: "Latest Claude Sonnet", effort: "high" },
} as const;

export type ProviderConnection = { signedIn: boolean; connected: boolean };

/** A manual choice never falls back to another provider. Auto follows the connected coach first. */
export function selectProvider(preference: AiPreference, connections: Record<AiProvider, ProviderConnection | null>): AiProvider | null {
  if (preference !== "auto") return connections[preference]?.signedIn ? preference : null;
  const { openai, claude } = connections;
  if (openai?.connected && !claude?.connected) return openai.signedIn ? "openai" : null;
  if (claude?.connected && !openai?.connected) return claude.signedIn ? "claude" : null;
  if (openai?.signedIn) return "openai";
  if (claude?.signedIn) return "claude";
  return null;
}
