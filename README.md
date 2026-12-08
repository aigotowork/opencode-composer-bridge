# OpenCode Composer Bridge

网页直接探测本机 OpenCode Desktop，将评论、元素上下文和 PNG 图片加入 **当前 Composer 草稿**。用户检查后自行发送。

[MIT](LICENSE) · [接入指南](docs/integration.md) · [API](docs/api.md) · [故障排查](docs/troubleshooting.md)

## 解决什么问题

在网页里检查页面、标注元素或验收功能时，把“这个按钮点击后应显示保存中状态”连同页面地址、选中文本和截图直接加入 OpenCode 草稿，减少复制粘贴和手动上传。

| 使用场景 | 你需要接入什么 |
| --- | --- |
| 本地开发预览 | 在“加入 OpenCode”按钮里调用 SDK |
| 页面标注、设计评审 | 将标注映射成评论、元素上下文和截图 |
| 测试、验收面板 | 将观察结果加入草稿，交给用户统一检查 |

项目包含无运行时依赖的网页 SDK，以及 Desktop GUI 插件。不需要打开页面命令、配对链接、凭证、API Key、MCP 或浏览器扩展。截图和标注 UI 由你的应用提供。

## 工作方式

```text
任意已接入 SDK 的网页（内置或外部浏览器）
  → 顺序探测 127.0.0.1 的 47391、58137、61943
  → Desktop 插件的本机 HTTP 接收端
  → 最近激活的 Desktop 窗口 → 当前会话的 Composer 草稿
```

插件启动时按相同顺序尝试端口，监听第一个可用端口。SDK 仅探测这三个固定端口，不扫描其他端口、不保存连接、不读写 URL 或浏览器存储。每次附加前重新发现服务。

多窗口时，目标是最近激活的 Desktop 窗口；切换到外部浏览器后仍使用该窗口。没有激活记录时使用窗口列表中的第一个窗口。切换 Desktop 会话后，下次附加使用新的当前会话。仅在一次写入进行中检查会话是否改变。

## 快速试用

### 1. 获取插件

需要 Git、Node.js 24+ 和 OpenCode Desktop：

```sh
git clone https://github.com/aigotowork/opencode-composer-bridge.git
cd opencode-composer-bridge
npm run build
```

构建只用 Node.js 标准库，不需要先安装开发依赖。

### 2. 加载插件

在全局 `~/.config/opencode/opencode.json` 或 `opencode.jsonc` 中，将 **`plugin/` 子目录的绝对路径**加入 `plugins`，保留其他配置：

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["/absolute/path/opencode-composer-bridge/plugin"]
}
```

配置自动重载，必要时运行 OpenCode 的 `/reload`。根目录是网页 SDK 包，Desktop 加载目录是 `plugin/`。

### 3. 打开会话和网页

在 Desktop 打开一个可编辑会话。正常访问你的网页即可，不需要通过插件命令打开。

试用仓库演示页时，直接在浏览器访问 `http://127.0.0.1:47391/demo`；若第一个端口被占用，依次尝试 `58137`、`61943`。选择元素、填写评论，点击“加入 Composer”，回到 Desktop 检查草稿。消息不会自动发送。

## 在网页中接入

在网页应用目录安装本地源码包（当前未发布 npm registry）：

```sh
npm install /absolute/path/opencode-composer-bridge
```

```js
import { composer, ComposerError } from "opencode-composer-bridge";

const state = await composer.probe();
console.log(state.available ? state.target.label : state.reason);

// 在你的按钮点击处理器中调用。
async function addFeedback() {
  try {
    const receipt = await composer.attach({
      comment: "点击后显示保存中状态",
      source: { url: location.href, label: "保存设置", selector: "#save-settings" },
    });
    console.log("已加入草稿，尚未发送", receipt.id);
  } catch (error) {
    if (!(error instanceof ComposerError)) throw error;
    console.error(error.code);
  }
}
```

### 图片输入

`images` 最多一张 PNG，接受以下任一种：

```js
// 你的截图工具生成的 Blob 或用户选择的 File
await composer.attach({ comment: "布局遮挡", images: [pngBlob] });

// 原始 base64 或完整 data URL
await composer.attach({ comment: "布局遮挡", images: [pngBase64] });
await composer.attach({ comment: "布局遮挡", images: ["data:image/png;base64,..."] });

// HTTP(S) URL：SDK 在网页侧读取，再编码给 Desktop
await composer.attach({ comment: "布局遮挡", images: ["https://example.com/screenshot.png"] });
```

示例中的 `pngBlob`、`pngBase64` 由应用提供。URL 图片需要允许网页跨源读取。所有形式使用相同限制：非空 PNG、最多 512 KiB、宽高各不超过 4096、总像素不超过 8,000,000。请先检查 `state.capabilities.image`。

## 运行边界

- 插件在 Desktop 主进程内启动独立 loopback HTTP 监听，不占用 OpenCode 后台服务的路由，不启动额外服务进程。
- 接收端无身份校验，允许任意网页来源调用；网页能访问本机端口时即可附加到当前草稿。只附加、不读取草稿、不发送消息。
- 评论使用 OpenCode 原生 note 附件接口。确认依赖可见附件 DOM；图片使用 Desktop 2.4.5 编辑器粘贴入口，目前仅该版本开放图片能力。GUI API 是实验性的。
- 内置浏览器与外部浏览器使用同一 HTTP 发现方式。CSP 与本机网络权限仍由浏览器管理；详见[接入指南](docs/integration.md)。
- HTTP 写入后超时会返回 `unconfirmed`，可能已经部分或全部写入；先检查草稿，避免自动重试产生重复附件。

## 文档与开发

| 文档 | 内容 |
| --- | --- |
| [接入指南](docs/integration.md) | 安装、UI 绑定、图片形式、浏览器环境 |
| [API](docs/api.md) | 类型、限制、返回值、错误码、HTTP 协议 |
| [架构](docs/architecture.md) | 对象职责、契约、端口和窗口目标 |
| [故障排查](docs/troubleshooting.md) | 服务不可达、图片失败、Composer 不可用 |
| [贡献指南](CONTRIBUTING.md) | 源码入口和验证命令 |
| [发布流程](docs/releasing.md) | 构建、分发和验收范围 |
| [更新记录](CHANGELOG.md) | 版本变化 |

```sh
npm ci
npm test
npm run build
npm run storybook
# http://localhost:6014
npm run build-storybook
npx playwright install chromium
npx storybook tools test run
```

Storybook 是隔离 UI fixtures，不会写真实草稿。社区项目，按 [MIT](LICENSE) 开源。
