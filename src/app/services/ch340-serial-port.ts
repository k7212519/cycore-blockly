import type { SerialOptions } from 'esptool-js';
import { WebUSBSerialPort } from 'esptool-js/lib/webusb.js';

/** 官方 CH340/CH341 适配器，加上应用需要的选项校验和失败清理。 */
export class Ch340SerialPort extends WebUSBSerialPort {
  constructor(readonly device: ConstructorParameters<typeof WebUSBSerialPort>[0]) {
    super(device);
  }

  override async open(options: SerialOptions = {}): Promise<void> {
    // 官方适配器仅应用波特率，其余串口选项固定为 8N1、无硬件流控。
    if ((options.dataBits !== undefined && options.dataBits !== 8)
      || (options.stopBits !== undefined && options.stopBits !== 1)
      || (options.parity !== undefined && options.parity !== 'none')
      || (options.flowControl !== undefined && options.flowControl !== 'none')) {
      throw new Error('WebUSB (CH340) 仅支持 8 数据位、1 停止位、无校验、无硬件流控');
    }
    try {
      await super.open(options);
    } catch (error) {
      await super.close().catch(() => {});
      if (String((error as any)?.message).includes('claim')) {
        throw new Error('无法访问 CH340 USB 接口，可能被系统驱动或其他程序占用；电脑上可取消 WebUSB 后使用普通串口');
      }
      throw error;
    }
  }
}
