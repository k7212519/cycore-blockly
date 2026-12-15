import { SerialService } from './serial.service';
import { Ch340SerialPort } from './ch340-serial-port';

class FakeSerialApi extends EventTarget {
  ports: any[] = [];
  requestPort = jasmine.createSpy('requestPort').and.callFake(async () => this.ports[0]);
  getPorts = jasmine.createSpy('getPorts').and.callFake(async () => this.ports);
}
class FakeUsbApi extends EventTarget {
  devices: any[] = [];
  requestDevice = jasmine.createSpy('requestDevice').and.callFake(async () => this.devices[0]);
  getDevices = jasmine.createSpy('getDevices').and.callFake(async () => this.devices);
}

function usbDevice(serialNumber = 'board-a', productId = 0x7523): any {
  return { vendorId: 0x1a86, productId, serialNumber };
}
function emit(api: EventTarget, type: string, property: string, value: any): void {
  const event = new Event(type);
  Object.defineProperty(event, property, { value });
  api.dispatchEvent(event);
}

describe('SerialService browser transports', () => {
  let service: SerialService;
  let serial: FakeSerialApi;
  let usb: FakeUsbApi;
  let savedSerial: PropertyDescriptor | undefined;
  let savedUsb: PropertyDescriptor | undefined;
  let savedSetting: string | null;

  beforeEach(() => {
    savedSerial = Object.getOwnPropertyDescriptor(navigator, 'serial');
    savedUsb = Object.getOwnPropertyDescriptor(navigator, 'usb');
    savedSetting = localStorage.getItem('cycore.serial.useWebUsb');
    localStorage.removeItem('cycore.serial.useWebUsb');
    serial = new FakeSerialApi();
    usb = new FakeUsbApi();
    Object.defineProperty(navigator, 'serial', { configurable: true, value: serial });
    Object.defineProperty(navigator, 'usb', { configurable: true, value: usb });
    service = new SerialService();
  });
  afterEach(() => {
    service.ngOnDestroy();
    if (savedSerial) Object.defineProperty(navigator, 'serial', savedSerial);
    else delete (navigator as any).serial;
    if (savedUsb) Object.defineProperty(navigator, 'usb', savedUsb);
    else delete (navigator as any).usb;
    if (savedSetting === null) localStorage.removeItem('cycore.serial.useWebUsb');
    else localStorage.setItem('cycore.serial.useWebUsb', savedSetting);
  });

  it('keeps native Web Serial as the default and requests without a board-specific filter', async () => {
    const port = { getInfo: () => ({ usbVendorId: 0x1a86, usbProductId: 0x7523 }) };
    serial.ports = [port];
    expect(service.useWebUsb).toBeFalse();
    expect(await service.requestPort()).toBe(port);
    expect(serial.requestPort).toHaveBeenCalledOnceWith();
    expect(usb.requestDevice).not.toHaveBeenCalled();
    expect(service.getBrowserPort(service.currentPort)).toBe(port);
    expect(service.getPortSelectionItems().map(item => item.action)).toEqual(['request-web-serial-port', 'toggle-web-usb']);
  });

  it('requests and restores a CH340 on Android without navigator.serial', async () => {
    Object.defineProperty(navigator, 'serial', { configurable: true, value: undefined });
    usb.devices = [usbDevice()];
    expect(service.canRequestPort).toBeFalse();
    service.useWebUsb = true;
    expect(service.canRequestPort).toBeTrue();
    const port = await service.requestPort();
    expect(port instanceof Ch340SerialPort).toBeTrue();
    expect(usb.requestDevice).toHaveBeenCalledOnceWith({ filters: [{ vendorId: 0x1a86 }] });
    const name = service.currentPort;
    expect((await service.getSerialPorts())[0].port).toBe(port);
    expect((await service.getSerialPorts())[0].name).toBe(name);
    const restored = new SerialService();
    expect(restored.useWebUsb).toBeTrue();
    expect((await restored.getSerialPorts())[0].text).toContain('WebUSB');
    restored.ngOnDestroy();
  });

  it('merges both permission lists and keeps the selected port when the mode changes', async () => {
    serial.ports = [{ getInfo: () => ({ usbVendorId: 0x303a, usbProductId: 0x1001 }) }];
    usb.devices = [usbDevice()];
    await service.requestPort();
    const selected = service.currentPort;
    service.useWebUsb = true;
    const ports = await service.getSerialPorts();
    expect(ports.length).toBe(2);
    expect(new Set(ports.map(port => port.name)).size).toBe(2);
    expect(service.currentPort).toBe(selected);
    expect(service.getBrowserPort(selected)).toBe(serial.ports[0]);
  });

  it('excludes CH343 and other USB vendors, and rejects a CH343 selection', async () => {
    usb.devices = [usbDevice(), usbDevice('cdc', 0x55d3), { vendorId: 0x303a, productId: 0x1001 }];
    expect((await service.getSerialPorts()).length).toBe(1);
    service.useWebUsb = true;
    usb.requestDevice.and.resolveTo(usbDevice('cdc', 0x55d3));
    await expectAsync(service.requestPort()).toBeRejectedWithError(/CH343/);
  });

  it('removes a disconnected CH340 and restores its name and selection on reconnect', async () => {
    service.useWebUsb = true;
    usb.devices = [usbDevice()];
    await service.requestPort();
    const name = service.currentPort;
    emit(usb, 'disconnect', 'device', usb.devices[0]);
    expect(service.currentPort).toBeNull();
    expect(service.getBrowserPort(name)).toBeUndefined();
    usb.devices = [usbDevice()];
    emit(usb, 'connect', 'device', usb.devices[0]);
    expect(service.currentPort).toBe(name);
    expect((await service.getSerialPorts()).length).toBe(1);
  });

  it('does not mistake another serial-number-less CH340 for the disconnected board', async () => {
    service.useWebUsb = true;
    usb.devices = [usbDevice('')];
    await service.requestPort();
    emit(usb, 'disconnect', 'device', usb.devices[0]);
    emit(usb, 'connect', 'device', usbDevice(''));
    expect(service.currentPort).toBeNull();
  });

  it('keeps the current selection when the device chooser is cancelled', async () => {
    serial.ports = [{}];
    await service.requestPort();
    const selected = service.currentPort;
    service.useWebUsb = true;
    usb.requestDevice.and.rejectWith(new DOMException('Cancelled', 'NotFoundError'));
    expect(await service.requestPort()).toBeNull();
    expect(service.currentPort).toBe(selected);
  });

  it('retains native ports when WebUSB enumeration fails', async () => {
    serial.ports = [{}];
    usb.getDevices.and.rejectWith(new Error('USB policy blocked'));
    spyOn(console, 'warn');
    expect((await service.getSerialPorts())[0].port).toBe(serial.ports[0]);
  });

  it('does not let an old permission snapshot remove a newly selected device', async () => {
    let finish!: (ports: any[]) => void;
    serial.getPorts.and.returnValue(new Promise(resolve => { finish = resolve; }));
    const oldSnapshot = service.getSerialPorts();
    serial.ports = [{}];
    const selected = await service.requestPort();
    finish([]);
    await oldSnapshot;
    expect(service.getBrowserPort(service.currentPort)).toBe(selected);
  });

  it('disables both actions when neither browser API is available', () => {
    Object.defineProperty(navigator, 'serial', { configurable: true, value: undefined });
    Object.defineProperty(navigator, 'usb', { configurable: true, value: undefined });
    expect(service.getPortSelectionItems().every(item => item.disabled)).toBeTrue();
  });
});
