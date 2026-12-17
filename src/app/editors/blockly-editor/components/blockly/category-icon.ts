import type { utils } from 'blockly';
import { libraryIcon } from '../library-icon';

// Each pair is the outline and the accent on a 24-unit grid. Match the glyph,
// not the translated category label, so extensions can use the same artwork.
type Glyph = readonly [outline: string, accent: string];
const glyphs: Record<string, Glyph> = {
  'fa-microchip': [
    'M8 5h8q3 0 3 3v8q0 3-3 3H8q-3 0-3-3V8q0-3 3-3ZM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3',
    'M10 10h4v4h-4z',
  ],
  'fa-arrow-right-arrow-left': ['M3 7h17m-3.5-3.5L20 7l-3.5 3.5', 'M21 17H4m3.5-3.5L4 17l3.5 3.5'],
  'fa-split': ['M3 12h3c6 0 5-6 10-6h5m-3-3 3 3-3 3', 'M10 13c2 2 3 5 6 5h5m-3-3 3 3-3 3'],
  'fa-arrows-repeat': ['M3 13V9a3 3 0 0 1 3-3h12m-3-3 3 3-3 3', 'M21 11v4a3 3 0 0 1-3 3H6m3 3-3-3 3-3'],
  'fa-calculator': ['M3 7h7M6.5 3.5v7M4 15l5 5m0-5-5 5', 'M14 7h7m-7 8h7m-7 4.5h7'],
  'fa-value-absolute': ['M6 3H4v18h2M18 3h2v18h-2', 'm9 9 6 6m0-6-6 6'],
  'fa-function': ['M4 10h9M3 21h1c2 0 3-1 3.5-4L9 7q.6-4 4-4h1', 'm14 13 6 6m0-6-6 6'],
  'fa-layer-group': ['m2 7 10-5 10 5-10 5z', 'm3 12 9 4.5 9-4.5M3 17l9 4.5 9-4.5'],
  'fa-input-text': ['M3 8V5h12v3M9 5v14m-3 0h6', 'M18 4h3m-1.5 0v16M18 20h3'],
  'string': [
    'M6 4h12q3 0 3 3v7q0 3-3 3h-7l-6 4v-4q-2-.5-2-3V7q0-3 3-3Z',
    'M8 10.5h.01M12 10.5h.01M16 10.5h.01',
  ],
  'fa-timer': ['M20 13.5a8 8 0 1 1-16 0 8 8 0 1 1 16 0ZM10 2h4m4.5 6 2-2', 'M12 9v5l3 1.5'],
  'fa-clock': ['M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0Z', 'M12 6.5V12l3.5 2'],
  'fa-code': ['m7 7-5 5 5 5M17 7l5 5-5 5', 'm14 4-4 16'],
  'fa-flag-pennant': ['M5 21V3', 'M5 4h14l-3 4.5 3 4.5H5'],
  'fa-database': [
    'M4 6a8 3.5 0 1 1 16 0 8 3.5 0 1 1-16 0Zm0 0v12a8 3.5 0 0 0 16 0V6',
    'M4 12a8 3.5 0 0 0 16 0',
  ],
  'fa-wifi': ['M2 8a15 15 0 0 1 20 0M5.5 12a10 10 0 0 1 13 0', 'M9 16q3-2.5 6 0M12 20h.01'],
  'fa-ethernet': [
    'M3 9h4V6h2V3h6v3h2v3h4v11H3Z',
    'M8 16v4m4-4v4m4-4v4',
  ],
  'icon-a-8x8lattice': [
    'M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2Z',
    'M8 8h.01M12 8h.01M16 8h.01M8 12h.01M12 12h.01M16 12h.01M8 16h.01M12 16h.01M16 16h.01',
  ],
  'icon-oled12864': [
    'M5 4h14q3 0 3 3v10q0 3-3 3H5q-3 0-3-3V7q0-3 3-3Z',
    'M6 15h2l3-6 3 5 2-3h2',
  ],
  'icon-motor': ['M18 12a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0Zm0 0h4', 'm7 14.5 1-5 2.5 3 2.5-3 1 5'],
  'fa-display': ['M5 4h14q2 0 2 2v8q0 2-2 2H5q-2 0-2-2V6q0-2 2-2Z', 'M12 16v4m-5 0h10'],
};
const moduleGlyph: Glyph = ['m12 2 9 5v10l-9 5-9-5V7z', 'm3 7 9 5 9-5m-9 5v10'];

function drawGlyph([outline, accent]: Glyph): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  for (const d of [outline, accent]) {
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', d);
    svg.appendChild(path);
  }
  return svg;
}

export function createCategoryIcon(category: utils.toolbox.CategoryInfo): HTMLDivElement {
  const box = document.createElement('div');
  box.className = 'tbc-icon-box';
  box.setAttribute('aria-hidden', 'true');

  const icon = libraryIcon(category['icon']);
  const key = icon.split(' ')[1];
  // The core string library has no icon in its toolbox definition.
  const isStringLibrary = !icon && 'contents' in category &&
    category.contents?.some(item => item['type'] === 'string_create');
  const glyph = isStringLibrary ? glyphs['string'] : glyphs[key];
  if (icon && !glyph) {
    const font = document.createElement('i');
    font.className = icon.replace(/^fa-(light|thin) /, 'fa-regular ');
    box.appendChild(font);
  }
  box.appendChild(drawGlyph(glyph ?? moduleGlyph));
  return box;
}
