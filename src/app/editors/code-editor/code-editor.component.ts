import { Component, TemplateRef } from '@angular/core';
import { UiService } from '../../services/ui.service';
import { AgentConnectionComponent } from './components/agent-connection/agent-connection.component';
import { FileTreeComponent } from './components/file-tree/file-tree.component';
import { NzTabsModule } from 'ng-zorro-antd/tabs';
import { NzModalService } from 'ng-zorro-antd/modal';
import { CommonModule } from '@angular/common';
import { ProjectService } from '../../services/project.service';
import { MonacoEditorComponent } from './components/monaco-editor/monaco-editor.component';
import { ActivatedRoute } from '@angular/router';
import { NzLayoutComponent, NzLayoutModule } from "ng-zorro-antd/layout";
import { NzResizableModule, NzResizeEvent } from 'ng-zorro-antd/resizable';
import { NzMessageService } from 'ng-zorro-antd/message';
import { BuilderService } from '../../services/builder.service';
import { UploaderService } from '../../services/uploader.service';
import { BrowserService } from '../../services/browser.service';
import { ViewChild, AfterViewInit, OnInit, OnDestroy } from '@angular/core';
import { _ProjectService } from './services/project.service';
import { ProfessionalLibraryReferenceComponent } from './components/professional-library-reference/professional-library-reference.component';
import { BlocklyService } from '../blockly-editor/services/blockly.service';

import { AgentBridgeService, newRevision } from './services/agent-bridge.service';

export interface OpenedFile {
  savedContent: string;
  revision: string;
  path: string;      // 文件路径
  title: string;     // 显示的文件名
  content: string;   // 文件内容
  isDirty: boolean;  // 是否有未保存的更改
  editorState?: {    // 编辑器状态
    scrollTop?: number;       // 滚动位置
    scrollLeft?: number;      // 水平滚动位置
    cursorPosition?: any;     // 光标位置
    selections?: any[];       // 选择区域
    viewState?: any;          // Monaco编辑器视图状态
  };
}

