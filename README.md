# 摆放助手 — 桌面与寝室布局设计器

一个简洁的 Windows 桌面软件，用来规划桌面和寝室布局：按真实尺寸（厘米）摆放物品，自动吸附对齐，支持保存和随时继续编辑。

[![CI](https://github.com/jiiio9/layout-desk/actions/workflows/ci.yml/badge.svg)](https://github.com/jiiio9/layout-desk/actions/workflows/ci.yml)

## 界面预览

![摆放助手主界面](docs/screenshots/main.png)

> 截图中的物品与尺寸为演示数据，布局文件只保存在本机。

## 运行方式

### 直接使用打包好的 exe（推荐）
- 从 [Releases](https://github.com/jiiio9/layout-desk/releases/latest) 下载最新构建；本地 `dist\` 目录属于构建产物，不纳入版本管理
- `dist\LayoutDesk-0.1.0-portable.exe`（便携版，双击即用，无需安装）
- `dist\LayoutDesk-0.1.0-setup.exe`（安装版，可创建桌面快捷方式「摆放助手」）
- 首次运行若 Windows SmartScreen 提示「已保护你的电脑」，点「更多信息」→「仍要运行」即可（软件未签名，属正常现象）。

### 从源码运行（需要 Node.js）
```bash
npm install          # 首次运行（国内网络可自备 npm 镜像）
npm start            # 启动应用
npm run check        # 语法检查 + 核心逻辑自测
npm run dist         # 打包 exe（便携版 + 安装版）
```

> 打包时若下载打包器二进制失败，先设置环境变量（国内网络）：
> `setx ELECTRON_BUILDER_BINARIES_MIRROR "https://npmmirror.com/mirrors/electron-builder-binaries/"` 然后重新打开终端。

## 功能

- **底板 = 桌面或地面**：画布本身就是桌面/地面，尺寸可改（厘米），永远置底、不可移动。
- **四种形状**：矩形、圆形、椭圆、L 形（缺口方向可切换四种朝向），输入尺寸自动生成符合比例的形状。
- **点击边改数据**：点击任意一条边，弹出输入框单独修改这条边的尺寸（对边保持不动）；拖动边可直接缩放并实时显示尺寸。
- **拖动 + 自动吸附**：吸附到底板边缘、1/2 线、1/3 线、其他物品的边缘和中心，各可独立开关；命中时显示彩色参考线；按住 Alt 拖动可临时关闭吸附。
- **叠层管理**：上移 / 下移 / 置顶 / 置底；底板永远在最底层。
- **保存 / 打开**：布局存为 JSON 文件（Ctrl+S / Ctrl+O / Ctrl+N）；另有自动保存，关闭软件后重新打开会恢复上次的布局。

## 操作一览

| 操作 | 方式 |
| --- | --- |
| 添加物品 | 工具栏「矩形 / 圆形 / 椭圆 / L形」按钮，填写名称、颜色、尺寸 |
| 移动物品 | 拖动物品主体 |
| 修改某条边 | 点击该边 → 输入尺寸 → 回车 |
| 拖拽缩放 | 直接拖动某条边 |
| 选中 / 取消选中 | 点击物品 / 点击空白处 |
| 缩放 | 滚轮（以光标为中心），Ctrl+0 适应窗口 |
| 平移 | 按住空格或右键拖拽 |
| 微调位置 | 方向键 1cm，Shift+方向键 0.5cm |
| 复制 / 删除 | Ctrl+D / Delete（侧边栏也有按钮） |
| 开发者工具 | F12 |

## 项目结构

```
src/
├── main/main.js          # Electron 主进程（窗口、文件对话框、自动保存）
├── preload/preload.js    # contextBridge 安全桥接
└── renderer/             # 界面（原生 HTML/CSS/JS + SVG 画布）
    ├── index.html
    ├── css/style.css
    └── js/               # 按加载顺序：state → shapes → svg-render → drag → edge-edit → persistence → ui → app
scripts/
├── make-icon.js          # 生成应用图标
└── selftest.js           # 核心逻辑自测（node scripts/selftest.js）
```

- 画布使用 SVG，1 个单位 = 1 厘米，形状天然符合真实比例。
- 布局文件格式为 JSON（version 1），可直接用文本编辑器查看修改。

## 工程亮点

- **世界坐标与视图变换分离**：物品位置/尺寸始终以厘米存储，缩放和平移只作用于视图矩阵；`scripts/selftest.js` 用 21 项断言回归验证边界、层级与序列化。
- **几何不变量校验**：所有编辑操作经 `state.js` 统一收口，越界、负尺寸、非法底板都会在写入前被拒绝，而不是只在界面上“看起来不对”。
- **按依赖顺序拆分的纯函数模块**：`state → shapes → svg-render → drag → edge-edit → persistence → ui → app`，不依赖前端框架，核心逻辑可在 Node 中直接测试。
- **安全边界**：渲染进程不暴露 Node API，文件读写只通过 `contextBridge` 白名单 IPC 完成；JSON 导入会做版本与字段校验。
- **真实缺陷修复记录**：曾定位并修复“窗口缩放值被误当成世界坐标，导致缩小后图形挤到画布左上角”的坐标混用问题，并补充了演示数据截图与回归测试。

## License

[MIT](LICENSE) © 2027 Jiiio9

## AI 辅助声明

本项目在开发过程中使用了 AI 编程助手辅助完成部分代码编写、问题排查、测试补充与文档整理。AI 仅作为提升效率的辅助工具，项目的需求定义、方案取舍、测试验证与最终发布由作者负责；AI 辅助产出的内容可能存在疏漏，欢迎通过 Issue 反馈。
