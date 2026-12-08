# 发布流程

## 发布对象

源码仓库：`https://github.com/aigotowork/opencode-composer-bridge`，MIT，当前版本 `0.2.0`。根包保留 `private: true`，防止误发 npm；当前分发方式是 GitHub clone + 本地 SDK 安装。`plugin/` 是 Desktop 加载目录，不是网页依赖。

## 自动检查

在干净的独立 checkout 中使用 Node.js 24+：

```sh
npm ci
npm test
npm run build
git diff --exit-code -- plugin/gui-experimental.cjs
npm run build-storybook
npx storybook tools test run
npm pack --dry-run
```

检查 SDK 包只包含 `browser.mjs`、`browser.d.mts`、README、LICENSE 与 package.json。开发依赖、日志和工作记录不进入 SDK tarball。GitHub 源码保留 Storybook、测试、文档与 Desktop 源码；排除本机 `.controller/` 工作记录。

将 `npm pack` 产生的 tarball 安装到 checkout 之外的临时消费项目，验证 `import { composer } from "opencode-composer-bridge"` 和类型解析。无宿主的 Node 环境 `probe()` 应返回 `not_paired`。

## Desktop 人工验收

以下需要实际 Desktop 与浏览器，不可用 fixtures 的成功替代：

1. 将独立 checkout 的 `plugin/` 加入 Desktop 全局配置，确认命令加载。
2. 在普通会话打开内置演示页；评论与 PNG 出现在草稿，正文保持原样，消息未发送。
3. 从系统浏览器入口重复；同标签页同路径刷新仍可探测；未配对的新标签页不可写入。
4. 切换会话，旧标签页写入被拒绝；重新配对后恢复。
5. 新配对撤销旧凭证；到期或插件重载后不可继续使用。
6. 独立预览页检查 CSP 与本机网络权限，并记录确切操作系统、浏览器和 Desktop 版本。
7. 对不确定写入先检查草稿，验证 UI 不会自动重试造成重复。

README 中的 macOS/Desktop 2.4.5 实测说明来自改名前的验证记录；每次正式版本发布仍需对该候选重新执行人工验收，记录尚未验证的平台。

## 发布版本

对已通过检查的固定 commit 创建 tag 和 GitHub Release，在说明中列出确切兼容版本、检查结果和限制。不要将本地准备或旧版人工验证写成当前候选的完整端到端验收。

当前开源准备不自动发布 npm 包或正式 Release。未来发布 npm 前，应决定 SDK 与 Desktop 的安装分发方式，核对包名可用性、文件清单与安装后验证，再移除对应包的 `private`。

## 2026-12-09 开源准备验证记录

- Node.js 24.21.0；`npm ci` 成功，依赖审计未报告漏洞。
- `npm run build` 成功；`npm test` 的 4 项 SDK/产物回归测试通过。
- `npm run build-storybook` 成功；14 项 Storybook 交互测试通过，14 个 stories 的无障碍检查无违规。
- 原有本机 Chromium 缓存缺少 ICU 数据，改用临时目录中的完整 Playwright Chromium 安装后通过检查；未修改项目测试规则。
- `npm pack` 确认 SDK 仅有 5 个预期文件；仓库外临时项目安装 tarball 后，公共包导入、无宿主探测及导出声明路径检查通过。
- 此轮未重新执行真实 Desktop 的附件写入验收；现有人工兼容证据仍限定为 README 所述的改名前 macOS/Desktop 2.4.5 验证。GitHub 开源源码不等同于正式兼容性发布。
