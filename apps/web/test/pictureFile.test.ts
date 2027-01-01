import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fitWithin, pictureText, MOST_PIXELS, SEND_AS_IS } from "../lib/pictureFile";

const MB = 1024 * 1024;
const picture = (type: string, bytes: number) =>
  new File([new Uint8Array(bytes)], "p", { type }) as File;

// What the canvas was asked for, and what it hands back.
let drawn: { w: number; h: number; type: string } | null = null;
let made: Blob | null = null;

beforeEach(() => {
  drawn = null;
  made = new Blob([new Uint8Array(1000)], { type: "image/jpeg" });
  vi.stubGlobal(
    "FileReader",
    class {
      result = "";
      error = null;
      onload = () => {};
      async readAsDataURL(b: Blob) {
        this.result = `data:${b.type};base64,${Buffer.from(await b.arrayBuffer()).toString("base64")}`;
        this.onload();
      }
    },
  );
  vi.stubGlobal("createImageBitmap", async () => ({ width: 4032, height: 3024, close() {} }));
  vi.stubGlobal("document", {
    createElement: () => {
      const canvas = {
        width: 0,
        height: 0,
        getContext: () => ({ drawImage() {} }),
        toBlob(done: (b: Blob | null) => void, type: string) {
          drawn = { w: canvas.width, h: canvas.height, type };
          done(made);
        },
      };
      return canvas;
    },
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("a picture on its way to the server", () => {
  it("fits the longest side, and is never made larger", () => {
    expect(fitWithin(4032, 3024)).toEqual({ w: MOST_PIXELS, h: 1536 });
    expect(fitWithin(3024, 4032)).toEqual({ w: 1536, h: MOST_PIXELS });
    expect(fitWithin(800, 600)).toEqual({ w: 800, h: 600 });
    expect(fitWithin(10_000, 2)).toEqual({ w: MOST_PIXELS, h: 1 });
  });

  it("a small one goes as it is", async () => {
    const r = await pictureText(picture("image/png", 2000), 4);
    expect(r.why).toBe("");
    expect(r.image.startsWith("data:image/png;base64,")).toBe(true);
    expect(drawn).toBeNull();
  });

  it("a phone's photo, over what the page takes, is made smaller and goes", async () => {
    const r = await pictureText(picture("image/jpeg", 9 * MB), 4);
    expect(r.why).toBe("");
    expect(drawn).toEqual({ w: 2048, h: 1536, type: "image/jpeg" });
    expect(r.image.length).toBeLessThan(2000);
  });

  it("what may be see-through isn't made a JPEG", async () => {
    await pictureText(picture("image/png", SEND_AS_IS + 1), 4);
    expect(drawn?.type).toBe("image/webp");
  });

  it("a GIF is left alone, and told its size when it's too big", async () => {
    expect((await pictureText(picture("image/gif", 2 * MB), 4)).image).toContain("image/gif");
    expect(await pictureText(picture("image/gif", 5 * MB), 4)).toEqual({
      image: "",
      why: "That picture is over 4 MB.",
    });
    expect(drawn).toBeNull();
  });

  it("where a browser can't make it smaller it goes as it is, if it fits", async () => {
    vi.stubGlobal("createImageBitmap", async () => {
      throw new Error("no");
    });
    expect((await pictureText(picture("image/jpeg", 2 * MB), 4)).image).toContain("image/jpeg");
    expect((await pictureText(picture("image/jpeg", 9 * MB), 4)).why).toBe(
      "That picture is over 4 MB.",
    );
  });

  it("nothing else is taken for a picture", async () => {
    for (const type of ["image/svg+xml", "image/heic", "application/pdf", ""])
      expect((await pictureText(picture(type, 100), 4)).why).toMatch(/PNG, JPEG, WebP or GIF/);
  });
});
