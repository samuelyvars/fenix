import { strict as assert } from "node:assert";
import { test } from "node:test";
import { selectProvider } from "./providers.ts";

const ready = { signedIn: true, connected: false };
const linked = { signedIn: true, connected: true };
const needsLogin = { signedIn: false, connected: true };

test("Auto follows the connected coach, then the signed-in accounts", () => {
  assert.equal(selectProvider("auto", { openai: ready, claude: null }), "openai");
  assert.equal(selectProvider("auto", { openai: null, claude: ready }), "claude");
  assert.equal(selectProvider("auto", { openai: ready, claude: linked }), "claude");
  assert.equal(selectProvider("auto", { openai: linked, claude: ready }), "openai");
  assert.equal(selectProvider("auto", { openai: linked, claude: linked }), "openai");
  assert.equal(selectProvider("auto", { openai: ready, claude: needsLogin }), null);
});

test("a manually selected provider never silently sends data to the other", () => {
  assert.equal(selectProvider("claude", { openai: linked, claude: null }), null);
  assert.equal(selectProvider("openai", { openai: null, claude: linked }), null);
  assert.equal(selectProvider("claude", { openai: linked, claude: ready }), "claude");
});
