import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { Router, RouterOutlet } from '@angular/router';
import { CommonModule } from '@angular/common';
import { NzMessageService } from 'ng-zorro-antd/message';
import { Subscription } from 'rxjs';
import { ConfigService } from './services/config.service';
import { TranslationService } from './services/translation.service';
import { EdaAuthService } from './auth/eda-auth.service';
import { ThemeService } from './services/theme.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, CommonModule],
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss',
})
export class AppComponent implements OnInit, OnDestroy {
  title = 'CYCORE-MCU-DevCloud';

  private configService = inject(ConfigService);
  private translationService = inject(TranslationService);
  private edaAuthService = inject(EdaAuthService);
  private themeService = inject(ThemeService);
  private router = inject(Router);
  private message = inject(NzMessageService);
  private readonly subscriptions = new Subscription();
  private sessionWarningId?: string;

  async ngOnInit() {
    this.subscriptions.add(this.edaAuthService.sessionInvalidated$.subscribe(
      reason => this.handleSessionInvalidated(reason)
    ));
    this.subscriptions.add(this.edaAuthService.authenticated$.subscribe(authenticated => {
      if (authenticated) this.themeService.enableWorkspaceStyles();
      if (authenticated && this.sessionWarningId) {
        this.message.remove(this.sessionWarningId);
        this.sessionWarningId = undefined;
      }
    }));
    await this.configService.init();
    this.themeService.initialize(!!this.edaAuthService.token);
    await this.translationService.init();
    await this.edaAuthService.initialize();
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
  }

  private handleSessionInvalidated(reason: string): void {
    this.sessionWarningId = this.message.warning(reason, { nzDuration: 6000 }).messageId;

    // During initial navigation router.url is still '/'. The guard owns that
    // redirect and has the actual destination, including project query params.
    if (!this.router.navigated || this.router.url.startsWith('/login')) return;
    void this.router.navigate(['/login'], {
      queryParams: { redirect: this.router.url },
      replaceUrl: true,
    });
  }
}
