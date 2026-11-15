import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

// BrandMark remains the source of truth for the symbol used in the app.
const root = fileURLToPath(new URL("../", import.meta.url));
const publicDir = `${root}public`;
const brandDir = `${publicDir}/brand`;
await mkdir(brandDir, { recursive: true });
const component = await readFile(`${root}src/components/BrandMark.tsx`, "utf8");
const paths = component.slice(component.indexOf("<path"), component.indexOf("</svg>"))
  .replaceAll("strokeWidth", "stroke-width")
  .replaceAll("strokeLinecap", "stroke-linecap");
const symbol = (color: string) => `<g color="${color}">${paths}</g>`;
const svg = (width: number, height: number, body: string, viewBox = `0 0 ${width} ${height}`) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${viewBox}" fill="none">${body}</svg>\n`;
const save = (name: string, data: string | Buffer) => writeFile(`${publicDir}/${name}`, data);
const png = (source: string, size: number) => sharp(Buffer.from(source)).resize(size, size).png().toBuffer();

for (const [name, color] of [["purple", "#7c5cff"], ["white", "#ffffff"], ["ink", "#17171a"]]) {
  await save(`brand/mark-${name}.svg`, svg(512, 512, symbol(color), "0 0 32 32"));
  await save(`brand/logo-${name}.svg`, svg(350, 72,
    `<g transform="translate(0 4) scale(2)">${symbol(color)}</g><text x="80" y="49" fill="${color}" font-family="Inter,Arial,sans-serif" font-size="42" font-weight="650" letter-spacing="-1.8">Oxymind</text>`));
}
await save("brand/mark-purple.png", await png(svg(1024, 1024, symbol("#7c5cff"), "0 0 32 32"), 1024));

const icon = svg(512, 512,
  `<rect width="512" height="512" rx="112" fill="#7c5cff"/><g transform="translate(48 48) scale(13)">${symbol("#ffffff")}</g>`);
await save("brand/app-icon.svg", icon);
await save("favicon.svg", svg(64, 64,
  `<rect width="64" height="64" rx="14" fill="#7c5cff"/><g transform="translate(4 4) scale(1.75)">${symbol("#ffffff")}</g>`));
for (const size of [16, 32, 48]) {
  await save(`favicon-${size}x${size}.png`, await png(await readFile(`${publicDir}/favicon.svg`, "utf8"), size));
}
for (const size of [192, 512]) await save(`icon-${size}.png`, await png(icon, size));
// A maskable icon has an opaque full-bleed background and artwork in its safe zone.
const maskable = svg(512, 512,
  `<rect width="512" height="512" fill="#7c5cff"/><g transform="translate(96 96) scale(10)">${symbol("#ffffff")}</g>`);
await save("icon-maskable-512.png", await png(maskable, 512));
await save("apple-touch-icon.png", await png(maskable, 180));
await save("brand/app-icon-1024.png", await png(icon, 1024));

// ICO directory containing PNG entries for modern browsers and desktop tooling.
const sizes = [16, 32, 48];
const frames = await Promise.all(sizes.map((size) => readFile(`${publicDir}/favicon-${size}x${size}.png`)));
const header = Buffer.alloc(6 + frames.length * 16);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(frames.length, 4);
let offset = header.length;
frames.forEach((frame, index) => {
  const entry = 6 + index * 16;
  header[entry] = sizes[index];
  header[entry + 1] = sizes[index];
  header.writeUInt16LE(1, entry + 4);
  header.writeUInt16LE(32, entry + 6);
  header.writeUInt32LE(frame.length, entry + 8);
  header.writeUInt32LE(offset, entry + 12);
  offset += frame.length;
});
await save("favicon.ico", Buffer.concat([header, ...frames]));

await save("brand/connection-pattern.svg", svg(192, 192,
  `<path d="M0 96h48c32 0 16-48 48-48h96M48 96c32 0 16 48 48 48h96" stroke="#7c5cff" stroke-opacity=".18" stroke-width="2"/><g fill="#a78bfa" fill-opacity=".5"><circle cx="48" cy="96" r="4"/><circle cx="144" cy="48" r="4"/><circle cx="144" cy="144" r="4"/></g>`));

const card = svg(1200, 630, `
  <defs><radialGradient id="glow"><stop stop-color="#7c5cff" stop-opacity=".24"/><stop offset="1" stop-color="#17171a" stop-opacity="0"/></radialGradient></defs>
  <rect width="1200" height="630" fill="#17171a"/>
  <ellipse cx="940" cy="315" rx="460" ry="430" fill="url(#glow)"/>
  <g transform="translate(72 70)"><rect width="72" height="72" rx="19" fill="#7c5cff"/><g transform="translate(8 8) scale(1.75)">${symbol("#ffffff")}</g></g>
  <text x="164" y="118" fill="#f4f4f5" font-family="Inter,Arial,sans-serif" font-size="36" font-weight="600" letter-spacing="-1">Oxymind</text>
  <text x="72" y="279" fill="#f4f4f5" font-family="Inter,Arial,sans-serif" font-size="66" font-weight="700" letter-spacing="-2.5">Room to think.</text>
  <text x="76" y="335" fill="#a0a0ab" font-family="Inter,Arial,sans-serif" font-size="25">Connect ideas. See the bigger picture.</text>
  <rect x="76" y="490" width="148" height="36" rx="18" fill="#292335" stroke="#41315e"/>
  <text x="150" y="514" fill="#c4b5fd" font-family="Inter,Arial,sans-serif" font-size="16" text-anchor="middle">Mind mapping</text>
  <g stroke="#7c5cff" stroke-width="3" stroke-linecap="round">
    <path d="M850 315C925 315 895 173 970 173M850 315C925 315 895 457 970 457M850 315H1000"/>
    <path d="M1030 173c40 0 25-50 70-50M1030 457c40 0 25 50 70 50" opacity=".5"/>
  </g>
  <rect x="718" y="270" width="150" height="90" rx="24" fill="#7c5cff"/>
  <g transform="translate(761 283) scale(2)">${symbol("#ffffff")}</g>
  <g fill="#27222f" stroke="#67508e" stroke-width="2">
    <rect x="954" y="146" width="122" height="54" rx="16"/>
    <rect x="992" y="288" width="122" height="54" rx="16"/>
    <rect x="954" y="430" width="122" height="54" rx="16"/>
  </g>
  <g fill="#c4b5fd"><rect x="977" y="169" width="60" height="8" rx="4"/><rect x="1015" y="311" width="70" height="8" rx="4"/><rect x="977" y="453" width="50" height="8" rx="4"/></g>
  <g fill="#a78bfa"><circle cx="1100" cy="123" r="6"/><circle cx="1100" cy="507" r="6"/></g>
`);
await save("brand/social-card.svg", card);
await save("brand/social-card.png", await sharp(Buffer.from(card)).png().toBuffer());
console.log("Brand assets generated from src/components/BrandMark.tsx → public/");
