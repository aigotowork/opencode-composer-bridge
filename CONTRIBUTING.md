# 贡献指南

## 开发环境

使用 Node.js 24+ 和 npm。根包只包含网页 SDK；开发依赖用于 Storybook 和测试，Desktop 运行时的 `effect`、`@opencode/plugin/gui` 由 OpenCode 宿主提供。

```sh
npm ci
npm test
npm run build
```

## 源码入口

| 文件 | 职责 |
| --- | --- |
| `browser.mjs` / `browser.d.mts` | 网页 API、配对发现、HTTP/宿主适配、类型 |
| `desktop.cjs` | Desktop GUI 与主进程、授权、写入和回执 |
| `build.mjs` | 将 SDK 和演示 UI 内联到 Desktop 插件 |
| `plugin/package.json` | Desktop 加载入口 |
| `plugin/gui-experimental.cjs` | 构建产物；随源码提交，不能手改 |
| `demo.html` / `demo-ui.mjs` | 实际使用 SDK 的演示页与 UI |
| `stories/` / `.storybook/` | 独立 fixtures 与交互/无障碍检查 |
| `tests/` | SDK 的自动化回归测试 |
| `docs/` | 使用、API、架构与发布文档 |

修改 SDK、Desktop 或演示页后运行 `npm run build` 并提交对应产物。保持网页 SDK 无运行时依赖；不要将宿主库打进网页入口。

## UI 工作台

```sh
npm run storybook
npm run build-storybook
npx storybook tools test run
```

工作台默认监听 `0.0.0.0:6014`。仅本机使用时可执行 `npm run storybook -- --host 127.0.0.1`。fixtures 不使用真实凭证，不写 Desktop 草稿；UI 检查不能证明配对和真实附件成功。

## 提交要求

- 问题说明包括用户场景、复现步骤、预期与实际结果。
- 接口变化同步类型、API 文档和示例；保留明确的失败语义。
- 不添加附件自动发送、隐式选会话或不确定写入的自动重试。
- 新支持的 Desktop 版本需要真实评论、图片和失败场景验证。
- 不提交 `node_modules/`、Storybook 产物、日志、凭证或本地配置。

发布前检查见 [releasing.md](docs/releasing.md)。贡献按项目的 [MIT License](LICENSE) 提供。
