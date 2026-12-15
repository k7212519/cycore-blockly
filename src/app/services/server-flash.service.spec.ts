import { ServerFlashService } from './server-flash.service';

describe('ServerFlashService browser upload', () => {
  let service: ServerFlashService;
  let esp: any;
  let monitor: any;
  beforeEach(() => {
    const project: any = {
      lastServerCompileResult: { success: true, flashFiles: [{ address: 0x1000, path: 'firmware.bin' }] },
      downloadServerArtifactFile: async () => new Uint8Array([0, 0x7f, 0x80, 0xff]).buffer,
      getPackageJson: async () => ({ projectConfig: { UploadSpeed: 460800 } }),
    };
    esp = {
      initializeWithPort: jasmine.createSpy('initializeWithPort').and.resolveTo(true),
      flash: jasmine.createSpy('flash').and.resolveTo(true),
      after: jasmine.createSpy('after').and.resolveTo(),
      disconnect: jasmine.createSpy('disconnect').and.resolveTo(),
    };
    monitor = { disconnect: jasmine.createSpy('monitor.disconnect').and.resolveTo(true) };
    service = new ServerFlashService(project, esp, { update: () => {} } as any,
      { update: () => {} } as any, {} as any, {} as any, monitor);
  });

  it('waits for monitor release and passes Uint8Array firmware to esptool', async () => {
    let release!: (closed: boolean) => void;
    monitor.disconnect.and.returnValue(new Promise(resolve => { release = resolve; }));
    const port = {};
    const upload = service.flashLastCompile(port);
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(esp.initializeWithPort).not.toHaveBeenCalled();
    release(true);
    expect((await upload).state).toBe('done');
    expect(esp.initializeWithPort.calls.mostRecent().args[0]).toBe(port);
    const data = esp.flash.calls.mostRecent().args[0].fileArray[0].data;
    expect(data instanceof Uint8Array).toBeTrue();
    expect(Array.from(data)).toEqual([0, 0x7f, 0x80, 0xff]);
    expect(esp.disconnect).toHaveBeenCalledTimes(1);
  });

  it('does not open a device that the monitor failed to release', async () => {
    monitor.disconnect.and.resolveTo(false);
    await expectAsync(service.flashLastCompile({})).toBeRejectedWithError(/释放端口/);
    expect(esp.initializeWithPort).not.toHaveBeenCalled();
  });

  it('preserves an actionable USB driver error and still closes the transport', async () => {
    esp.initializeWithPort.and.rejectWith(new Error('CH340 USB 接口被系统驱动占用'));
    await expectAsync(service.flashLastCompile({})).toBeRejectedWithError(/系统驱动/);
    expect(esp.flash).not.toHaveBeenCalled();
    expect(esp.disconnect).toHaveBeenCalledTimes(1);
  });
});
