// Merakit zip ekstensi dari folder wa-extension/: manifest sesuai browser, ditambah config.json berisi alamat
// aplikasi dan token usaha, sehingga pemilik tidak perlu mengisi apa pun.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { zipStore } from "./zip";

export const BROWSERS = { chrome: "Google Chrome / Edge / Brave", firefox: "Mozilla Firefox" } as const;
export type Browser = keyof typeof BROWSERS;
export const isBrowser = (value: string): value is Browser => Object.hasOwn(BROWSERS, value);

export async function buildExtensionZip(browser: Browser, baseUrl: string, token: string): Promise<Buffer> {
  const read = (file: string) => readFile(path.join(process.cwd(), "wa-extension", file), "utf8");
  const url = new URL(baseUrl);
  // Izin host cukup skema + host ("https://domain/*" berlaku untuk port apa pun).
  const manifest = (await read(`manifest.${browser}.json`)).replace("__API_ORIGIN__", `${url.protocol}//${url.hostname}`);
  const config = JSON.stringify({ baseUrl: baseUrl.replace(/\/$/, ""), token }, null, 2);
  const files = [
    { name: "manifest.json", text: manifest },
    { name: "config.json", text: config },
    { name: "background.js", text: await read("background.js") },
    { name: "content.js", text: await read("content.js") },
  ];
  return zipStore(files.map((f) => ({ name: f.name, data: Buffer.from(f.text, "utf8") })));
}
