import { Injectable, OnDestroy } from '@angular/core';
import { Subject } from 'rxjs';
import { IMenuItem } from '../configs/menu.config';
import { Ch340SerialPort } from './ch340-serial-port';

@Injectable({ providedIn: 'root' })
export class SerialService implements OnDestroy {
  private static readonly WEB_USB_SETTING = 'cycore.serial.useWebUsb';
  private _currentPort: string | null = null;
  private _useWebUsb = this.readWebUsbSetting();

  // Web Serial 和 WebUSB 适配器共享端口注册表，供烧录和串口监视器使用。
  browserPortsMap = new Map<string, any>();
  private usbPorts = new WeakMap<object, Ch340SerialPort>();
  private disconnectedBrowserPorts = new WeakSet<object>();
  private browserSerialEventsInitialized = false;
  private browserUsbEventsInitialized = false;
  private eventCleanups: (() => void)[] = [];
  private lastSelectedBrowserPort: any = null;
  private lastSelectedBrowserPortName = '';
  private lastSelectedBrowserPortInfo = '';
  private portListRevision = 0;
  private portChangedSubject = new Subject<void>();
  portsChanged$ = this.portChangedSubject.asObservable();

  constructor() {
    this.ensureBrowserEvents();
  }

  get currentPort(): string | null {
    return this._currentPort;
  }

  set currentPort(port: string | null) {
    this._currentPort = port;
    this.rememberSelectedBrowserPort(port);
    this.portChangedSubject.next();
  }

  get useWebUsb(): boolean {
    return this._useWebUsb;
  }

  set useWebUsb(enabled: boolean) {
    this._useWebUsb = enabled;
    try {
      localStorage.setItem(SerialService.WEB_USB_SETTING, String(enabled));
    } catch {
      // 禁用本地存储时仍允许在本次会话中切换。
    }
    this.portChangedSubject.next();
  }

  get supportsWebUsb(): boolean {
    return typeof navigator !== 'undefined' && !!(navigator as any).usb;
  }

  get canRequestPort(): boolean {
    return this.useWebUsb
      ? this.supportsWebUsb
      : typeof navigator !== 'undefined' && !!(navigator as any).serial;
  }

  getBrowserPort(name: string): any {
    return this.browserPortsMap.get(name);
  }

  // 开关只控制下一次设备选择；已选择、已打开的端口不会被切换。
  getPortSelectionItems(): PortItem[] {
    return [
      {
        name: '选择新端口...',
        icon: 'fa-light fa-plus',
        action: 'request-web-serial-port',
        disabled: !this.canRequestPort,
        title: this.canRequestPort ? '' : (this.useWebUsb
          ? '当前浏览器不支持 WebUSB，请使用 HTTPS 下的 Chrome 浏览器'
          : '当前浏览器不支持 Web Serial；Android Chrome 可勾选下方 WebUSB（CH340）'),
      },
      {
        name: 'WebUSB (CH340)',
        action: 'toggle-web-usb',
        checkable: true,
        check: this.useWebUsb,
        disabled: !this.supportsWebUsb,
        title: this.supportsWebUsb
          ? '通过 USB 直接连接 CH340/CH341，适用于 Android Chrome + OTG；电脑建议使用普通串口'
          : '当前浏览器不支持 WebUSB，请使用 HTTPS 下的 Chrome 浏览器',
      },
    ];
  }

  async requestPort(): Promise<any> {
    this.ensureBrowserEvents();
    if (!this.canRequestPort) {
      throw new Error(this.useWebUsb ? '当前浏览器不支持 WebUSB' : '当前浏览器不支持 Web Serial，请尝试勾选 WebUSB (CH340)');
    }
    try {
      let port: any;
      if (this.useWebUsb) {
        // 与官方 CH340 示例一致：按 WCH VID 选择，随后用专用适配器包装。
        const device = await (navigator as any).usb.requestDevice({ filters: [{ vendorId: 0x1a86 }] });
        if (!this.isSupportedUsbDevice(device)) {
          throw new Error('WebUSB (CH340) 仅支持 CH340/CH341；CH343 请使用普通串口');
        }
        port = this.getUsbPort(device);
      } else {
        port = await (navigator as any).serial.requestPort();
      }
      this.disconnectedBrowserPorts.delete(port);
      this.portListRevision++;
      this.currentPort = this.registerBrowserPort(port);
      return port;
    } catch (error) {
      // 用户关闭选择器属于正常取消，保留当前选择。
      if ((error as any)?.name === 'NotFoundError') return null;
      throw error;
    }
  }

  async getSerialPorts(): Promise<PortItem[]> {
    if (typeof navigator === 'undefined') return [];
    this.ensureBrowserEvents();
    const serialApi = (navigator as any).serial;
    const usbApi = (navigator as any).usb;
    const revision = this.portListRevision;
    // 两类权限分别枚举，一种 API 失败不应移除另一种 API 的可用端口。
    const [serialResult, usbResult] = await Promise.allSettled([
      serialApi ? serialApi.getPorts() : Promise.resolve([]),
      usbApi ? usbApi.getDevices() : Promise.resolve([]),
    ]);
    const snapshotCurrent = revision === this.portListRevision;
    if (serialResult.status === 'fulfilled' && snapshotCurrent) {
      this.updateAvailablePorts(serialResult.value, false);
    } else if (serialResult.status === 'rejected') {
      console.warn('获取 Web Serial 串口失败:', serialResult.reason);
    }
    if (usbResult.status === 'fulfilled' && snapshotCurrent) {
      const ports = usbResult.value.filter(device => this.isSupportedUsbDevice(device))
        .map(device => this.getUsbPort(device));
      this.updateAvailablePorts(ports, true);
    } else if (usbResult.status === 'rejected') {
      console.warn('获取 WebUSB 设备失败:', usbResult.reason);
    }
    return Array.from(this.browserPortsMap, ([name, port]) => ({
      port,
      name,
      text: port instanceof Ch340SerialPort ? 'WebUSB · CH340/CH341' : 'Web Serial',
      type: 'serial',
      icon: 'fa-light fa-usb-drive',
    }));
  }

