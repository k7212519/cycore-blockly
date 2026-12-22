import { Pipe, PipeTransform } from '@angular/core';
import { svgIcons } from './library-icons.generated';

// Share pending loads across cards. Keep the default artwork visible until the SVG is available.
const masks = new Map<string, Promise<string | null>>();

@Pipe({ name: 'libraryIconMask' })
export class LibraryIconMaskPipe implements PipeTransform {
  transform(icon: string): Promise<string | null> | null {
    if (!svgIcons.has(icon)) return null;
    let mask = masks.get(icon);
    if (!mask) {
      const url = 'library-icons/' + icon.replace(' ', '-') + '.svg';
      mask = fetch(url)
        .then(response => response.ok ? response.text() : '')
        .then(svg => {
          if (!svg.includes('<svg')) throw new Error('Missing library SVG');
          return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
        })
        .catch(() => {
          masks.delete(icon);
          return null;
        });
      masks.set(icon, mask);
    }
    return mask;
  }
}
