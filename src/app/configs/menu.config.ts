export interface IMenuItem {
  name?: string;
  text?: string;
  action?: string;
  type?: string;
  data?: any;
  icon?: string;
  color?: string;
  more?: string;
  sep?: boolean;
  state?: 'default' | 'doing' | 'done' | 'error' | 'warn';
  disabled?: boolean;
  dev?: boolean;
  router?: string[]; // 在指定路由中显示
  children?: IMenuItem[],
  extra?: any,
  check?: boolean,
  /** 可勾选的一级菜单项。 */
  checkable?: boolean;
  title?: string;
  key?: string; // 用于标识编译和上传配置
  /** 二级菜单是否为单选配置，默认为 true */
  selectable?: boolean;
  /** 行内操作按钮，如重命名/删除 */
  actions?: { icon: string; action: string; title?: string }[];
}

export let HEADER_BTNS: IMenuItem[] = [
  {
    name: 'MENU.BUILD',
    text: 'F5',
    action: 'compile',
    data: { type: 'cmd', data: 'compile' },
    icon: 'fa-regular fa-check',
    type: 'act-btn',
    color: '#a5a5a5',
    state: 'default',
    router: ['/main/blockly-editor', '/main/code-editor']
  },
  {
    name: 'MENU.RUN',
    text: 'F6',
    action: 'upload',
    data: { type: 'cmd', data: 'upload' },
    icon: 'fa-solid fa-play',
    type: 'act-btn',
    color: '#30d158',
    state: 'default',
    router: ['/main/blockly-editor', '/main/code-editor']
  },
  // {
  //   name: 'MENU.DEBUG',
  //   data: { type: 'cmd', data: 'debug' },
  //   icon: 'fa-regular fa-rocket',
  //   type: 'act-btn',
  //   color: '#f18800',
  // },
];


export let HEADER_MENU: IMenuItem[] = [
  {
    name: 'MENU.PROJECT_NEW',
    text: 'Ctrl + N',
    action: 'project-new',
    data: { type: 'project-new', path: 'project-new', alwaysOnTop: true, width: 820, height: 550 },
    icon: 'fa-light fa-file-circle-plus',
  },
  {
    name: 'MENU.PROJECT_OPEN',
    text: 'Ctrl + O',
    action: 'project-list',
    data: { type: 'route', path: '/main/guide' },
    icon: 'fa-light fa-folder-open',
  },
  {
    name: 'MENU.PROJECT_IMPORT',
    action: 'project-import',
    icon: 'fa-light fa-cloud-arrow-down',
  },
  {
    name: 'MENU.PROJECT_SAVE',
    text: 'Ctrl/⌘ + S',
    action: 'project-save',
    data: { type: 'cmd', data: 'save' },
    icon: 'fa-light fa-file-circle-check',
    router: ['/main/blockly-editor', '/main/code-editor']
  },
  {
    name: 'MENU.EXPORT_BLOCKS_SVG',
    action: 'blockly-svg-export',
    icon: 'fa-light fa-file-image',
    router: ['/main/blockly-editor']
  },
  {
    name: 'MENU.PROJECT_CLOSE',
    action: 'project-close',
    data: { type: 'cmd', data: 'close' },
    icon: 'fa-light fa-folder-closed',
    router: ['/main/blockly-editor', '/main/code-editor']
  },
  // {
  //   name: 'MENU.CODE_EXPORT',
  //   action: 'code-export',
  //   icon: 'fa-light fa-square-code',
  // },
  // {
  //   sep: true,
  // },
  {
    name: 'MENU.IOT_DEVELOPMENT',
    action: 'iot-development-open',
    icon: 'fa-light fa-sensor-cloud',
  },
  {
    sep: true,
  },
  {
    name: 'MENU.SETTINGS',
    action: 'settings-open',
    data: { type: 'window', path: 'settings', alwaysOnTop: true, width: 700, height: 550 },
    icon: 'fa-light fa-gear',
  },
  {
    name: 'MENU.TROUBLESHOOTING',
    icon: 'fa-light fa-life-ring',
    selectable: false,
    children: [
      {
        name: 'MENU.BROWSER_COMPATIBILITY',
        action: 'browser-open',
        data: {
          url: 'https://mcn74s1u9508.feishu.cn/docx/APqTdnv2Lot9F3x5FS5c0iCznvb?from=from_copylink'
        }
      },
      {
        name: 'MENU.DOMESTIC_LINUX_CONNECTION',
        action: 'browser-open',
        data: {
          url: 'https://mcn74s1u9508.feishu.cn/docx/RuCUd12mroPVPgxVv8Rc3BwgnGM?from=from_copylink'
        }
      }
    ]
  },
  // 暂时隐藏项目广场入口，保留路由与处理逻辑方便后续恢复。
  // {
  //   sep: true,
  // },
  // {
  //   name: 'MENU.PROJECT_HUB',
  //   action: 'example-open',
  //   icon: 'fa-light fa-album-collection',
  // },
  {
    sep: true,
  },
  {
    name: 'MENU.LOGOUT',
    action: 'user-logout',
    icon: 'fa-light fa-arrow-right-from-bracket',
  },
];

export let GUIDE_MENU: IMenuItem[] = [
  {
    name: 'MENU.PROJECT_NEW',
    action: 'project-new',
    data: { type: 'project-new', path: 'project-new', alwaysOnTop: true, width: 820, height: 550 },
    icon: 'fa-light fa-file-circle-plus',
  },
  {
    name: 'MENU.PROJECT_IMPORT',
    action: 'project-import',
    icon: 'fa-light fa-cloud-arrow-down',
  },
  // {
  //   name: 'MENU.USER_MANUAL',
  //   action: 'browser-open',
  //   data: { type: 'other', action: 'openByBrowser', url: 'https://aily.pro/doc' },
  //   icon: 'fa-light fa-book-open-cover',
  // },
  // 暂时隐藏项目广场入口，保留路由与处理逻辑方便后续恢复。
  // {
  //   name: 'MENU.PROJECT_HUB',
  //   action: 'playground-open',
  //   data: { type: 'other', action: 'openByBrowser', url: 'https://aily.pro' },
  //   icon: 'fa-light fa-album-collection',
  // },
];


export let FOOTER_BTNS: IMenuItem[] = [
  {
    name: 'MENU.PROJECT_NEW',
    text: '日志',
    action: 'log-open',
    icon: 'fa-light fa-square-list',
  }
]
