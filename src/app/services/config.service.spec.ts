import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { NzMessageService } from 'ng-zorro-antd/message';
import { ConfigService } from './config.service';

describe('ConfigService hardware catalogs', () => {
  let config: ConfigService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([
          (request, next) => next(request.clone({ setHeaders: { Authorization: 'test' } })),
        ])),
        provideHttpClientTesting(),
        { provide: NzMessageService, useValue: {} },
      ],
    });
    config = TestBed.inject(ConfigService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('initializes the cloud editor without fetching external catalogs', async () => {
    const initialized = config.init();
    http.expectNone(() => true);
    await initialized;
    expect(['rounded', 'classic']).toContain(config.data.blockly.style);
    expect(config.isHardwareIndexLoaded).toBeFalse();
  });

  it('defaults legacy Blockly settings to rounded without losing toolbox preferences', async () => {
    spyOn(Storage.prototype, 'getItem').and.returnValue(JSON.stringify({
      blockly: { renderer: 'thrasos', flyoutAutoClose: false },
    }));
    await config.init();
    expect(config.data.blockly.style).toBe('rounded');
    expect(config.data.blockly.flyoutAutoClose).toBeFalse();
  });

  it('keeps a previously selected classic block style', async () => {
    spyOn(Storage.prototype, 'getItem').and.returnValue('{"blockly":{"style":"classic"}}');
    await config.init();
    expect(config.data.blockly.style).toBe('classic');
  });

  it('loads public hardware data on demand without sending authorization', async () => {
    await config.init();
    const loading = config.loadHardwareIndexForAI();
    for (const file of ['boards', 'libraries', 'boards-index', 'libraries-index']) {
      const request = http.expectOne(config.getCurrentResourceUrl() + '/' + file + '.json');
      expect(request.request.headers.has('Authorization')).toBeFalse();
      request.flush([{ name: file }]);
    }
    await loading;
    expect(config.isDataReady).toBeTrue();
    expect(config.boardDict['boards'].name).toBe('boards');
    expect(config.libraryDict['libraries'].name).toBe('libraries');
    expect(config.boardIndex[0].name).toBe('boards-index');
    expect(config.libraryIndex[0].name).toBe('libraries-index');
    await config.loadHardwareIndexForAI();
    http.expectNone(() => true);
  });
});