  ngOnDestroy(): void {
    this.eventCleanups.forEach(cleanup => cleanup());
    this.portChangedSubject.complete();
  }

  private readWebUsbSetting(): boolean {
    try {
      return localStorage.getItem(SerialService.WEB_USB_SETTING) === 'true';
    } catch {
      return false;
    }
  }

  private isSupportedUsbDevice(device: any): boolean {
    return device?.vendorId === 0x1a86 && device.productId !== 0x55d3;
  }

  private getUsbPort(device: any): Ch340SerialPort {
    let port = this.usbPorts.get(device);
    if (!port) {
      port = new Ch340SerialPort(device);
      this.usbPorts.set(device, port);
    }
    return port;
  }

  private ensureBrowserEvents(): void {
    if (typeof navigator === 'undefined') return;
    const serialApi = (navigator as any).serial;
    const usbApi = (navigator as any).usb;
    if (!this.browserSerialEventsInitialized && serialApi?.addEventListener) {
      this.browserSerialEventsInitialized = true;
      this.listen(serialApi, 'disconnect', event => this.handleBrowserPortDisconnect(event.port || event.target));
      this.listen(serialApi, 'connect', event => this.handleBrowserPortConnect(event.port || event.target));
    }
    if (!this.browserUsbEventsInitialized && usbApi?.addEventListener) {
      this.browserUsbEventsInitialized = true;
      this.listen(usbApi, 'disconnect', event => {
        const port = this.usbPorts.get(event.device);
        if (port) this.handleBrowserPortDisconnect(port);
      });
      this.listen(usbApi, 'connect', event => {
        if (this.isSupportedUsbDevice(event.device)) this.handleBrowserPortConnect(this.getUsbPort(event.device));
      });
    }
  }

  private listen(api: any, type: string, handler: (event: any) => void): void {
    api.addEventListener(type, handler);
    this.eventCleanups.push(() => api.removeEventListener(type, handler));
  }

  private handleBrowserPortDisconnect(port: any): void {
    if (!port) return;
    this.portListRevision++;
    const name = this.findBrowserPortName(port);
    if (name) {
      if (this._currentPort === name) {
        this.rememberSelectedBrowserPort(name);
        this._currentPort = null;
      }
      this.browserPortsMap.delete(name);
    }
    this.disconnectedBrowserPorts.add(port);
    this.portChangedSubject.next();
  }

  private handleBrowserPortConnect(port: any): void {
    if (!port) return;
    this.portListRevision++;
    this.disconnectedBrowserPorts.delete(port);
    const infoKey = this.getBrowserPortInfoKey(port);
    const isLastSelectedPort = port === this.lastSelectedBrowserPort
      || (!!infoKey && infoKey === this.lastSelectedBrowserPortInfo);
    const name = this.registerBrowserPort(port, isLastSelectedPort ? this.lastSelectedBrowserPortName : '');
    if (isLastSelectedPort && !this._currentPort) {
      this._currentPort = name;
      this.rememberSelectedBrowserPort(name);
    }
    this.portChangedSubject.next();
  }

  private registerBrowserPort(port: any, preferredName = ''): string {
    const existingName = this.findBrowserPortName(port);
    if (existingName) return existingName;
    const name = preferredName && !this.browserPortsMap.has(preferredName)
      ? preferredName : this.allocateBrowserPortName();
    this.browserPortsMap.set(name, port);
    return name;
  }

  private allocateBrowserPortName(): string {
    let index = 1;
    while (this.browserPortsMap.has(`串口 ${index}`)) index++;
    return `串口 ${index}`;
  }

  private findBrowserPortName(port: any): string {
    for (const [name, currentPort] of this.browserPortsMap) {
      if (currentPort === port) return name;
    }
    return '';
  }

  private rememberSelectedBrowserPort(portName: string | null): void {
    const port = this.browserPortsMap.get(portName);
    if (!port) return;
    this.lastSelectedBrowserPort = port;
    this.lastSelectedBrowserPortName = portName;
    this.lastSelectedBrowserPortInfo = this.getBrowserPortInfoKey(port);
  }

  private getBrowserPortInfoKey(port: any): string {
    if (port instanceof Ch340SerialPort) {
      const device = port.device;
      // 无序列号时不根据 VID/PID 猜测，避免将另一块相同型号的板误选为原设备。
      return device.serialNumber ? `usb:${device.vendorId}:${device.productId}:${device.serialNumber}` : '';
    }
    const info = port?.getInfo?.() || {};
    return info.usbVendorId ? `serial:${info.usbVendorId}:${info.usbProductId ?? ''}` : '';
  }

  private updateAvailablePorts(ports: any[], webUsb: boolean): void {
    const available = new Set(ports.filter(port => !this.disconnectedBrowserPorts.has(port)));
    for (const [name, port] of this.browserPortsMap) {
      if ((port instanceof Ch340SerialPort) === webUsb && !available.has(port)) {
        this.handleBrowserPortDisconnect(port);
      }
    }
    available.forEach(port => this.registerBrowserPort(port));
  }
}

export interface PortItem extends IMenuItem {
  port?: any;
}
