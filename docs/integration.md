# 网页接入指南

[README](../README.md) · [API](api.md)

## 安装与初始化

用户按照 README 将 Desktop 插件加入全局配置，打开可编辑会话。网页项目安装根包：

```sh
npm install /absolute/path/opencode-composer-bridge
```

```js
import { composer, ComposerError } from "opencode-composer-bridge";
const state = await composer.probe();
```

不使用包管理器时，将 `browser.mjs`、`contract.mjs`、`browser.d.mts` 一起复制到同一目录，通过 `./browser.mjs` 导入。HTML 中使用 `<script type="module">`，使用 HTTP(S) 托管页面。

无需 URL 参数、fragment、sessionStorage 或特殊启动顺序，SPA 可以照常处理路由。默认实例 `composer` 或 `new ComposerClient()` 都实现同一个 `ComposerPort`，无连接缓存和会话绑定。

## UI 绑定

1. 页面加载时 `probe()`，可用时显示 `target.label`。
2. 点击按钮时调用 `attach()`，等待期间禁用重复提交。
3. 成功提示“已加入草稿，尚未发送”。
4. 失败保留评论；`unconfirmed` 时让用户先检查草稿再决定是否重试。

`probe()` 是瞬时状态，`attach()` 自己重新发现服务。用户切换窗口或会话后，新的请求使用新的当前目标。外部浏览器获得焦点不会清除最近激活的 Desktop 窗口。

```js
async function addComment() {
  try {
    return await composer.attach({
      comment: "小屏幕下按钮遮住了说明文字",
      source: { url: location.href, label: "提交按钮", selector: "#submit", text: "提交" },
    });
  } catch (error) {
    if (!(error instanceof ComposerError)) throw error;
    console.error(error.code);
  }
}
```

SDK 不自动选元素、截图或提供反馈 UI。`source` 由应用收集，作为上下文记录，不会执行其中的 selector。

## PNG 的四种输入

以下是同一个 `images` 字段的四种用法，最多传一个元素：

| 输入 | 示例 | 处理位置 |
| --- | --- | --- |
| PNG Blob/File | `images: [screenshot]` | SDK 读取字节 |
| 原始 base64 | `images: [base64]` | SDK 验证 PNG |
| PNG data URL | `images: ["data:image/png;base64,..."]` | SDK 去掉前缀并验证 |
| 绝对 HTTP(S) URL | `images: ["https://example.com/image.png"]` | 原样传给 Desktop，由接收端下载 |

URL 图片由 Desktop 主进程下载，无需图片服务器配置浏览器 CORS，也不需要网页 CSP 允许图片下载来源。URL 应可公开访问或带有效签名；Desktop 不继承网页的登录 Cookie。下载超时为 8 秒，失败返回 `image_unreachable`，超过 512 KiB 停止读取。

HTTP 传输区分 URL 和 base64 两种图片来源；Desktop 将它们解析为 PNG 数据后交给草稿。非 PNG、无效 PNG 头、尺寸或大小超限返回 `invalid_payload`；Desktop 还会尝试解码图片。当前 Desktop 仅 `2.4.5` 开启图片能力，请先检查 `probe()`。

评论加图片按图片、评论顺序写入，不是原子事务。网络中断或确认失败可能已经留下图片。不要自动重放提交。

## 浏览器环境

- SDK 依次访问 `http://127.0.0.1:47391`、`:58137`、`:61943`。三个端口使用同一个共享契约定义。
- 网页与 Desktop 需要运行在同一台机器；远程浏览器的 loopback 指向远程机器。
- 网页 CSP 的 `connect-src` 需要允许 `http://127.0.0.1:47391 http://127.0.0.1:58137 http://127.0.0.1:61943`，并保留现有策略所需的其他来源。
- 浏览器可能提示本机网络访问权限，或阻止 HTTPS 到 loopback 的请求。插件支持 CORS 和 Private Network Access 预检，实际是否允许仍取决于浏览器。
- 无凭证、无 Origin 限制；任何能访问这些端口的网页都可以向当前草稿添加附件。用户仍需要检查并手动发送。

演示页在实际监听端口的 `/demo`。仓库的 [`demo-ui.mjs`](../demo-ui.mjs) 通过 `ComposerPort` 工作；Storybook 注入本地 fixture，生产演示注入 SDK。
