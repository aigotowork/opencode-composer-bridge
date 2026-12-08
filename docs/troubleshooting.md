# 故障排查

[返回 README](../README.md) · [完整错误码](api.md#错误码)

## Desktop 里找不到 Composer 命令

1. 确认使用 OpenCode **Desktop**，参考兼容版本为 **2.4.5**。
2. 在克隆目录执行 `npm run build`，确认 `plugin/gui-experimental.cjs` 存在。
3. 全局 `~/.config/opencode/opencode.json(c)` 的 `plugins` 应指向 **`plugin/` 的绝对路径**。项目根目录导出的是网页 SDK。
4. 等待配置自动重载，或运行 `/reload`，再在命令面板搜索“Composer”。

修改配置时保留其他插件和选项。旧版本若注册了 `composer-page-sdk/plugin`，将其替换为新的路径，避免同时加载两套插件。

## 网页显示 `not_paired`

直接访问 URL、直接打开 Storybook、安装 SDK 后刷新一个旧标签页，都不会创建授权。从接收反馈的 Desktop 普通会话运行 `/composer-open URL` 或 `/composer-external URL`，使用命令打开的标签页。

如果路由器抢先改写了 hash，在页面启动时提前调用 `probe()`。路径或查询串改变后刷新、复制地址到新标签页，也可能没有原来的 sessionStorage 配对信息。

## `session_changed` 或 `expired`

在目标会话重新运行打开页面命令。切走再返回不保留同一次会话访问；每个 Desktop 窗口只保留一份配对，新配对会撤销旧凭证，且凭证最长 30 分钟。插件重载也会丢失内存中的配对。

## `unreachable`，或附加时 `unconfirmed`

先检查 Desktop 是否仍在运行、是否处于原窗口和目标会话。再查看网页控制台的 CSP、CORS 或本机网络权限错误：

- `connect-src` 应允许 `http://127.0.0.1:*`。
- 接受浏览器对本机网络访问的授权提示（如果出现）。
- 使用 HTTPS 或 loopback HTTP 预览，避免跨源重定向。
- 浏览器与 Desktop 应在同一台机器；远程浏览器里的 `127.0.0.1` 指向远程机器。

可先用无 URL 参数的命令打开插件内置演示页，区分 Desktop 接收端问题和独立预览页的策略问题。内置演示成功不代表任意 HTTPS 页面已兼容。

**`unconfirmed` 不代表没有写入。** 先查看草稿里是否已有图片或评论，再决定重试。不要刷新后自动重放提交。

## 评论可用，图片不可用

检查 `state.capabilities.image`。接收端仅对版本字符串为 `2.4.5` 的 Desktop 开启图片。即使能力存在，图片还需要是有效 PNG，非空、不超过 512 KiB，宽高不超过 4096，总像素不超过 800 万。JPEG/WebP 需要由接入方先转换并压缩。

## `composer_unavailable`

打开普通会话，确保正在显示且可编辑的 Composer 唯一可见。历史预览、只读界面和子会话不属于当前支持的配对入口。

## 提交 issue

提供项目版本、Desktop 版本、操作系统、浏览器版本、内置/系统浏览器入口、预览 URL 的协议和是否跨源、错误码及最小步骤。删除 URL 凭证、Authorization、会话内容和私有页面数据后再提交。请注明使用内置演示页是否能复现。
