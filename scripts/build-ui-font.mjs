import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import subsetFont from 'subset-font';
import less from 'less';
import postcss from 'postcss';

const root = fileURLToPath(new URL('../', import.meta.url));
const source = readFileSync(join(root, 'scripts/fonts/MiSans-Regular.woff2'));
const output = join(root, 'src/MiSans-UI.woff2');

// Include printable ASCII even when a particular character occurs only in user input.
const chars = new Set(Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)));

const authChars = new Set(chars);
const iconNames = new Set();
const animations = new Set();
const authDir = join(root, 'src/app/auth');

function collect(path) {
  const raw = readFileSync(path, 'utf8');
  const text = path.endsWith('.json') ? JSON.stringify(JSON.parse(raw)) : raw;
  for (const icon of text.match(/\bfa-[a-z0-9-]+/g) ?? []) iconNames.add(icon);
  for (const name of text.match(/\banimate__[\w-]+/g) ?? []) animations.add(name);
  if (path.startsWith(authDir)) {
    for (const ch of text) if (ch > '~') authChars.add(ch);
  }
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

// Don't ship account glyphs a second time when opening the workspace.
for (const ch of authChars) chars.delete(ch);
const font = await subsetFont(source, [...chars].sort().join(''), {
  targetFormat: 'woff2',
  preserveNameIds: [0, 13, 14],
});
writeFileSync(output, font);
console.log(`MiSans UI: ${chars.size} requested characters, ${source.length} -> ${font.length} bytes`);

// The narrower faces take precedence. Dynamic icons outside the collected
// ranges still fall back to the full faces declared in Font Awesome's CSS.
let faces = `@mixin faces {
  @font-face {
    font-family: "MiSans UI";
    src: url("./MiSans-UI.woff2") format("woff2");
    font-display: swap;
  }
`;
async function addSubset(input, filename, family, weight, glyphs, display) {
  const text = [...glyphs].sort().join('');
  const ranges = [...text].map(ch => 'U+' + ch.codePointAt(0).toString(16)).join(',');
  const subset = await subsetFont(input, text, { targetFormat: 'woff2', preserveNameIds: [0, 13, 14] });
  writeFileSync(join(root, 'src', filename), subset);
  faces += `  @font-face {
    font-family: "${family}";
    font-weight: ${weight};
    src: url("./${filename}") format("woff2");
    font-display: ${display};
    unicode-range: ${ranges};
  }
`;
}
await addSubset(source, 'MiSans-Auth.woff2', 'MiSans UI', 400, authChars, 'swap');

const awesome = join(root, 'public/fonts/fontawesome6');
const css = readFileSync(join(awesome, 'css/fontawesome.min.css'), 'utf8');
const icons = new Set();
// Font Awesome 6 groups aliases into one rule, e.g. .fa-remove:before,.fa-xmark:before.
for (const [, selectors, hex] of css.matchAll(/((?:\.fa-[\w-]+:before,?)+)\{content:"\\([\da-f]+)"\}/gi)) {
  if (selectors.match(/fa-[\w-]+/g).some(name => iconNames.has(name))) {
    icons.add(String.fromCodePoint(parseInt(hex, 16)));
  }
}
if (!icons.size) throw new Error('No Font Awesome glyphs found in the UI');
for (const [style, weight] of [['light', 300], ['regular', 400], ['solid', 900]]) {
  const input = readFileSync(join(awesome, `webfonts/fa-${style}-${weight}.woff2`));
  await addSubset(input, `fa-ui-${weight}.woff2`, 'Font Awesome 6 Pro', weight, icons, 'block');
}
writeFileSync(join(root, 'src/_ui-fonts.scss'), faces + '}\n');

// Public account screens only use the base styles and NzMessage.
const zorro = join(root, 'node_modules/ng-zorro-antd');
mkdirSync(join(root, 'public/themes'), { recursive: true });
for (const theme of ['dark', 'light']) {
  const entry = theme === 'dark' ? 'ng-zorro-antd.dark.less' : 'ng-zorro-antd.less';
  const filename = join(zorro, entry);
  const styles = readFileSync(filename, 'utf8').replace('./components.less', './message/style/entry.less');
  const { css } = await less.render(styles, { filename, math: 'always' });
  writeFileSync(join(root, `public/themes/auth-${theme}.css`), css);
}

// Retain the library's base rules, reduced-motion styles and prefixed keyframes.
const animationCss = postcss.parse(readFileSync(join(root, 'node_modules/animate.css/animate.min.css'), 'utf8'));
animationCss.walkAtRules(/keyframes$/, rule => {
  if (!animations.has('animate__' + rule.params)) rule.remove();
});
animationCss.walkRules(rule => {
  if (rule.selector.startsWith('.animate__') && !rule.selector.startsWith('.animate__animated')
      && !animations.has(rule.selector.slice(1))) rule.remove();
});
writeFileSync(join(root, 'src/ui-animations.css'), animationCss.toString());
