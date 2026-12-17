import sharp from "sharp";

const size = 128;
const circle = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128"><circle cx="64" cy="64" r="63" fill="#fff"/></svg>',
);

export async function circleFavicon(source: Buffer) {
  const mark = await sharp(source).resize(86, 86, {
    fit: "contain",
    background: { r: 0, g: 0, b: 0, alpha: 0 },
  }).png().toBuffer();
  const png = await sharp(circle).resize(size, size).composite([{ input: mark, gravity: "centre" }]).png().toBuffer();
  return new Uint8Array(png);
}
