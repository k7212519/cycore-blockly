import { ServerFlashService } from './server-flash.service';

describe('ServerFlashService browser upload', () => {
  let service: ServerFlashService;
  let esp: any;
  let project: any;
  let monitor: any;
  beforeEach(() => {
    project = {
      currentProjectId: 'a',
      lastServerCompileResult: { success: true, projectId: 'a', artifactId: 'id', inputRevision: '1',
        flashFiles: [{ address: 0x1000, fileName: 'firmware.bin', size: 4,
          url: '/api/projects/a/artifacts/id/files/firmware.bin',
          sha256: '89273d2f70b93285bb7ddb4bcee86a5347ca7159352e3cbdd20c23e9d1e507d3' }] },
      isCompileCurrent: async () => true,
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

  it('rejects a stale project, modified bytes and a changed server revision before opening USB', async () => {
    project.currentProjectId = 'b';
    await expectAsync(service.flashLastCompile({})).toBeRejectedWithError(/项目/);
    project.currentProjectId = 'a';
    const download = project.downloadServerArtifactFile;
    project.downloadServerArtifactFile = async () => new Uint8Array(4).buffer;
    await expectAsync(service.flashLastCompile({})).toBeRejectedWithError(/校验/);
    project.downloadServerArtifactFile = download;
    project.isCompileCurrent = async () => false;
    await expectAsync(service.flashLastCompile({})).toBeRejectedWithError(/云端项目/);
    expect(esp.initializeWithPort).not.toHaveBeenCalled();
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
