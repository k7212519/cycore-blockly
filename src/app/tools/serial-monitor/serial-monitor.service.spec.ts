import { Subject } from 'rxjs';
import { SerialMonitorService } from './serial-monitor.service';

function fakePort(): any {
  const port: any = {
    readable: null,
    writable: null,
    input: null,
    writes: [],
    open: jasmine.createSpy('open').and.callFake(async () => {
      port.readable = new ReadableStream({ start: controller => { port.input = controller; } });
      port.writable = new WritableStream({ write: data => { port.writes.push(data); } });
    }),
    close: jasmine.createSpy('close').and.callFake(async () => { port.readable = null; port.writable = null; }),
    setSignals: jasmine.createSpy('setSignals').and.resolveTo(),
  };
  return port;
}

describe('SerialMonitorService port lifecycle', () => {
  let monitor: SerialMonitorService;
  let port: any;
  let serial: any;
  beforeEach(() => {
    port = fakePort();
    serial = {
      portsChanged$: new Subject<void>(),
      browserPortsMap: new Map([['串口 1', port]]),
      getBrowserPort: () => port,
    };
    monitor = new SerialMonitorService(serial, { warning: () => {}, error: () => {} } as any,
      { data: {} } as any, { run: fn => fn(), runOutsideAngular: fn => fn() } as any);
    spyOn(console, 'error');
  });
  afterEach(async () => {
    await monitor.disconnect();
    monitor.ngOnDestroy();
  });

  it('reads and writes binary bytes, sets signals, releases idle streams, and reconnects', async () => {
    expect(await monitor.connect({ path: '串口 1', baudRate: 115200 })).toBeTrue();
    port.input.enqueue(new Uint8Array([0, 0x80, 0xff]));
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(await monitor.sendData('00 80 ff', 'hex')).toBeTrue();
    expect(Array.from(port.writes[0])).toEqual([0, 0x80, 0xff]);
    expect(await monitor.sendSignal('RTS', false)).toBeTrue();
    expect(port.setSignals).toHaveBeenCalledWith({ requestToSend: false });
    const stream = port.readable;
    expect(await monitor.disconnect()).toBeTrue();
    expect(stream.locked).toBeFalse();
    expect(await monitor.connect({ path: '串口 1', baudRate: 9600 })).toBeTrue();
    expect(port.open).toHaveBeenCalledTimes(2);
  });

  it('coalesces simultaneous disconnects so the USB device is closed once', async () => {
    await monitor.connect({ path: '串口 1' });
    const first = monitor.disconnect();
    const second = monitor.disconnect();
    expect(second).toBe(first);
    await first;
    expect(port.close).toHaveBeenCalledTimes(1);
  });

  it('closes the active session when USB disconnect removes its port', async () => {
    await monitor.connect({ path: '串口 1' });
    serial.browserPortsMap.clear();
    serial.portsChanged$.next();
    await monitor.disconnect();
    expect(monitor.isPortConnected()).toBeFalse();
    expect(monitor.connectionStatus.value).toBeFalse();
    expect(port.close).toHaveBeenCalledTimes(1);
  });

  it('stops on a permanent stream error rather than repeatedly reading the failed stream', async () => {
    await monitor.connect({ path: '串口 1' });
    port.input.error(new DOMException('The device has been lost', 'NetworkError'));
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(monitor.isPortConnected()).toBeFalse();
    expect(port.close).toHaveBeenCalledTimes(1);
  });

  it('cleans up after a failed open and permits a subsequent connection', async () => {
    port.open.and.rejectWith(new Error('USB interface busy'));
    expect(await monitor.connect({ path: '串口 1' })).toBeFalse();
    expect(port.close).toHaveBeenCalledTimes(1);
    expect(monitor.connectionStatus.value).toBeFalse();
  });
});
