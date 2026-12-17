import { ChangeDetectionStrategy, Component, Input } from '@angular/core';

// Hand-drawn on a shared 24-unit grid.
type SymbolPaths = [stroke: string, fill?: string, weight?: number];
const symbols: Record<string, SymbolPaths> = {
  menu: ['M3.5 5.5h17m-17 6.5h17m-17 6.5h11'],
  'project-list': [
    'M2.5 12V6q0-2 2-2H9l2.5 2.5h7q2 0 2 2V10M2.5 18l1.6-6.4q.35-1.6 2-1.6h14q2 0 1.5 2l-1.5 6q-.5 2-2.5 2H4.5q-2 0-2-2Z',
    'M3 19l2-9h17l-3 10H3Z',
  ],
  'project-new': ['M11 21H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7l6 6v2M13 3v4a2 2 0 0 0 2 2h4M17 13v8m-4-4h8', 'M13 3v6h6Z'],
  'project-import': ['M3 14v4a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-4M12 3v12m-5-5 5 5 5-5'],
  'project-save': ['M5 3h11l5 5v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM8 3v6h7V3M7 21v-6q0-2 2-2h6q2 0 2 2v6','M8 3h7v6H8Z'],
  'blockly-svg-export': ['M13 4H6q-3 0-3 3v11q0 3 3 3h11q3 0 3-3v-7M4 17l5-5 4 4 2-2 5 5M16 3h5v5m0-5-8 8','M4 17l5-5 4 4 2-2 5 5-2 2H5Z'],
  'project-close': ['M11 20H5q-3 0-3-3V7q0-3 3-3h4l2.5 2.5H19q3 0 3 3V11M3 10h18M15 15l6 6m0-6-6 6'],
  'iot-development-open': ['M8 17H7A4.5 4.5 0 0 1 6 8.1a6.3 6.3 0 0 1 12.3 1.2A4 4 0 0 1 18 17h-2M8 12q4-3.5 8 0m-6 3q2-1.7 4 0m-2 3.5v.2'],
  'settings-open': [
    'M10 2h4l.55 2.6 2.5 1.45 2.55-.8 2 3.5-2 1.8v2.9l2 1.8-2 3.5-2.55-.8-2.5 1.45L14 22h-4l-.55-2.6-2.5-1.45-2.55.8-2-3.5 2-1.8v-2.9l-2-1.8 2-3.5 2.55.8 2.5-1.45ZM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0Z',
  ],
  help: ['M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0ZM9 9a3 3 0 1 1 4.5 2.6q-1.5.9-1.5 2.2M12 17.5h.01'],
  'user-logout': ['M10 3H6q-3 0-3 3v12q0 3 3 3h4M9 12h12m-4.5-4.5L21 12l-4.5 4.5'],
  'browser-open': ['M13 4H6q-3 0-3 3v11q0 3 3 3h11q3 0 3-3v-7M15 3h6v6m0-6L10 14'],
  'code-viewer': ['M7 6.8 2 12l5 5.2M17 6.8l5 5.2-5 5.2M14 4l-4 16'],
  'lib-manager': ['M2 4h4v16H2zM9.5 4h3.5v16H9.5zM16 5l3.3-.8 3 15-3.3.8Z', 'M2 4h4v16H2z'],
  'agent-connection': [
    'M10.3 5.7H8a6 6 0 0 0-6 6V15a6 6 0 0 0 6 6h6.5a6 6 0 0 0 6-6v-2.2M8 12v2.6m6-2.6v2.6' +
    'M18 1.7Q18.6 5.4 22.3 6 18.6 6.6 18 10.3 17.4 6.6 13.7 6 17.4 5.4 18 1.7Z',
  ],
  'serial-monitor': ['M2.5 10v4M7.25 6v12M12 2.5v19M16.75 8v8M21.5 10.5v3', '', 3],
  'user-center': [
    'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM14.8 8.9a2.8 2.8 0 1 1-5.6 0 2.8 2.8 0 1 1 5.6 0ZM5.2 19.2c1.7-5.1 11.9-5.1 13.6 0',
    'M5.2 19.2c1.7-5.1 11.9-5.1 13.6 0a10 10 0 0 1-13.6 0Z',
  ],
  sun: [
    'M16.8 12a4.8 4.8 0 1 1-9.6 0 4.8 4.8 0 1 1 9.6 0ZM12 1.5v2m0 17v2M1.5 12h2m17 0h2M4.6 4.6 6 6m12 12 1.4 1.4m-14.8 0L6 18M18 6l1.4-1.4',
    'M16.8 12a4.8 4.8 0 1 1-9.6 0 4.8 4.8 0 1 1 9.6 0Z',
  ],
  moon: ['M9.8 2.4A9.8 9.8 0 1 0 21.6 14a8.6 8.6 0 0 1-11.8-11.6ZM17.5 3q.4 2.3 2.7 2.7-2.3.4-2.7 2.7-.4-2.3-2.7-2.7 2.3-.4 2.7-2.7Z'],
  compile: ['M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM7.4 12l3.1 3.1 6.2-6.4'],
  upload: ['M5.5 5.4c0-1.8 1.6-2.6 3.1-1.7l11 6.7c1.4.9 1.4 2.3 0 3.2l-11 6.7c-1.5.9-3.1.1-3.1-1.7Z'],
  doing: ['M21.5 12a9.5 9.5 0 1 1-9.5-9.5'],
  done: ['M4 12.5 9 17.5 20 6.5'],
  error: ['M6 6l12 12M18 6 6 18'],
  warn: ['M10.2 4.5q1.8-3.3 3.6 0l8 13.5q1 2.5-2 2.5H4.2q-3 0-2-2.5ZM12 9v5m0 3h.01'],
  more: ['M4 12h.1m7.9 0h.1m7.9 0h.1', '', 3.6],
  down: ['m5.5 9 6.5 6.5L18.5 9'],
  port: ['M8 2.5v5m8-5v5M4.5 7.5h15v4a7.5 7.5 0 0 1-15 0Zm7.5 11.5v2.5','M4.5 7.5h15v4a7.5 7.5 0 0 1-15 0Z'],
  'request-web-serial-port': ['M12 4v16M4 12h16'],
  sliders: ['M3 7h3m5 0h10M3 17h10m5 0h3M11 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0ZM18 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0Z'],
  project: ['m3 7 9-5 9 5-9 5Zm0 5 9 5 9-5M3 17l9 5 9-5','m3 7 9-5 9 5-9 5Z'],
};

@Component({
  selector: 'app-toolbar-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true' },
  template: `
    @if (paths; as glyph) {
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
        stroke-linecap="round" stroke-linejoin="round" focusable="false">
        @if (glyph[1]) {
          <path [attr.d]="glyph[1]" fill="currentColor" stroke="none" opacity=".16"/>
        }
        @if (glyph[0]) {
          <path [attr.d]="glyph[0]" [attr.stroke-width]="glyph[2]"/>
        }
      </svg>
    } @else {
      <i [class]="fallback"></i>
    }
  `,
  styles: [`
    :host { display: inline-grid; place-items: center; flex: none; width: 1em; height: 1em; pointer-events: none; }
    svg { stroke-width: var(--toolbar-stroke, 2); width: 100%; height: 100%; display: block; }
  `],
})
export class ToolbarIconComponent {
  @Input() name = '';
  @Input() fallback = '';
  get paths(): SymbolPaths | undefined {
    return symbols[this.name];
  }
}
