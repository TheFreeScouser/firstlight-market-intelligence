import { config } from "dotenv";

config({ path: ".env.local" });
process.env.MI_ENABLE_TEST_PROVIDERS = "true";
process.env.MI_RETRY_BASE_MS = "0";
