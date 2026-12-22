import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import subsetFont from 'subset-font';

const root = fileURLToPath(new URL('../', import.meta.url));
const source = readFileSync(join(root, 'scripts/fonts/MiSans-Regular.woff2'));
const output = join(root, 'src/MiSans-UI.woff2');

// Include printable ASCII even when a particular character occurs only in user input.
const chars = new Set(Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)));

function collect(path) {
  const raw = readFileSync(path, 'utf8');
  const text = path.endsWith('.json') ? JSON.stringify(JSON.parse(raw)) : raw;
  for (const ch of text) {
    if (ch > '~' && !/\p{Private_Use}/u.test(ch)) chars.add(ch);
  }
}

function scan(dir, pattern) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) scan(path, pattern);
    else if (pattern.test(entry.name) && !/\.(spec|test|d)\.ts$/.test(entry.name)) collect(path);
  }
}

scan(join(root, 'src'), /\.(html|ts|scss)$/);
scan(join(root, 'public/i18n'), /\.json$/);
for (const locale of ['zh-hans', 'zh-hant']) {
  collect(join(root, 'node_modules/blockly/msg', locale + '.js'));
}

const font = await subsetFont(source, [...chars].sort().join(''), {
  targetFormat: 'woff2',
  preserveNameIds: [0, 13, 14],
});
writeFileSync(output, font);
console.log(`MiSans UI: ${chars.size} requested characters, ${source.length} -> ${font.length} bytes`);
