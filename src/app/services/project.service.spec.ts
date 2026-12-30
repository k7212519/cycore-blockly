import { BehaviorSubject, of, Subject } from 'rxjs';
import { ProjectService } from './project.service';

describe('ProjectService macro mutations', () => {
  let service: ProjectService;

  beforeEach(() => {
    service = Object.create(ProjectService.prototype);
    (service as any).currentProjectIdSubject = new BehaviorSubject<string>('project-a');
    (service as any).serverMacroMutationQueues = new Map<string, Promise<void>>();
    service.currentPackageData = { name: 'test-project' };
  });

  it('serializes macro writes and keeps one stable project id', async () => {
    let storedPackage: any = { name: 'test-project', MACROS: [] };
    spyOn(service, 'getPackageJson').and.callFake(async (projectId?: string) => {
      expect(projectId).toBe('project-a');
      return JSON.parse(JSON.stringify(storedPackage));
    });
    const save = spyOn(service, 'saveServerFile').and.callFake(async (_path, content, projectId) => {
      expect(projectId).toBe('project-a');
      storedPackage = JSON.parse(content);
    });

    await Promise.all([
      service.addMacro('FIRST=1'),
      service.addMacro('SECOND=2'),
    ]);

    expect(save).toHaveBeenCalledTimes(2);
    expect(storedPackage.MACROS).toEqual([['FIRST=1'], ['SECOND=2']]);
    expect((service as any).serverMacroMutationQueues.size).toBe(0);
  });

  it('cancels a macro write when the project changes during its read', async () => {
    let finishRead!: (pkg: any) => void;
    const read = spyOn(service, 'getPackageJson').and.returnValue(new Promise(resolve => {
      finishRead = resolve;
    }));
    const save = spyOn(service, 'saveServerFile').and.resolveTo();

    const mutation = service.removeMacro('LV_USE_STDLIB_STRING');
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(read).toHaveBeenCalledOnceWith('project-a');

    service.currentProjectId = '';
    finishRead({ MACROS: [['LV_USE_STDLIB_STRING=LV_STDLIB_CLIB']] });

    await expectAsync(mutation).toBeResolved();
    expect(save).not.toHaveBeenCalled();
  });

  it('ignores a late generator macro callback when no project is open', async () => {
    service.currentProjectId = '';
    const read = spyOn(service, 'getPackageJson');
    const save = spyOn(service, 'saveServerFile').and.resolveTo();

    await service.removeMacro('LV_USE_STDLIB_STRING');

    expect(read).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
  });
});

describe('ProjectService editor initialization', () => {
  let service: ProjectService;
  const project = {
    projectId: 'a', editor: 'blockly', name: 'demo',
    packageJson: { name: 'demo', dependencies: { '@aily-project/board-test': '1' } },
  };

  beforeEach(() => {
    service = Object.assign(Object.create(ProjectService.prototype), {
      currentProjectIdSubject: new BehaviorSubject(''),
      currentProjectPathSubject: new BehaviorSubject(''),
      stateSubject: new BehaviorSubject('default'),
      uiService: { closeTerminal: () => {} },
      router: { navigate: async () => true },
    });
    spyOn(service, 'getServerProject').and.resolveTo(project);
  });

  it('reads details once through navigation and board initialization, then fetches fresh data', async () => {
    const read = spyOn(service, 'readServerFile').and.resolveTo('{}');
    await service.projectOpenById('a');
    const info = await service.getEditorProject('a');
    await service.getBoardJson(info.packageJson);
    expect(read).toHaveBeenCalledOnceWith('node_modules/@aily-project/board-test/board.json');
    expect(service.getServerProject).toHaveBeenCalledOnceWith('a');

    await service.getEditorProject('a');
    expect(service.getServerProject).toHaveBeenCalledTimes(2);
  });

  it('fetches details on direct entry and never reuses another project', async () => {
    await service.getEditorProject('a');
    expect(service.stateSubject.value).toBe('loading');
    await service.projectOpenById('a');
    await service.getEditorProject('b');
    expect(service.getServerProject).toHaveBeenCalledWith('b');
    expect(service.getServerProject).toHaveBeenCalledTimes(3);
  });

  it('ends the loading notification when fetching the project fails', async () => {
    (service.getServerProject as jasmine.Spy).and.rejectWith(new Error('offline'));
    await expectAsync(service.projectOpenById('a')).toBeRejectedWithError('offline');
    expect(service.stateSubject.value).toBe('error');
  });

  it('discards details when navigation is cancelled', async () => {
    (service as any).router.navigate = async () => false;
    await service.projectOpenById('a');
    expect(service.stateSubject.value).not.toBe('loading');
    await service.getEditorProject('a');
    expect(service.getServerProject).toHaveBeenCalledTimes(2);
  });
});

describe('ProjectService build mode', () => {
  it('requests a clean build only for the selected project without invalidating uploads', async () => {
    const post = jasmine.createSpy('post').and.returnValue(of({ code: 200, data: { success: true, projectId: 'a' } }));
    const service: ProjectService = Object.assign(Object.create(ProjectService.prototype), {
      currentProjectIdSubject: new BehaviorSubject('a'),
      fullBuildProjects: new Set<string>(),
      http: { post },
    });
    expect(service.fullBuild).toBeFalse();
    const last = await service.compileServerProject('setup');
    expect(post.calls.mostRecent().args[1]).toEqual({ code: 'setup' });
    service.fullBuild = true;
    expect(service.lastServerCompileResult).toBe(last);
    await service.compileServerProject('setup');
    expect(post.calls.mostRecent().args[1]).toEqual({ code: 'setup', fullBuild: true });
    await service.compileServerProject(undefined, 'b');
    expect(post.calls.mostRecent().args[1].fullBuild).toBeUndefined();
    await service.compileServerProject();
    expect(post.calls.mostRecent().args[1].fullBuild).toBeTrue();
    service.fullBuild = false;
    await service.compileServerProject();
    expect(post.calls.mostRecent().args[1].fullBuild).toBeUndefined();
  });
});

describe('ProjectService firmware lifetime', () => {
  it('drops builds after writes, project switches and late responses', async () => {
    const result = { projectId: 'a', success: true, artifactId: 'old', flashFiles: [{}] };
    const response = new Subject<any>();
    const service: ProjectService = Object.assign(Object.create(ProjectService.prototype), {
      currentProjectIdSubject: new BehaviorSubject('a'),
      currentProjectPathSubject: new BehaviorSubject('path'),
      fullBuildProjects: new Set<string>(),
      http: { post: () => of({code: 200, data: result}), put: () => of({code: 200}) },
    });
    await service.compileServerProject();
    expect(service.lastServerCompileResult).toBeTruthy();
    await service.saveServerFile('main.ino', 'changed');
    expect(service.lastServerCompileResult).toBeNull();
    await service.compileServerProject();
    service.currentProjectId = 'b';
    expect(service.lastServerCompileResult).toBeNull();
    service.currentProjectId = 'a';
    (service as any).http.post = () => response;
    const pending = service.compileServerProject();
    service.currentProjectId = 'b';
    response.next({code: 200, data: result});
    await pending;
    expect(service.lastServerCompileResult).toBeNull();
  });
});
