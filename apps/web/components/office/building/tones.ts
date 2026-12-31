// The sky's top and horizon for how light and golden it is and what the
// weather is: the office window's own colours (../WeatherWindow.tsx), deeper at
// dusk and night, when the building is the bright thing in the picture.

type RGB = [number, number, number];
const hex = (h: string): RGB => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as RGB;
const mix = (a: RGB, b: RGB, t: number): RGB => a.map((x, i) => x + (b[i] - x) * t) as RGB;

export function skyTones(light: number, warm: number, cloud: number, fog: number) {
  const clear = 1 - cloud * 0.6;
  let top = mix(hex("#040814"), hex("#2f6dbe"), light);
  let low = mix(hex("#152744"), hex("#a9cbea"), light);
  top = mix(top, hex("#24306e"), warm * 0.6 * clear);
  low = mix(low, hex("#f08a55"), warm * 0.72 * clear);
  top = mix(top, mix(hex("#080b14"), hex("#5f6d80"), light), cloud * 0.8);
  low = mix(low, mix(hex("#1b2535"), hex("#a5b1bf"), light), cloud * 0.72);
  const veil = mix(hex("#25304a"), hex("#b7c2ce"), light);
  return { top: mix(top, veil, fog * 0.45), low: mix(low, veil, fog * 0.7) };
}
