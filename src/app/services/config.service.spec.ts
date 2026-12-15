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
    expect(config.data.blockly.renderer).toBeTruthy();
    expect(config.isHardwareIndexLoaded).toBeFalse();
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
