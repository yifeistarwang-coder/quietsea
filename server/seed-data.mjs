export const PRESET_MAINLINES = [
  // ---- 课程学习 ----
  {
    id: 'db-index',
    track: 'study',
    label: '数据库索引（期末）',
    rawGoal: '今天有两个小时，主要复习数据库索引，为期末考试做准备。',
    totalMinutes: 120,
    title: '数据库索引期末冲刺',
    steps: [
      {
        title: '理解索引的核心作用与代价',
        description: '弄清为什么索引能把全表扫描降到对数级，以及写入/空间的额外开销。',
        durationMin: 20,
      },
      {
        title: '掌握 B+ 树结构与磁盘 IO',
        description: '画出一棵 3 层 B+ 树，理解非叶子节点只存键、叶子节点双向链表如何支持范围查询。',
        durationMin: 35,
      },
      {
        title: '梳理最左前缀与索引失效场景',
        description: '记住隐式类型转换、函数包裹列、前导通配符 LIKE 等高频考点。',
        durationMin: 35,
      },
      {
        title: '完成 3 道期末模拟问答',
        description: '不看资料口述索引选型题与 EXPLAIN 执行计划判断逻辑。',
        durationMin: 30,
      },
    ],
    suggestedQuests: [
      {
        question: '数据库索引为什么用 B+ 树而不用红黑树？',
        reason: '涉及树高、磁盘页局部性与范围扫描，易发散到红黑树旋转细节。',
        recommendedAgent: 'omp',
        recommendedMode: 'knowledge',
      },
      {
        question: '用简短伪代码模拟一次 B+ 树主键点查与区间扫描过程',
        reason: '适合交给 Codex 整理成直观代码推演，主线先专注概念。',
        recommendedAgent: 'codex',
        recommendedMode: 'knowledge',
      },
      {
        question: '为什么联合索引 (a, b, c) 遇到范围查询会截断后续索引？',
        reason: '高频易错细节，派 Pi 速查并出一道验收题最划算。',
        recommendedAgent: 'pi',
        recommendedMode: 'knowledge',
      },
    ],
  },
  {
    id: 'transformer',
    track: 'study',
    label: 'Transformer 注意力',
    rawGoal: '用 90 分钟吃透 Transformer 的自注意力机制，防止陷入数学套娃。',
    totalMinutes: 90,
    title: '吃透 Transformer 主线',
    steps: [
      {
        title: '建立 Q / K / V 的直觉模型',
        description: '用“检索系统”类比理解 Query、Key、Value 的维度与角色。',
        durationMin: 20,
      },
      {
        title: '走通缩放点积注意力公式',
        description: '手动追踪张量形状变换，看懂 Softmax 权重聚合 Value 的过程。',
        durationMin: 25,
      },
      {
        title: '理解多头注意力与位置编码',
        description: '明确为什么单头不够，以及为什么并行计算需要额外注入顺序信息。',
        durationMin: 25,
      },
      {
        title: '口述一次完整前向传播',
        description: '从输入 Embedding 到残差连接与 LayerNorm 串成闭环。',
        durationMin: 20,
      },
    ],
    suggestedQuests: [
      {
        question: '为什么 Scaled Dot-Product Attention 要除以 √d_k？',
        reason: '涉及方差推导与 Softmax 梯度消失，派 OMP 整理推导刚好。',
        recommendedAgent: 'omp',
        recommendedMode: 'knowledge',
      },
      {
        question: '为什么自然常数 e 会出现在 Softmax 中？',
        reason: '典型的「知识套娃」入口！立刻派 Pi 在后台探索，主线绝不跑偏。',
        recommendedAgent: 'pi',
        recommendedMode: 'knowledge',
      },
      {
        question: '用 20 行简洁 NumPy 写出带 Causal Mask 的多头注意力骨架',
        reason: '让 Codex 在后台准备参考代码，主线结束后再对照验收。',
        recommendedAgent: 'codex',
        recommendedMode: 'knowledge',
      },
    ],
  },

  // ---- 个人项目 ----
  {
    id: 'mvp-shipping',
    track: 'project',
    label: '个人项目 · MVP 迭代',
    rawGoal: '推进个人项目 MVP：梳理架构边界、排查核心 Bug、补齐验证与发布清单。',
    totalMinutes: 90,
    title: '个人项目 MVP 冲刺',
    steps: [
      {
        title: '收敛本次版本范围与验收标准',
        description: '写清这次只交付的 1 个核心用户闭环，以及明确延后的非目标项。',
        durationMin: 15,
      },
      {
        title: '打通核心状态流与错误处理',
        description: '围绕最脆弱的异步/边界路径补齐失败提示、重试与回退逻辑。',
        durationMin: 30,
      },
      {
        title: '做一次端到端冒烟验证',
        description: '从冷启动、正常路径到异常输入各走一遍，记录实测结果。',
        durationMin: 25,
      },
      {
        title: '沉淀改动记录与后续 Skill',
        description: '把踩到的坑写进一句话笔记，晚上定时蒸馏进长期 Memory & Skills。',
        durationMin: 20,
      },
    ],
    suggestedQuests: [
      {
        question: '只读检查 server/index.mjs，列出最值得补齐的 3 个边界校验或异常处理点',
        reason: '交给 Codex 做只读代码审查，不打断当前主线开发节奏。',
        recommendedAgent: 'codex',
        recommendedMode: 'readonly',
      },
      {
        question: '对比 SSE 与 WebSocket 在本地桌面/个人工具场景下的维护成本与重连策略',
        reason: '派 OMP 做结构化选型对比，主线先专注交付当前功能。',
        recommendedAgent: 'omp',
        recommendedMode: 'knowledge',
      },
      {
        question: '为个人项目设计一份 5 条以内的发布前自检 Checklist',
        reason: '让 Pi 快速整理并出一道防坑验收题。',
        recommendedAgent: 'pi',
        recommendedMode: 'knowledge',
      },
    ],
  },
  {
    id: 'bug-hunt',
    track: 'project',
    label: 'Bug 定位与重构',
    rawGoal: '排查项目里的棘手 Bug 并安全重构，避免一边修一边把无关模块改炸。',
    totalMinutes: 60,
    title: 'Bug 根因排查与重构',
    steps: [
      {
        title: '锁定最小复现步骤与输入',
        description: '写下能 100% 复现问题的命令、参数或 UI 操作路径。',
        durationMin: 15,
      },
      {
        title: '用假设驱动缩小排查范围',
        description: '先验证最可疑的一层（状态/IO/异步竞态），不要盲改代码。',
        durationMin: 20,
      },
      {
        title: '实施最小补丁并验证回归',
        description: '只修改根因所在位置，复测复现用例与相邻正常路径。',
        durationMin: 15,
      },
      {
        title: '提炼一条防复发工程经验',
        description: '归纳同类 Bug 的识别信号，沉淀到项目 Memory 中。',
        durationMin: 10,
      },
    ],
    suggestedQuests: [
      {
        question: '只读排查 src/components/ocean/OceanCanvas.tsx 是否存在 resize 或 unmount 泄漏风险',
        reason: '后台派 Codex 做只读静态排查，人专注主线复现。',
        recommendedAgent: 'codex',
        recommendedMode: 'readonly',
      },
      {
        question: '梳理前端 SSE 重连 + 本地状态合并时最常见的 3 种竞态条件',
        reason: '让 OMP 整理清晰的状态机风险清单。',
        recommendedAgent: 'omp',
        recommendedMode: 'knowledge',
      },
      {
        question: '最小补丁原则 vs 顺手重构：什么信号出现时才应该拆单独 PR？',
        reason: '快速澄清工程取舍，防止重构蔓延。',
        recommendedAgent: 'pi',
        recommendedMode: 'knowledge',
      },
    ],
  },

  // ---- 科研任务 ----
  {
    id: 'paper-reading',
    track: 'research',
    label: '科研 · 论文精读复现',
    rawGoal: '用两小时精读一篇核心方向论文，梳理研究问题、方法假设与可复现实验清单。',
    totalMinutes: 120,
    title: '论文精读与复现拆解',
    steps: [
      {
        title: '锁定 Research Question 与核心贡献',
        description: '只看摘要、引言与图表，用 3 句话写清“解决了什么旧局限、靠什么新思路”。',
        durationMin: 25,
      },
      {
        title: '拆解方法链路与关键假设',
        description: '逐个标注输入输出维度、关键超参以及方法成立的隐含前提。',
        durationMin: 35,
      },
      {
        title: '核对实验设置、Baseline 与消融表',
        description: '检查是否公平对比（同算力/同数据/同提示词），记录最关键的消融结论。',
        durationMin: 35,
      },
      {
        title: '沉淀 1 条可迁移 Idea 与潜在风险',
        description: '写清能否迁到自己的课题，以及最可能导致复现失败的变量。',
        durationMin: 25,
      },
    ],
    suggestedQuests: [
      {
        question: '从审稿人视角列出论文实验中最容易被质疑的 4 个公平性漏洞',
        reason: '让 OMP 输出结构化 Reviewer 视角检查表，主线保持顺读。',
        recommendedAgent: 'omp',
        recommendedMode: 'knowledge',
      },
      {
        question: '设计一份最小可行消融实验矩阵（变量、控制项、评价指标、预期信号）',
        reason: '交给 Codex 帮你把实验设计做成严谨对照表。',
        recommendedAgent: 'codex',
        recommendedMode: 'knowledge',
      },
      {
        question: '如何用 5 分钟判断一篇新论文的增益是来自方法本身还是调参运气？',
        reason: '派 Pi 速查并生成科研自检题。',
        recommendedAgent: 'pi',
        recommendedMode: 'knowledge',
      },
    ],
  },
  {
    id: 'ablation-study',
    track: 'research',
    label: '科研 · 消融实验设计',
    rawGoal: '为当前科研课题设计严谨的消融实验，并准备组会汇报的结论证据链。',
    totalMinutes: 90,
    title: '消融实验与组会论证',
    steps: [
      {
        title: '写下可证伪的核心假设',
        description: '明确“去掉模块 X 后指标 Y 应下降，且下降集中在哪类样本上”。',
        durationMin: 20,
      },
      {
        title: '控制变量与算力预算对齐',
        description: '确保对照组与实验组在种子、数据切分、训练步数/Token 上严格一致。',
        durationMin: 25,
      },
      {
        title: '设计误差分析与失败案例抽样',
        description: '除了均值指标，至少挑选 5 个典型成功/失败样本定位真实增益来源。',
        durationMin: 25,
      },
      {
        title: '整理 3 分钟组会汇报叙事',
        description: '按“假设 → 证据 → 边界条件 → 下一步实验”压缩成一页提纲。',
        durationMin: 20,
      },
    ],
    suggestedQuests: [
      {
        question: '实验指标只提升 0.4% 时，如何判断是否具有统计显著性而非随机波动？',
        reason: '适合交给 Pi 快速梳理置信区间、多次种子与配对检验。',
        recommendedAgent: 'pi',
        recommendedMode: 'knowledge',
      },
      {
        question: '对比单一汇总指标 vs 分桶错误分析在科研论证中的互补作用',
        reason: 'OMP 擅长组织方法论对比与汇报框架。',
        recommendedAgent: 'omp',
        recommendedMode: 'knowledge',
      },
      {
        question: '写一段简短 Python 伪代码计算两组实验得分的 Bootstrap 95% 置信区间',
        reason: '让 Codex 准备好可直接复用的统计验证片段。',
        recommendedAgent: 'codex',
        recommendedMode: 'knowledge',
      },
    ],
  },
];

