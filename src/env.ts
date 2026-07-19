import { config } from "dotenv";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");

// Loads keys from a local .env at the project root. Copy .env.example to .env
// and fill in your own keys.
config({ path: join(ROOT, ".env") });

export const env = process.env;
