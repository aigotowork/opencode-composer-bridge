# OpenCode Composer Bridge

将网页中的**标注评论、元素上下文和图片**加入 OpenCode Desktop 的 Composer 草稿，供用户检查后发送给 AI。

[MIT](LICENSE) · [接入指南](docs/integration.md) · [API](docs/api.md) · [故障排查](docs/troubleshooting.md)

## 为什么需要这个项目

OpenCode Desktop 当前的原生反馈接口支持文字评论，但没有直接附加反馈图片的接口。本项目通过 Desktop Bridge 补上图片传输能力，让网页标注工具可以把评论和图片一起放进 Composer。

图片对 UI 反馈很重要。布局错位、元素遮挡、颜色差异、间距和交互后的视觉状态，仅靠文字往往难以准确描述。将截图或选中的图片与评论一起交给具备识图能力的 AI，可以帮助它更好地理解实际界面，减少反复解释。

## 适用场景

- **开发预览**：选中页面元素，将修改要求和截图加入开发会话。
- **标注与设计评审**：传递标注评论、元素位置和视觉上下文。
- **测试验收**：把观察结果和问题图片加入草稿，统一检查后交给 AI。

项目提供网页 SDK 和 Desktop GUI 插件。截图、元素选择和标注 UI 由接入方提供；Bridge 负责将反馈传到 Composer，不自动发送消息。

## 使用本工具的项目

### [Storyfeedback for Storybook](https://github.com/aigotowork/storyfeedback)

Storyfeedback 将 Storybook 中的组件状态组织成可平移、缩放的视觉评审画布，支持在渲染元素上标注评论，并附加截图和文档，方便人与编码 Agent 围绕同一份反馈协作。

通过 OpenCode Composer Bridge，用户可以在 Storyfeedback 中点击图标，将讨论串、单条消息或附件加入当前 OpenCode 草稿，把评审意见和视觉证据交给 AI。内容加入后由用户检查并发送，无需手动复制评论和上传图片。

## 安装 Desktop 插件

需要 Git、Node.js 24+ 和 OpenCode Desktop：

```sh
git clone https://github.com/aigotowork/opencode-composer-bridge.git
cd opencode-composer-bridge
npm run build
```

构建无需安装开发依赖。将 `plugin/` 子目录的绝对路径加入全局 `~/.config/opencode/opencode.json(c)`，保留其他配置：

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["/absolute/path/opencode-composer-bridge/plugin"]
}
```

配置自动重载，必要时运行 OpenCode 的 `/reload`。在 Desktop 打开可编辑会话，即可使用。

## 网页接入

在网页应用目录安装 SDK（当前通过源码分发，未发布 npm registry）：

```sh
npm install /absolute/path/opencode-composer-bridge
```

```js
import { composer } from "opencode-composer-bridge";

const state = await composer.probe();
if (state.available) {
  await composer.attach({
    comment: "按钮遮住了下方说明，见截图",
    source: { url: location.href, label: "保存按钮", selector: "#save" },
    images: ["https://example.com/screenshot.png"],
  });
}
```

`images` 最多一张 PNG，接受 **Blob/File、原始 base64、PNG data URL 或 HTTP(S) URL**。URL 原样交给 Desktop，由接收端下载、校验并附加，不需要图片服务器配置浏览器 CORS。需要登录 Cookie 的图片可由应用提供 Blob 或 base64。

完整错误处理、输入限制与 UI 绑定见[接入指南](docs/integration.md)。

## 如何连接

内置和外部浏览器都正常打开网页，无需打开命令、配对、凭证或浏览器扩展。SDK 依次探测本机三个固定端口：

```text
网页 → 127.0.0.1:47391 / 58137 / 61943
     → Desktop 插件 → 最近激活窗口的当前 Composer 草稿
```

插件监听第一个可用端口。试用演示页可直接访问实际监听端口的 `/demo`，例如 `http://127.0.0.1:47391/demo`。

## 支持范围

- 仅附加到当前可编辑草稿，不读取草稿、不自动发送。
- 接收端无认证，允许能访问本机端口的网页添加附件；用户发送前自行检查。
- 当前图片写入使用 Desktop **2.4.5** 的编辑器入口，仅该版本开放图片能力。调用前检查 `probe()` 返回的 `capabilities.image`。
- 网页访问本机 Bridge 仍可能受浏览器本机网络权限和页面 CSP 约束；云端图片由 Desktop 下载，不受网页 CORS 限制。

## 文档与开发

[API](docs/api.md) · [架构](docs/architecture.md) · [故障排查](docs/troubleshooting.md) · [贡献指南](CONTRIBUTING.md) · [发布流程](docs/releasing.md) · [更新记录](CHANGELOG.md)

```sh
npm ci
npm run build
npm test
npm run storybook
# http://localhost:6014
```

社区项目，按 [MIT](LICENSE) 开源。
