// Bundles alphaTab's font and soundfont with the app (no CDN at runtime).
import { cpSync, mkdirSync } from 'node:fs';
const src = 'node_modules/@coderline/alphatab/dist';
mkdirSync('public/alphatab/font', { recursive: true });
mkdirSync('public/alphatab/soundfont', { recursive: true });
for (const f of ['Bravura.woff2', 'Bravura.woff', 'Bravura-OFL.txt']) cpSync(`${src}/font/${f}`, `public/alphatab/font/${f}`);
cpSync(`${src}/soundfont/sonivox.sf2`, 'public/alphatab/soundfont/sonivox.sf2');
cpSync(`${src}/soundfont/LICENSE`, 'public/alphatab/soundfont/LICENSE');
