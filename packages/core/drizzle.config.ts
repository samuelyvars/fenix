import { defineConfig } from "drizzle-kit";

// Generates SQL migration files from src/db/schema.ts.
// scripts/bundle-migrations.ts then bundles them into src/db/migrations.generated.ts
// so they run anywhere (Tauri app, Node, future server) without filesystem access.
export default defineConfig({
  dialect: "sqlite",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
});
