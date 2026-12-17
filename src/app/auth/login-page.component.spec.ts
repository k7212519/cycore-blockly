import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { NzMessageService } from 'ng-zorro-antd/message';
import { of } from 'rxjs';
import { authGuard, guestGuard, postLoginUrl } from './auth.guard';
import { EdaAuthService } from './eda-auth.service';
import { LoginPageComponent } from './login-page.component';

@Component({ template: '' })
class ProjectPage {}

describe('Login after session expiry', () => {
  let router: Router;
  let auth: jasmine.SpyObj<EdaAuthService>;
  let message: jasmine.SpyObj<NzMessageService>;

  beforeEach(() => {
    auth = jasmine.createSpyObj('EdaAuthService', ['login', 'ensureAuthenticated'], { hasProductAccess: true });
    auth.ensureAuthenticated.and.resolveTo(false);
    auth.login.and.callFake(() => {
      auth.ensureAuthenticated.and.resolveTo(true);
      return of({
        code: 200, message: 'ok',
        data: { userId: 7, username: 'test', token: 'new', productAccess: { status: 'ACTIVE' as const } },
      });
    });
    message = jasmine.createSpyObj('NzMessageService', ['success', 'error']);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: '', redirectTo: 'login', pathMatch: 'full' },
          { path: 'login', canActivate: [guestGuard], component: LoginPageComponent },
          { path: 'main', canActivate: [authGuard], children: [
            { path: 'guide', component: ProjectPage },
            { path: 'blockly-editor', component: ProjectPage },
          ] },
        ]),
        { provide: EdaAuthService, useValue: auth },
        { provide: NzMessageService, useValue: message },
      ],
    });
    router = TestBed.inject(Router);
  });

  it('leaves a stale root redirect on the first submission, even if submitted twice', async () => {
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl('/login?redirect=%2F', LoginPageComponent);
    page.form.setValue({ username: 'test', password: 'test', rememberMe: false });
    await Promise.all([page.submit(), page.submit()]);
    expect(router.url).toBe('/main/guide');
    expect(auth.login).toHaveBeenCalledTimes(1);
    expect(message.success).toHaveBeenCalledOnceWith('登录成功');
  });

  it('preserves project links but rejects login loops and external destinations', () => {
    const project = '/main/blockly-editor?projectId=123';
    expect(postLoginUrl(router, project)).toBe(project);
    for (const url of [null, '/', '/login?redirect=%2F', '/activate', '//example.com', '/main/unknown']) {
      expect(postLoginUrl(router, url)).toBe('/main/guide');
    }
  });
});
