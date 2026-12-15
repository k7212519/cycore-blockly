import { Transport } from 'esptool-js';
import { Ch340SerialPort } from './ch340-serial-port';

// Exercise the real upstream WebUSB adapter against USB transfers, not a second serial implementation.
function fakeDevice(): any {
  let pendingRead: ((reason: Error) => void) | null = null;
  const device: any = {
    vendorId: 0x1a86,
    productId: 0x7523,
    opened: false,
    configuration: {
      configurationValue: 1,
      interfaces: [{ interfaceNumber: 0, alternates: [{ interfaceClass: 0xff, endpoints: [
        { type: 'bulk', direction: 'in', endpointNumber: 2 },
        { type: 'bulk', direction: 'out', endpointNumber: 2 },
      ] }] }],
    },
    open: jasmine.createSpy('open').and.callFake(async () => { device.opened = true; }),
    close: jasmine.createSpy('close').and.callFake(async () => { device.opened = false; }),
    claimInterface: jasmine.createSpy('claimInterface').and.resolveTo(),
    releaseInterface: jasmine.createSpy('releaseInterface').and.callFake(async () => {
      pendingRead?.(new DOMException('Device closed', 'NetworkError'));
      pendingRead = null;
    }),
    controlTransferOut: jasmine.createSpy('controlTransferOut').and.resolveTo({ status: 'ok' }),
    transferIn: jasmine.createSpy('transferIn').and.callFake(() => new Promise((_resolve, reject) => { pendingRead = reject; })),
    transferOut: jasmine.createSpy('transferOut').and.resolveTo({ status: 'ok' }),
  };
  return device;
}

describe('CH340 WebUSB lifecycle', () => {
  it('changes baud rate in place, handles an idle read, disconnects, and opens again', async () => {
    const device = fakeDevice();
    const port = new Ch340SerialPort(device);
    const transport = new Transport(port.asSerialPort());
    await transport.connect(115200);
    expect(await transport.changeBaudrate(460800)).toBeFalse();
    expect(device.open).toHaveBeenCalledTimes(1);
    expect(device.close).not.toHaveBeenCalled();
    expect(device.controlTransferOut.calls.allArgs().some(([request]) => request.request === 0x9a)).toBeTrue();
    await transport.disconnect();
    expect(device.opened).toBeFalse();
    await transport.connect(115200);
    await transport.disconnect();
    expect(device.open).toHaveBeenCalledTimes(2);
    expect(device.close).toHaveBeenCalledTimes(2);
  });

  it('closes the USB device when the system driver owns the interface', async () => {
    const device = fakeDevice();
    device.claimInterface.and.rejectWith(new Error('Unable to claim interface'));
    const port = new Ch340SerialPort(device);
    await expectAsync(port.open({ baudRate: 115200 })).toBeRejectedWithError(/系统驱动/);
    expect(device.opened).toBeFalse();
    expect(device.close).toHaveBeenCalled();
  });

  it('rejects unsupported UART settings before opening the device', async () => {
    const device = fakeDevice();
    const port = new Ch340SerialPort(device);
    await expectAsync(port.open({ baudRate: 9600, parity: 'even' })).toBeRejectedWithError(/无校验/);
    expect(device.open).not.toHaveBeenCalled();
  });
});
