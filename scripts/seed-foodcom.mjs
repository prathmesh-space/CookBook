import fs from "node:fs";
import path from "node:path";
import { createJiti } from "jiti";

const repoRoot = path.resolve(import.meta.dirname, "..");
const envLocalPath = path.join(repoRoot, ".env.local");

if (fs.existsSync(envLocalPath) && typeof process.loadEnvFile === "function") {
  process.loadEnvFile(envLocalPath);
}

const jiti = createJiti(import.meta.url, {
  alias: {
    "@": path.join(repoRoot, "src"),
  },
});

const cli = await jiti.import("@/lib/recipes/foodcom-cli");
await cli.runFoodComBulkSeed(process.argv.slice(2));
