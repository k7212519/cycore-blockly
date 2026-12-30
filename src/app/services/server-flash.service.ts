import { Injectable } from '@angular/core';
import { ProjectService, ServerCompileResult } from './project.service';
import { EspLoaderService, FlashFile, FlashOptions, TerminalHandler } from './esploader.service';
import { NoticeService } from './notice.service';
import { LogService } from './log.service';
import { ActionState } from './ui.service';
import { SerialService } from './serial.service';
import { ProcessState, WorkflowService } from './workflow.service';
import { SerialMonitorService } from '../tools/serial-monitor/serial-monitor.service';

@Injectable({
  providedIn: 'root'
})
export class ServerFlashService {
  private cancelled = false;
  private running = false;

  constructor(
    private projectService: ProjectService,
    private espLoaderService: EspLoaderService,
    private noticeService: NoticeService,
    private logService: LogService,
    private serialService: SerialService,
    private workflowService: WorkflowService,
    private serialMonitorService: SerialMonitorService
  ) { }

  cancel(): void {
    this.cancelled = true;
    this.espLoaderService.requestCancel();
    if (this.workflowService.currentState === ProcessState.UPLOADING) {
      this.workflowService.cancelCurrent('上传已取消');
    }
    this.noticeService.update({
      title: '上传已取消',
      text: '上传已取消',
      state: 'warn',
      setTimeout: 5000,
    });
  }

  async flashLastCompile(serialPortInput: any, unchanged: () => boolean = () => true): Promise<ActionState> {
    const compileResult = this.projectService.lastServerCompileResult;
    const flashFiles = compileResult?.flashFiles || [];
    if (!compileResult?.success || flashFiles.length === 0) {
      throw new Error('未找到可烧录的服务端编译产物，请先编译项目');
    }

    const { projectId, artifactId } = compileResult;
    const prefix = `/api/projects/${projectId}/artifacts/${artifactId}/files/`;
    const assertCurrent = () => {
      if (!projectId || !artifactId || projectId !== this.projectService.currentProjectId ||
          compileResult !== this.projectService.lastServerCompileResult || !unchanged()) {
        throw new Error('项目或编译产物已变化，请重新编译');
      }
    };
    assertCurrent();
    if (flashFiles.some(file => !file.fileName || file.url !== prefix + file.fileName || !file.sha256 || !file.size)) {
      throw new Error('固件清单无效，请重新编译');
    }

    let serialPort = serialPortInput?.port || serialPortInput;
    if (typeof serialPort === 'string') {
      serialPort = this.serialService.getBrowserPort(serialPort);
    }
    if (!serialPort) {
      throw new Error('请先选择串口');
    }
    if (this.running) {
      const error = new Error('上一次烧录正在终止') as Error & { state: 'warn'; text: string };
      error.state = 'warn';
      error.text = '上一次烧录正在终止';
      throw error;
    }

    this.running = true;
    this.cancelled = false;

    try {
      return await this.performFlash(serialPort, compileResult, assertCurrent);
    } finally {
      this.running = false;
    }
  }

  private async performFlash(serialPort: any, compileResult: ServerCompileResult, assertCurrent: () => void): Promise<ActionState> {
    const flashFiles = compileResult.flashFiles!;
    this.noticeService.update({
      title: '上传中',
      text: '正在下载固件',
      state: 'doing',
      progress: 0,
      setTimeout: 0,
      stop: () => this.cancel()
    });

    const fileArray: FlashFile[] = [];
    for (const file of flashFiles) {
      const buffer = await this.projectService.downloadServerArtifactFile(file);
      this.throwIfCancelled();
      if (buffer.byteLength !== file.size) throw new Error('固件大小不匹配，请重新编译');
      const digest = await crypto.subtle.digest('SHA-256', buffer);
      const sha256 = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
      if (sha256 !== file.sha256) throw new Error('固件校验失败，请重新编译');
      assertCurrent();
      fileArray.push({
        address: file.address,
        data: new Uint8Array(buffer)
      });
    }

    const uploadConfig = await this.getUploadConfig();
    if (!await this.projectService.isCompileCurrent(compileResult)) throw new Error('云端项目已变化，请重新编译');
    assertCurrent();
    this.throwIfCancelled();
    const totalBytes = fileArray.reduce((sum, item) => sum + item.data.length, 0);
    const terminalHandler: TerminalHandler = {
      write: text => this.logService.update({ detail: text }),
      writeLine: text => this.logService.update({ detail: text }),
      clean: () => { }
    };

    this.noticeService.update({
      title: '上传中',
      text: `正在连接开发板 (${uploadConfig.baudRate})`,
      state: 'doing',
      progress: 5,
      setTimeout: 0,
      stop: () => this.cancel()
    });

    try {
      // 等待监视器完成 reader/writer 和 USB 接口释放，再交给 esptool。
      if (!await this.serialMonitorService.disconnect()) {
        throw new Error('串口监视器未能释放端口，请关闭串口后重试');
      }
      this.throwIfCancelled();
      assertCurrent();
      const initialized = await this.espLoaderService.initializeWithPort(
        serialPort,
        uploadConfig.baudRate,
        terminalHandler,
        uploadConfig.beforeReset
      );
      this.throwIfCancelled();
      if (!initialized) {
        throw new Error('连接开发板失败，请确认串口权限和开发板状态');
      }

      const videoCapacity = compileResult.videoCapacity;
      if (videoCapacity) {
        const table = fileArray.find(file => file.address === 0x8000);
        if (!table) throw new Error('视频固件缺少分区表');
        await this.espLoaderService.verifyVideoFlash(videoCapacity.flashBytes, table.data);
        this.throwIfCancelled();
      }

      assertCurrent();
      const flashSucceeded = await this.espLoaderService.flash({
        fileArray,
        flashSize: uploadConfig.flashSize,
        flashMode: uploadConfig.flashMode,
        flashFreq: uploadConfig.flashFreq,
        eraseAll: videoCapacity ? false : uploadConfig.eraseAll,
        compress: uploadConfig.compress,
        reportProgress: (fileIndex, written) => {
          const completedBefore = fileArray
            .slice(0, fileIndex)
            .reduce((sum, item) => sum + item.data.length, 0);
          const progress = totalBytes > 0
            ? Math.min(99, Math.floor(((completedBefore + written) / totalBytes) * 100))
            : 0;
          this.noticeService.update({
            title: '上传中',
            text: '正在烧录固件',
            state: 'doing',
            progress,
            setTimeout: 0,
            stop: () => this.cancel()
          });
        }
      });
      this.throwIfCancelled();
      if (!flashSucceeded) {
        throw new Error('烧录固件失败，请检查串口连接和开发板状态');
      }
      this.noticeService.update({
        title: '上传中',
        text: '正在重启开发板',
        state: 'doing',
        progress: 99,
        setTimeout: 0,
        stop: () => this.cancel()
      });
      await this.espLoaderService.after(uploadConfig.afterReset);
      this.throwIfCancelled();
      this.noticeService.update({
        title: '上传完成',
        text: '上传完成',
        state: 'done',
        progress: 100,
        setTimeout: 55000
      });
      return { state: 'done', text: '上传完成' };
    } catch (error: any) {
      if (this.cancelled || error?.message?.includes('用户取消')) {
        throw this.createCancelledError();
      }
      throw error;
    } finally {
      await this.espLoaderService.disconnect();
    }
  }

