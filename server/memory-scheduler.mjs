import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { AGENT_IDS, runAgentTask, sanitizeModelId } from './agent-adapters.mjs';

const DATA_DIR = process.env.QUIETSEA_DATA_DIR
  ? resolve(process.env.QUIETSEA_DATA_DIR)
  : join(process.cwd(), 'data');
export const MEMORY_DIR = join(DATA_DIR, 'memory');
export const MEMORY_DAILY_DIR = join(MEMORY_DIR, 'daily');
export const MEMORY_FILE = join(MEMORY_DIR, 'MEMORY.md');
export const SKILLS_DIR = join(DATA_DIR, 'skills');

function localDateKey(ts = Date.now()) {
  const d = new Date(ts);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function localTimeHHMM(ts = Date.now()) {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function sanitizeSlug(raw) {
  const cleaned = String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return cleaned || `skill-${randomUUID().slice(0, 6)}`;
}

export function computeNextRunAt(dailyTime = '22:00', nowTs = Date.now(), lastRunDate) {
  const match = String(dailyTime).match(/^(\d{1,2}):(\d{2})$/);
  const hour = match ? Math.max(0, Math.min(23, Number(match[1]))) : 22;
  const minute = match ? Math.max(0, Math.min(59, Number(match[2]))) : 0;

  const candidate = new Date(nowTs);
  candidate.setHours(hour, minute, 0, 0);
  const todayKey = localDateKey(nowTs);
  if (candidate.getTime() <= nowTs || lastRunDate === todayKey) {
    candidate.setDate(candidate.getDate() + 1);
  }
  return candidate.getTime();
}

export function syncMemoryAndSkillsToDisk(state, dailySummaryText) {
  mkdirSync(MEMORY_DAILY_DIR, { recursive: true });
  mkdirSync(SKILLS_DIR, { recursive: true });

  const written = [];

  // 1. Write cumulative MEMORY.md grouped by track
  const trackOrder = [
    { key: 'study', title: '课程学习 · Study' },
    { key: 'project', title: '个人项目 · Project' },
    { key: 'research', title: '科研任务 · Research' },
  ];
  const lines = [
    '# QuietSea 长期记忆库 (MEMORY.md)',
    '',
    `> 自动同步时间：${new Date().toLocaleString('zh-CN')}`,
    `> 覆盖条目：${state.memories.length} 条记忆 · ${state.skills.length} 个 Skill`,
    '',
  ];
  for (const t of trackOrder) {
    const items = state.memories.filter((m) => m.track === t.key);
    lines.push(`## ${t.title} (${items.length})`, '');
    if (items.length === 0) {
      lines.push('_暂无记录_', '');
      continue;
    }
    for (const m of items) {
      const tags = (m.tags || []).map((tg) => `\`${tg}\``).join(' ');
      lines.push(`### ${m.title}`);
      lines.push(`- ${m.content}`);
      lines.push(`- 来源：${m.source}${tags ? ` · 标签：${tags}` : ''}`);
      lines.push('');
    }
  }
  writeFileSync(MEMORY_FILE, lines.join('\n'), 'utf8');
  written.push('data/memory/MEMORY.md');

  // 2. Write daily summary snapshot if provided
  if (dailySummaryText) {
    const dateKey = localDateKey();
    const dailyPath = join(MEMORY_DAILY_DIR, `${dateKey}.md`);
    writeFileSync(dailyPath, dailySummaryText, 'utf8');
    written.push(`data/memory/daily/${dateKey}.md`);
  }

  // 3. Write each Skill as real SKILL.md folder
  for (const skill of state.skills) {
    const slug = sanitizeSlug(skill.slug);
    skill.slug = slug;
    const dir = join(SKILLS_DIR, slug);
    mkdirSync(dir, { recursive: true });
    const file = join(dir, 'SKILL.md');
    writeFileSync(file, skill.markdown.trim() + '\n', 'utf8');
    skill.filePath = `data/skills/${slug}/SKILL.md`;
    written.push(skill.filePath);
  }

  return written;
}

function buildDistillPrompt(state) {
  const recentMainlines = state.mainlines.slice(0, 4).map((m) => ({
    title: m.title,
    track: m.track || 'study',
    doneSteps: m.steps.filter((s) => s.done).map((s) => ({ title: s.title, note: s.note || '' })),
  }));
  const recentQuests = state.quests.slice(0, 8).map((q) => ({
    question: q.question,
    agent: q.agent,
    mode: q.mode,
    status: q.status,
    takeaways: (q.takeaways || []).slice(0, 3),
    notePreview: (q.markdownResult || '').slice(0, 260),
  }));
  const existingMemTitles = state.memories.slice(0, 15).map((m) => m.title);
  const existingSkillSlugs = state.skills.map((s) => ({ slug: s.slug, name: s.name, version: s.version }));

  return `你是 QuietSea（静界）的每日「Memory & Skills 蒸馏器」。请根据用户最近的真实主线进度、笔记和 AI 伙伴探索记录，提炼可长期复用的知识/工程/科研记忆（Memory），以及 1 个新增或升级的方法技能（SKILL.md）。

最近主线：
${JSON.stringify(recentMainlines, null, 2)}

最近衍生探索与工具排查结果：
${JSON.stringify(recentQuests, null, 2)}

已有记忆标题（请避免重复）：
${JSON.stringify(existingMemTitles, null, 2)}

已有技能列表（若适合升级可沿用原 slug，否则新建 kebab-case slug）：
${JSON.stringify(existingSkillSlugs, null, 2)}

请**只输出**一段合法 JSON（可包裹在 \`\`\`json 代码块中，不要多余解释）：
{
  "summary": "一句不超过60字的今日蒸馏总结",
  "newMemories": [
    {
      "track": "study | project | research",
      "title": "精炼结论标题（10~26字）",
      "content": "1~2句具体可复用的事实、坑点或方法结论，引用实际知识点或项目事实",
      "tags": ["标签1", "标签2"]
    }
  ],
  "skillUpdate": {
    "slug": "english-kebab-case-slug",
    "name": "中文技能名称（6~14字）",
    "description": "一句话说明何时触发及产出什么",
    "track": "study | project | research",
    "triggers": ["触发词1", "触发词2", "触发词3"],
    "markdown": "---\\nname: english-kebab-case-slug\\ndescription: 一句话描述\\n---\\n\\n# 中文技能名称\\n\\n## 适用场景\\n...\\n\\n## 执行步骤\\n1. ...\\n2. ...\\n3. ..."
  }
}

约束：
- newMemories 输出 2~3 条高质量、不与已有记忆标题重复的新条目，尽量贴合最近真实记录。
- skillUpdate 输出 1 个真正实用、可直接存成 SKILL.md 复用的方法/工作流。`;
}

function parseDistillJson(rawText) {
  const safe = (rawText || '').trim();
  const fenced = safe.match(/```(?:json)?\s*([\s\S]*?)```/i);
  let candidate = fenced ? fenced[1].trim() : safe;
  if (!candidate.startsWith('{')) {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start !== -1 && end > start) candidate = candidate.slice(start, end + 1);
  }
  const parsed = JSON.parse(candidate);
  return parsed;
}

export async function runMemoryDistillation({
  state,
  trigger = 'manual',
  overrideAgent,
  overrideModel,
  cwd,
  detectAgents,
  saveState,
  broadcast,
}) {
  if (state.automation.isRunning) {
    throw new Error('每日蒸馏任务正在运行中，请稍候。');
  }

  const preferred = overrideAgent || state.automation.agent || 'pi';
  const agents = await detectAgents();
  const candidateAgent = [preferred, ...AGENT_IDS].find((id) =>
    agents.find((a) => a.id === id && a.available),
  );
  if (!candidateAgent) {
    throw new Error('未检测到可用的本地 Agent CLI（pi / omp / codex / agy）');
  }

  const runLog = {
    id: `run-${randomUUID().slice(0, 8)}`,
    trigger,
    agent: candidateAgent,
    status: 'running',
    startedAt: Date.now(),
    addedMemories: 0,
    updatedSkills: 0,
  };

  state.automation.isRunning = true;
  state.automation.runs = [runLog, ...(state.automation.runs || []).slice(0, 19)];
  saveState(state);
  broadcast('automation_updated', { automation: state.automation, memories: state.memories, skills: state.skills });

  const chosenModel =
    sanitizeModelId(overrideModel) ||
    (candidateAgent === state.automation.agent ? sanitizeModelId(state.automation.model) : undefined) ||
    sanitizeModelId(state.agentModels?.[candidateAgent]);

  try {
    const result = await runAgentTask({
      agent: candidateAgent,
      prompt: buildDistillPrompt(state),
      mode: 'knowledge',
      model: chosenModel,
      cwd,
      timeoutMs: ['codex', 'agy'].includes(candidateAgent) ? 120000 : 85000,
    });

    const parsed = parseDistillJson(result.text);
    const validTracks = new Set(['study', 'project', 'research']);
    const todayKey = localDateKey();
    const now = Date.now();

    let addedMemories = 0;
    const existingLower = new Set(state.memories.map((m) => m.title.trim().toLowerCase()));
    const incomingMems = Array.isArray(parsed?.newMemories) ? parsed.newMemories.slice(0, 4) : [];
    const addedTitles = [];

    for (const m of incomingMems) {
      const title = String(m?.title || '').trim();
      const content = String(m?.content || '').trim();
      if (!title || !content || existingLower.has(title.toLowerCase())) continue;
      existingLower.add(title.toLowerCase());
      state.memories.unshift({
        id: `mem-${randomUUID().slice(0, 8)}`,
        track: validTracks.has(m?.track) ? m.track : 'study',
        title: title.slice(0, 60),
        content: content.slice(0, 320),
        tags: Array.isArray(m?.tags) ? m.tags.slice(0, 4).map(String) : [],
        source: `${todayKey} · ${candidateAgent.toUpperCase()} ${trigger === 'schedule' ? '定时蒸馏' : '手动蒸馏'}`,
        createdAt: now,
        updatedAt: now,
      });
      addedMemories += 1;
      addedTitles.push(title);
    }

    let updatedSkills = 0;
    let skillName = '';
    const su = parsed?.skillUpdate;
    if (su && su.slug && su.markdown) {
      const slug = sanitizeSlug(su.slug);
      skillName = String(su.name || slug);
      const existing = state.skills.find((s) => s.slug === slug);
      if (existing) {
        existing.name = skillName;
        existing.description = String(su.description || existing.description).slice(0, 180);
        existing.track = validTracks.has(su.track) ? su.track : existing.track;
        existing.triggers = Array.isArray(su.triggers) ? su.triggers.slice(0, 5).map(String) : existing.triggers;
        existing.markdown = String(su.markdown).trim();
        existing.version = (existing.version || 1) + 1;
        existing.updatedAt = now;
      } else {
        state.skills.unshift({
          id: `skill-${randomUUID().slice(0, 8)}`,
          slug,
          name: skillName,
          description: String(su.description || '').slice(0, 180),
          track: validTracks.has(su.track) ? su.track : 'study',
          triggers: Array.isArray(su.triggers) ? su.triggers.slice(0, 5).map(String) : [],
          markdown: String(su.markdown).trim(),
          version: 1,
          updatedAt: now,
        });
      }
      updatedSkills = 1;
    }

    const summary = String(parsed?.summary || `新增 ${addedMemories} 条记忆，更新 ${updatedSkills} 个 Skill`).slice(0, 120);
    const dailyMd = [
      `# QuietSea 每日蒸馏日志 · ${todayKey}`,
      '',
      `- 触发方式：${trigger === 'schedule' ? '每日定时调度' : '手动触发'}`,
      `- 执行伙伴：${candidateAgent.toUpperCase()} (${result.model})`,
      `- 耗时：${(result.durationMs / 1000).toFixed(1)}s`,
      `- 总结：${summary}`,
      '',
      '## 本次新增记忆',
      ...(addedTitles.length ? addedTitles.map((t) => `- ${t}`) : ['- （无重复项之外的新记忆）']),
      '',
      '## 本次更新技能',
      skillName ? `- ${skillName}` : '- （未更新）',
      '',
    ].join('\n');

    const filesWritten = syncMemoryAndSkillsToDisk(state, dailyMd);

    runLog.status = 'success';
    runLog.model = result.model;
    runLog.finishedAt = Date.now();
    runLog.durationMs = result.durationMs;
    runLog.summary = summary;
    runLog.addedMemories = addedMemories;
    runLog.updatedSkills = updatedSkills;
    runLog.filesWritten = filesWritten;

    state.automation.isRunning = false;
    state.automation.lastRunDate = todayKey;
    state.automation.lastRunAt = runLog.finishedAt;
    state.automation.nextRunAt = computeNextRunAt(state.automation.dailyTime, Date.now(), todayKey);
    state.automation.memoryFilePath = 'data/memory/MEMORY.md';
    state.automation.skillsDirPath = 'data/skills';

    // Reward student slightly for reflecting & consolidating knowledge
    state.ocean.xp += 25;
    state.ocean.pearls += 8;

    saveState(state);
    broadcast('automation_updated', { automation: state.automation, memories: state.memories, skills: state.skills });
    broadcast('ocean_updated', state.ocean);
    return { runLog, filesWritten };
  } catch (err) {
    runLog.status = 'error';
    runLog.finishedAt = Date.now();
    runLog.durationMs = runLog.finishedAt - runLog.startedAt;
    runLog.errorMessage = err?.message || '蒸馏失败';
    state.automation.isRunning = false;
    saveState(state);
    broadcast('automation_updated', { automation: state.automation, memories: state.memories, skills: state.skills });
    throw err;
  }
}

export function startDailyScheduler({ state, cwd, detectAgents, saveState, broadcast }) {
  // Initial sync of seed/existing files to disk so paths always exist
  try {
    syncMemoryAndSkillsToDisk(state);
    state.automation.memoryFilePath = 'data/memory/MEMORY.md';
    state.automation.skillsDirPath = 'data/skills';
    state.automation.nextRunAt = computeNextRunAt(
      state.automation.dailyTime,
      Date.now(),
      state.automation.lastRunDate,
    );
    saveState(state);
  } catch (err) {
    console.warn('[QuietSea] initial memory/skills sync warning:', err?.message);
  }

  const timer = setInterval(() => {
    if (!state.automation?.enabled || state.automation?.isRunning) return;
    const now = Date.now();
    const todayKey = localDateKey(now);
    const curHHMM = localTimeHHMM(now);
    if (curHHMM === state.automation.dailyTime && state.automation.lastRunDate !== todayKey) {
      console.log(`[QuietSea] ⏰ 触发每日 Memory & Skills 定时更新 (${curHHMM})`);
      void runMemoryDistillation({
        state,
        trigger: 'schedule',
        cwd,
        detectAgents,
        saveState,
        broadcast,
      }).catch((err) => {
        console.error('[QuietSea] scheduled distillation failed:', err?.message);
      });
    }
  }, 30000);

  return () => clearInterval(timer);
}
