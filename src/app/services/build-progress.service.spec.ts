import { HttpClient, HttpEventType, HttpResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { BuildProgressService } from './build-progress.service';
import { NoticeOptions, NoticeService } from './notice.service';

describe('BuildProgressService', () => {
  function setup() {
    const notices: NoticeOptions[] = [];
    const http = jasmine.createSpyObj<HttpClient>('http', ['post', 'get', 'delete']);
    http.post.and.returnValue(of({ code: 200, data: { buildId: 'job-id' } }) as any);
    const noticeService = jasmine.createSpyObj<NoticeService>('noticeService', ['update']);
    noticeService.update.and.callFake(value => { notices.push(value); });
    const service = new BuildProgressService(http, noticeService);
    return { http, service, notices };
  }

  it('uses only server percentages and handles split, repeated and coalesced SSE chunks', async () => {
    const { http, service, notices } = setup();
    const part = 'data: {"progress":12}\n\n: heartbeat\n\ndata: {"pro';
    const full = part + 'gress":56}\n\ndata: {"progress":30}\n\ndata: {"progress":100,"done":true}\n\n';
    const result = { success: true, flashFiles: [{ address: 0 }] };
    http.get.and.returnValues(of(
      { type: HttpEventType.DownloadProgress, partialText: part },
      { type: HttpEventType.DownloadProgress, partialText: full },
      new HttpResponse({ body: full }),
    ) as any, of({ code: 200, data: { progress: 100, result } }) as any);
    expect(await service.compile('a', {code: 'setup'}, new AbortController())).toEqual(result as any);
    expect(notices.map(n => n.progress)).toEqual([0, 12, 56]);
    expect(notices.every(n => n.title === '编译中' && !n.text)).toBeTrue();
    expect(http.post).toHaveBeenCalledOnceWith(jasmine.stringMatching(/projects\/a\/builds$/), {code: 'setup'});
  });

  it('recovers the same job after disconnect without resubmitting or reporting success', async () => {
    const { http, service, notices } = setup();
    const result = { success: false, text: 'error' };
    http.get.and.returnValues(throwError(() => new Error('offline')),
      of({ code: 200, data: { progress: 56, result } }) as any);
    expect((await service.compile('b', {}, new AbortController())).success).toBeFalse();
    expect(http.post).toHaveBeenCalledTimes(1);
    expect(http.get.calls.mostRecent().args[0]).toMatch(/builds\/job-id$/);
    expect(notices.map(n => n.progress)).toEqual([0]);
  });

  it('sends one cancellation when stopped during submission', async () => {
    const { http, service, notices } = setup();
    http.delete.and.returnValue(of({}) as any);
    http.get.and.returnValues(of(new HttpResponse({ body: '' })) as any,
      of({ code: 200, data: { result: { success: false, cancelled: true } } }) as any);
    const pending = service.compile('b', {}, new AbortController());
    notices[0].stop();
    expect((await pending).cancelled).toBeTrue();
    expect(http.delete).toHaveBeenCalledOnceWith(jasmine.stringMatching(/builds\/job-id$/));
  });
});
