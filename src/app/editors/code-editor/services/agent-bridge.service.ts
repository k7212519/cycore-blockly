import { Injectable } from '@angular/core';
import { ProjectService, ServerFileNode } from '../../../services/project.service';
import { getApiBaseUrl } from '../../../configs/api.config';
import type { CodeEditorComponent, OpenedFile } from '../code-editor.component';
import { _ProjectService } from './project.service';

// Available on LAN development origins as well as HTTPS.
export function newRevision(): string {
  return crypto.getRandomValues(new Uint32Array(4)).join('-');
}

function sourcePaths(nodes: ServerFileNode[]): string[] {
  return nodes.flatMap(node => node.directory ? sourcePaths(node.children || []) :
    /\.(ino|cpp|h|hpp|c|cc|hxx|cxx)$/i.test(node.path) &&
    !node.path.split('/').some(part => !part || part.startsWith('.') || part === 'node_modules' || /[\\:]/.test(part))
      ? [node.path] : []);
}

interface RequestArgs {
  path?: string;
  revision?: string;
  oldText?: string;
  newText?: string;
  name?: string;
  keyword?: string;
  category?: string;
  page?: number;
  start?: number;
}

@Injectable()
export class AgentBridgeService {
  expanded = false;
  status = '';
  code = '';
  connected = false;
  allowEdit = false;
  allowBuild = false;
  private socket?: WebSocket;
  private retry?: number;
  private get origin(): string { return new URL(getApiBaseUrl(), location.href).origin; }
  private patched = new WeakMap<OpenedFile, string>();

  constructor(private projects: ProjectService, private builds: _ProjectService) {}

  get active(): boolean { return !!this.socket; }

  disconnect(status = ''): void {
    const socket = this.socket;
    this.socket = undefined;
    window.clearTimeout(this.retry);
    this.retry = undefined;
    socket?.close(1000);
    this.code = '';
    this.connected = this.allowEdit = this.allowBuild = false;
    this.patched = new WeakMap();
    this.status = status;
  }

  get mcpUrl(): string { return this.origin + '/mcp'; }

