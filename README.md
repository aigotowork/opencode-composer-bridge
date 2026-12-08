# OpenCode Composer Bridge

把网页里的反馈直接加入 **OpenCode Desktop 的 Composer 草稿**：评论、页面地址、元素上下文，以及一张可选的 PNG。用户检查草稿后自行发送。

[MIT](LICENSE) · [GitHub](https://github.com/aigotowork/opencode-composer-bridge) · [网页接入指南](docs/integration.md) · [API](docs/api.md) · [故障排查](docs/troubleshooting.md)

## 解决什么问题

在浏览器里检查页面时，你可能需要告诉编码 Agent：“这个按钮点击后应该显示保存中状态”。手动复制评论、页面地址、元素选择器，再上传截图，容易遗漏上下文，也容易发到错误的会话。

本项目提供一个**无运行时依赖的网页 SDK** 和一个 **OpenCode Desktop GUI 插件**。用户从目标会话打开页面完成配对；网页调用 `attach()`，把反馈放进那个会话的可编辑草稿。传输过程不需要模型、API Key、MCP 服务或浏览器扩展。

## 什么场景适合使用

| 场景 | 接入方式 | 用户得到什么 |
| --- | --- | --- |
| 本地开发预览 | 在预览页的“反馈”按钮调用 SDK | 选定元素、写评论，加入当前开发会话的草稿 |
| 页面标注或设计评审工具 | 将已有标注数据映射为 `comment`、`source` 和 PNG | 保留页面与元素上下文，无需复制粘贴 |
| 自建测试/验收面板 | 把观察结果作为评论附加 | 用户在发送给 Agent 前统一检查 |

项目不负责截图、元素选取、绘图或生成反馈 UI；这些由接入方提供。仓库内的演示页展示了一个可用的接入例子。

## 当前支持范围

**版本 `0.2.0`，实验性 Desktop 集成。** 已有人工验证记录来自 macOS、OpenCode Desktop **2.4.5**，包括内置浏览器和 Ego Lite 系统浏览器中的插件托管演示页。独立 HTTPS 预览的本机网络权限、不同浏览器、Windows/Linux 和其他 Desktop 版本尚未完成端到端验证。

- 附件进入正在显示的、用户配对的普通会话草稿；不改正文、不自动发送、不枚举或写入后台会话。
- 当前可用流程是**从目标会话打开配对页面**。单纯安装或 import SDK 不会自动找到 OpenCode。
- 图片能力仅在 Desktop 版本字符串为 `2.4.5` 时启用；依赖该版本的编辑器粘贴行为。始终先检查 `probe()` 的能力返回值。
- 另有自定义宿主桥适配接口，但本项目尚未实现任意网页的自动注入。详见[架构与宿主协议](docs/architecture.md)。

## 5 分钟试用

### 1. 获取并构建插件

安装 Git、Node.js 24 或更新版本，准备 OpenCode Desktop 2.4.5：

```sh
git clone https://github.com/aigotowork/opencode-composer-bridge.git
cd opencode-composer-bridge
npm run build
```

插件构建只使用 Node.js 标准库，**不需要先安装依赖**。Storybook 开发依赖仅在开发工作台时需要。

### 2. 加载 Desktop 插件

将克隆目录下 **`plugin/` 子目录的绝对路径**加入全局 `~/.config/opencode/opencode.json` 或 `opencode.jsonc` 的 `plugins`，保留已有条目和其他配置：

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["/absolute/path/opencode-composer-bridge/plugin"]
}
```

Desktop 从全局配置加载 GUI 插件。配置会自动重载；命令尚未出现时可运行 `/reload`。不要将项目根目录当作 GUI 插件路径：根包导出网页 SDK，`plugin/` 导出 Desktop 接收端。

### 3. 从接收反馈的会话打开演示页

在 Desktop 打开一个可编辑的普通会话，通过命令面板搜索：

- **Composer：打开已配对网页**：在内置浏览器打开。
- **Composer：在系统浏览器打开已配对网页**：在系统浏览器打开。

也可以在 Composer 的 slash 命令入口选择 `/composer-open` 或 `/composer-external`，不传 URL 时使用插件内置演示页。

### 4. 加入一条反馈

在演示页选择元素、填写评论，按需勾选示例图片，点击“加入 Composer”。确认草稿里出现原生评论卡片与可选图片缩略图。消息仍未发送，你可以继续添加或手动发送。

## 在自己的网页中使用

### 安装网页 SDK

当前从 GitHub 源码或本地目录接入，**尚未发布到 npm registry**：

```sh
# 在你的网页应用目录执行；路径指向前面克隆的项目根目录
npm install /absolute/path/opencode-composer-bridge
```

也可以把 `browser.mjs` 和 `browser.d.mts` 一起复制到应用的同一目录，通过相对路径导入。SDK 无运行时依赖；使用现代浏览器和支持 ESM 的构建工具。

### 初始化与附加

```js
import { composer, ComposerError } from "opencode-composer-bridge";

// 在客户端路由改写 URL hash 之前尽早执行。
const state = await composer.probe();
console.log(state.available ? state.target.label : state.reason);

// 放在你的“加入 OpenCode 草稿”按钮点击处理器中。
async function addFeedback() {
  try {
    const receipt = await composer.attach({
      comment: "点击后显示保存中状态",
      source: {
        url: location.href,
        label: "保存设置",
        selector: "#save-settings",
        text: "保存设置",
      },
    });
    console.log("已加入草稿，尚未发送", receipt.id);
  } catch (error) {
    if (!(error instanceof ComposerError)) throw error;
    // unconfirmed 时先检查草稿，直接重试可能产生重复附件。
    console.error("未确认加入草稿", error.code);
  }
}
```

### 配对你的预览页

在目标 Desktop 会话中运行以下任一命令，然后使用新打开的标签页：

```text
/composer-open http://localhost:3000/preview
/composer-external http://localhost:3000/preview
```

仅直接访问预览地址的标签页没有配对权限。固定预览地址、PNG 附加、SPA 路由和 UI 状态处理，见[完整接入指南](docs/integration.md)。

## 文档导航

| 文档 | 内容 |
| --- | --- |
| [接入指南](docs/integration.md) | 安装 SDK、配对、配置 URL、提交图片、UI 集成与部署约束 |
| [API 参考](docs/api.md) | 输入、能力、返回值、大小限制与错误码 |
| [故障排查](docs/troubleshooting.md) | 命令缺失、未配对、会话切换、网络限制和不确定写入 |
| [架构与信任边界](docs/architecture.md) | 传输链路、凭证生命周期、自定义宿主接口与兼容边界 |
| [贡献指南](CONTRIBUTING.md) | 本地开发、验证与提交要求 |
| [发布流程](docs/releasing.md) | 干净源码、构建检查、独立安装与人工验收 |
| [更新记录](CHANGELOG.md) | 版本变化 |

## 开发

```sh
npm ci
npm test
npm run build
npm run storybook
# http://localhost:6014
npm run build-storybook
npx storybook tools test run
```

Storybook 使用隔离 fixtures 展示 UI 状态，不连接真实 Composer，也不能替代 Desktop 端到端验证。源码结构与修改入口见[贡献指南](CONTRIBUTING.md)。

## 协议与项目关系

[MIT](LICENSE)。这是社区项目，使用 OpenCode 的实验性 GUI 插件接口；不代表 OpenCode 官方提供页面桥或兼容承诺。使用 OpenCode 本身时仍适用其自身的许可和使用条件。
