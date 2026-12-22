/** How Claude writes the daily messages: the `sonnet` alias follows the latest Sonnet of the account. */
export const INSIGHT_MODEL = "sonnet";
export const INSIGHT_MODEL_LABEL = "Latest Claude Sonnet";
export const INSIGHT_EFFORT = "high";

/** Marks the basis of Claude's messages. */
export const BASIS_PREFIX = "claude:";

/**
 * Older databases also hold messages from another model. They are kept, but neither shown nor sent to Claude.
 * Claude's first messages had no prefix: their basis starts with a version from 1 to 4.
 */
export const byClaude = (row: { basis: string }) => row.basis.startsWith(BASIS_PREFIX) || /^\[[1-4],/.test(row.basis);