  private throwIfCancelled(): void {
    if (this.cancelled) {
      throw this.createCancelledError();
    }
  }

  private createCancelledError(): Error & { state: 'warn'; text: string } {
    const error = new Error('上传已取消') as Error & { state: 'warn'; text: string };
    error.state = 'warn';
    error.text = '上传已取消';
    return error;
  }

  private async getUploadConfig(): Promise<BrowserUploadConfig> {
    const packageJson = await this.projectService.getPackageJson();
    const projectConfig = packageJson?.projectConfig || {};

    return {
      baudRate: this.toNumber(projectConfig.UploadSpeed, 460800),
      beforeReset: this.toBeforeReset(projectConfig.UploadMode || projectConfig.BeforeReset),
      afterReset: this.toAfterReset(projectConfig.AfterReset),
      flashMode: this.toFlashMode(projectConfig.FlashMode),
      flashFreq: this.toFlashFreq(projectConfig.FlashFreq),
      flashSize: this.toFlashSize(projectConfig.FlashSize),
      eraseAll: this.toBoolean(projectConfig.EraseFlash, false),
      compress: this.toBoolean(projectConfig.CompressUpload, true)
    };
  }

  private toNumber(value: any, fallback: number): number {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
  }

  private toBeforeReset(value: any): BrowserUploadConfig['beforeReset'] {
    const normalized = String(value || 'default_reset');
    if (['default_reset', 'usb_reset', 'no_reset', 'no_reset_no_sync'].includes(normalized)) {
      return normalized as BrowserUploadConfig['beforeReset'];
    }
    return 'default_reset';
  }

  private toAfterReset(value: any): BrowserUploadConfig['afterReset'] {
    const normalized = String(value || 'hard_reset');
    if (['hard_reset', 'soft_reset', 'no_reset', 'no_reset_stub'].includes(normalized)) {
      return normalized as BrowserUploadConfig['afterReset'];
    }
    return 'hard_reset';
  }

  private toFlashMode(value: any): FlashOptions['flashMode'] {
    const normalized = String(value || 'keep').toLowerCase();
    return ['keep', 'qio', 'qout', 'dio', 'dout'].includes(normalized) ? normalized as FlashOptions['flashMode'] : 'keep';
  }

  private toFlashFreq(value: any): FlashOptions['flashFreq'] {
    const normalized = String(value || 'keep').toLowerCase().replace('mhz', 'm');
    return ['keep', '40m', '26m', '20m', '80m'].includes(normalized) ? normalized as FlashOptions['flashFreq'] : 'keep';
  }

  private toFlashSize(value: any): FlashOptions['flashSize'] {
    const normalized = String(value || 'keep').toUpperCase();
    if (normalized === 'KEEP') {
      return 'keep';
    }
    if (normalized === 'DETECT') return 'detect';
    return ['256KB', '512KB', '1MB', '2MB', '4MB', '8MB', '16MB', '32MB', '64MB', '128MB'].includes(normalized)
      ? normalized as FlashOptions['flashSize'] : 'keep';
  }

  private toBoolean(value: any, fallback: boolean): boolean {
    if (value === undefined || value === null || value === '') {
      return fallback;
    }
    if (typeof value === 'boolean') {
      return value;
    }
    return ['1', 'true', 'yes', 'on', 'enable', 'enabled'].includes(String(value).toLowerCase());
  }

}

interface BrowserUploadConfig {
  baudRate: number;
  beforeReset: 'default_reset' | 'usb_reset' | 'no_reset' | 'no_reset_no_sync';
  afterReset: 'hard_reset' | 'soft_reset' | 'no_reset' | 'no_reset_stub';
  flashMode: FlashOptions['flashMode'];
  flashFreq: FlashOptions['flashFreq'];
  flashSize: FlashOptions['flashSize'];
  eraseAll: boolean;
  compress: boolean;
}
