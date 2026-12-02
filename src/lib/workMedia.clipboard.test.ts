import { describe, expect, it } from "vitest";
import {
  collapseClipboardImageDuplicates,
  collectClipboardFiles,
  uniqueClipboardFilesBySize,
} from "./workMedia";

describe("collectClipboardFiles", () => {
  it("dedupes items+files with same size but different lastModified", () => {
    const a = new File([new Uint8Array(1200)], "image.png", {
      type: "image/png",
      lastModified: 0,
    });
    const b = new File([new Uint8Array(1200)], "blob", {
      type: "",
      lastModified: Date.now(),
    });
    // Simulate items then files both exposing the screenshot.
    const data = {
      items: [
        { kind: "file", type: "image/png", getAsFile: () => a },
      ] as unknown as DataTransferItemList,
      files: [b] as unknown as FileList,
    } as DataTransfer;

    const out = collectClipboardFiles(data);
    expect(out).toHaveLength(1);
    expect(out[0]?.type).toBe("image/png");
  });
});

describe("collapseClipboardImageDuplicates", () => {
  it("keeps one PNG when anonymous clipboard images differ in size", () => {
    const png = new File([new Uint8Array(2000)], "image.png", {
      type: "image/png",
    });
    const dib = new File([new Uint8Array(5000)], "image.bmp", {
      type: "image/bmp",
    });
    const out = collapseClipboardImageDuplicates([png, dib]);
    expect(out).toHaveLength(1);
    expect(out[0]?.type).toBe("image/png");
  });

  it("keeps distinctly named files", () => {
    const a = new File([new Uint8Array(10)], "a.png", { type: "image/png" });
    const b = new File([new Uint8Array(20)], "b.png", { type: "image/png" });
    expect(collapseClipboardImageDuplicates([a, b])).toHaveLength(2);
  });
});

describe("uniqueClipboardFilesBySize", () => {
  it("filters duplicate sizes", () => {
    const a = new File([new Uint8Array(8)], "a.png", { type: "image/png" });
    const b = new File([new Uint8Array(8)], "b.png", { type: "image/png" });
    expect(uniqueClipboardFilesBySize([a, b])).toHaveLength(1);
  });
});
