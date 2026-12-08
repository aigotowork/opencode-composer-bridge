# API 参考

[返回 README](../README.md) · [类型声明](../browser.d.mts)

网页入口导出 `composer`、`ComposerClient`、`ComposerError`。类型声明是接口形状的权威来源；本页补充运行时限制与语义。

## `composer.probe(): Promise<Probe>`

默认实例与 `new ComposerClient()` 使用相同接口。探测联系实际目标窗口，不根据浏览器 UA 判断可用性。正常不可用通过返回值表达：

```js
// 可用
{
  available: true,
  target: { label: "页面反馈改进" },
  capabilities: {
    note: true,
    image: { mime: "image/png", maxBytes: 524288, maxCount: 1 }
  }
}
// 只支持评论时 image 为 null
// 不可用
{ available: false, reason: "not_paired" }
```

`target.label` 是配对时取得的会话标题，不是路由标识。不要用它选择会话。HTTP 模式探测的客户端超时为 4 秒；自定义宿主模式由宿主实现决定。

## `composer.attach({ comment, source?, images? })`

成功返回 `Promise<{ id: string, images: number }>`；失败抛出 `ComposerError`。成功表示接收端确认观察到附件，不表示消息已经发送。

| 字段 | 类型 | 约束 |
| --- | --- | --- |
| `comment` | `string` | 必填，trim 后非空，原始长度最多 2000 个 JS 字符串代码单元；接收端 trim 后写入 |
| `source.url` | `string` | 可选，最多 2048；有效 HTTP(S) URL，无用户名密码 |
| `source.label` | `string` | 可选，最多 100；评论卡片标签 |
| `source.selector` | `string` | 可选，最多 500；记录元素上下文，不执行选择器 |
| `source.text` | `string` | 可选，最多 2000；记录选中文本 |
| `images` | `Blob[]` / `File[]` | 可选，默认 `[]`，最多一张非空 `image/png` |

长度限制按 JavaScript `.length` 计算，图片按字节计算。PNG 最大 524288 字节，宽高各为 1–4096，宽×高不超过 8,000,000。`source` 的详细验证发生在 Desktop 接收端；SDK 先验证评论和图片的基本条件。

HTTP 模式客户端超时为 16 秒。`attach()` 不自动重试，也不提供幂等保证；调用方应防止双击与并发重复提交。组合附件按图片、评论顺序写入，失败时可能部分完成。

## 错误码

`probe()` 的 `reason` 和 `ComposerError.code` 使用以下值。浏览器可能将 CORS、权限及网络拒绝合并成网络错误，因此无法总是获得接收端的详细错误码。

| code | 含义 | 处理 |
| --- | --- | --- |
| `not_paired` | 当前标签页没有可用配对信息 | 从目标 Desktop 会话打开页面 |
| `expired` | 凭证过期、已被新配对撤销，或接收端重载 | 重新配对；跨源请求可能只得到网络错误 |
| `wrong_origin` | 页面来源或请求 Host 不匹配 | 使用配对的最终 URL，检查重定向 |
| `session_changed` | 目标窗口不再处于配对时的会话访问 | 在目标会话重新配对 |
| `composer_unavailable` | 没有唯一、可见、可编辑的 Composer | 回到普通会话的可编辑草稿 |
| `unreachable` | 探测无法联系接收端或超时 | 检查插件、浏览器权限、CSP 和 Desktop |
| `busy` | 同类请求仍在处理中 | 等待当前操作结束；先确认前一次结果 |
| `invalid_payload` | 输入格式、长度或图片不符合限制 | 修正数据 |
| `image_unsupported` | 当前 Desktop 没有可用图片能力 | 根据 `probe()` 禁用图片，或仅提交评论 |
| `unconfirmed` | 写入结果未知或未观察到确认 | 检查草稿，可能已经部分或全部写入；不要直接自动重试 |

## 服务端渲染

模块可在没有 `window` 的环境中导入；无浏览器时 `probe()` 返回 `not_paired`。实际配对和附件调用应放在客户端。PNG 编码依赖 `Blob`、`btoa` 等现代 Web API；不提供 Node.js 服务端向会话写入的能力。
