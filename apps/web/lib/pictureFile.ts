// A picture on its way to the server. A phone's photo is 3 to 12 MB, and the
// server keeps none of them more than a couple of thousand pixels wide. A large
// one is made smaller here first: it goes up in a second or two, and whatever
// the phone wrote inside it (where it was taken) stays behind.

/** The longest side sent: the most any page's pictures are kept at. */
export const MOST_PIXELS = 2048;
/** Small enough to go as it is. */
export const SEND_AS_IS = 700 * 1024;

/** What the server takes. SVG is left out on purpose: it can carry script. */
const TAKEN = /^image\/(png|jpe?g|webp|gif)$/;

/** A picture's size when its longest side may be `most`. Never larger than it was. */
export function fitWithin(w: number, h: number, most = MOST_PIXELS): { w: number; h: number } {
  const k = Math.min(1, most / Math.max(w, h, 1));
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

function asText(blob: Blob): Promise<string> {
  return new Promise((done, fail) => {
    const r = new FileReader();
    r.onload = () => done(String(r.result || ""));
    r.onerror = () => fail(r.error);
    r.readAsDataURL(blob);
  });
}

async function smaller(file: File): Promise<Blob | null> {
  // The right way up: a phone writes which way it was held beside the picture,
  // and that note doesn't come through the canvas.
  const picture = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const { w, h } = fitWithin(picture.width, picture.height);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ink = canvas.getContext("2d");
    if (!ink) return null;
    ink.drawImage(picture, 0, 0, w, h);
    // WebP keeps what's see-through. A browser that can't write one hands back
    // a PNG, which is only used when it came out smaller.
    const type =
      file.type === "image/png" || file.type === "image/webp" ? "image/webp" : "image/jpeg";
    return await new Promise((done) => canvas.toBlob(done, type, 0.9));
  } finally {
    picture.close();
  }
}

/**
 * The picture as text, for a JSON body: made smaller when it's large, else as
 * it is. `mostMb` is what the route takes. When it can't be sent, `why` is the
 * reason in words and `image` is empty.
 */
export async function pictureText(
  file: File,
  mostMb: number,
): Promise<{ image: string; why: string }> {
  const no = (why: string) => ({ image: "", why });
  if (!TAKEN.test(file.type)) return no("Use a PNG, JPEG, WebP or GIF picture.");
  let send: Blob = file;
  // A GIF moves, and a canvas keeps one frame of it.
  if (file.size > SEND_AS_IS && file.type !== "image/gif") {
    const small = await smaller(file).catch(() => null);
    if (small && small.size < file.size) send = small;
  }
  if (send.size > mostMb * 1024 * 1024) return no(`That picture is over ${mostMb} MB.`);
  const image = await asText(send).catch(() => "");
  return image ? { image, why: "" } : no("That picture couldn't be read. Try another.");
}
