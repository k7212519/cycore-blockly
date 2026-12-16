import { Injectable, signal } from '@angular/core';
import { ProjectService, ServerFileNode } from '../../../services/project.service';
import { getApiBaseUrl } from '../../../configs/api.config';
import type { CodeEditorComponent, OpenedFile } from '../code-editor.component';
import { _ProjectService } from './project.service';

// Available on LAN development origins as well as HTTPS.
export function newRevision(): string {
  return crypto.getRandomValues(new Uint32Array(4)).join('-');
}

function visible(node: ServerFileNode): boolean {
  return !node.name.startsWith('.') && node.name.toLowerCase() !== 'node_modules' && !/[\\:]/.test(node.name);
}

function editable(node: ServerFileNode): boolean {
  return !node.directory && !/^(package|package-lock)\.json$/i.test(node.name) &&
    /^(?:.+\.(ino|h|hh|hpp|hxx|c|cpp|cc|cxx|s|inc|inl|tpp|ipp|def|txt|md|json|csv|ini|yaml|yml|properties)|license|readme|notice)$/i.test(node.name);
}

function sourcePaths(nodes: ServerFileNode[]): string[] {
  return nodes.filter(visible).flatMap(node => node.directory ? sourcePaths(node.children || []) :
    editable(node) ? [node.path] : []);
}

// Match SketchSources.ORDER on the server. Examples in library folders cannot displace main.ino.
export function sketchPaths(nodes: ServerFileNode[]): string[] {
  return sourcePaths(nodes).filter(p => p.endsWith('.ino')).sort((a, b) => {
    const left = a.split('/');
    const right = b.split('/');
    return left.length - right.length ||
      Number(right.at(-1) === 'main.ino') - Number(left.at(-1) === 'main.ino') ||
      (a < b ? -1 : a > b ? 1 : 0);
  });
}

function listDirectory(nodes: ServerFileNode[], path = '', page = 1) {
  if (path) {
    for (const part of path.split('/')) {
      const child = nodes.find(n => visible(n) && n.directory && n.name === part);
      if (!child) throw new Error('DIRECTORY_NOT_FOUND');
      nodes = child.children || [];
    }
  }
  const items = nodes.filter(visible);
  return { path, page, total: items.length, nextPage: items.length > page * 100 ? page + 1 : 0,
    items: items.slice((page - 1) * 100, page * 100).map(node => ({
      path: node.path, directory: node.directory, editable: editable(node)
    })) };
}

function under(path: string, root: string): boolean {
  return path === root || path.startsWith(root + '/');
}

