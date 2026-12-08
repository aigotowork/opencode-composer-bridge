# API 与 HTTP 契约

[README](../README.md) · [类型声明](../browser.d.mts) · [共享契约](../contract.mjs)

## 公共对象

`ComposerClient` 实现 `ComposerPort`，导出默认实例 `composer`。业务 UI 只依赖端口的两项操作：

```ts
interface ComposerPort {
  probe(): Promise<Probe>
  attach(input: Attachment): Promise<Receipt>
}
```

## `probe()`

依次请求三个固定端口，单个请求最多 1.5 秒。仅接受包含正确 `bridge` 名称、协议版本和 `available` 布尔值的服务响应；遇到其他服务继续下一个端口。

```js
// 成功
{
  available: true,
  target: { label: "当前会话标题" },
  capabilities: {
    note: true,
    image: { mime: "image/png", maxBytes: 524288, maxCount: 1 }
  }
}
// 无图片能力：image: null
// 不可用
{ available: false, reason: "unreachable" }
```

找到本项目接收端但当前没有可编辑 Composer 时返回 `composer_unavailable`，不跳到其他实例。多个 Desktop 实例同时监听时，第一个正确响应的端口优先；不提供实例选择界面。

## `attach(input)`

```ts
interface Attachment {
  comment: string
  source?: { url?: string; label?: string; selector?: string; text?: string }
  images?: readonly (Blob | string)[]
}
interface Receipt { id: string; images: number }
```

| 字段 | 限制 |
| --- | --- |
| `comment` | 必填，trim 后非空，原始长度 ≤ 2000；trim 后写入 |
| `source.url` | HTTP(S)，无用户名密码，长度 ≤ 2048 |
| `source.label` | 长度 ≤ 100 |
| `source.selector` | 长度 ≤ 500 |
| `source.text` | 长度 ≤ 2000 |
| `images` | 默认 `[]`，最多一张 PNG；Blob/File、原始 base64、PNG data URL、绝对 HTTP(S) URL |

字符串长度按 JS `.length`。PNG 大小为 1–524288 字节，宽高 1–4096，总像素 ≤ 8,000,000。PNG Blob/File 的 MIME 必须为 `image/png`；字符串输入按实际字节验证。

Blob/base64/data URL 在网页侧转换成 base64 图片来源，HTTP(S) URL 直接作为 URL 图片来源提交。Desktop 下载 URL（最多 8 秒），校验后向草稿写入。SDK 写入请求超时为 26 秒。不自动重试，不提供幂等去重；`id` 是请求回执，不是会话 ID。

## 错误

`probe()` 返回不可用状态；`attach()` 抛出 `ComposerError`，读取 `.code`：

| code | 含义与处理 |
| --- | --- |
| `unreachable` | 三个端口均无有效服务；检查插件和浏览器权限 |
| `composer_unavailable` | 目标窗口没有唯一可见、可编辑的 Composer；打开会话 |
| `session_changed` | 一次写入进行中会话变化；检查草稿后再提交 |
| `busy` | 当前窗口已有同类请求；等待完成 |
| `invalid_payload` | 评论、上下文或 PNG 不符合契约 |
| `image_unsupported` | 当前 Desktop 未提供 PNG 附件能力 |
| `image_unreachable` | Desktop 下载图片失败、HTTP 错误或超时 |
| `unconfirmed` | 请求发出后的结果未知，或附件未得到确认；先检查草稿 |

## HTTP

插件与 SDK 使用 `contract.mjs` 的端口顺序：`47391 → 58137 → 61943`。插件选择首个可监听端口，绑定 `127.0.0.1`。

| 请求 | 输入 | 输出 |
| --- | --- | --- |
| `POST /v1/composer/probe` | 空请求体 | Probe，加 `bridge: "opencode-composer-bridge"`、`version: 1` |
| `POST /v1/composer/attach` | `{ comment, source?, image?: ImageSource }` | Receipt；失败为 `{ code }` |
| `GET /demo` | 无 | 演示页 |
| `GET /browser.mjs`、`GET /contract.mjs` | 无 | 演示页的 SDK 模块 |

`ImageSource` 为 `{ type: "base64", data: "PNG base64" }` 或 `{ type: "url", url: "https://…" }`。URL 最长 8192 字符，仅 HTTP(S)，无用户名密码；允许签名 URL。Desktop 下载不携带网页 Cookie，不受浏览器 CORS 约束。

无 Authorization、token 或 Origin 绑定；CORS 为 `*`，不携带 cookies。写入请求最大 720000 字节。IPC 按请求接收时选定的 Desktop 窗口定向发送；网页不能传会话 ID 或窗口 ID。

浏览器可合并网络、CORS 和权限错误；写入结果不确定时统一为 `unconfirmed`。Node/SSR 可导入包并调用 `probe()`，但实际草稿写入依赖同机 Desktop；它不是 OpenCode 服务端会话 API。
