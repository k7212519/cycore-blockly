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
