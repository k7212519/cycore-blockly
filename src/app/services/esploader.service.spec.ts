import { EspLoaderService } from './esploader.service';

describe('EspLoaderService 0.7 migration', () => {
  let service: EspLoaderService;
  let loader: any;
  beforeEach(() => {
    service = new EspLoaderService({} as any);
    loader = {
      detectFlashSize: jasmine.createSpy('detectFlashSize').and.resolveTo('8MB'),
      readFlash: jasmine.createSpy('readFlash').and.resolveTo(new Uint8Array(0xc00)),
      writeFlash: jasmine.createSpy('writeFlash').and.resolveTo(),
    };
    (service as any).esploader = loader;
  });

  it('preserves all binary firmware bytes when passing data to writeFlash', async () => {
    const data = new Uint8Array([0, 0x7f, 0x80, 0xff]);
    expect(await service.flash({ fileArray: [{ address: 0x1000, data }] })).toBeTrue();
    expect(loader.writeFlash.calls.mostRecent().args[0].fileArray[0].data).toBe(data);
  });

  it('uses detected capacity in bytes for the video firmware check', async () => {
    await expectAsync(service.verifyVideoFlash(8 * 1024 * 1024, new Uint8Array(0xc00))).toBeResolved();
    expect(loader.readFlash).toHaveBeenCalledOnceWith(0x8000, 0xc00);
    loader.detectFlashSize.and.resolveTo('4MB');
    await expectAsync(service.verifyVideoFlash(8 * 1024 * 1024, new Uint8Array(0xc00))).toBeRejectedWithError(/容量/);
  });

  it('stops before reading partitions when the flash size is unknown', async () => {
    loader.detectFlashSize.and.resolveTo(undefined);
    await expectAsync(service.verifyVideoFlash(4 * 1024 * 1024, new Uint8Array(0xc00))).toBeRejectedWithError(/容量/);
    expect(loader.readFlash).not.toHaveBeenCalled();
  });
});
