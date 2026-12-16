const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

export function isSupportedRaster(bytes: Buffer) {
  return (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) ||
    bytes.subarray(0, 8).equals(pngSignature) ||
    (bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP");
}
