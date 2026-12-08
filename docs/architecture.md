# 架构与信任边界

[返回 README](../README.md)

## 当前实现

```mermaid
sequenceDiagram
    participant User as 用户
    participant GUI as Desktop 窗口插件
    participant Main as Desktop 本机接收端
    participant Page as 网页 SDK
    User->>GUI: 在目标会话打开页面
    GUI->>Main: 配对来源与窗口
    Main-->>GUI: 带短期凭证的 URL
    GUI->>Page: 打开配对 URL
    Page->>Main: probe / attach（loopback HTTP）
    Main->>GUI: 定向 IPC
    GUI->>GUI: 核对会话访问，写草稿并观察附件
    GUI-->>Main: 确认或错误
    Main-->>Page: 回执
    User->>GUI: 检查草稿，自行发送
```

[`browser.mjs`](../browser.mjs) 是无运行时依赖的 ESM SDK。首次调用时优先使用宿主接口，否则读取配对信息并请求 `http://127.0.0.1:<随机端口>/v1/composer/{probe,attach}`。

[`desktop.cjs`](../desktop.cjs) 同时包含 GUI `setup` 与主进程 `main`。主进程只监听 IPv4 loopback 随机端口，校验 Host、页面 Origin、Bearer 凭证和负载；通过带窗口目标的 IPC 联系 GUI。GUI 再核对当前会话的 key 与 visit，以及唯一可见、可编辑的 Composer。

评论调用 `screen.composer.attach({ type: "note" })`；确认依赖原生评论卡片 DOM。图片通过该版本编辑器的合成 paste 入口，不使用系统剪贴板，并观察图片缩略图确认。DOM 与图片粘贴是版本相关的兼容边界；更高版本需要重新实测。

## 配对生命周期

| 事件 | 结果 |
| --- | --- |
| 从窗口配对 | 生成 32 字节随机凭证，绑定窗口、预览 Origin 与会话访问 |
| 同一窗口再次配对 | 撤销旧凭证 |
| 30 分钟到期 / 插件卸载 | 清除配对与待处理请求 |
| 切换会话访问 | GUI 拒绝旧目标写入 |
| 页面读取 fragment | 清理地址栏，尝试在当前标签页按路径与查询串保存凭证 |

凭证授予受信页面来源向草稿附加内容的权限。同源脚本（包括第三方依赖和发生 XSS 后的代码）可能访问配对信息。不能把它当作对页面恶意脚本的隔离方案。

此桥没有会话列表 API、消息发送 API、读取文件或执行命令 API。Origin 与短期凭证不替代用户检查草稿的责任；请只配对可信页面。

## 自定义宿主协议（适配点）

SDK 识别以下本项目定义的接口：

```js
window.opencodeComposer = {
  version: 1,
  async request(action, body) {
    // action: "probe" | "attach"
    // 由宿主实现身份校验、会话绑定、写入与回执。
    // 失败返回 { code }；成功形状见 API 文档。
  },
};
```

这是一个**待宿主实现的适配契约**，不是 OpenCode 2.4.5 自带的页面全局对象。本项目未提供任意页面自动注入；普通网页自行定义这个对象不会获得 Desktop 权限。

宿主 `attach` 接收的是传输负载 `{ comment, source, image? }`，其中 `image` 是 SDK 编码后的 PNG base64 字符串，不是原始 `images: Blob[]`。宿主返回与 HTTP 接收端相同的 probe 或 attach 结果，也可以返回 `{ code }`。该路径没有 SDK 内置超时，宿主需要管理自己的请求生命周期。

未来宿主集成可在此复用同一 API；当前发布可用路径仍是用户从 Desktop 命令打开配对页面。
