# Credit and inspiration

## 灵感来源

**刘胜与**（DeepSeek 工程师）的个人公众号文章：

- 《记忆》
- 《调度》
- 《遗憾吗？》
- 《我为什么不读博》
- 《我不得不把才华埋葬在昨天》

本项目借用了其中“记忆有容量/会褪色、线索提取、遗忘是功能、记忆是调度资源”的问题意识。刘胜与不是本项目作者，不参与维护，也不对代码负责；本项目是独立的社区实现，不代表他或 DeepSeek 官方。

## 技术参考

- [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) — 插件机制、`ctx.tools.register` 的 raw ToolDefinition 形状、bundle manifest。
- [dsh-superagent-prototype](https://github.com/deepseek-ai/dsh-superagent-prototype) — `Source / Trigger / Thread / Eval / Mandate / Ticket / Assignment / Subscription` 领域模型、router/worker 分工与“注意力”原则；本仓库的 `RoleMemory` 是独立研究原型，不修改该仓库。
- 社区插件 `zhangbowen028943/obsidian-memory-dsh-plugin`、`bonyz/dsh-shiyi-memory` — 参考了 bundle manifest、工具注册与 `session/event` 自动捕获的写法。

## 许可

代码与文档采用 **MITNC License（MIT + NoClaude）**，见 [LICENSE](LICENSE)。这是自定义许可，不是 OSI 批准的开源许可证。
