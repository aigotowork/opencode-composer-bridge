# 故障排查

[README](../README.md) · [错误码](api.md#错误)

## `unreachable`

确认 Desktop 正在运行，并在全局 `opencode.json(c)` 中加载克隆目录的 `plugin/` 子目录。修改源码后运行 `npm run build`。配置会自动重载，必要时使用宿主 `/reload`。

服务按 `47391`、`58137`、`61943` 顺序监听首个可用端口。可依次打开 `http://127.0.0.1:<端口>/demo` 检查服务；三个端口都被占用时，Desktop 日志会报告启动失败。

网页控制台如有网络策略错误，检查：

- CSP `connect-src` 是否允许三个 loopback 地址。
- 浏览器是否需要授予本机网络访问权限。
- 浏览器和 Desktop 是否在同一机器。

不需要运行打开网页命令、传递 URL 信息或保存凭证。正常打开已接入 SDK 的页面即可。

## 目标不符合预期

先激活你要接收反馈的 Desktop 窗口，打开目标会话，再回网页提交。目标按每次请求选择；外部浏览器处于前台时保留最近激活的 Desktop 窗口。多个 Desktop 进程同时启动时，SDK 使用端口顺序中的第一个有效服务。

`probe()` 的 `target.label` 是查询时的会话标题，不是绑定或路由标识。

## `composer_unavailable` / `session_changed`

打开可编辑的普通会话，确保有唯一、可见的 Composer。`session_changed` 表示一次写入过程中当前会话改变；先查看草稿，再提交。

## 图片问题

- `image_unsupported`：检查 `probe().capabilities.image`；当前仅 Desktop 2.4.5 开放图片能力。
- `image_unreachable`：Desktop 无法下载 URL；检查地址、HTTP 状态、签名是否有效和 8 秒超时。下载不受网页 CORS 限制，但不继承网页登录 Cookie。
- `invalid_payload`：确保是真实 PNG，最多 512 KiB、宽高各最多 4096、总像素最多 800 万。base64 应为标准带 padding 的编码，data URL 前缀应为 `data:image/png;base64,`。

URL 的文件扩展名和响应 MIME 不代替实际 PNG 字节检查。Blob/File 输入则同时要求 MIME 为 `image/png`。

## `unconfirmed`

先查看 Desktop 草稿是否已有图片或评论。图片先写入、评论随后写入，可能部分完成；不要直接自动重试。SDK 在写入网络失败或确认超时后也会返回此错误。

## 提交 issue

提供项目版本、Desktop 版本、操作系统、浏览器版本、内置/外部浏览器入口、错误码，以及内置演示页是否复现。去掉私有页面内容后提供最小复现步骤。
