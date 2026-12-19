import { needsDelegation } from './answer-actions.mjs';
import { randomUUID } from 'node:crypto';
import { AGENT_IDS, runAgentTask, retrieveRelevantMemory, retrieveWeakConcepts, sanitizeModelId } from './agent-adapters.mjs';
import { buildDocumentContext, resolveDocsForContext } from './documents.mjs';

export function sanitizePersonalAgent(cfg) {
  if (!cfg) return undefined;
  const { apiKey, ...rest } = cfg;
  const hasKey = Boolean(apiKey && String(apiKey).trim());
  const trimmed = hasKey ? String(apiKey).trim() : '';
  return {
    ...rest,
    hasApiKey: hasKey,
    apiKeyHint: hasKey
      ? `${trimmed.slice(0, 3)}••••${trimmed.slice(-3)}`
      : undefined,
  };
}

export function sanitizeStateForClient(state) {
  return {
    ...state,
    personalAgent: sanitizePersonalAgent(state.personalAgent),
  };
}

function buildContextSummary(state, agents, queryText = '') {
  const activeMl =
    state.mainlines.find((m) => m.id === state.activeMainlineId) || state.mainlines[0];
  const step = activeMl?.steps.find(s => !s.done);
  const mlSummary = activeMl
    ? `主线「${activeMl.title}」（${activeMl.track || 'study'}）：已完成 ${
        activeMl.steps.filter((s) => s.done).length
      }/${activeMl.steps.length} 步；下一步：${
        step ? `${step.title}。任务要求：${step.description}。进展笔记：${step.note || '暂无'}` : '全部完成'
      }`
    : '暂无活跃主线';

  const relevant = state.personalAgent.includeMemoryContext
    ? retrieveRelevantMemory(state, `${activeMl?.title || ''} ${step?.title || ''} ${queryText}`, 6)
    : [];
  const memLines = state.personalAgent.includeMemoryContext
    ? relevant
        .map((m) => `- [${(m.tags || []).join('/') || m.track}] ${m.title}：${m.content.slice(0, 90)}`)
        .join('\n')
    : '（已关闭记忆注入）';

  const weakItems = state.personalAgent.includeMemoryContext ? retrieveWeakConcepts(state, 4) : [];
  const weakLines = weakItems.length
    ? weakItems
        .map((w) => `- ${w.question}（${w.masteryLevel}${w.latestMisconception ? ` · 误区：${w.latestMisconception}` : ''}）`)
        .join('\n')
    : '（暂无记录薄弱点）';

  const skillLines = state.personalAgent.includeMemoryContext
    ? (state.skills || [])
        .slice(0, 6)
        .map((s) => `- ${s.name} (${s.slug}): ${s.description}`)
        .join('\n')
    : '（已关闭技能注入）';

  const allowedSet = new Set(state.personalAgent.allowedWorkers || AGENT_IDS);
  const workers = (agents || [])
    .filter((a) => a.available && allowedSet.has(a.id))
    .map((a) => `- ${a.id}（${a.emoji} ${a.name}）：${a.role}`)
    .join('\n');

  const recentQuests = (state.quests || [])
    .filter(q => q.mainlineId === activeMl?.id && q.parentStepId === step?.id)
    .slice(0, 5)
    .map((q) => `- [${q.agent}/${q.status}] ${q.question}`)
    .join('\n');

  return {
    mlSummary, mainlineId: activeMl?.id, parentStepId: step?.id,
    memLines: memLines || '（暂无）',
    weakLines,
    skillLines: skillLines || '（暂无）',
    workers: workers || '（当前没有允许或在线的子 CLI）',
    workerIds: (agents || [])
      .filter((a) => a.available && allowedSet.has(a.id))
      .map((a) => a.id),
    recentQuests: recentQuests || '（暂无）',
  };
}

