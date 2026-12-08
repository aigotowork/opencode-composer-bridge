# 验证与发布

## 分发对象

GitHub：`https://github.com/aigotowork/opencode-composer-bridge`，MIT。根包是网页 SDK，`plugin/` 是 Desktop 加载包，版本保持一致。当前通过 GitHub clone 与本地 SDK 安装分发；包保留 `private: true`，不发布 npm registry。

## 固定候选检查

```sh
npm ci
npm run build
git diff --exit-code -- plugin/gui-experimental.cjs
npm test
npm run build-storybook
npx playwright install chromium
npx storybook tools test run
npm pack --dry-run
```

SDK 包应包含 `browser.mjs`、`browser.d.mts`、`contract.mjs`、README、LICENSE、package.json，共 6 个文件。将实际 tarball 安装到仓库外消费项目，检查公共导入与声明路径。源码仓库包含 Desktop、示例、测试与文档，不包含日志、依赖和本地任务记录。

## 验证层次

自动测试覆盖：三个端口顺序发现、错误服务跳过、无凭证请求、图片归一化与输入限制、HTTP 接收端、IPC 定向回执、最近窗口选择、端口回退与资源清理。Storybook 检查 UI 交互与无障碍。

Desktop GUI 接口是实验性的；真实客户端验收应检查内置与系统浏览器的评论/图片草稿、切换窗口与会话、浏览器网络权限，以及不自动发送消息。自动 IPC fixtures 不等同于实际 Desktop DOM 和编辑器集成。本次架构修改的自动测试结果不能替代原生 UI 实测。

## 发布

对检查过的固定 commit 创建版本 tag 和 GitHub Release，说明真实执行的平台与 Desktop 版本。不得将 fixtures 结果描述为真实 Desktop 验证。源代码推送与正式 Release、npm 发布是不同动作。

## 0.3.1 验证范围（2026-12-09）

- Node.js 24.21.0；依赖审计未报告漏洞。
- 构建成功，14 项自动测试通过，覆盖 SDK、HTTP、IPC、窗口生命周期、原生 note 契约，以及 Desktop 无 CORS 图片下载、重定向、下载错误、PNG 和大小校验。
- 本轮未改动 UI；沿用 0.3.0 的 Storybook 构建及 13 项交互/无障碍检查结果。
- 实际 SDK tarball 仅含预期 6 个文件；仓库外安装后，公共导入、共享契约模块解析与类型声明路径检查通过。
- 未对真实 Desktop 窗口执行本次候选的端到端附件操作；原生编辑器和浏览器本机网络权限仍属于真实环境验证范围。
