import { HttpClient, HttpDownloadProgressEvent, HttpErrorResponse, HttpEventType } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { filter, firstValueFrom, lastValueFrom, map, tap, timeout } from 'rxjs';
import { API, getApiBaseUrl } from '../configs/api.config';
import { NoticeService } from './notice.service';
import type { ServerCompileResult } from './project.service';

interface ResponseData<T> { code: number; message: string; data: T; }
interface BuildSnapshot { progress: number; result?: ServerCompileResult; }

@Injectable({ providedIn: 'root' })
export class BuildProgressService {
  constructor(private http: HttpClient, private notices: NoticeService) {}

  async compile(projectId: string, body: { code?: string; fullBuild?: boolean }, controller: AbortController): Promise<ServerCompileResult> {
    const { signal } = controller;
    let shown = -1;
    const update = (progress: number) => {
      // Completion is shown by the editor only after it receives the final result.
      if (!Number.isInteger(progress) || progress <= shown || progress >= 100) return;
      shown = progress;
      this.notices.update({
        title: '编译中', state: 'doing', progress, setTimeout: 0,
        stop: signal.aborted ? undefined : () => controller.abort(),
      });
    };
    update(0);
    const submit = await firstValueFrom(this.http.post<ResponseData<{ buildId: string }>>(
      API.serverProjects + '/' + encodeURIComponent(projectId) + '/builds', body
    ));
    if (submit.code !== 200 || !submit.data?.buildId) throw new Error(submit.message || '提交编译失败');
    const url = getApiBaseUrl() + '/api/builds/' + encodeURIComponent(submit.data.buildId);
    const cancel = () => {
      // Keep observing until the server confirms cancellation or finishes publishing.
      this.http.delete(url).subscribe({ error: () => console.warn('取消编译请求失败') });
    };
    if (signal.aborted) cancel();
    else signal.addEventListener('abort', cancel, { once: true });
    try {
      await this.stream(url, update);
      // A disconnected or buffered stream falls back to the same job's snapshot.
      // Never repeat the submission, even when a network request fails.
      let failures = 0;
      while (true) {
        try {
          const response = await firstValueFrom(this.http.get<ResponseData<BuildSnapshot>>(url).pipe(timeout(15000)));
          if (response.code !== 200 || !response.data) throw new Error(response.message || '查询编译状态失败');
          if (response.data.result) return response.data.result;
          update(response.data.progress);
          failures = 0;
        } catch (error) {
          if (error instanceof HttpErrorResponse && error.status > 0 && error.status < 500) throw error;
          if (++failures > 3) throw error;
        }
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
    } finally {
      signal.removeEventListener('abort', cancel);
    }
  }

  private async stream(url: string, update: (progress: number) => void): Promise<void> {
    // HttpClient preserves the existing Bearer interceptor. partialText contains
    // the entire response so far, and a chunk may end in the middle of a line.
    let offset = 0;
    try {
      await lastValueFrom(this.http.get(url + '/events', {
        headers: { Accept: 'text/event-stream' },
        responseType: 'text', observe: 'events', reportProgress: true,
      }).pipe(
        map(event => event.type === HttpEventType.DownloadProgress
          ? (event as HttpDownloadProgressEvent).partialText
          : event.type === HttpEventType.Response ? event.body : null),
        filter((text): text is string => !!text),
        // An immediate snapshot is expected, then at least one heartbeat per 10s.
        timeout({ first: 2500, each: 15000 }),
        tap(text => {
          for (let end = text.indexOf('\n', offset); end >= 0; end = text.indexOf('\n', offset)) {
            const line = text.slice(offset, end);
            offset = end + 1;
            if (line.startsWith('data:')) update(JSON.parse(line.slice(5)).progress);
          }
        }),
      ));
    } catch (error) {
      if (error instanceof HttpErrorResponse && [401, 403].includes(error.status)) throw error;
      // Snapshot polling also covers proxies that do not support SSE.
    }
  }
}