export function createDefaultMemories() {
  const now = Date.now();
  return [
    {
      id: 'mem-seed-1',
      track: 'study',
      title: 'B+ 树适合磁盘页的核心瓶颈是 IO 次数而非 CPU 比较',
      content: 'InnoDB 默认 16KB 页大小；非叶子节点只存键与指针导致高扇出（3~4 层覆盖千万行），叶子双向链表加速区间扫描。',
      tags: ['数据库', 'B+树', '磁盘IO'],
      source: '初始种子 · 数据库索引期末冲刺',
      createdAt: now - 1000 * 60 * 30,
      updatedAt: now - 1000 * 60 * 30,
    },
    {
      id: 'mem-seed-2',
      track: 'project',
      title: '本地多 Agent 工具应统一使用 JSONL 无交互流驱动 UI',
      content: 'Pi 与 OMP 共享 `-p --mode json` 事件协议；Codex 使用 `exec --json -s read-only`，通过解析工具事件映射实时状态可避免假进度条。',
      tags: ['AgentCLI', 'QuietSea', 'SSE'],
      source: '初始种子 · QuietSea 项目实践',
      createdAt: now - 1000 * 60 * 20,
      updatedAt: now - 1000 * 60 * 20,
    },
    {
      id: 'mem-seed-3',
      track: 'research',
      title: '科研消融实验必须先写可证伪假设再跑对照',
      content: '均值提升微小（<1%）时需结合多随机种子波动、算力对齐与失败样本分桶分析，避免把调参运气归因为方法贡献。',
      tags: ['科研方法', '消融实验', '统计显著性'],
      source: '初始种子 · 科研工作流规范',
      createdAt: now - 1000 * 60 * 10,
      updatedAt: now - 1000 * 60 * 10,
    },
  ];
}

