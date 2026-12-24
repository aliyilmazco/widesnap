import { describe, expect, it } from "vitest";
import { blobToDataUrl } from "@/shared/dataUrl";

describe("blobToDataUrl", () => {
  it("converts a blob into a data URL without FileReader", async () => {
    const blob = new Blob(["hello"], { type: "text/plain" });

    await expect(blobToDataUrl(blob)).resolves.toBe("data:text/plain;base64,aGVsbG8=");
  });

  it("falls back to application/octet-stream when the blob has no type", async () => {
    const blob = new Blob(["x"]);

    await expect(blobToDataUrl(blob)).resolves.toBe("data:application/octet-stream;base64,eA==");
  });

  it("round-trips payloads larger than one encoding chunk", async () => {
    const bytes = new Uint8Array(0x8000 + 5);
    for (let index = 0; index < bytes.length; index++) {
      bytes[index] = index % 256;
    }

    const dataUrl = await blobToDataUrl(new Blob([bytes], { type: "application/octet-stream" }));
    const encodedPayload = dataUrl.slice(dataUrl.indexOf(",") + 1);
    const binary = atob(encodedPayload);
    const roundTripped = Uint8Array.from(binary, (character) => character.charCodeAt(0));

    expect(roundTripped).toEqual(bytes);
  });
});