function buildMasterPrompt({ state, agents, message, allowDispatch, docIds, focusPage }) {
  const bot = state.personalAgent;
  const ctx = buildContextSummary(state, agents, message);
  const attachedDocs = resolveDocsForContext(state, { mainlineId: ctx.mainlineId, docIds });
  const docContext = attachedDocs.length > 0
    ? buildDocumentContext(attachedDocs, `${message} ${state.mainlines.find((m) => m.id === ctx.mainlineId)?.steps.find((s) => s.id === ctx.parentStepId)?.title || ''}`, {
        mode: 'query',
        maxChars: 6500,
        focusPage,
      })
    : '';
  const recentHistory = (state.botMessages || [])
    .slice(0, -1)
    .filter(m => m.mainlineId === ctx.mainlineId && m.parentStepId === ctx.parentStepId)
    .slice(-6)
    .map((m) => `${m.role === 'user' ? '用户' : bot.name}: ${m.text.slice(0, 260)}`)
    .join('\n');

  const dispatchInstruction =
    allowDispatch && ctx.workerIds.length > 0
      ? `你可以把具体的、可并行的子任务（最多 3 个）派发给以下可用 CLI 伙伴（只允许从 ${JSON.stringify(
          ctx.workerIds,
        )} 中选）：
- "pi"（海龟）：独立核查事实、数据和反例
- "omp"（海豚）：结构化对比、方案权衡、审稿人视角总结
- "codex"（章鱼）：代码只读排查（mode="readonly"）、实现推演、统计验证脚本
- "agy"（海豹）：多模推理、综合探索与只读排查（mode="readonly"）

仅派发需要独立查证、验证或比较的工作。每项必须提供主回答没有的新证据或新结果，写明具体交付物。不要派发复述、知识卡、出题或自测。相近任务合并，同一问题只分给一个伙伴。没有独立工作时 delegations 留空。`
      : '本轮只由你直接回答，delegations 必须为空数组 []。不许承诺或暗示已派发任务。普通概念和引用追问就地讲清楚，除非用户明确要求，否则不出练习题。';

  return `你是「${bot.name}」，定位是：${bot.role}。
你的个人人设与原则：
${bot.systemPrompt}

当前工作台实时上下文：
- ${ctx.mlSummary}
- 相关长期记忆（含过往误区）：
${ctx.memLines}
- 历史薄弱知识点：
${ctx.weakLines}
- 已有 Skills：
${ctx.skillLines}
- 最近海洋任务：
${ctx.recentQuests}
- 可调度子 CLI：
${ctx.workers}
${docContext ? `- 已挂载参考文档摘录（回答时请优先依据摘录并注明页码「第 X 页」，不要编造摘录外内容）：\n${docContext}\n` : ''}
最近对话：
${recentHistory || '（新对话）'}

用户当前消息：
${message}

${dispatchInstruction}

优先帮助用户完成当前步骤。若问题偏离当前步骤，简述关联或偏离原因，建议用“暂存”留到稍后，将 offTopic 设为 true，delegations 必须为空，不展开新话题。如有必要，给出一项能立刻执行的具体动作。直接追问无需附加练习或任务。科研场景区分事实、假设和待验证证据，禁止编造文献。

请**只输出**一段合法 JSON（可包裹在 \`\`\`json 代码块中，不要多余文字）：
{
  "offTopic": false,
  "reply": "用温暖、清晰、像专属研究伙伴与学习导师的中文回答（120~280字）。若派发了子任务，简要说明为什么分别交给对应 CLI，以及用户现在可以先专注哪件事。",
  "delegations": [
    {
      "agent": "pi",
      "mode": "knowledge",
      "question": "发给子 CLI 的完整具体子任务指令（若需检查当前仓库文件，请明确写出文件路径并使用 mode='readonly'）",
      "rationale": "一句话说明为什么派给这个伙伴"
    }
  ]
}`;
}

