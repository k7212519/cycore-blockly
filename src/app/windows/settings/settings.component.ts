import { Component, ElementRef, inject, OnDestroy, ViewChild } from '@angular/core';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { UiService } from '../../services/ui.service';
import { NzRadioModule } from 'ng-zorro-antd/radio';
import { TranslationService } from '../../services/translation.service';
import { BlockStyle, ConfigService } from '../../services/config.service';
import { SimplebarAngularModule } from 'simplebar-angular';
import { TranslateModule } from '@ngx-translate/core';
import { NzModalRef } from 'ng-zorro-antd/modal';
import { ActivatedRoute, Router } from '@angular/router';
import { ThemeMode, ThemeService } from '../../services/theme.service';

@Component({
  selector: 'app-settings',
  imports: [
    CommonModule,
    FormsModule,
    NzButtonModule,
    NzRadioModule,
    SimplebarAngularModule,
    TranslateModule
  ],
  templateUrl: './settings.component.html',
  styleUrl: './settings.component.scss',
})
export class SettingsComponent implements OnDestroy {
  @ViewChild('scrollContainer', { static: false }) scrollContainer: ElementRef;

  activeSection = 'SETTINGS.SECTIONS.BASIC'; // 当前活动的部分

  // simplebar 配置选项
  options = {
    autoHide: true,
    scrollbarMinSize: 50
  };

  items = [
    {
      name: 'SETTINGS.SECTIONS.BASIC',
      icon: 'fa-light fa-gear'
    },
    {
      name: 'SETTINGS.SECTIONS.THEME',
      icon: 'fa-light fa-gift'
    },
    {
      name: 'SETTINGS.SECTIONS.BLOCKLY',
      icon: 'fa-light fa-puzzle-piece'
    },
  ];

  get langList() {
    return this.translationService.languageList;
  }

  get currentLang() {
    return this.translationService.getSelectedLanguage();
  }

  readonly modalRef = inject(NzModalRef, { optional: true });
  selectedBlockStyle: BlockStyle = 'rounded';

  private returnUrl = '';
  selectedTheme: ThemeMode = 'dark';
  private originalTheme: ThemeMode = 'dark';
  private themeCommitted = false;

  constructor(
    private uiService: UiService,
    private translationService: TranslationService,
    private configService: ConfigService,
    private route: ActivatedRoute,
    private router: Router,
    private themeService: ThemeService,
  ) {
  }

  async ngOnInit() {
    this.returnUrl = this.route.snapshot.queryParamMap.get('returnUrl') || '';
    await this.configService.init();
    this.selectedBlockStyle = this.configService.data.blockly.style;
    this.originalTheme = this.themeService.currentTheme;
    this.selectedTheme = this.originalTheme;
  }

  previewTheme(theme: ThemeMode) {
    this.selectedTheme = this.themeService.preview(theme);
  }

  selectLang(lang) {
    this.translationService.setLanguage(lang.code);
  }

  // 使用锚点滚动到指定部分
  scrollToSection(item) {
    this.activeSection = item.name;
    const element = document.getElementById(item.name);
    if (element && this.scrollContainer) {
      // 针对simplebar调整滚动方法
      const simplebarInstance = this.scrollContainer['SimpleBar'];
      if (simplebarInstance) {
        simplebarInstance.getScrollElement().scrollTo({
          top: element.offsetTop - 12,
          behavior: 'smooth'
        });
      }
    }
  }

  // 监听滚动事件以更新活动菜单项
  onScroll() {
    const sections = document.querySelectorAll('.section');
    let scrollElement;

    // 获取simplebar的滚动元素
    const simplebarInstance = this.scrollContainer['SimpleBar'];
    if (simplebarInstance) {
      scrollElement = simplebarInstance.getScrollElement();
    } else {
      return;
    }

    const scrollPosition = scrollElement.scrollTop;

    sections.forEach((section: HTMLElement) => {
      const sectionTop = section.offsetTop;
      const sectionHeight = section.offsetHeight;

      if (scrollPosition >= sectionTop - 50 &&
        scrollPosition < sectionTop + sectionHeight - 50) {
        this.activeSection = section.id.replace('section-', '');
      }
    });
  }

  cancel() {
    this.themeService.restore(this.originalTheme);
    this.themeCommitted = true;
    this.closeOrReturn();
  }

  async apply() {
    this.configService.data.blockly.style = this.selectedBlockStyle;
    await this.themeService.confirm(this.selectedTheme);
    this.themeCommitted = true;
    // 保存完毕后关闭窗口或回到进入设置前的页面
    this.closeOrReturn();
  }

  ngOnDestroy(): void {
    if (!this.themeCommitted) {
      this.themeService.restore(this.originalTheme);
    }
  }

  private closeOrReturn() {
    if (this.modalRef) {
      this.modalRef.close();
      return;
    }
    if (this.returnUrl) {
      this.router.navigateByUrl(this.returnUrl);
      return;
    }
    this.uiService.closeWindow();
  }
}
