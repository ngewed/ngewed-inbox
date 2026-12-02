import path from "node:path";
import { defineConfig } from "vitest/config";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";

export default defineConfig(async () => {
  const migrations = await readD1Migrations(path.join(import.meta.dirname, "migrations"));
  return {
    plugins: [
      cloudflareTest({
        wrangler: { configPath: "./wrangler.example.toml" },
        miniflare: {
          bindings: {
            TEST_MIGRATIONS: migrations,
            INBOX_PASSWORD: "password-awal-123",
            INBOX_API_KEY: "k_test_0123456789abcdef0123456789" // gitleaks:allow (kunci tes palsu)
          }
        }
      })
    ],
    test: { setupFiles: ["./test/setup.js"] }
  };
});
