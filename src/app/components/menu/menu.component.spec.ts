import { ChangeDetectorRef, NgZone } from '@angular/core';
import { MenuComponent } from './menu.component';

describe('Toolbar menus', () => {
  function createMenu(isMac = false) {
    return new MenuComponent(
      jasmine.createSpyObj('Router', ['navigate']),
      jasmine.createSpyObj('PlatformService', { isMac }),
      new NgZone({}),
      jasmine.createSpyObj<ChangeDetectorRef>('ChangeDetectorRef', ['detectChanges']),
    );
  }

  it('keeps shortcut labels compact only in macOS toolbars', () => {
    const menu = createMenu(true);
    expect(menu.formatShortcutForDisplay('Ctrl/⌘ + S')).toBe('⌘ + S');
    menu.toolbar = true;
    expect(menu.formatShortcutForDisplay('Ctrl/⌘ + S')).toBe('⌘\u2009S');
    const windowsMenu = createMenu(false);
    windowsMenu.toolbar = true;
    expect(windowsMenu.formatShortcutForDisplay('Ctrl/⌘ + S')).toBe('Ctrl + S');
  });

  it('ignores the opening click and only activates rows with submenus on hover', () => {
    const menu = createMenu();
    menu.toolbar = true;
    menu.menuList = [{ name: 'Item' }, { children: [{ name: 'Help' }] }];
    const box = document.createElement('div');
    menu.menuBox = { nativeElement: box };
    const trigger = document.createElement('button');
    menu.trigger = trigger;
    const rows = menu.menuList.map((_, index) => {
      const row = document.createElement('div');
      row.dataset['menuIndex'] = String(index);
      box.appendChild(row);
      return row;
    });
    document.body.append(trigger, box);
    const close = jasmine.createSpy('close');
    menu.closeEvent.subscribe(close);
    trigger.addEventListener('click', () => menu.ngAfterViewInit(), { once: true });
    try {
      trigger.click();
      expect(close).not.toHaveBeenCalled();
      const hover = (row: HTMLElement) => row.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
      hover(rows[0]);
      expect(menu.activeSubmenuIndex).toBeNull();
      hover(rows[1]);
      expect(menu.activeSubmenuIndex).toBe(1);
      hover(rows[0]);
      expect(menu.activeSubmenuIndex).toBeNull();
      document.body.click();
      expect(close).toHaveBeenCalledTimes(1);
    } finally {
      menu.ngOnDestroy();
      trigger.remove();
      box.remove();
    }
  });

  it('keeps a scrolling submenu anchored until its parent leaves view', () => {
    const menu = createMenu();
    menu.toolbar = true;
    menu.menuList = [{ children: [{ name: 'Build' }] }];
    menu.activeSubmenuIndex = 0;
    const row = document.createElement('div');
    const rect = spyOn(row, 'getBoundingClientRect').and.returnValue(new DOMRect(10, 100, 160, 34));
    const main = document.createElement('div');
    spyOn(main, 'getBoundingClientRect').and.returnValue(new DOMRect(8, 60, 180, 180));
    menu.menuBox = { nativeElement: main };
    menu.submenuBox = { nativeElement: document.createElement('div') };
    menu.menuItems = jasmine.createSpyObj('QueryList', { toArray: [{ nativeElement: row }] });
    menu.onMenuScroll();
    expect(menu.activeSubmenuIndex).toBe(0);
    rect.and.returnValue(new DOMRect(10, 5, 160, 34));
    menu.onMenuScroll();
    expect(menu.activeSubmenuIndex).toBeNull();
  });
});
