# QuietSea MCP 插件

在 Codex、DeepSeek Harness、AGY、OMP 或 Pi 里接着做当前步骤。比如，读完一段代码后，可以说「把刚才的结论追加到 QuietSea 当前步骤，再把没想通的那个问题暂存起来」。

插件由客户端通过 stdio 启动，只连接本机的 QuietSea Bot API。它使用 Node.js 内置模块，无需安装额外依赖，也不会启动模型、派发任务或直接改写 `data/state.json`。多个客户端可以同时连接同一个工作区。

## 生成本机配置

在项目根目录使用 Node.js 22.18+ 或 24 运行以下命令。

```sh
node mcp/configure.mjs
```

生成器在 `release/mcp/` 下写出五份配置片段，其中包含当前 Node 和插件入口的绝对路径。它不会修改客户端。移动项目或切换 Node 安装位置后，请重新生成并更新对应片段。

默认启用五个工具，连接 `127.0.0.1:4310`。若使用自定义端口或只读模式，可在生成时指定。下面的命令会重写五份生成文件。

```sh
QUIETSEA_PORT=4321 QUIETSEA_READ_ONLY=1 node mcp/configure.mjs
```

## 连接工作区

1. **启动包含本次更新的 QuietSea 服务。** 桌面版已运行时，可从菜单栏查看服务端口。旧版服务需要更新并重启才能使用新增写入接口。从源码运行时，在项目根目录执行 `node server/index.mjs`，仅用 MCP 时无需构建前端。要同时使用网页，先执行 `pnpm install` 和 `pnpm run build`。
2. **核对数据目录和端口。** 源码服务默认使用项目的 `data/`，桌面版可能使用另一个目录。不要让两个服务同时写同一目录。修改服务端监听端口用 `PORT`，修改插件连接端口用 `QUIETSEA_PORT`。
3. **在需要的客户端合并配置。** 保留现有条目。若已经配置过 QuietSea，更新原条目即可。

下表中的源文件都位于 `release/mcp/`。AGY、OMP 和 Pi 的 JSON 配置只需合并 `mcpServers.quietsea` 这一项。如果目标文件尚不存在，可以复制对应的整份 JSON。

| 客户端 | 将生成的片段合并到哪里 | 如何确认 |
| --- | --- | --- |
| [Codex](https://developers.openai.com/codex/mcp/) | 将 `codex.toml` 中的区块加入 `~/.codex/config.toml` | 运行 `codex mcp get quietsea` 核对路径，在新会话用 `/mcp` 检查工具 |
| [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/user/guide/mcp-memory.md) | 将 `cordis.patch.yml` 的整条 `- insert:` 加入 `~/.dsh/profiles/desktop/cordis.patch.yml` 顶层列表。使用其他 profile 时替换 `desktop` | 重载配置并新建会话，检查 `mcp__quietsea__get_context` 等工具 |
| [AGY · Antigravity CLI](https://antigravity.google/docs/mcp/?tab=cli) | `agy/mcp_config.json` → `~/.gemini/config/mcp_config.json` | 运行 `agy mcp list` 核对启用状态，登录后在会话内用 `/mcp` 检查连接 |
| [OMP · Oh My Pi](https://github.com/can1357/oh-my-pi/blob/main/docs/mcp-config.md) | `omp/mcp.json` → `~/.omp/agent/mcp.json`。命名配置使用 `~/.omp/profiles/<name>/agent/mcp.json` | 在会话内执行 `/mcp reload` 和 `/mcp test quietsea` |
| [Pi](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/mcp.md) | `pi/mcp.json` → `~/.pi/agent/mcp.json`。配置使用 `exposure: direct` | 运行 `pi mcp list --json`，检查 `state` 为 `connected`，在现有会话执行 `/reload` |

在 OMP 19.7.0 中，工具可作为会话命令调用，例如 `mcp__quietsea_get_context`。Pi 1.7.0 的直接工具名为 `mcp__quietsea__get_context`，中间多一个下划线。正常对话中直接说「读取 QuietSea 当前主线」即可。测试时请在独立启动的客户端中操作。QuietSea 自己派发的后台任务会限制工具，避免重复调用。

只想用 Codex 默认设置时，也可在项目根目录直接使用 CLI 注册，和合并 TOML 二选一。

```sh
codex mcp add quietsea -- "$(command -v node)" "$PWD/mcp/server.mjs"
```

如果服务配置了 `QUIETSEA_BOT_TOKEN`，插件进程也需要同一个环境变量。生成的 Codex 配置会从宿主环境传入该变量。DeepSeek Harness 会过滤部分环境变量，请在 MCP 条目的 `config.env` 中通过该版本支持的凭据配置显式传入。生成器不会把令牌写进文件。请勿把令牌放进对话或提交到仓库。

## 试一试

先试一句「读取 QuietSea 当前主线，告诉我下一步和最近一次探索的结论，先不要写入」。确认主线无误后，再试「把这条结论追加到当前步骤，保留原笔记」。网页里打开对应步骤即可核对。

| 工具 | 参数和行为 |
| --- | --- |
| `get_context` | 无参数。返回主线、步骤、`currentStepId`、当前笔记末尾 2000 字和最近 5 条想法的摘要。没有主线时返回 `activeMainline: null`，全部完成时当前步骤为空 |
| `list_tasks` | 可传 `mainlineId` 和 `limit`（1–20）。默认跨主线返回最近 10 项 |
| `get_task` | 传 `taskId` 读取要点和报告。长报告分段返回，将 `nextOffset` 作为下一次的 `offset`，直到它为空 |
| `capture_idea` | 传 `mainlineId`、`stepId`、`text`（1–2000 字）。同一步骤已暂存的相同内容不会重复添加 |
| `append_note` | 参数同上。追加新段落，保留步骤完成状态。连续重复提交最后一个段落时返回 `added: false` |

写入目标由两个 ID 决定。讨论中途切换主线，已取到的 ID 仍指向原步骤。若步骤已删除，请重新查询。超时后先检查工作区，再决定是否重试。

## 验证范围

运行 `node --test tests/mcp.test.mjs` 可离线检查配置生成、协议握手、只读限制、写入去重和保存失败回滚。以下为隔离工作区的客户端实测范围。

| 客户端 | 已验证的调用路径 |
| --- | --- |
| Codex、DeepSeek Harness | 通过 Codex App Server 和 DeepSeek Harness 自带的 MCP 客户端分别调用五个工具，重启 QuietSea 后读回记录 |
| OMP、Pi | 用本地模拟模型驱动真实 CLI，调用五个工具并读回新增笔记 |
| AGY | `agy mcp list` 识别并启用配置，按配置直接启动 stdio 进程后五个工具均可调用。隔离环境未登录，尚未验证登录后的会话调用 |

## 数据与停用

- 客户端可能会把工具结果发给所使用的模型。只读模式只限制这个插件的写入，仍能读取笔记、想法和任务报告。QuietSea 自身的每日整理设置独立生效，见[数据与隐私](../README.md#数据与隐私)。
- 工具清单可以离线加载。调用提示无法连接时，检查 QuietSea 是否已启动、端口是否匹配。提示不支持写入时，核对正在运行的服务版本。
- 停用时从客户端移除 QuietSea 条目并重载配置。Codex 也可执行 `codex mcp remove quietsea`。已经写入的笔记和想法会留在 QuietSea。