@Component({
  selector: 'app-code-editor',
  providers: [AgentBridgeService],
  imports: [
    FileTreeComponent,
    AgentConnectionComponent,
    NzTabsModule,
    MonacoEditorComponent,
    CommonModule,
    NzLayoutComponent,
    NzLayoutModule,
    NzResizableModule,
    ProfessionalLibraryReferenceComponent,
  ],
  templateUrl: './code-editor.component.html',
  styleUrl: './code-editor.component.scss'
})
export class CodeEditorComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('agentTool', { static: true }) private agentTool!: TemplateRef<unknown>;
  agentProjectName = '';
  private destroyed = false;

  // Monaco编辑器组件引用
  @ViewChild(FileTreeComponent) fileTree?: FileTreeComponent;
  @ViewChild(MonacoEditorComponent) monacoEditorRef!: MonacoEditorComponent;

  // 当前编辑器内容
  code: string = '';
  // 当前选中的文件路径
  selectedFile: string = '';
  // 当前打开的文件
  openedFiles: OpenedFile[] = [];
  // 当前选中的标签页索引
  selectedIndex = 0;

  loaded = false;
  isProfessionalMode = false;
  leftPanelMode: 'library' | 'files' = 'files';

  // 定期保存状态的定时器
  private saveStateTimer?: any;
  private loadedId = '';

  get projectPath() {
    return this.projectService.currentProjectPath
  }

  constructor(
    public bridge: AgentBridgeService,
    private ui: UiService,
    private modal: NzModalService,
    private projectService: ProjectService,
    private _ProjectService: _ProjectService,
    private activatedRoute: ActivatedRoute,
    private message: NzMessageService,
    private builderService: BuilderService,
    private uploadService: UploaderService,
    private browserService: BrowserService,
    private blocklyService: BlocklyService,
  ) {
  }

  async ngOnInit() {
    // 初始化 _ProjectService
    this._ProjectService.init();

    // 注册当前组件到 _ProjectService
    this._ProjectService.registerCodeEditor(this);

    this.activatedRoute.queryParams.subscribe(async params => {
      if (params['projectId']) {
        try {
          await this.loadServerProject(params['projectId']);
        } catch (error) {
          console.error('加载项目失败', error);
          this.message.error('加载项目失败，请检查项目文件是否完整');
        }
      } else {
        this.clearAgentTool();
        this.message.error('没有找到项目');
      }
    });

    // 启动定期保存编辑器状态的定时器（每5秒保存一次）
    this.saveStateTimer = setInterval(() => {
      this.saveCurrentTabState();
    }, 5000);
  }

  private clearAgentTool(): void {
    if (this.ui.agentTool() === this.agentTool) this.ui.agentTool.set(null);
    this.bridge.disconnect();
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.clearAgentTool();
    // 注销当前组件
    this._ProjectService.unregisterCodeEditor();
    this._ProjectService.destroy();

    // 保存当前标签页状态
    this.saveCurrentTabState();

    // 清理定时器
    if (this.saveStateTimer) {
      clearInterval(this.saveStateTimer);
    }

    this.builderService.cancel();
    this.uploadService.cancel();

    this.browserService.setTitle('CYCORE-MCU-DevCloud');

    if (this.isProfessionalMode) {
      this.blocklyService.reset();
    }
  }

  ngAfterViewInit(): void {

  }

  async loadServerProject(projectId: string) {
    if (this.loaded && projectId === this.loadedId) return;
    this.clearAgentTool();
    this.loadedId = projectId;
    this.loaded = false;
    this.isProfessionalMode = false;
    this.openedFiles = [];
    this.selectedIndex = 0;
    this.selectedFile = '';
    this.code = '';
    this.projectService.currentProjectId = projectId;
    const projectInfo = await this.projectService.getEditorProject(projectId);
    if (this.destroyed || projectId !== this.projectService.currentProjectId) return;
    const packageJson = projectInfo.packageJson || {};
    this.browserService.setTitle(`CYCORE-MCU-DevCloud - ${packageJson.nickname || packageJson.name || projectInfo.name}`);
    this.projectService.currentPackageData = packageJson;
    this.isProfessionalMode = projectInfo.editor === 'code';
    this.leftPanelMode = 'files';
    this.resizedSiderWidth = undefined;
    if (this.isProfessionalMode) {
      await this.loadProfessionalBoardContext(projectId);
      if (this.destroyed || projectId !== this.projectService.currentProjectId) return;
    }
    this.projectService.stateSubject.next('loaded');
    this.loaded = true;
    if (this.isProfessionalMode) {
      this.agentProjectName = packageJson.nickname || packageJson.name || projectInfo.name;
      this.ui.agentTool.set(this.agentTool);
      await this.openInitialServerSketch();
    }
  }

  private async loadProfessionalBoardContext(projectId: string): Promise<void> {
    this.projectService.currentBoardConfig = undefined;
    try {
      const boardConfig = await this.projectService.getBoardJson(this.projectService.currentPackageData);
      if (this.destroyed || projectId !== this.projectService.currentProjectId) return;
      this.projectService.currentBoardConfig = boardConfig;
      this.blocklyService.boardConfig = boardConfig;
      window['boardConfig'] = boardConfig;
      window['packageJson'] = this.projectService.currentPackageData;
      window['projectService'] = this.projectService;
    } catch (error) {
      console.warn('加载专业模式开发板配置失败:', error);
    }
  }

  // 从文件树选择文件时触发
  async selectedFileChange(file: any) {
    // 先保存当前标签页的状态
    this.saveCurrentTabState();

    const filePath = file.path;
    // 检查文件是否已经打开
    const existingFileIndex = this.openedFiles.findIndex(f => f.path === filePath);

    if (existingFileIndex >= 0) {
      // 如果已经打开，切换到该标签页
      this.selectedIndex = existingFileIndex;
    } else {
      // 否则新建标签页
      const projectId = this.projectService.currentProjectId;
      const content = await this.projectService.readServerFile(filePath, projectId);
      if (projectId !== this.projectService.currentProjectId || this.openedFiles.some(f => f.path === filePath)) return;
      const newFile: OpenedFile = {
        path: filePath,
        title: file.title,
        content: content,
        savedContent: content,
        revision: newRevision(),
        isDirty: false,
        editorState: {} // 初始化编辑器状态
      };

      this.openedFiles.push(newFile);
      this.selectedIndex = this.openedFiles.length - 1;
    }

    // 延迟更新代码，确保界面已更新
    setTimeout(() => {
      this.updateCurrentCode();
    }, 0);
  }

  /**
   * 检查是否为C/C++/Arduino文件
   */
  private isCppFile(filePath: string): boolean {
    const extension = filePath.toLowerCase().split('.').pop();
    return ['cpp', 'c', 'h', 'hpp', 'ino', 'cc', 'cxx', 'hxx'].includes(extension || '');
  }

  // 更新当前编辑器内容
  async updateCurrentCode() {
    if (this.selectedIndex >= 0 && this.selectedIndex < this.openedFiles.length) {
      const currentFile = this.openedFiles[this.selectedIndex];
      // console.log('更新编辑器内容:', currentFile.title, '存储的状态:', currentFile.editorState);
      this.code = currentFile.content;
      this.selectedFile = currentFile.path;

      // 延迟恢复编辑器状态，确保内容已经更新
      setTimeout(async () => {
        if (currentFile.editorState) {
          await this.restoreEditorState(currentFile.editorState);
        }
      }, 0);
    } else {
      this.code = '';
      this.selectedFile = '';
    }
  }

  // 关闭标签页
  closeTab({ index }: { index: number }): void {
    const file = this.openedFiles[index];

    if (file.isDirty) {
      // 如果文件有未保存的更改，弹出确认框
      this.modal.confirm({
        nzTitle: '确认关闭',
        nzContent: `${file.title} 有未保存的更改，是否保存？`,
        nzOkText: '保存',
        nzCancelText: '不保存',
        nzOnOk: async () => {
          try {
            await this.saveFile(index);
            if (file.isDirty || this.openedFiles[index] !== file) return false;
            await this.doCloseTab(index);
          } catch (error) {
            this.message.error(error instanceof Error ? error.message : '保存失败');
            return false;
          }
        },
        nzOnCancel: () => {
          this.doCloseTab(index);
        }
      });
    } else {
      this.doCloseTab(index);
    }
  }

  // 实际执行关闭标签页的操作
  private async doCloseTab(index: number): Promise<void> {
    const file = this.openedFiles[index];

    this.openedFiles.splice(index, 1);

    // 如果关闭的是当前选中的标签页，需要调整选中索引
    if (index === this.selectedIndex) {
      // 如果关闭的是最后一个标签页，选中前一个
      if (index === this.openedFiles.length) {
        this.selectedIndex = Math.max(0, index - 1);
      }
      // 否则保持当前索引，因为后面的标签会前移
      this.updateCurrentCode();
    } else if (index < this.selectedIndex) {
      // 如果关闭的标签在当前选中标签之前，需要调整索引
      this.selectedIndex--;
    }
  }

  // 保存文件
  async saveFile(index: number): Promise<void> {
    const file = this.openedFiles[index];
    const submitted = file.content;
    await this.projectService.saveServerFile(file.path, submitted, this.projectService.currentProjectId,
      this.isProfessionalMode ? file.savedContent : undefined);
    file.savedContent = submitted;
    file.isDirty = file.content !== submitted;
  }

  // 保存当前文件
  async saveCurrentFile(): Promise<void> {
    if (this.selectedIndex >= 0 && this.selectedIndex < this.openedFiles.length) {
      await this.saveFile(this.selectedIndex);
    }
  }

  // 标签页切换事件
  onTabChange(index: number): void {
    console.log('切换标签页:', index, '当前选中:', this.selectedIndex);

    // 如果切换到的是当前标签页，不需要处理
    if (index === this.selectedIndex) {
      return;
    }

    // 先保存当前标签页的状态
    this.saveCurrentTabState();

    this.selectedIndex = index;

    // 延迟更新代码，确保标签页切换动画完成
    setTimeout(() => {
      this.updateCurrentCode();
    }, 0);
  }

  // 保存当前标签页的编辑器状态
  private saveCurrentTabState(): void {
    if (this.selectedIndex >= 0 && this.selectedIndex < this.openedFiles.length) {
      const currentFile = this.openedFiles[this.selectedIndex];
      const editorState = this.getEditorState();
      // console.log('保存标签页状态:', currentFile.title, 'selectedIndex:', this.selectedIndex, 'editorState:', editorState);
      if (editorState) {
        currentFile.editorState = editorState;
        // console.log('状态保存成功，视图状态:', editorState.viewState);
      } else {
        console.warn('获取编辑器状态失败');
      }
    }
  }

  // 获取编辑器状态
  private getEditorState(): any {
    try {
      const monacoComponent = this.getMonacoEditorComponent();
      if (monacoComponent) {
        const editor = monacoComponent.monacoInstance;
        if (editor && editor.getModel()) {
          const viewState = monacoComponent.getViewState();
          if (viewState) {
            return { viewState };
          }
        }
      }
    } catch (error) {
      console.warn('获取编辑器状态失败:', error);
    }
    return null;
  }

  // 恢复编辑器状态
  private async restoreEditorState(editorState: any): Promise<void> {
    if (!editorState || !editorState.viewState) {
      // console.log('没有需要恢复的编辑器状态');
      return;
    }
    // console.log('恢复编辑器状态:', editorState);

    try {
      const monacoComponent = this.getMonacoEditorComponent();
      if (monacoComponent) {
        const success = await monacoComponent.restoreViewStateSafely(editorState.viewState);
        if (success) {
          // console.log('编辑器状态恢复成功');
        } else {
          console.warn('编辑器状态恢复失败');
        }
      } else {
        console.warn('Monaco编辑器组件未找到');
      }
    } catch (error) {
      console.warn('恢复编辑器状态异常:', error);
    }
  }

  // 获取Monaco编辑器组件引用
  private getMonacoEditorComponent(): MonacoEditorComponent | null {
    return this.monacoEditorRef || null;
  }

  increaseEditorFontSize(): void {
    this.getMonacoEditorComponent()?.increaseFontSize();
  }

  decreaseEditorFontSize(): void {
    this.getMonacoEditorComponent()?.decreaseFontSize();
  }

  resetEditorFontSize(): void {
    this.getMonacoEditorComponent()?.resetFontSize();
  }

  // 编辑器内容变更事件
  onCodeChange(newContent: string): void {
    if (this.selectedIndex >= 0 && this.selectedIndex < this.openedFiles.length) {
      const currentFile = this.openedFiles[this.selectedIndex];
      if (currentFile.content !== newContent) {
        currentFile.content = newContent;
        currentFile.revision = newRevision();
        currentFile.isDirty = newContent !== currentFile.savedContent;
      }
    }
  }

  onEditorShortcut(action: 'save' | 'close'): void {
    if (action === 'save') {
      this.handleSaveShortcut();
      return;
    }
    if (action === 'close') {
      this.handleCloseShortcut();
    }
  }

  /**
   * 处理打开文件请求（从Monaco编辑器的跳转到定义功能触发）
   */
  onOpenFileRequest(event: { filePath: string, position: any }): void {
    console.log('收到打开文件请求:', event);

    const existingFileIndex = this.openedFiles.findIndex(f => f.path === event.filePath);
    if (existingFileIndex < 0) {
      this.message.warning('服务端项目暂不支持跨文件跳转');
      return;
    }
    this.selectedIndex = existingFileIndex;

    // 延迟更新代码并跳转到指定位置
    setTimeout(async () => {
      this.updateCurrentCode();

      // 等待编辑器准备就绪后跳转到指定位置
      setTimeout(() => {
        this.jumpToPosition(event.position);
      }, 100);
    }, 0);
  }

  /**
   * 跳转到指定位置
   */
  private jumpToPosition(position: any): void {
    try {
      const monacoComponent = this.getMonacoEditorComponent();
      const editor = monacoComponent?.monacoInstance;

      if (editor && position) {
        const targetPosition = {
          lineNumber: position.lineNumber || (position.line + 1), // 兼容不同的位置格式
          column: position.column || (position.character + 1)
        };

        // 跳转到指定位置
        editor.setPosition(targetPosition);
        editor.revealLineInCenter(targetPosition.lineNumber);

        // 高亮显示目标行
        this.highlightLineInEditor(editor, targetPosition.lineNumber);

        this.message.success(`已跳转到第 ${targetPosition.lineNumber} 行`);
      }
    } catch (error) {
      console.error('跳转到位置失败:', error);
      this.message.error('跳转失败');
    }
  }

  /**
   * 在编辑器中高亮指定行
   */
  private highlightLineInEditor(editor: any, lineNumber: number): void {
    try {
      const monaco = (window as any).monaco;
      if (!monaco) return;

      const decorations = editor.deltaDecorations([], [{
        range: new monaco.Range(lineNumber, 1, lineNumber, 1),
        options: {
          isWholeLine: true,
          className: 'line-highlight',
          linesDecorationsClassName: 'line-highlight-decoration'
        }
      }]);

      // 2秒后清除高亮
      setTimeout(() => {
        editor.deltaDecorations(decorations, []);
      }, 2000);
    } catch (error) {
      console.warn('高亮行失败:', error);
    }
  }

  // 处理文件删除事件
  onFilesDeleted(deletedPaths: string[]): void {
    console.log('Files deleted:', deletedPaths);

    if (deletedPaths.length === 0) {
      return;
    }

    // 记录需要关闭的标签页索引，从后往前删除以避免索引变化问题
    const tabsToClose: number[] = [];

    // 查找需要关闭的标签页
    for (let i = this.openedFiles.length - 1; i >= 0; i--) {
      const file = this.openedFiles[i];
      if (deletedPaths.includes(file.path)) {
        tabsToClose.push(i);
        console.log('Found tab to close:', file.title, 'at index', i);
      }
    }

    if (tabsToClose.length === 0) {
      return;
    }

    // 检查被删除的文件中是否有未保存的更改
    const unsavedFiles = tabsToClose
      .map(index => this.openedFiles[index])
      .filter(file => file.isDirty);

    if (unsavedFiles.length > 0) {
      // 如果有未保存的文件，显示确认对话框
      const fileNames = unsavedFiles.map(f => f.title).join(', ');
      this.modal.confirm({
        nzTitle: '文件已被删除',
        nzContent: `以下文件已被删除但有未保存的更改：${fileNames}。是否关闭这些标签页？`,
        nzOkText: '关闭',
        nzCancelText: '保留',
        nzOnOk: () => {
          this.closeDeletedTabs(tabsToClose);
        }
      });
    } else {
      // 没有未保存的更改，直接关闭
      this.closeDeletedTabs(tabsToClose);
    }
  }

  // 关闭被删除文件的标签页
  private closeDeletedTabs(tabIndices: number[]): void {
    console.log('Closing deleted tabs:', tabIndices);

    // 从后往前删除，避免索引变化问题
    for (const index of tabIndices) {
      const file = this.openedFiles[index];
      console.log('Closing tab:', file.title, 'at index', index);

      // 直接删除，不需要保存确认（文件已经被删除了）
      this.openedFiles.splice(index, 1);
    }

    // 调整当前选中的标签索引
    this.adjustSelectedIndexAfterClose(tabIndices);

    // 更新编辑器内容
    this.updateCurrentCode();

    // 显示提示信息
    this.message.info(`已关闭 ${tabIndices.length} 个已删除文件的标签页`);
  }

  // 在删除多个标签页后调整选中索引
  private adjustSelectedIndexAfterClose(closedIndices: number[]): void {
    if (this.openedFiles.length === 0) {
      this.selectedIndex = 0;
      return;
    }

    // 计算有多少个在当前选中索引之前的标签被关闭了
    const closedBeforeCurrent = closedIndices.filter(index => index < this.selectedIndex).length;

    // 调整选中索引
    this.selectedIndex = Math.max(0, this.selectedIndex - closedBeforeCurrent);

    // 确保索引不超出范围
    if (this.selectedIndex >= this.openedFiles.length) {
      this.selectedIndex = Math.max(0, this.openedFiles.length - 1);
    }

    console.log('Adjusted selected index to:', this.selectedIndex);
  }

  // 处理鼠标中键点击事件
  handleMiddleClick(event: MouseEvent, index: number): void {
    // 鼠标中键的button值为1
    if (event.button === 1) {
      // 阻止默认行为（如在某些浏览器中的自动滚动）
      event.preventDefault();
      // 关闭对应的标签页
      this.doCloseTab(index);
    }
  }


  get minSiderWidth(): number {
    return this.isProfessionalMode ? 167 : 250;
  }

  private resizedSiderWidth?: number;

  get siderWidth(): number {
    return this.resizedSiderWidth ?? (this.isProfessionalMode ? this.ui.professionalSiderWidth() : this.minSiderWidth);
  }

  onSideResize({ width }: NzResizeEvent): void {
    this.resizedSiderWidth = width;
  }

  /**
 * 检查文件列表中是否包含指定后缀的文件
 * @param fileList 文件列表
 * @param extension 文件后缀（如 '.ino', '.cpp', '.h' 等）
 * @returns 如果包含指定后缀的文件返回 true，否则返回 false
 */
  private hasFileWithExtension(fileList: Array<{ name: string; parentPath: string; path: string }>, extension: string): boolean {
    return fileList.some(file => file.name.toLowerCase().endsWith(extension.toLowerCase()));
  }

  private async openInitialServerSketch(): Promise<void> {
    try {
      const projectId = this.projectService.currentProjectId;
      const tree = await this.projectService.getServerFileTree(projectId);
      if (this.destroyed || projectId !== this.projectService.currentProjectId) return;
      const sketch = this.findFirstFileByExtension(tree, '.ino');
      if (!sketch) {
        return;
      }
      await this.selectedFileChange({
        path: sketch.path,
        title: sketch.name,
        isLeaf: true
      });
    } catch (error) {
      console.warn('自动打开专业模式主文件失败:', error);
    }
  }

  private findFirstFileByExtension(nodes: any[], extension: string): any | null {
    for (const node of nodes || []) {
      if (!node.directory && node.name?.toLowerCase().endsWith(extension)) {
        return node;
      }
      if (node.directory) {
        const child = this.findFirstFileByExtension(node.children || [], extension);
        if (child) {
          return child;
        }
      }
    }
    return null;
  }

  /**
   * 处理关闭标签页快捷键
   */
  private handleCloseShortcut(): void {
    if (this.openedFiles.length === 0) {
      this.message.info('没有打开的文件');
      return;
    }

    if (this.selectedIndex < 0 || this.selectedIndex >= this.openedFiles.length) {
      this.message.error('没有选中的文件');
      return;
    }

    // 关闭当前选中的标签页
    this.closeTab({ index: this.selectedIndex });
  }

  /**
   * 处理保存快捷键
   */
  private async handleSaveShortcut(): Promise<void> {
    if (this.openedFiles.length === 0) {
      this.message.info('没有打开的文件');
      return;
    }

    if (this.selectedIndex < 0 || this.selectedIndex >= this.openedFiles.length) {
      this.message.error('没有选中的文件');
      return;
    }

    const currentFile = this.openedFiles[this.selectedIndex];
    if (!currentFile.isDirty) {
      this.message.info(`文件 ${currentFile.title} 没有需要保存的更改`);
      return;
    }

    try {
      await this.saveCurrentFile();
      this.message.success(`文件 ${currentFile.title} 保存成功`);
    } catch (error) {
      console.error('保存文件失败:', error);
      this.message.error(error instanceof Error ? error.message : '保存失败');
    }
  }

}
