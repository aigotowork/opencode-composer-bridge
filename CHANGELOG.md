# 更新记录

## 0.3.1 — Desktop 下载 URL 图片（2026-12-09）

- 图片传输明确区分 URL 与 base64 来源，URL 原样传入 Desktop 主进程下载、校验和附加。
- 删除网页 SDK 的 URL 下载逻辑，云端图片不再依赖网页跨源读取权限。
- 精简首页，说明项目为原生反馈接口补充图片能力的动机和 UI 标注价值。

## 0.3.0 — 直接发现本机 Composer（2026-12-09）

- 统一使用三个固定端口顺序发现，插件监听首个可用端口。
- 删除页面打开命令、配对凭证、URL fragment、sessionStorage 和自定义宿主适配分支。
- 每次请求使用最近激活的 Desktop 窗口及其当前会话。
- 图片输入统一支持 PNG Blob/File、base64、data URL、HTTP(S) URL。
- 引入共享运行时契约和明确的客户端、接收端、窗口目标及草稿对象；同步替换文档和测试。

## 0.2.0 — 开源准备（2026-12-09）

- 项目从 `composer-page-sdk` 更名为 `opencode-composer-bridge`；Desktop 包更名为 `opencode-composer-bridge-desktop`。
- 增加 MIT 协议、独立仓库元数据、明确的 SDK 包文件清单与类型导出。
- 整理用途、试用、网页接入、配对、API、故障排查及发布流程。
- 保留已有评论/PNG 草稿附件与宿主适配能力，明确 Desktop 2.4.5 的兼容边界。

这是首次以新名称准备公开源码的版本记录；不表示已经发布 npm 包，也不表示其他 Desktop 版本已经验证。