async function callOpenAiCompat({ baseUrl, apiKey, model, prompt }) {
  const cleanBase = String(baseUrl || '').replace(/\/+$/, '');
  if (!cleanBase) throw new Error('尚未配置自定义 API Base URL');
  const url = cleanBase.endsWith('/chat/completions')
    ? cleanBase
    : `${cleanBase}/chat/completions`;
  const headers = { 'Content-Type': 'application/json' };
  if (apiKey && String(apiKey).trim()) {
    headers.Authorization = `Bearer ${String(apiKey).trim()}`;
  }
  const startedAt = Date.now();
  const res = await fetch(url, {
    method: 'POST',
    headers,
    signal: AbortSignal.timeout(65000),
    body: JSON.stringify({
      model: model || 'gpt-4o-mini',
      temperature: 0.4,
      messages: [
        { role: 'user', content: prompt },
      ],
    }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`自定义 Bot API 返回 ${res.status}：${body.slice(0, 180)}`);
  }
  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content || '';
  return {
    text: String(text),
    model: data?.model || model || 'openai-compat',
    durationMs: Date.now() - startedAt,
  };
}

function parseMasterResponse(rawText) {
  const safe = (rawText || '').trim();
  const fenced = safe.match(/```(?:json)?\s*([\s\S]*?)```/i);
  let candidate = fenced ? fenced[1].trim() : safe;
  if (!candidate.startsWith('{')) {
    const s = candidate.indexOf('{');
    const e = candidate.lastIndexOf('}');
    if (s !== -1 && e > s) candidate = candidate.slice(s, e + 1);
  }
  try {
    const parsed = JSON.parse(candidate);
    if (parsed && typeof parsed.reply === 'string') {
      return {
        offTopic: parsed.offTopic === true,
        reply: parsed.reply.trim(),
        delegations: Array.isArray(parsed.delegations) ? parsed.delegations : [],
      };
    }
  } catch {
    // Graceful fallback if model answered plain prose
  }
  return { reply: safe || '我已收到你的请求。', delegations: [] };
}

// Bound history per mainline so one long conversation cannot evict other projects.
function appendMessage(state, message) {
  let retained = 0;
  state.botMessages = [...(state.botMessages || []), message].reverse()
    .filter(m => m.mainlineId !== message.mainlineId || ++retained <= 40)
    .reverse();
}

export async function runPersonalAgentChat({
  state,
  agents,
  message,
  allowDispatch,
  docIds,
  focusPage,
  source = 'ui',
  cwd,
  createAndLaunchQuest,
  saveState,
  broadcast,
}) {
  const cleanMsg = String(message || '').trim();
  if (!cleanMsg) throw new Error('消息内容不能为空');

  const bot = state.personalAgent;
  const ctx = buildContextSummary(state, agents, message);
  const origin = { mainlineId: ctx.mainlineId, parentStepId: ctx.parentStepId };
  const safeDocIds = Array.isArray(docIds) ? docIds.filter((id) => typeof id === 'string' && id) : [];
  const userMsg = {
    ...origin,
    id: `bm-${randomUUID().slice(0, 8)}`,
    role: 'user',
    text: cleanMsg,
    ts: Date.now(),
    source,
    ...(safeDocIds.length > 0 ? { docIds: safeDocIds } : {}),
  };
  appendMessage(state, userMsg);
  saveState(state);
  broadcast('bot_updated', {
    personalAgent: sanitizePersonalAgent(bot),
    botMessages: state.botMessages,
  });

  const shouldDispatch =
    (typeof allowDispatch === 'boolean' ? allowDispatch : Boolean(bot.autoDispatch)) && needsDelegation(cleanMsg);
  const prompt = buildMasterPrompt({
    state,
    agents,
    message: cleanMsg,
    allowDispatch: shouldDispatch,
    docIds: safeDocIds,
    focusPage,
  });

  let rawResult;
  let backendUsed = bot.backend;
  if (bot.backend === 'openai_compat') {
    rawResult = await callOpenAiCompat({
      baseUrl: bot.apiBaseUrl,
      apiKey: bot.apiKey,
      model: bot.apiModel,
      prompt,
    });
  } else {
    const order = [bot.backend, ...AGENT_IDS].filter((v, i, arr) => arr.indexOf(v) === i);
    const chosen = order.find((id) => agents.find((a) => a.id === id && a.available));
    if (!chosen) throw new Error('没有可用的本地 Agent CLI（pi / omp / codex / agy）');
    backendUsed = chosen;
    const chosenModel =
      sanitizeModelId(bot.cliModels?.[chosen]) || sanitizeModelId(state.agentModels?.[chosen]);
    rawResult = await runAgentTask({
      agent: chosen,
      prompt,
      mode: 'knowledge',
      model: chosenModel,
      cwd,
      timeoutMs: ['codex', 'agy'].includes(chosen) ? 120000 : 75000,
    });
  }

  const parsed = parseMasterResponse(rawResult.text);
  const allowedSet = new Set(ctx.workerIds);

  const delegationRecords = [];
  const normalize = text => text.toLowerCase().replace(/[\s\p{P}]/gu, '');
  const assigned = new Set((state.quests || [])
    .filter(q => q.mainlineId === origin.mainlineId && q.parentStepId === origin.parentStepId &&
      !['error', 'cancelled'].includes(q.status))
    .map(q => normalize(q.question)));
  if (shouldDispatch && !parsed.offTopic && Array.isArray(parsed.delegations)) {
    for (const d of parsed.delegations.slice(0, 3)) {
      const targetAgent = allowedSet.has(d?.agent) ? d.agent : ctx.workerIds[0];
      const question = String(d?.question || '').trim();
      if (!targetAgent || !question || /自测|验收题|练习题|出题|知识卡片/.test(question)) continue;
      const key = normalize(question);
      if (!key || assigned.has(key) || normalize(parsed.reply).includes(key)) continue;
      assigned.add(key);
      const mode = d?.mode === 'readonly' ? 'readonly' : 'knowledge';
      const rationale = String(d?.rationale || `${bot.name} 自动分流给 ${targetAgent.toUpperCase()}`).slice(0, 140);
      const quest = createAndLaunchQuest({
        ...origin,
        question,
        agent: targetAgent,
        mode,
        docIds: safeDocIds.length > 0 ? safeDocIds : undefined,
        focusPage,
        priorAnswer: parsed.reply,
        delegatedBy: `${bot.avatar} ${bot.name}`,
        delegationRationale: rationale,
      });
      delegationRecords.push({
        questId: quest.id,
        agent: targetAgent,
        mode,
        question,
        rationale,
      });
    }
  }

  const assistantMsg = {
    ...origin,
    id: `bm-${randomUUID().slice(0, 8)}`,
    role: 'assistant',
    text: parsed.reply,
    sourceQuestion: cleanMsg,
    ts: Date.now(),
    backendUsed,
    model: rawResult.model,
    durationMs: rawResult.durationMs,
    source,
    delegations: delegationRecords,
  };
  appendMessage(state, assistantMsg);
  saveState(state);
  broadcast('bot_updated', {
    personalAgent: sanitizePersonalAgent(bot),
    botMessages: state.botMessages,
  });

  return { userMsg, assistantMsg, delegatedQuests: delegationRecords };
}

export function buildExternalContext(state, agents) {
  const activeMl =
    state.mainlines.find((m) => m.id === state.activeMainlineId) || state.mainlines[0] || null;
  return {
    bot: sanitizePersonalAgent(state.personalAgent),
    activeMainline: activeMl
      ? {
          id: activeMl.id,
          title: activeMl.title,
          track: activeMl.track,
          steps: activeMl.steps.map((s) => ({ id: s.id, title: s.title, done: s.done, pageRef: s.pageRef })),
          documentIds: activeMl.documentIds || [],
        }
      : null,
    documents: (state.documents || []).map((d) => ({
      id: d.id,
      name: d.name,
      title: d.title,
      kind: d.kind,
      pageCount: d.pageCount,
      mainlineId: d.mainlineId,
    })),
    availableWorkers: (agents || []).map((a) => ({
      id: a.id,
      name: a.name,
      available: a.available,
      version: a.version,
      role: a.role,
      activeCount: a.activeCount,
      defaultModel: a.defaultModel,
      selectedModel: a.selectedModel,
    })),
    ocean: state.ocean,
    recentMemories: (state.memories || []).slice(0, 10).map((m) => ({
      track: m.track,
      title: m.title,
      content: m.content,
      tags: m.tags,
    })),
    skills: (state.skills || []).map((s) => ({
      slug: s.slug,
      name: s.name,
      description: s.description,
      track: s.track,
      filePath: s.filePath,
    })),
    activeTasksCount: (state.quests || []).filter((q) =>
      ['queued', 'working', 'tool_use'].includes(q.status),
    ).length,
    waitingChestsCount: (state.quests || []).filter((q) => q.status === 'waiting_challenge').length,
  };
}
