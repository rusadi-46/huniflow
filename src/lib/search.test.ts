import { describe, expect, it } from "vitest";
import { matchesAll, parseQ, phoneQuery } from "./search";

describe("parseQ", () => {
  it("membersihkan karakter LIKE, spasi ganda, dan membatasi panjang", () => {
    expect(parseQ("  bu%di_  \\ x ")).toBe("budi x");
    expect(parseQ(undefined)).toBe("");
    expect(parseQ("a".repeat(100))).toHaveLength(60);
  });
});

describe("phoneQuery", () => {
  it("mengubah 08xx menjadi 628xx dan mengabaikan teks biasa", () => {
    expect(phoneQuery("0812-345")).toBe("62812345");
    expect(phoneQuery("+62812")).toBe("62812");
    expect(phoneQuery("budi")).toBeNull();
  });
});

describe("matchesAll", () => {
  const f = ["Andi Pratama", "6281234500", "A1", "Kos Melati"];
  it("kosong = cocok semua; semua kata harus ada", () => {
    expect(matchesAll("", f)).toBe(true);
    expect(matchesAll("andi melati", f)).toBe(true);
    expect(matchesAll("andi mawar", f)).toBe(false);
  });
  it("nomor 08xx cocok dengan 628xx", () => {
    expect(matchesAll("0812345", f)).toBe(true);
    expect(matchesAll("0899", f)).toBe(false);
  });
});
