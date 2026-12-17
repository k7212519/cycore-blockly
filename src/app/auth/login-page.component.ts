import { CommonModule } from '@angular/common';
import { Component, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { NzMessageService } from 'ng-zorro-antd/message';
import { firstValueFrom } from 'rxjs';
import { postLoginUrl } from './auth.guard';
import { EdaAuthService } from './eda-auth.service';

@Component({
  selector: 'app-login-page',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink],
  templateUrl: './login-page.component.html',
  styleUrl: './auth-page.scss',
})
export class LoginPageComponent {
  private readonly fb = inject(FormBuilder);
  submitting = false;

  readonly form = this.fb.nonNullable.group({
    username: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(50)]],
    password: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(50)]],
    rememberMe: [false],
  });

  constructor(
    private auth: EdaAuthService,
    private router: Router,
    private route: ActivatedRoute,
    private message: NzMessageService
  ) {
    const savedUsername = localStorage.getItem('eda_saved_username');
    if (savedUsername) {
      this.form.patchValue({ username: savedUsername, rememberMe: true });
    }
  }

  async submit(): Promise<void> {
    if (this.submitting) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const value = this.form.getRawValue();
    this.submitting = true;
    try {
      const response = await firstValueFrom(this.auth.login(value));
      if (value.rememberMe) {
        localStorage.setItem('eda_saved_username', value.username.trim());
      } else {
        localStorage.removeItem('eda_saved_username');
      }

      const redirect = postLoginUrl(this.router, this.route.snapshot.queryParamMap.get('redirect'));
      if (response.data.productAccess?.status !== 'ACTIVE') {
        this.message.warning(
          response.data.productAccess?.status === 'REVOKED'
            ? 'L2 产品权限已被撤销，请联系管理员或输入新的 L2 激活码'
            : '账号登录成功，请输入 L2 激活码开通使用权限'
        );
        await this.router.navigate(['/activate'], { queryParams: { redirect }, replaceUrl: true });
        return;
      }

      if (await this.router.navigateByUrl(redirect, { replaceUrl: true })) {
        this.message.success('登录成功');
      }
    } catch (error) {
      this.message.error(error instanceof Error ? error.message : '登录失败');
    } finally {
      this.submitting = false;
    }
  }
}
