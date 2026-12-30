import { BehaviorSubject, of } from 'rxjs';
import { HeaderComponent } from '../../../main-window/components/header/header.component';
import { ActionService } from '../../../services/action.service';
import { ProjectService } from '../../../services/project.service';
import { CodeEditorComponent } from '../code-editor.component';
import { _ProjectService } from './project.service';

describe('Code editor project save', () => {
  function setup() {
    const actionService = new ActionService();
    const stateSubject = new BehaviorSubject('loaded');
    const saveServerFile = jasmine.createSpy('saveServerFile').and.resolveTo();
    const getPackageJson = jasmine.createSpy('getPackageJson').and.resolveTo({});
    const project: ProjectService = Object.assign(Object.create(ProjectService.prototype), {
      actionService, stateSubject, saveServerFile, getPackageJson,
      currentProjectIdSubject: new BehaviorSubject('id'),
      currentProjectPathSubject: new BehaviorSubject('path'),
    });
    const openedFiles = ['main.ino', 'a.h', 'b.h'].map((path, index) => ({
      path, content: index ? 'new' : 'old', savedContent: 'old', isDirty: index !== 0,
    }));
    const editor = Object.assign(Object.create(CodeEditorComponent.prototype), {
      openedFiles, projectService: project, isProfessionalMode: true,
    });
    const service = new _ProjectService(actionService, project, null, null, null, null, null);
    service.registerCodeEditor(editor);
    service.init();
    const error = jasmine.createSpy('error');
    const header: HeaderComponent = Object.assign(Object.create(HeaderComponent.prototype), {
      projectService: project, message: { error },
      modal: { create: () => ({ afterClose: of({ result: 'save' }) }) },
    });
    return { project, header, openedFiles, saveServerFile, getPackageJson, stateSubject, error };
  }

  it('saves every modified tab through the menu and skips unchanged files', async () => {
    const { header, openedFiles, saveServerFile, stateSubject } = setup();
    await header.process({ name: 'Save', action: 'project-save' });
    expect(saveServerFile.calls.allArgs()).toEqual([
      ['a.h', 'new', 'id', 'old'], ['b.h', 'new', 'id', 'old'],
    ]);
    expect(openedFiles.some(file => file.isDirty)).toBeFalse();
    expect(stateSubject.value).toBe('saved');
  });

  it('waits for all writes, blocks closing on conflict and retries only the failed file', async () => {
    const { header, project, openedFiles, saveServerFile, stateSubject, error } = setup();
    let finish: () => void;
    const pending = new Promise<void>(resolve => finish = resolve);
    saveServerFile.and.callFake((path: string) => path === 'a.h' ? Promise.reject(new Error('conflict')) : pending);
    const closing = header.checkUnsavedChanges('close');
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(stateSubject.value).toBe('saving');
    finish();
    expect(await closing).toBeFalse();
    expect(error).toHaveBeenCalledWith('a.h: conflict');
    expect(stateSubject.value).toBe('error');
    expect(openedFiles.map(file => file.isDirty)).toEqual([false, true, false]);
    saveServerFile.calls.reset();
    saveServerFile.and.resolveTo();
    expect(await project.save()).toEqual({ success: true, path: 'path' });
    expect(saveServerFile).toHaveBeenCalledOnceWith('a.h', 'new', 'id', 'old');
  });

  it('keeps changes made while a write is in flight', async () => {
    const { project, openedFiles, stateSubject } = setup();
    const saving = project.save();
    openedFiles[1].content = 'newer';
    expect((await saving).success).toBeFalse();
    expect(stateSubject.value).toBe('error');
    expect(openedFiles[1].savedContent).toBe('new');
    expect(openedFiles[1].isDirty).toBeTrue();
  });

  it('returns an error when refreshing project metadata fails', async () => {
    const { project, getPackageJson, stateSubject } = setup();
    getPackageJson.and.rejectWith(new Error('offline'));
    expect(await project.save()).toEqual({ success: false, error: 'offline', path: 'path' });
    expect(stateSubject.value).toBe('error');
  });
});

describe('Code editor firmware selection', () => {
  it('recompiles after a manual save and a project switch, and reuses only a verified build', async () => {
    const actions = new ActionService();
    const builds: string[] = [];
    const flashed: string[] = [];
    const project: ProjectService = Object.assign(Object.create(ProjectService.prototype), {
      currentProjectIdSubject: new BehaviorSubject('a'),
      currentProjectPathSubject: new BehaviorSubject('path'),
      fullBuildProjects: new Set<string>(),
      http: {
        put: () => of({ code: 200 }),
        post: () => {
          const projectId = project.currentProjectId;
          builds.push(projectId);
          return of({ code: 200, data: {
            projectId, success: true, artifactId: projectId + builds.length,
            inputRevision: 'rev', flashFiles: [{}],
          } });
        },
        get: () => of({ code: 200, data: { current: true, inputRevision: 'rev' } }),
      },
    });
    const workflow = { startBuild: () => true, finishBuild: () => {}, startUpload: () => true, finishUpload: () => {} };
    const flash = { flashLastCompile: async () => {
      flashed.push(project.lastServerCompileResult!.artifactId!);
      return { state: 'done' };
    } };
    const notifications = { update: () => {} };
    const service = new _ProjectService(actions, project, notifications as any, notifications as any,
      { currentPort: {} } as any, workflow as any, flash as any);
    service.registerCodeEditor({ openedFiles: [], saveFile: async () => {} });
    service.init();
    const upload = () => actions.dispatchWithFeedback('upload-begin', {}).toPromise();
    await project.compileServerProject();
    await project.saveServerFile('main.ino', 'changed');
    await upload();
    await upload();
    project.currentProjectId = 'b';
    await upload();
    expect(builds).toEqual(['a', 'a', 'b']);
    expect(flashed).toEqual(['a2', 'a2', 'b3']);
    service.destroy();
  });
});