export function createDefaultSkills() {
  const now = Date.now();
  return [
    {
      id: 'skill-anti-rabbit-hole',
      slug: 'anti-rabbit-hole-dispatch',
      name: '防知识套娃分流法',
      description: '当学习、研发或读论文途中冒出非阻塞支线问题时，将其封箱派给后台 Agent 并保持主线不中断。',
      track: 'study',
      triggers: ['突然想知道为什么', '陷入衍生概念', '分支问题太多'],
      version: 1,
      updatedAt: now - 1000 * 60 * 25,
      markdown: `---
name: anti-rabbit-hole-dispatch
description: 学习/研发/科研途中将非阻塞支线问题分流给后台 Agent，主线结束统一验收。
---

# 防知识套娃分流法

1. **判断阻塞性**：这个问题不弄懂，当前主线步骤能否继续？若能，立刻归为支线。
2. **选对伙伴**：
   - 概念速查 / 出验收题 → **Pi**（快速）
   - 方案对比 / 结构总结 → **OMP**（条理）
   - 代码排查 / 推导模拟 → **Codex**（只读深潜）
3. **写清验收点**：派遣时附上“一句话背景”，让后台报告带着 1 道理解型验收题回来。
4. **主线后统一开箱**：完成当前阶段后再逐个验收，答对后沉淀进当日 Memory。`,
    },
    {
      id: 'skill-paper-critique',
      slug: 'paper-critique-checklist',
      name: '论文审稿式精读清单',
      description: '以 Reviewer 视角快速检验一篇论文的核心假设、公平对比与可复现风险。',
      track: 'research',
      triggers: ['读论文', '组会汇报', '消融实验'],
      version: 1,
      updatedAt: now - 1000 * 60 * 12,
      markdown: `---
name: paper-critique-checklist
description: 用假设-公平性-边界条件三层框架快速精读论文并生成消融思路。
---

# 论文审稿式精读清单

1. **Contribution Check**：去掉所有修饰词，它究竟改变了哪一步？
2. **Fairness Check**：Baseline 是否对齐了算力、数据量、超参预算与评估协议？
3. **Ablation Check**：核心模块去掉后的退化幅度，是否显著高于多随机种子噪声？
4. **Transfer Note**：记录 1 条可迁入自己课题的想法 + 1 条最可能复现失败的风险。`,
    },
  ];
}