  async copyAddress(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.mcpUrl);
      this.status = 'MCP 地址已复制';
    } catch {
      this.status = '请手动复制上方地址';
    }
  }

  async copyCode(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.code);
      this.status = '已复制，请交给受信任的 Agent';
    } catch {
      this.status = '请手动复制配对码';
    }
  }

  connect(editor: CodeEditorComponent): void {
    if (this.active || !editor.loaded || !editor.isProfessionalMode) return;
    const projectId = this.projects.currentProjectId;
    const url = this.origin.replace(/^http/, 'ws') + '/agent/ws';
    this.status = '正在连接…';
    let busy = false;
    let resume = '';
    let backoff = 1000;
    const open = () => {
      let socket: WebSocket;
      try {
        socket = this.socket = new WebSocket(url);
      } catch {
        this.disconnect('无法连接 AI 服务，请检查 API 地址');
        return;
      }
      const current = () => socket === this.socket && this.projects.currentProjectId === projectId && editor.isProfessionalMode;
      const valid = () => current() && socket.readyState === WebSocket.OPEN;
      socket.onopen = () => {
        if (valid()) socket.send(JSON.stringify(resume ? { resume } : { type: 'pair' }));
      };
      socket.onclose = event => {
        if (!current()) return;
        if (resume && ![1000, 1001, 1008].includes(event.code)) {
          this.status = '网络中断，正在恢复连接…';
          this.retry = window.setTimeout(() => { if (current()) open(); }, backoff);
          backoff = Math.min(15000, backoff * 2);
          return;
        }
        this.disconnect(event.reason === 'expired' ? '配对码已过期，请重新生成' :
          resume ? '连接已断开' : '连接失败，请检查 API 服务和网页来源配置');
      };
      socket.onmessage = async event => {
        if (!valid()) return;
        const msg = JSON.parse(event.data);
        if (msg.type === 'pair' && !this.connected) {
          this.code = msg.code;
          this.status = `配对码 ${Math.ceil(msg.expiresIn / 60)} 分钟内有效，仅可使用一次`;
          return;
        }
        if (msg.type === 'connected' && (this.code || resume)) {
          this.connected = true;
          this.status = '已连接，请保持当前页面打开';
          this.code = '';
          resume = msg.resume;
          backoff = 1000;
          return;
        }
        if (!this.connected || msg.type !== 'request') return;
        if (busy) {
          socket.send(JSON.stringify({ id: msg.id, error: 'EDITOR_BUSY' }));
          return;
        }
        busy = true;
        try {
          const result = await this.run(editor, projectId, msg.tool, msg.args, valid);
          if (valid()) socket.send(JSON.stringify({ id: msg.id, result }));
        } catch (error) {
          if (valid()) socket.send(JSON.stringify({ id: msg.id, error: error instanceof Error ? error.message : '操作失败' }));
        } finally {
          busy = false;
        }
      };
    };
    open();
  }

  private async run(editor: CodeEditorComponent, id: string, tool: string, args: RequestArgs, valid: () => boolean) {
    const paths = async () => sourcePaths(await this.projects.getServerFileTree(id));
    switch (tool) {
      case 'get_context': {
        const project = await this.projects.getServerProject(id);
        const files = await paths();
        return { project: project.name, board: this.projects.currentBoardConfig?.type,
          dependencies: project.packageJson?.dependencies, activeFile: editor.selectedFile,
          sketches: files.filter(p => p.endsWith('.ino')),
          dirty: editor.openedFiles.filter(f => f.isDirty).map(f => f.path),
          allowEdit: this.allowEdit, allowBuild: this.allowBuild };
      }
      case 'list_files': return paths();
      case 'search_libraries':
        return this.projects.queryAgentLibraries({ category: args.category || '', keyword: args.keyword || '', page: String(args.page || 1) });
      case 'inspect_library':
        return this.projects.queryAgentLibraries({ name: args.name, page: String(args.page || 1) });
      case 'read_library_file':
        return this.projects.queryAgentLibraries({ name: args.name, path: args.path, start: String(args.start || 1) });
      case 'install_library':
      case 'compile_project': {
        if (!this.allowBuild) throw new Error('未授权安装依赖和编译');
        if (editor.openedFiles.some(f => f.isDirty && (tool === 'compile_project' || f.path === 'package.json'))) {
          throw new Error('UNSAVED_FILES: 请先保存相关草稿');
        }
        if (tool === 'install_library') {
          const libs = await this.projects.installServerProjectLibrary(args.name, id);
          if (valid()) this.status = '已安装 ' + args.name;
          return libs.map(({ name, version }) => ({ name, version }));
        }
        if ((await paths()).filter(p => p.endsWith('.ino')).length !== 1) throw new Error('需要一个明确的 .ino 入口');
        if (!valid()) throw new Error('EDITOR_OFFLINE');
        const result = await this.builds.compileServerProject(id);
        if (valid()) this.status = result.success ? '编译成功' : '编译失败';
        return { success: result.success, text: result.result.text?.slice(0, 3000),
          errors: result.result.fullStdErr?.slice(-12000), autoImportedLibraries: result.result.autoImportedLibraries };
      }
      case 'read_file':
      case 'apply_patch':
      case 'save_changes': break;
      default: throw new Error('UNKNOWN_TOOL');
    }
    const path = args.path;
    if (!(await paths()).includes(path) || !valid()) throw new Error('SOURCE_NOT_FOUND');
    if (tool === 'read_file' && !editor.openedFiles.some(f => f.path === path)) {
      // Reading an additional file should not steal focus from a user's live draft.
      const content = await this.projects.readServerFile(path, id);
      if (!valid()) throw new Error('EDITOR_OFFLINE');
      if (!editor.openedFiles.some(f => f.path === path)) {
        editor.openedFiles.push({ path, title: path.split('/').pop(), content, savedContent: content,
          revision: newRevision(), isDirty: false });
        if (editor.openedFiles.length === 1) await editor.updateCurrentCode();
      }
    }
    const index = editor.openedFiles.findIndex(f => f.path === path);
    const file = editor.openedFiles[index];
    if (!valid() || !file) throw new Error('RELOAD_REQUIRED');
    if (tool === 'read_file') {
      if (file.content.length > 150000) throw new Error('SOURCE_TOO_LARGE');
      return { path, content: file.content, dirty: file.isDirty, revision: file.revision };
    }
    if (!this.allowEdit) throw new Error('未授权编辑和保存');
    if (file.revision !== args.revision) throw new Error('VERSION_CONFLICT: 请重新读取草稿');
    if (tool === 'save_changes') {
      if (this.patched.get(file) !== file.revision) throw new Error('只能保存本次 Agent 修改的版本');
      await editor.saveFile(index);
      if (valid()) this.status = '已保存 ' + path;
      return { path, savedRevision: args.revision, dirty: file.isDirty };
    }
    const { oldText, newText } = args;
    if (typeof oldText !== 'string' || typeof newText !== 'string') throw new Error('INVALID_PATCH');
    const offset = file.content.indexOf(oldText);
    if ((!oldText && file.content) || offset < 0 || offset !== file.content.lastIndexOf(oldText) || oldText === newText) {
      throw new Error('PATCH_MISMATCH: 请选择唯一、完整的原文');
    }
    const next = file.content.slice(0, offset) + newText + file.content.slice(offset + oldText.length);
    if (next.length > 150000) throw new Error('SOURCE_TOO_LARGE');
    if (editor.selectedIndex === index) {
      const instance = editor.monacoEditorRef?.monacoInstance;
      const model = instance?.getModel();
      if (!model || editor.selectedFile !== path || model.getValue() !== file.content) throw new Error('EDITOR_BUSY');
      const start = model.getPositionAt(offset);
      const end = model.getPositionAt(offset + oldText.length);
      instance.pushUndoStop();
      const ok = instance.executeEdits('cycore-agent', [{ range: {
        startLineNumber: start.lineNumber, startColumn: start.column,
        endLineNumber: end.lineNumber, endColumn: end.column
      }, text: newText }]);
      instance.pushUndoStop();
      if (!ok) throw new Error('EDIT_FAILED');
      editor.onCodeChange(model.getValue());
      instance.revealLineInCenterIfOutsideViewport(start.lineNumber);
    } else {
      file.content = next;
      file.revision = newRevision();
      file.isDirty = next !== file.savedContent;
    }
    this.patched.set(file, file.revision);
    this.status = '已修改 ' + path;
    return { path, revision: file.revision, dirty: file.isDirty };
  }
}
