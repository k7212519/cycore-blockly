import { Injectable } from '@angular/core';
import { NzModalService } from 'ng-zorro-antd/modal';
import { BlocklyService } from './blockly.service';
import { ActionService } from '../../../services/action.service';
import { ProjectService as AppProjectService } from '../../../services/project.service';


@Injectable({
  providedIn: 'root'
})
export class _ProjectService {

  currentProjectPath;
  currentPackageData;
  private savedServerJson = '';
  private initialized = false; // 防止重复初始化

  constructor(
    private blocklyService: BlocklyService,
    private actionService: ActionService,
    private appProjectService: AppProjectService,
    private modal: NzModalService
  ) { }

  init() {
    if (this.initialized) {
      console.warn('_ProjectService 已经初始化过了，跳过重复初始化');
      return;
    }
    
    this.initialized = true;

    this.actionService.listen('project-save', async (action) => {
      await this.save(action.payload.path);
    }, 'project-save-handler');
    this.actionService.listen('project-check-unsaved', (action) => {
      let result = this.hasUnsavedChanges();
      return { hasUnsavedChanges: result };
    }, 'project-check-unsaved-handler');
  }

  // 初始化历史服务（在设置 currentProjectPath 后调用）
  initHistory() {
  }

  destroy() {
    this.actionService.unlisten('project-save-handler');
    this.actionService.unlisten('project-check-unsaved-handler');
    this.initialized = false; // 重置初始化状态
  }

  close() {

  }

  markSavedSnapshot(jsonData: any) {
    this.savedServerJson = JSON.stringify(jsonData || {});
  }

  hasUnsavedChanges(): boolean {
    try {
      // 获取当前工作区的 JSON 数据
      const currentWorkspaceJson = this.blocklyService.getWorkspaceJson();
      return JSON.stringify(currentWorkspaceJson) !== this.savedServerJson;
    } catch (error) {
      console.error('检查未保存更改时出错:', error);
      // 出错时，保守地返回 true，表示可能有未保存的更改
      return true;
    }
  }

  async save(_path: string, _createHistory: boolean = true) {
    const jsonData = this.blocklyService.getWorkspaceJson();
    const projectId = this.appProjectService.currentProjectId;
    const submitted = JSON.stringify(jsonData);
    try {
      await this.appProjectService.saveServerBlockly(jsonData, projectId);
    } catch (error) {
      if (error instanceof Error && error.message.includes('VERSION_CONFLICT') &&
          projectId === this.appProjectService.currentProjectId) {
        this.modal.confirm({
          nzTitle: '云端项目已变化，未覆盖云端内容',
          nzContent: '当前积木仍在编辑器中。建议先下载本地副本，再重新打开云端项目进行核对。',
          nzOkText: '下载积木副本',
          nzCancelText: '留在编辑器',
          nzOnOk: () => {
            const url = URL.createObjectURL(new Blob([submitted], {type: 'application/json'}));
            const link = document.createElement('a');
            link.href = url;
            link.download = 'project-' + projectId + '.abi';
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
          },
        });
      }
      throw error;
    }
    this.savedServerJson = submitted;
    if (this.hasUnsavedChanges()) throw new Error('保存期间积木已修改，请再次保存');
  }

  async saveCurrentProject(createHistory: boolean = true): Promise<void> {
    const path = this.appProjectService.currentProjectPath || this.currentProjectPath;
    this.appProjectService.stateSubject.next('saving');

    try {
      await this.save(path, createHistory);
      this.appProjectService.stateSubject.next('saved');
    } catch (error) {
      this.appProjectService.stateSubject.next('error');
      throw error;
    }
  }

}