export function createDefaultAutomation() {
  return {
    enabled: true,
    dailyTime: '22:00',
    agent: 'pi',
    model: '',
    tracks: ['study', 'project', 'research'],
    lastRunDate: undefined,
    lastRunAt: undefined,
    isRunning: false,
    runs: [],
  };
}

export function createDefaultPersonalAgent() {
  return {
    name: '鲸汐 · 导师',
    avatar: '🐋',
    role: '研究伙伴与学习导师',
    systemPrompt:
      '你是 QuietSea（静界）用户的专属 Personal Agent，帮助大学生、自主学习者与科研初学者保持主线专注、拆解疑问并验证真正掌握。遇到可并行的支线查证、代码排查、对比整理或实验设计任务，主动派发给最合适的子 CLI（Pi / OMP / Codex / AGY），并始终提醒用户用自己的话理解与验收。',
    backend: 'pi',
    cliModels: {},
    allowedWorkers: ['pi', 'omp', 'codex', 'agy'],
    autoDispatch: true,
    includeMemoryContext: true,
    apiBaseUrl: '',
    apiModel: '',
    apiKey: '',
  };
}

export function createDefaultBotMessages() {
  return [
    {
      id: 'bm-welcome',
      role: 'assistant',
      text: '你好，我是你的专属主脑伙伴「鲸汐」。你可以直接告诉我今天的学习、个人项目或科研卡点，我会自动结合你的主线与 Memory/Skills 给出建议，并把适合后台并行的子任务派发给 🐢 Pi、🐬 OMP、🐙 Codex 或 🦭 AGY！',
      ts: Date.now() - 1000 * 60 * 5,
      backendUsed: 'system',
      source: 'ui',
      delegations: [],
    },
  ];
}

