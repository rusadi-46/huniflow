import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildExtensionZip, isBrowser } from "./wa-package";

describe("paket ekstensi", () => {
  it.each(["chrome", "firefox"] as const)("zip %s sah dan berisi manifest, konfigurasi, dan skrip", async (browser) => {
    const zip = await buildExtensionZip(browser, "https://app.example.com:8443/", "tkn-rahasia");
    const dir = mkdtempSync(path.join(tmpdir(), "waext-"));
    try {
      writeFileSync(path.join(dir, "a.zip"), zip);
      // unzip memverifikasi CRC; kegagalan membuat perintah ini error
      execFileSync("unzip", ["-q", path.join(dir, "a.zip"), "-d", path.join(dir, "out")]);
      const read = (name: string) => readFileSync(path.join(dir, "out", name), "utf8");
      const manifest = JSON.parse(read("manifest.json"));
      expect(manifest.host_permissions).toContain("https://app.example.com/*");
      expect(JSON.parse(read("config.json"))).toEqual({ baseUrl: "https://app.example.com:8443", token: "tkn-rahasia" });
      expect(read("content.js")).toBe(readFileSync("wa-extension/content.js", "utf8"));
      expect(read("background.js").length).toBeGreaterThan(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it("menolak browser yang tidak dikenal", () => {
    expect(isBrowser("chrome")).toBe(true);
    expect(isBrowser("../etc")).toBe(false);
    expect(isBrowser("toString")).toBe(false);
  });
});
