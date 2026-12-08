# 对象模型与架构

[README](../README.md)

## 职责与契约

| 对象 | 拥有的职责 |
| --- | --- |
| `BridgeContract` | 三个固定端口、HTTP 路径、服务身份、PNG 能力限制的唯一运行时定义 |
| `AttachmentPayload` | 评论、来源上下文和 PNG 传输值的边界验证；浏览器与 Desktop 复用 |
| `ComposerPort` | UI 依赖的 `probe()` / `attach()` 契约 |
| `ComposerClient` | 实现网页端口、顺序发现本机接收端、提交一次附件 |
| `ImageAttachment` | 将本地图片转换为 base64 来源，URL 原样作为 URL 来源提交 |
| `DesktopImage` | 主进程解析图片来源，下载 URL 并校验 PNG，再提供草稿所需数据 |
| `ComposerBridgeServer` | 主进程 HTTP 监听、负载校验、请求生命周期、定向 IPC 与回执 |
| `DesktopTarget` | 当前/最近激活的 Desktop 窗口，跟随打开、关闭和 focus 事件 |
| `DraftComposer` | GUI 窗口中的当前草稿、会话一致性、原生 note 与图片写入确认 |

`browser.d.mts` 定义公共调用契约；`contract.mjs` 定义跨进程共享规则。构建将契约、SDK 与演示页内联到单个 GUI 插件产物，运行时不依赖网页项目源码目录。

```mermaid
sequenceDiagram
    participant Page as 网页 ComposerClient
    participant Main as ComposerBridgeServer
    participant Target as DesktopTarget
    participant Draft as 窗口 DraftComposer
    Page->>Main: 依次探测三个固定端口
    Main->>Target: 当前或最近激活窗口
    Main->>Draft: 定向 IPC probe
    Draft-->>Page: 经主进程返回当前能力
    Page->>Page: 构造图片来源，重新发现服务
    Page->>Main: attach（无凭证）
    Main->>Main: 下载 URL 图片，校验并转换为 PNG 数据
    Main->>Draft: 对请求接收时的窗口定向写入
    Draft->>Draft: 快照当前会话，写附件，观察确认
    Draft-->>Page: 经主进程返回回执
```

## 目标含义

主进程优先使用 `ctx.windows.focused()`；没有聚焦的 Desktop 窗口时，使用最近收到 focus 事件的窗口。初始没有记录则使用窗口列表第一个。窗口关闭时清理监听并选取剩余窗口，不写已关闭窗口。

每次请求选择目标，不存在跨请求的会话绑定。一次写入开始后，`DraftComposer` 保存会话 key、visit 与 form，并在异步图片处理和附件确认间验证同一个草稿。不会因为过程中切换会话而把剩余附件写到另一个会话。

## 生命周期

插件 `main()` 依次尝试三个端口，启动首个可监听端口；三个端口都不可用时明确启动失败，不选择随机第四端口。卸载或重载时停止 HTTP 服务、结束待处理请求、清理窗口事件监听。

同一窗口同类请求只允许一个在途操作，GUI 还保留写入中的状态直到真实写入结束。HTTP 超时不会解除 GUI 正在执行的写入锁。

## 草稿接口

评论使用 `screen.composer.attach({ type: "note", ... })`；将网页 source 转成原生 `label` 与 `subject`。图片通过 Desktop 2.4.5 的编辑器 paste 入口转换成原生附件，不使用系统剪贴板。两者均观察附件 DOM 确认。

图片与评论依次写入，不能回滚成原子事务；`unconfirmed` 可能表示部分成功。浏览器 SDK 不重试写入。

## 服务边界

HTTP 服务运行在 Desktop 主进程，监听本机 IPv4 loopback，独立于 OpenCode 后台服务端口。不需要额外进程，也不向局域网监听。

服务无认证、无 Origin 限制；能访问 loopback 的网页可以添加附件。服务没有草稿读取、会话枚举、消息发送、文件读取或命令执行接口。图片 URL 由 Desktop 主进程读取；下载具有 8 秒超时与大小限制，插件卸载或请求结束会取消未完成下载。

内置浏览器与外部浏览器没有协议分支，不使用页面全局对象注入，也没有 URL 配对、凭证或会话存储。
