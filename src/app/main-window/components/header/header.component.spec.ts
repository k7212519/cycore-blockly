import { HeaderComponent } from './header.component';

describe('Serial menu build mode', () => {
  it('switches modes without a connected port or editing board options', async () => {
    const projectService = {
      isServerProject: true,
      fullBuild: false,
      updateEsp32ConfigMenu: async () => [],
      getPackageJson: jasmine.createSpy('getPackageJson'),
    };
    const header: HeaderComponent = Object.assign(Object.create(HeaderComponent.prototype), {
      projectService,
      serialService: { getSerialPorts: async () => [], getPortSelectionItems: () => [] },
      translate: { instant: (key: string) => key },
      cd: { detectChanges: () => {} },
      showPortList: true,
    });
    const modes = () => header.configList.find(item => item.name === 'SERIAL.BUILD_MODE')!.children!;
    await header.getDevicePortList();
    expect(modes().map(item => item.check)).toEqual([true, false]);
    await header.selectSubItem(modes()[1]);
    expect(projectService.fullBuild).toBeTrue();
    expect(header.showPortList).toBeFalse();
    await header.getDevicePortList();
    expect(modes().map(item => item.check)).toEqual([false, true]);
    await header.selectSubItem(modes()[0]);
    expect(projectService.fullBuild).toBeFalse();
    expect(projectService.getPackageJson).not.toHaveBeenCalled();
  });
});

describe('Header theme shortcut', () => {
  it('dismisses the hint immediately and accepts another click while saving', async () => {
    const themeService = {
      isLight: false,
      confirm: jasmine.createSpy('confirm').and.callFake(async (theme: string) => {
        themeService.isLight = theme === 'light';
      }),
    };
    const header: HeaderComponent = Object.assign(Object.create(HeaderComponent.prototype), {
      themeService,
      showThemeHint: true,
    });

    expect(header.themeToggleIcon).toBe('moon');
    expect(header.themeToggleTitle).toBe('MENU.SWITCH_TO_LIGHT');
    const first = header.toggleTheme();
    expect(header.showThemeHint).toBeFalse();
    expect(header.themeToggleIcon).toBe('sun');
    expect(header.themeToggleTitle).toBe('MENU.SWITCH_TO_DARK');
    const second = header.toggleTheme();
    expect(header.themeToggleIcon).toBe('moon');
    await Promise.all([first, second]);
    expect(themeService.confirm.calls.allArgs()).toEqual([['light'], ['dark']]);
  });
});
