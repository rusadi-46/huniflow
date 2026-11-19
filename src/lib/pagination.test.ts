import { describe, expect, it } from "vitest";
import { pageInfo, pageWindow, parsePage } from "./pagination";

describe("pagination", () => {
  it("parsePage menolak nilai tidak valid", () => {
    expect(parsePage(undefined)).toBe(1);
    expect(parsePage("abc")).toBe(1);
    expect(parsePage("-4")).toBe(1);
    expect(parsePage("3")).toBe(3);
  });
  it("pageInfo menjepit halaman dan menghitung rentang", () => {
    expect(pageInfo(0, 1, 10)).toMatchObject({ pages: 1, from: 0, to: 0, offset: 0 });
    expect(pageInfo(25, 2, 10)).toMatchObject({ page: 2, pages: 3, offset: 10, from: 11, to: 20 });
    expect(pageInfo(25, 99, 10)).toMatchObject({ page: 3, offset: 20, from: 21, to: 25 });
  });
  it("pageWindow memberi elipsis", () => {
    expect(pageWindow(1, 3)).toEqual([1, 2, 3]);
    expect(pageWindow(5, 10)).toEqual([1, null, 4, 5, 6, null, 10]);
    expect(pageWindow(2, 10)).toEqual([1, 2, 3, null, 10]);
  });
});
