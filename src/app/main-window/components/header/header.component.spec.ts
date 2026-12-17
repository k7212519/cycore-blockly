import { HeaderComponent } from './header.component';

describe('Serial menu build mode', () => {
  function setup() {
    const projectService = {
      isServerProject: true,
      fullBuild: false,
      currentProjectId: 'first',
      currentPackageData: { name: 'First' },
      updateEsp32ConfigMenu: jasmine.createSpy('loadOptions').and.resolveTo([]),
      getPackageJson: jasmine.createSpy('getPackageJson'),
    };
    const header: HeaderComponent = Object.assign(Object.create(HeaderComponent.prototype), {
      projectService,
      serialService: { getSerialPorts: async () => [], getPortSelectionItems: () => [] },
      translate: { instant: (key: string) => key },
      cd: { detectChanges: () => {} },
      showPortList: true,
      configList: [],
    });
    return { header, projectService };
  }

  it('publishes a complete menu once and shares a pending request with a refresh', async () => {
    const { header, projectService } = setup();
    let finish!: () => void;
    const options = [{ name: 'Speed', children: [{ name: '115200', check: true }] }];
    projectService.updateEsp32ConfigMenu.and.returnValue(new Promise(resolve => {
      finish = () => resolve(options);
    }));

    const opening = header.getDevicePortList();
    const refresh = header.getDevicePortList();
    await Promise.resolve();
    expect(header.configList).toEqual([]);
    expect(projectService.updateEsp32ConfigMenu).toHaveBeenCalledTimes(1);
    finish();
    await Promise.all([opening, refresh]);
    expect(header.configList.map(item => item.name)).toEqual(['SERIAL.NO_DEVICE', undefined, 'SERIAL.BUILD_MODE', 'Speed']);

    // Menu radio buttons mutate their input, not the prefetched snapshot.
    header.configList[3].children![0].check = false;
    await header.getDevicePortList();
    expect(header.configList[3].children![0].check).toBeTrue();
    expect(projectService.updateEsp32ConfigMenu).toHaveBeenCalledTimes(1);
    projectService.currentPackageData = { name: 'Changed' };
    await header.getDevicePortList();
    expect(projectService.updateEsp32ConfigMenu).toHaveBeenCalledTimes(2);
  });

  it('discards late results after closing and retries failed option requests', async () => {
    const { header, projectService } = setup();
    projectService.updateEsp32ConfigMenu.and.resolveTo(null);
    const opening = header.getDevicePortList();
    header.closePortList();
    await opening;
    expect(header.configList).toEqual([]);
    projectService.updateEsp32ConfigMenu.and.resolveTo([{ name: 'Size' }]);
    await header.getDevicePortList();
    expect(header.configList.some(item => item.name === 'Size')).toBeTrue();
    expect(projectService.updateEsp32ConfigMenu).toHaveBeenCalledTimes(2);
  });

  it('switches modes without a connected port or editing board options', async () => {
    const { header, projectService } = setup();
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
