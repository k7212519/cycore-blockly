// Legacy iconfont names absent from the bundled font.
const legacyIcons: Record<string, string> = {
  sensor: 'sensor', display: 'display', imu: 'cube', time: 'timer', led: 'lightbulb',
  keyboard: 'keyboard', wifi: 'wifi', clock: 'clock', relay: 'toggle-on', knob: 'dial',
  light: 'sun', vibration: 'waveform', connection: 'link', rfid: 'nfc-signal',
  heart: 'heart-pulse', accelerometer: 'gauge-high', radio: 'radio', robot: 'robot',
  ultrasonic: 'signal-stream', joystick: 'joystick', temperature: 'temperature-half',
  gps: 'location-crosshairs', location: 'location-dot', gesture: 'hand', compass: 'compass',
  shield: 'shield', navigation: 'location-arrow', serial: 'arrow-right-arrow-left',
  music: 'music', fingerprint: 'fingerprint', scale: 'weight-scale', sdcard: 'sd-card', radar: 'radar'
};

export function libraryIcon(value: unknown): string {
  const icon = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
  const legacy = /^iconfont icon-([a-zA-Z0-9-]+)$/.exec(icon);
  if (legacy) {
    const alias = legacyIcons[legacy[1]];
    return alias ? `fa-light fa-${alias}` : icon;
  }
  if (icon.endsWith(' fa-bluetooth')) return 'fa-brands fa-bluetooth';
  return /^(?:fa[a-z]*|fa-[a-z-]+) fa-[a-z0-9-]+$/.test(icon) ? icon : '';
}
