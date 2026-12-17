import { CommonModule } from '@angular/common';
import {
  Component,
  ChangeDetectorRef,
  NgZone,
  ElementRef,
  EventEmitter,
  Input,
  HostListener,
  Output,
  ViewChild,
  QueryList,
  ViewChildren,
} from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';
import { ToolbarIconComponent } from './toolbar-icon.component';
import { IMenuItem } from '../../configs/menu.config';
import { Router } from '@angular/router';
import { PlatformService } from '../../services/platform.service';

@Component({
  selector: 'app-menu',
  imports: [CommonModule, TranslateModule, ToolbarIconComponent],
  templateUrl: './menu.component.html',
  styleUrl: './menu.component.scss',
})
export class MenuComponent {
  @ViewChild('menuBox') menuBox: ElementRef;
  @ViewChild('submenuBox') submenuBox: ElementRef;
  @ViewChildren('menuItem') menuItems: QueryList<ElementRef>;

  @Input() menuList = [];
  @Input() toolbar = false;
  @Input() trigger?: HTMLElement;
  private keyboardTrigger?: HTMLElement;

  toolbarSymbol(item: IMenuItem & { id?: string }): string {
    if (item.id) return item.id;
    if (item.action === 'theme-toggle') return item.icon;
    if (item.name === 'MENU.TROUBLESHOOTING') return 'help';
    if (item.name === 'SERIAL.NO_DEVICE') return 'warn';
    if (item.type === 'serial') return 'port';
    return item.action || (item.icon ? '' : 'sliders');
  }

  @Input() position = {
    x: 2,
    y: 40,
  };

  @Input() width;

  @Input() maxHeight: number | null = null;

  @Input() submenuDirection: 'left' | 'right' | 'auto' = 'right';

  @Output() itemClickEvent = new EventEmitter();

  @Output() subItemClickEvent = new EventEmitter();

  @Output() actionClickEvent = new EventEmitter();

  @Output() closeEvent = new EventEmitter();

  @Input() keywords = [];

  // 添加子菜单显示状态管理
  activeSubmenuIndex: number | null = null;
  submenuTimeout: any = null;
  submenuPosition = { left: '0px', top: '0px' };
  submenuMaxHeight = 'none';
  submenuOverflow = 'visible';
  submenuOpensLeft = false;

  constructor(
    private router: Router,
    private platformService: PlatformService,
    private zone: NgZone,
    private cd: ChangeDetectorRef,
  ) { }

  private isMac?: boolean;

  /** 按平台格式化快捷键显示：macOS 显示 ⌘，Windows 显示 Ctrl */
  formatShortcutForDisplay(text: string): string {
    if (!text) return '';
    this.isMac ??= this.platformService.isMac();
    if (this.isMac) {
      const shortcut = text.replace(/Ctrl\/⌘|Ctrl/gi, '⌘');
      return this.toolbar ? shortcut.replace(/^⌘\s*\+\s*/, '⌘ ') : shortcut;
    }
    return text.replace(/Ctrl\/⌘|⌘/g, 'Ctrl');
  }

  ngAfterViewInit(): void {
    if (this.toolbar && document.activeElement instanceof HTMLElement &&
        document.activeElement.matches('button[aria-haspopup="menu"]:focus-visible')) {
      this.keyboardTrigger = document.activeElement;
      this.focusFirstItem();
      // Serial entries can arrive after the popover opens.
      this.menuItems.changes.subscribe(() => this.focusFirstItem());
    }
    // Let CSS handle ordinary row hovers without triggering app-wide change detection.
    this.zone.runOutsideAngular(() => {
      const box: HTMLElement = this.menuBox.nativeElement;
      box.addEventListener('mouseover', this.onRowHover);
      box.addEventListener('mouseleave', this.onMenuLeave);
    });
    document.addEventListener('click', this.handleDocumentClick);
    document.addEventListener('contextmenu', this.handleDocumentClick);
  }

  private focusFirstItem() {
    if (!this.keyboardTrigger || document.activeElement !== this.keyboardTrigger) return;
    this.menuBox.nativeElement.querySelector('.menu-item:not(.disabled)')?.focus();
  }

  ngOnDestroy(): void {
    clearTimeout(this.submenuTimeout);
    this.menuBox.nativeElement.removeEventListener('mouseover', this.onRowHover);
    this.menuBox.nativeElement.removeEventListener('mouseleave', this.onMenuLeave);
    document.removeEventListener('click', this.handleDocumentClick);
    document.removeEventListener('contextmenu', this.handleDocumentClick);
  }

  itemClick(item: IMenuItem, index: number) {
    if (item.disabled) return;
    if (item.children) {
      if (this.toolbar) this.openSubMenu(index);
      return;
    }
    this.itemClickEvent.emit(item);
  }