interface RequestArgs {
  path?: string;
  destination?: string;
  recursive?: boolean;
  content?: string;
  files?: {path: string; content: string}[];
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
  readonly status = signal('');
  readonly code = signal('');
  readonly connected = signal(false);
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
    this.code.set('');
    this.connected.set(false);
    this.patched = new WeakMap();
    this.status.set(status);
  }

  get mcpUrl(): string { return this.origin + '/mcp'; }

  // The permission screen is the only entry point for requesting a pairing code.
  connectAfterConsent(editor: CodeEditorComponent): void {
    if (this.active || !editor.loaded || !editor.isProfessionalMode) return;
    const projectId = this.projects.currentProjectId;
    const url = this.origin.replace(/^http/, 'ws') + '/agent/ws';
    this.status.set('正在连接…');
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
          this.status.set('网络中断，正在恢复连接…');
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
        if (msg.type === 'pair' && !this.connected()) {
          this.code.set(msg.code);
          this.status.set(`配对码 ${Math.ceil(msg.expiresIn / 60)} 分钟内有效，仅可使用一次`);
          return;
        }
        if (msg.type === 'connected' && (this.code() || resume)) {
          this.connected.set(true);
          this.status.set('请保持当前页面打开。');
          this.code.set('');
          resume = msg.resume;
          backoff = 1000;
          return;
        }
        if (!this.connected() || msg.type !== 'request') return;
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

  private async manageFiles(editor: CodeEditorComponent, id: string, tool: string, args: RequestArgs, valid: () => boolean) {
    let path = args.path;
    if (tool === 'upload_library') {
      const sketches = sketchPaths(await this.projects.getServerFileTree(id));
      if (!sketches.length) throw new Error('项目内未找到 .ino 文件');
      path = sketches[0].slice(0, sketches[0].lastIndexOf('/') + 1) + args.name;
    }
    if (!valid()) throw new Error('EDITOR_OFFLINE');
    const moving = tool === 'move_path';
    const removing = tool === 'delete_path';
    const affected = (f: OpenedFile) => under(f.path, path);
    if (editor.openedFiles.some(f => affected(f) && f.isDirty)) {
      throw new Error('UNSAVED_FILES: 操作范围内有未保存草稿');
    }
    if (moving && editor.openedFiles.some(f => under(f.path, args.destination))) {
      throw new Error('DESTINATION_OPEN: 目标路径仍有打开的标签页');
    }
    const result = await this.projects.mutateAgentFile(id, {
      action: tool, path, destination: args.destination, recursive: args.recursive,
      content: args.content, files: args.files
    });
    if (!valid()) throw new Error('EDITOR_OFFLINE');
    const active = editor.openedFiles[editor.selectedIndex];
    if (moving) {
      for (const file of editor.openedFiles.filter(affected)) {
        file.path = result.path + file.path.slice(path.length);
        file.title = file.path.split('/').pop();
        file.revision = newRevision();
        this.patched.delete(file);
      }
      if (active) editor.selectedFile = active.path;
    } else if (removing) {
      // Keep any draft the user started while the server was processing the request.
      editor.openedFiles = editor.openedFiles.filter(f => !affected(f) || f.isDirty);
      editor.selectedIndex = Math.max(0, editor.openedFiles.indexOf(active));
      if (active && !editor.openedFiles.includes(active)) await editor.updateCurrentCode();
    }
    const labels = {create_file: '已创建文件', create_directory: '已创建文件夹', move_path: '已移动到',
      delete_path: '已删除', upload_library: '已导入项目库'};
    this.status.set(labels[tool] + ' ' + result.path);
    let treeUpdated = true;
    try { await editor.fileTree?.loadRootPath(); }
    catch { treeUpdated = false; this.status.update(text => text + '，请刷新文件树'); }
    return { ...result, treeUpdated, previousPath: moving ? path : undefined,
      fileCount: args.files?.length, deleted: removing || undefined };
  }

  private async run(editor: CodeEditorComponent, id: string, tool: string, args: RequestArgs, valid: () => boolean) {
    if (!this.connected() || !valid()) throw new Error('EDITOR_OFFLINE');
    const paths = async () => sourcePaths(await this.projects.getServerFileTree(id));
    switch (tool) {
      case 'get_context': {
        const project = await this.projects.getServerProject(id);
        const sketches = sketchPaths(await this.projects.getServerFileTree(id));
        return { project: project.name, board: this.projects.currentBoardConfig?.type,
          dependencies: project.packageJson?.dependencies, activeFile: editor.selectedFile,
          sketches, entrySketch: sketches[0],
          dirty: editor.openedFiles.filter(f => f.isDirty).map(f => f.path),
          allowEdit: this.connected(), allowDelete: this.connected(), allowBuild: this.connected() };
      }
      case 'list_files': return paths();
      case 'list_project_tree': return listDirectory(await this.projects.getServerFileTree(id), args.path, args.page);
      case 'create_file':
      case 'create_directory':
      case 'move_path':
      case 'delete_path':
      case 'upload_library':
        return this.manageFiles(editor, id, tool, args, valid);
      case 'search_libraries':
        return this.projects.queryAgentLibraries({ category: args.category || '', keyword: args.keyword || '', page: String(args.page || 1) });
      case 'inspect_library':
        return this.projects.queryAgentLibraries({ name: args.name, page: String(args.page || 1) });
      case 'read_library_file':
        return this.projects.queryAgentLibraries({ name: args.name, path: args.path, start: String(args.start || 1) });
      case 'install_library':
      case 'compile_project': {
        if (editor.openedFiles.some(f => f.isDirty && (tool === 'compile_project' || f.path === 'package.json'))) {
          throw new Error('UNSAVED_FILES: 请先保存相关草稿');
        }
        if (tool === 'install_library') {
          const libs = await this.projects.installServerProjectLibrary(args.name, id);
          if (valid()) this.status.set('已安装 ' + args.name);
          return libs.map(({ name, version }) => ({ name, version }));
        }
        if (!valid()) throw new Error('EDITOR_OFFLINE');
        const result = await this.builds.compileServerProject(id);
        if (valid()) this.status.set(result.success ? '编译成功' : '编译失败');
        return { success: result.success, text: result.result.text?.slice(0, 3000),
          errors: result.result.fullStdErr?.slice(-12000), autoImportedLibraries: result.result.autoImportedLibraries,
          manualLibraryPaths: result.result.manualLibraryPaths };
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
    if (file.revision !== args.revision) throw new Error('VERSION_CONFLICT: 请重新读取草稿');
    if (tool === 'save_changes') {
      if (this.patched.get(file) !== file.revision) throw new Error('只能保存本次 Agent 修改的版本');
      await editor.saveFile(index);
      if (valid()) this.status.set('已保存 ' + path);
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
    this.status.set('已修改 ' + path);
    return { path, revision: file.revision, dirty: file.isDirty };
  }
}
