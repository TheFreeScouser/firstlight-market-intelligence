import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("supabase/setup/01-database.sql", () => {
  it("contains every migration verbatim, in order (regenerate with the command in README if this fails)", () => {
    const combined = readFileSync("supabase/setup/01-database.sql", "utf8");
    const files = readdirSync("supabase/migrations").filter((f) => f.endsWith(".sql")).sort();
    let cursor = 0;
    for (const f of files) {
      const idx = combined.indexOf(readFileSync(`supabase/migrations/${f}`, "utf8"), cursor);
      expect(idx, `${f} missing or out of order`).toBeGreaterThanOrEqual(0);
      cursor = idx;
    }
  });
});