  onItemKeydown(event: KeyboardEvent, item: IMenuItem, index: number): void {
    if (item.disabled) return;
    const activate = event.key === ' ' || event.key === 'Enter';
    if (this.toolbar && item.children && (activate || event.key === 'ArrowRight')) {
      event.preventDefault();
      this.openSubMenu(index);
      this.submenuBox?.nativeElement.querySelector('.menu-item')?.focus();
    } else if ((item.checkable || this.toolbar) && activate) {
      event.preventDefault();
      this.itemClick(item, index);
    }
  }

  @HostListener('document:keydown.escape')
  onEscape() {
    if (!this.toolbar) return;
    this.keyboardTrigger?.focus();
    this.closeMenu();
  }

  @HostListener('window:resize')
  dismissToolbar() {
    if (this.toolbar) this.closeMenu();
  }

  onMenuScroll() {
    if (this.toolbar && this.activeSubmenuIndex !== null && this.submenuBox) {
      this.calculateSubmenuPosition(this.activeSubmenuIndex);
    }
  }

  onMenuKeydown(event: KeyboardEvent) {
    if (!this.toolbar) return;
    const target = event.target as HTMLElement;
    const box = target.closest('.menu-box');
    if (!box) return;
    if (event.key === 'ArrowLeft' && box === this.submenuBox?.nativeElement) {
      event.preventDefault();
      this.menuBox.nativeElement.querySelector('.active')?.focus();
      this.activeSubmenuIndex = null;
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (box === this.menuBox.nativeElement) this.activeSubmenuIndex = null;
      const rows = Array.from(box.querySelectorAll<HTMLElement>('.menu-item:not(.disabled)'));
      const next = rows.indexOf(target) + (event.key === 'ArrowDown' ? 1 : -1);
      rows[(next + rows.length) % rows.length]?.focus();
    }
  }

  actionClick(event: MouseEvent, action: { icon: string; action: string }, item: any) {
    event.stopPropagation();
    this.actionClickEvent.emit({ action: action.action, data: item });
  }

  handleDocumentClick = (event: MouseEvent) => {
    if (event.type === 'contextmenu') {
      event.preventDefault();
    }
    const target = event.target as Node;
    // A synchronously mounted menu also sees its opening click bubble to document.
    if (event.type === 'click' && this.trigger?.contains(target)) return;

    // 检查点击是否在主菜单或子菜单内
    const isClickInMainMenu = this.menuBox && this.menuBox.nativeElement.contains(target);
    const isClickInSubmenu = this.submenuBox && this.submenuBox.nativeElement && this.submenuBox.nativeElement.contains(target);

    if (!isClickInMainMenu && !isClickInSubmenu) {
      this.closeMenu();
    }
  };

  closeMenu() {
    this.closeEvent.emit('');
  }

  isHighlight(text) {
    if (!text) return false;
    const lowerText = text.toLowerCase();
    return this.keywords.some((keyword) =>
      keyword && lowerText.includes(keyword.toLowerCase())
    );
  }

  showInRouter(menuItem: IMenuItem) {
    if (!menuItem.router) {
      return true;
    } else {
      for (const router of menuItem.router) {
        if (this.router.url.indexOf(router) > -1) {
          return true;
        }
      }
    }
  }

  private onRowHover = (event: MouseEvent) => {
    const row = (event.target as Element).closest<HTMLElement>('[data-menu-index]');
    if (!row || (event.relatedTarget instanceof Node && row.contains(event.relatedTarget))) return;
    const index = Number(row.dataset['menuIndex']);
    const item = this.menuList[index];
    if (item?.children?.length && !item.disabled) {
      this.zone.run(() => this.openSubMenu(index));
    } else if (this.activeSubmenuIndex !== null) {
      this.zone.run(() => this.activeSubmenuIndex = null);
    }
  };

  private onMenuLeave = () => {
    const index = this.activeSubmenuIndex;
    if (index !== null) this.zone.run(() => this.hideSubMenu(index));
  };

  private openSubMenu(index: number) {
    clearTimeout(this.submenuTimeout);
    if (this.activeSubmenuIndex === index) return;
    this.activeSubmenuIndex = index;
    // Render just this menu before measuring it, avoiding a timer and a frame at (0, 0).
    this.cd.detectChanges();
    if (this.submenuBox) this.calculateSubmenuPosition(index);
  }

