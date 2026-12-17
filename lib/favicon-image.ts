import sharp from "sharp";

const size = 128;
const circle = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128"><circle cx="64" cy="64" r="63" fill="#fff"/></svg>',
);

export async function circleFavicon(source: Buffer) {
  const mark = await sharp(source).trim({ threshold: 10 }).resize(108, 108, {
    fit: "contain",
    background: { r: 0, g: 0, b: 0, alpha: 0 },
  }).linear([0.82, 0.82, 0.82, 1], [0, 0, 0, 0]).sharpen({ sigma: 0.7 }).png().toBuffer();
  const composed = await sharp(circle).resize(size, size).composite([{ input: mark, gravity: "centre" }]).png().toBuffer();
  const png = await sharp(composed).composite([{ input: circle, blend: "dest-in" }]).png().toBuffer();
  return new Uint8Array(png);
}