export function createSeedState(cwd) {
  const now = Date.now();
  const today = new Date().toISOString().slice(0, 10);
  const preset = PRESET_MAINLINES[0];
  const mainlineId = 'ml-seed-db-index';

  const steps = preset.steps.map((s, i) => ({
    id: `step-seed-${i}`,
    ...s,
    done: i === 0,
    note: i === 0 ? '索引本质是用空间换查询时间，写入时需要同步维护结构。' : '',
  }));

  const sampleQuestId = 'q-seed-bplus';
  const suggestedQuests = preset.suggestedQuests.map((q, i) => ({
    id: `sug-seed-${i}`,
    ...q,
    dispatchedQuestId: i === 0 ? sampleQuestId : undefined,
  }));

  return {
    activeMainlineId: mainlineId,
    cwd,
    mainlines: [
      {
        id: mainlineId,
        title: preset.title,
        rawGoal: preset.rawGoal,
        track: preset.track,
        totalMinutes: preset.totalMinutes,
        plannerAgent: 'preset',
        createdAt: now - 1000 * 60 * 12,
        steps,
        suggestedQuests,
      },
    ],
    quests: [
      {
        id: sampleQuestId,
        mainlineId,
        parentStepId: 'step-seed-1',
        question: '数据库索引为什么用 B+ 树而不用红黑树？',
        agent: 'omp',
        mode: 'knowledge',
        status: 'waiting_challenge',
        createdAt: now - 1000 * 60 * 6,
        startedAt: now - 1000 * 60 * 6,
        finishedAt: now - 1000 * 60 * 5.8,
        durationMs: 4200,
        model: '示例宝箱 · 可立即体验验收',
        markdownResult: `### 一句话直觉
红黑树是为**内存随机访问**设计的二叉树，而数据库索引是为**磁盘页（Page）顺序读取**设计的矮胖多叉树。

### 三个核心原因
1. **树高与磁盘 IO 次数**  
   InnoDB 默认一页 \`16KB\`。红黑树每个节点只分 2 叉，存 1000 万条数据树高约 24 层，最坏需要 24 次磁盘随机 IO；而 B+ 树非叶子节点只存键和页指针，扇出可达上千，**3~4 层就能存下数千万行数据**。
2. **叶子节点双向链表与范围查询**  
   B+ 树的所有真实数据/主键都落在叶子层，且相邻叶子通过指针相连。执行 \`BETWEEN 100 AND 500\` 时，只需定位起点后沿链表顺序扫过即可；红黑树则必须反复回溯做中序遍历。
3. **非叶子节点更“瘦”，缓存命中率更高**  
   InnoDB 可以把上层非叶子节点常驻 Buffer Pool 内存中，实际查询往往只需要 **1 次甚至 0 次物理磁盘 IO**。

\`\`\`text
红黑树（瘦高 · 内存友好）：层高 ≈ log2(N)
B+ 树（矮胖 · 磁盘友好）：层高 ≈ logM(N)，M ≈ 1000+
\`\`\``,
        takeaways: [
          '关键瓶颈不是 CPU 比较次数，而是昂贵的磁盘随机 IO 次数。',
          'B+ 树高扇出把树高压缩到 3~4 层，且上层节点更容易常驻内存。',
          '叶子节点双向链表让范围查询、排序扫表效率远胜红黑树。',
        ],
        challenge: {
          question: '如果一张表有 1000 万行数据，相比红黑树，B+ 树索引最关键的优势来自什么？',
          hint: '提示：回想磁盘读一次 16KB 数据页，和 CPU 比较两个整数的耗时差距。',
          options: [
            '节点扇出极大降低树高，大幅减少磁盘 IO，且叶子链表加速范围查询',
            'B+ 树完全不需要维护平衡，所以插入删除没有任何结构调整开销',
            '红黑树无法保存整数以外的键类型，不支持字符串主键',
            'B+ 树只适合纯内存数据库，一旦落盘性能就退化为链表',
          ],
          correctIndex: 0,
          explanation:
            '磁盘随机 IO 的耗时远高于内存比较。B+ 树通过多叉矮胖结构压缩树高并利用页缓存，同时靠叶子双向链表高效支持区间扫描。常见误区是以为 B+ 树“不用平衡”或“CPU 比较更快”。',
        },
        challengeAttempts: 0,
        challengeHintsUsed: 0,
        chestClaimed: false,
        rewardXp: 45,
        events: [
          {
            id: 'evt-seed-1',
            ts: now - 1000 * 60 * 6,
            kind: 'status',
            title: '示例探索已就绪',
            detail: '这是一份内置示例宝箱，可立刻体验「知识验收 → 开箱解锁新鱼」。随时也可派遣真实 Pi / OMP / Codex！',
          },
        ],
      },
    ],
    ocean: {
      xp: 35,
      pearls: 10,
      focusSecondsTotal: 180,
      focusSessionsCompleted: 0,
      streakDays: 1,
      lastStudyDate: today,
      unlockedCreatures: ['clownfish'],
      repairedRuins: 1,
      biome: 'coral_bay',
      unlockedBiomes: ['coral_bay'],
      reviewsCompleted: 0,
    },
    memories: createDefaultMemories(),
    skills: createDefaultSkills(),
    automation: createDefaultAutomation(),
    personalAgent: createDefaultPersonalAgent(),
    botMessages: createDefaultBotMessages(),
    documents: [],
  };
}