  // 计算子菜单位置
  calculateSubmenuPosition(index: number) {
    const menuItems = this.menuItems.toArray();
    let targetItemIndex = 0;
    let visibleItemCount = 0;

    // 计算目标菜单项在可见项中的索引
    for (let i = 0; i <= index; i++) {
      const item = this.menuList[i];
      // 跳过分隔符
      if (item.sep) {
        continue;
      }
      // 检查是否应该渲染这个菜单项
      const shouldRender = (item.children && item.children.length > 0) || (!item.children && this.showInRouter(item));
      if (shouldRender) {
        if (i === index) {
          targetItemIndex = visibleItemCount;
        }
        visibleItemCount++;
      }
    }

    if (menuItems[targetItemIndex]) {
      const menuItemElement = menuItems[targetItemIndex].nativeElement;
      const menuBoxElement = this.menuBox.nativeElement;
      const menuBoxRect = menuBoxElement.getBoundingClientRect();
      const itemRect = menuItemElement.getBoundingClientRect();
      if (this.toolbar && (itemRect.bottom <= menuBoxRect.top || itemRect.top >= menuBoxRect.bottom)) {
        this.activeSubmenuIndex = null;
        return;
      }

      const submenuWidth = this.submenuBox?.nativeElement?.getBoundingClientRect().width || 180;
      const shouldOpenLeft = this.submenuDirection === 'left'
        || (this.submenuDirection === 'auto'
          && menuBoxRect.right + submenuWidth + 2 > window.innerWidth
          && menuBoxRect.left - submenuWidth - 2 >= 0);
      const preferredLeft = shouldOpenLeft
        ? menuBoxRect.left - submenuWidth - 2
        : menuBoxRect.right + 2;
      const left = Math.max(8, Math.min(preferredLeft, window.innerWidth - submenuWidth - 8));
      const top = itemRect.top;

      this.submenuOpensLeft = shouldOpenLeft;

      this.submenuPosition = {
        left: left + 'px',
        top: top - 2 + 'px'
      };

      if (this.toolbar) {
        const height = this.submenuBox.nativeElement.scrollHeight + 2;
        const overlaps = left < menuBoxRect.right && left + submenuWidth > menuBoxRect.left;
        let maxHeight = window.innerHeight - 16;
        let submenuTop = Math.max(8, Math.min(top - 7, window.innerHeight - height - 8));
        if (overlaps) {
          // Small screens have no side gutter. Keep the parent row visible.
          const above = itemRect.top - 10;
          const below = window.innerHeight - itemRect.bottom - 10;
          const openBelow = below >= height || below >= above;
          maxHeight = openBelow ? below : above;
          submenuTop = openBelow ? itemRect.bottom + 2 : top - Math.min(height, above) - 2;
        }
        this.submenuPosition.top = submenuTop + 'px';
        this.submenuMaxHeight = maxHeight + 'px';
        this.submenuOverflow = 'auto';
      } else {
        this.calculateSubmenuHeight(top);
      }
    }
  }

  // 计算子菜单最大高度
  calculateSubmenuHeight(submenuTop: number) {
    const windowHeight = window.innerHeight;
    const submenuTopFromWindow = submenuTop;

    // 预估子菜单项数量和高度
    const submenuItems = this.menuList[this.activeSubmenuIndex]?.children || [];
    const itemHeight = 30; // 每个菜单项高度
    const padding = 6; // 上下padding (3px * 2)
    const estimatedSubmenuHeight = submenuItems.length * itemHeight + padding;

    // 计算最大可用高度 (窗口高度 - 子菜单顶部距离 - 底部预留空间)
    const bottomPadding = 10; // 底部预留空间
    const maxAvailableHeight = windowHeight - submenuTopFromWindow - bottomPadding;

    // 如果预估高度超过最大可用高度,启用滚动
    if (estimatedSubmenuHeight > maxAvailableHeight) {
      this.submenuMaxHeight = maxAvailableHeight + 'px';
      this.submenuOverflow = 'auto';
    } else {
      this.submenuMaxHeight = 'none';
      this.submenuOverflow = 'visible';
    }
  }

  // 隐藏子菜单
  hideSubMenu(index: number) {
    if (this.toolbar && (index !== this.activeSubmenuIndex || this.submenuBox?.nativeElement.matches(':focus-within'))) return;
    // 延时隐藏，给用户时间移动到子菜单
    clearTimeout(this.submenuTimeout);
    this.submenuTimeout = setTimeout(() => {
      if (this.activeSubmenuIndex === index) {
        this.activeSubmenuIndex = null;
      }
    }, 100);
  }

  // 保持子菜单打开
  keepSubMenuOpen(index: number) {
    if (this.submenuTimeout) {
      clearTimeout(this.submenuTimeout);
    }
    this.activeSubmenuIndex = index;
  }

  subItemClick(event, subItem) {
    if (event.type === 'keydown') event.preventDefault();
    const parentItem = this.menuList[this.activeSubmenuIndex];
    if (parentItem.selectable !== false) {
      parentItem.children.forEach(item => {
        item['check'] = false
      });
      subItem['check'] = true
    }
    this.subItemClickEvent.emit(subItem);
  }
}
