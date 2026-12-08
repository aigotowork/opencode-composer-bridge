# 网页接入指南

[返回 README](../README.md) · [API](api.md) · [排查问题](troubleshooting.md)

## 接入前确认

你需要控制网页源码，在客户端使用 ESM，并由用户安装本项目的 Desktop 插件。网页 SDK 与 Desktop 接收端是两部分：网页项目安装根包；Desktop 配置指向克隆目录的 `plugin/`。

页面须为 HTTPS 或 loopback HTTP（`localhost`、`127.0.0.1`、`[::1]`）。例如 `http://192.168.1.10:3000` 不在允许范围。远程预览可以使用 HTTPS，但桥接服务始终位于运行 Desktop 的机器；操作网页的浏览器需要能够访问同一台机器的 loopback。

## 1. 安装 SDK

```sh
npm install /absolute/path/opencode-composer-bridge
```

```js
import { composer, ComposerClient, ComposerError } from "opencode-composer-bridge";
```

默认实例 `composer` 通常足够；需要独立的连接缓存时可使用 `new ComposerClient()`。两者使用同一当前标签页的配对信息，不是不同会话的选择器。

不使用包管理器时，将 `browser.mjs` 与 `browser.d.mts` 复制到同一目录：

```js
import { composer } from "./vendor/browser.mjs";
```

直接在 HTML 中使用时须放在 `<script type="module">` 中。不要通过 `file://` 打开页面。

## 2. 尽早探测连接

```js
const state = await composer.probe();
if (state.available) {
  console.log("反馈目标", state.target.label);
} else {
  console.log("连接不可用", state.reason);
}
```

在页面启动、客户端路由处理 hash 之前调用 `probe()`。SDK 第一次连接时读取配对 fragment，立即从地址栏移除，然后尝试存入当前标签页的 `sessionStorage`。在同一路径和查询串下刷新可以恢复连接；存储被禁用时仅当前文档有效。

SPA 注意：配对会附加到已有 fragment 后。不要让路由器先消费它。首次读取失败会在当前实例中缓存未配对状态；应从 Desktop 重新打开页面。路径或查询串改变后刷新可能找不到原先存储的配对。

## 3. 从 Desktop 配对页面

打开接收反馈的普通会话，然后在 Composer 的 slash 命令入口运行：

```text
/composer-open http://localhost:3000/preview
```

使用系统浏览器则运行：

```text
/composer-external http://localhost:3000/preview
```

这两个命令也出现在 Desktop 命令面板中。内置浏览器命令要求宿主 Browser 能力处于 active 状态；不可用时可试系统浏览器入口。

固定预览地址可以在全局 `opencode.jsonc` 中配置，之后命令无需 URL 参数：

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": [{
    "package": "/absolute/path/opencode-composer-bridge/plugin",
    "options": { "previewURL": "http://localhost:3000/preview" }
  }]
}
```

请使用页面最终落地的 URL，避免跨源跳转。一次配对最多存活 30 分钟；同一 Desktop 窗口重新配对会撤销旧凭证。切换会话或离开再返回后，需要重新打开配对页。

## 4. 附加评论和上下文

```js
const receipt = await composer.attach({
  comment: "小屏幕下按钮遮住了说明文字",
  source: {
    url: location.href,
    label: "提交按钮",
    selector: "#submit",
    text: "提交",
  },
});
console.log(receipt); // { id: "…", images: 0 }
```

`source` 全部可选。SDK 不会自己查询 DOM 或推导选择器；传入你实际收集的数据。接收端将上下文作为评论附件的 subject，将评论放入原生卡片。`id` 是一次请求的回执标识，不是会话 ID，也不是可供重试去重的 key。

## 5. 可选 PNG 图片

图片必须由你的应用生成或取得。本项目不提供截图 API。

```js
// png 是你的截图工具生成的 image/png Blob 或用户选取的 PNG File。
async function attachScreenshot(png) {
  const state = await composer.probe();
  if (!state.available) throw new Error(state.reason);
  if (!state.capabilities.image) throw new Error("当前 Desktop 不支持图片附件");

  return composer.attach({
    comment: "这里存在遮挡，见截图",
    source: { url: location.href, label: "移动端布局" },
    images: [png],
  });
}
```

每次最多一张 PNG，文件非空且不超过 512 KiB，宽高各不超过 4096，总像素不超过 8,000,000。不是任意扩展名的文件改 MIME 就可以通过验证；Desktop 还会验证 PNG 头及解码能力。

## 6. 接入你自己的 UI

| 时机或状态 | 建议行为 |
| --- | --- |
| 初始化 | 调用 `probe()`；展示目标标签，或说明需从 Desktop 会话打开 |
| 页面重新获得焦点 | 再次 `probe()` 更新状态，无需轮询端口 |
| 点击加入 | 禁用重复提交，等待 `attach()` 回执 |
| 成功 | 提示“已加入草稿，尚未发送” |
| 明确拒绝 | 保留评论，根据错误码重新配对或修正输入 |
| `unconfirmed` | 保留评论，提示用户先检查 Desktop 草稿，再决定是否重试 |

`probe()` 只代表探测瞬间的状态，不能保证之后的写入成功。评论与图片的组合不是原子事务：图片先写入，评论随后写入，中间失败可能仅留下图片。不要为 `attach()` 设置自动重试。

## 浏览器与部署约束

- 页面 CSP 的 `connect-src` 需要允许桥接地址 `http://127.0.0.1:*`；将其合并到你现有的策略中。不要为了桥接关闭整个 CSP。
- 系统浏览器可能要求本机网络访问权限。是否允许 HTTPS 页面访问 loopback 由实际浏览器策略决定，尚无所有浏览器通用的端到端兼容保证。
- 仅给你信任其脚本的页面配对。配对权限授予该页面来源，而非只授予你编写的某个按钮。
- 不要记录或分享配对 URL，不要将它写入分析事件、issue 或服务端日志。
- 跨源重定向后凭证不会自动授权新来源。请从 Desktop 使用最终 URL 重新打开。

最小可运行参考是仓库的 [`demo.html`](../demo.html) 与 [`demo-ui.mjs`](../demo-ui.mjs)。演示页通过插件托管使用；普通静态托管下直接打开它不会自动配对。
