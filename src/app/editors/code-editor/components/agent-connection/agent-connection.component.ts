import { Component, ElementRef, EventEmitter, Input, Output, ViewChild, signal } from '@angular/core';
import { ConnectedPosition, OverlayModule } from '@angular/cdk/overlay';
import { NzToolTipModule } from 'ng-zorro-antd/tooltip';
import { ToolbarIconComponent } from '../../../../components/menu/toolbar-icon.component';
import type { AgentBridgeService } from '../../services/agent-bridge.service';

@Component({
  selector: 'app-agent-connection',
  imports: [OverlayModule, NzToolTipModule, ToolbarIconComponent],
  templateUrl: './agent-connection.component.html',
  styleUrl: './agent-connection.component.scss',
})
export class AgentConnectionComponent {
  @Input({ required: true }) bridge!: AgentBridgeService;
  @Input() projectName = '';
  @Output() approved = new EventEmitter<void>();
  @ViewChild('trigger') trigger!: ElementRef<HTMLButtonElement>;

  readonly positions: ConnectedPosition[] = [
    { originX: 'center', originY: 'bottom', overlayX: 'center', overlayY: 'top', offsetY: 10 },
    { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 10 },
  ];
  readonly skillUrl = new URL('assets/cycore-professional.zip', document.baseURI).href;
  readonly copied = signal<'install' | 'code' | null>(null);
  readonly manualCopy = signal(false);
  open = false;
  confirming = false;

  get installInstruction(): string {
    return [
      '请在当前智能体应用中安装 CYCORE MCP 和 Skill。已有相同配置时请复用，保留其他设置。',
      `添加名为 cycore 的 Streamable HTTP MCP 服务，认证选择无，地址为 ${this.bridge.mcpUrl}`,
      `下载 ${this.skillUrl} 并解压，将包含 SKILL.md 和 references 的 cycore-professional 文件夹安装到本应用的技能目录。若使用 Codex，可安装到当前项目的 .agents/skills/ 目录。`,
      '完成后检查 MCP 工具列表和 Skill 是否可用，如需重启或手动操作请告诉我。等待我提供配对码后再连接项目。'
    ].join('\n');
  }

  close(restoreFocus = false): void {
    this.open = this.confirming = false;
    this.clearCopy();
    if (restoreFocus) this.trigger.nativeElement.focus();
  }

  confirm(): void {
    if (!this.confirming || this.bridge.active) return;
    this.confirming = false;
    this.clearCopy();
    this.approved.emit();
  }

  clearCopy(): void {
    this.manualCopy.set(false);
    this.copied.set(null);
  }

  async copy(what: 'install' | 'code'): Promise<void> {
    const text = what === 'code' ? this.bridge.code() : this.installInstruction;
    if (!text) return;
    this.clearCopy();
    try {
      await navigator.clipboard.writeText(text);
      this.copied.set(what);
    } catch {
      this.manualCopy.set(true);
    }
  }
}
