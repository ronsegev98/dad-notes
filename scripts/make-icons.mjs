// Renders public/icon.svg into the PNG sizes phones and Windows need.
import sharp from "sharp";
import { readFileSync } from "node:fs";

const svg = readFileSync(new URL("../public/icon.svg", import.meta.url));
const out = (name) => new URL(`../public/${name}`, import.meta.url).pathname;

await sharp(svg).resize(192, 192).png().toFile(out("icon-192.png"));
await sharp(svg).resize(512, 512).png().toFile(out("icon-512.png"));
await sharp(svg).resize(180, 180).png().toFile(out("icon-180.png"));
// Maskable: Android may crop to a circle, so shrink the artwork into the safe zone.
const inner = await sharp(svg).resize(400, 400).png().toBuffer();
await sharp({ create: { width: 512, height: 512, channels: 4, background: "#1f5f8b" } })
  .composite([{ input: inner, top: 56, left: 56 }])
  .png()
  .toFile(out("icon-maskable-512.png"));
console.log("Icons written to public/");
