# 贡献指南

## 设计原则

围绕对象职责和公共契约修改实现。UI 面向 `ComposerPort`，发现与接收端共用 `BridgeContract`，负载边界共用 `AttachmentPayload`。不增加配对、凭证、页面打开命令、宿主注入分支或隐式自动发送。

## 源码入口

| 文件 | 职责 |
| --- | --- |
| `browser.d.mts` | 消费方公共类型和 `ComposerPort` |
| `contract.mjs` | 共享端口、协议与负载规则 |
| `browser.mjs` | `ComposerClient`、图片归一化 |
| `desktop.cjs` | `DraftComposer`、`DesktopTarget`、`ComposerBridgeServer` 和 GUI 组合入口 |
| `build.mjs` | 生成单文件 GUI 插件 |
| `plugin/` | Desktop 可加载包与构建产物 |
| `demo.html`、`demo-ui.mjs` | 实际消费 SDK 的演示 UI |
| `stories/`、`.storybook/` | 通过端口契约提供的 UI fixtures |
| `tests/` | SDK、接收端和构建回归验证 |

## 开发验证

Node.js 24+：

```sh
npm ci
npm run build
npm test
npm run build-storybook
npx playwright install chromium
npx storybook tools test run
npm pack --dry-run
```

`npm run storybook` 默认监听 `0.0.0.0:6014`；仅本机使用可传 `-- --host 127.0.0.1`。UI fixtures 不使用真实服务，不写草稿。

修改契约、SDK、Desktop 或演示页后，运行构建并提交 `plugin/gui-experimental.cjs`，不能手改生成文件。浏览器 SDK 不增加运行时第三方依赖；`effect` 和 `@opencode/plugin/gui` 由 Desktop 宿主提供。

接口修改同步类型、文档、示例与测试。新增 Desktop 支持需要实际检查原生评论与图片入口。禁止提交日志、环境文件、依赖目录和构建工作台。贡献适用 [MIT](LICENSE)。
