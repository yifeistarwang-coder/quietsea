// Keep the adapter standalone. Only the running QuietSea service owns state.json.
const id = { type: 'string', pattern: '^[A-Za-z0-9_-]{1,128}$' };
const entry = {
  mainlineId: { ...id, description: 'get_context 返回的主线 ID' },
  stepId: { ...id, description: '该主线下的目标步骤 ID' },
  text: { type: 'string', minLength: 1, maxLength: 2000 },
};

function tool(name, description, properties, { required = [], write = false } = {}) {
  return {
    name, description,
    inputSchema: { type: 'object', properties, required: write ? Object.keys(properties) : required, additionalProperties: false },
    annotations: { readOnlyHint: !write, destructiveHint: false, openWorldHint: false },
  };
}

const catalog = [
  tool('get_context', '查看 QuietSea 当前主线、步骤、当前笔记末尾和最近暂存的想法。写入前先确认目标 ID。', {}),
  tool('list_tasks', '列出近期探索任务摘要，可用主线 ID 筛选。默认跨主线返回最近 10 条。', {
    mainlineId: id,
    limit: { type: 'integer', minimum: 1, maximum: 20 },
  }),
  tool('get_task', '按任务 ID 读取探索结论和报告。若返回 nextOffset，可用它继续读取。', {
    taskId: id,
    offset: { type: 'integer', minimum: 0, maximum: Number.MAX_SAFE_INTEGER },
  }, { required: ['taskId'] }),
  tool('capture_idea', '用户要求暂存问题或想法时，保存到指定主线的步骤，不派发任务。', entry, { write: true }),
  tool('append_note', '用户要求记录进展时，在指定步骤笔记末尾追加一段文字，保留原文和完成状态。', entry, { write: true }),
];

// The catalog only uses strings and bounded integers. Validate before any HTTP call.
function validate({ properties, required }, args) {
  if (!args || typeof args !== 'object' || Array.isArray(args)) throw new Error('参数必须是对象');
  for (const key of required) {
    if (!Object.hasOwn(args, key)) throw new Error('缺少参数 ' + key);
  }
  for (const [key, value] of Object.entries(args)) {
    if (!Object.hasOwn(properties, key)) throw new Error('包含不支持的参数');
    const rule = properties[key];
    if (rule.type === 'integer') {
      if (!Number.isSafeInteger(value) || value < rule.minimum || value > rule.maximum) {
        throw new Error(key + ' 必须是 ' + rule.minimum + ' 到 ' + rule.maximum + ' 之间的整数');
      }
    } else if (typeof value !== 'string' || !value.trim() || value.length > rule.maxLength ||
               (rule.pattern && !new RegExp(rule.pattern).test(value))) {
      throw new Error(key === 'text' ? '请填写 1 到 2000 字的内容' : '无效的 ' + key);
    }
  }
}

function summary({ id, mainlineId, parentStepId, question, status, agent, merged }) {
  return { id, mainlineId, parentStepId, question: question.slice(0, 300), status, agent, merged: !!merged };
}

export function settings(env) {
  const port = env.QUIETSEA_PORT || '4310';
  if (!/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535) {
    throw new Error('QUIETSEA_PORT 必须是 1 到 65535 之间的端口号');
  }
  const mode = (env.QUIETSEA_READ_ONLY ?? '0').toLowerCase();
  if (!['0', '1', 'true', 'false'].includes(mode)) throw new Error('QUIETSEA_READ_ONLY 应为 0 或 1');
  return { port, readOnly: mode === '1' || mode === 'true' };
}

export function createTools(env = process.env) {
  const { port, readOnly } = settings(env);
  const origin = 'http://127.0.0.1:' + port;
  const token = env.QUIETSEA_BOT_TOKEN;
  const tools = catalog.filter(t => !readOnly || t.annotations.readOnlyHint);

  async function request(path, signal, body) {
    const headers = { Accept: 'application/json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    if (body) headers['Content-Type'] = 'application/json';
    const timeout = AbortSignal.timeout(8000);
    let response, data;
    try {
      response = await fetch(origin + '/api/bot/' + path, {
        method: body ? 'POST' : 'GET', headers, redirect: 'error',
        body: body && JSON.stringify(body),
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
      data = await response.json();
    } catch {
      if (timeout.aborted) throw new Error('QuietSea 响应超时，请检查服务并核对写入结果');
      throw new Error('无法连接 QuietSea，请确认本地服务已启动并检查端口 ' + port);
    }
    if (response.status === 401) throw new Error('QuietSea 鉴权失败，请核对 QUIETSEA_BOT_TOKEN');
    if (response.status === 404 && body) {
      throw new Error(data?.error === 'API 路由不存在'
        ? '当前 QuietSea 服务不支持写入，请重启更新后的服务'
        : '主线或步骤不存在，请重新获取 get_context');
    }
    if (response.status === 404) throw new Error('未找到探索任务');
    if (!response.ok) throw new Error('QuietSea 请求失败，HTTP ' + response.status);
    return data;
  }

  async function call(name, args = {}, signal) {
    const definition = tools.find(t => t.name === name);
    if (!definition) throw new Error('未开放该工具');
    validate(definition.inputSchema, args);
    // Older QuietSea releases ignore the view parameter. Always project fields
    // before returning anything to the model, including on those installations.
    if (name === 'get_context') {
      const { activeMainline: plan } = await request('context?view=focus', signal);
      if (plan === null) return { activeMainline: null };
      const { id, title, track, steps, currentNote, noteTruncated, ideas } = plan;
      return { activeMainline: {
        id, title, track, currentStepId: steps.find(s => !s.done)?.id ?? null,
        steps: steps.map(({ id, title, done, pageRef }) => ({ id, title, done, pageRef })),
        currentNote, noteTruncated, ideas,
      } };
    }
    if (name === 'list_tasks') {
      const query = new URLSearchParams({ view: 'summary', limit: String(args.limit ?? 10) });
      if (args.mainlineId) query.set('mainlineId', args.mainlineId);
      const { tasks } = await request('tasks?' + query, signal);
      return { tasks: tasks.filter(t => !args.mainlineId || t.mainlineId === args.mainlineId).map(summary) };
    }
    if (name === 'get_task') {
      const { task } = await request('tasks/' + args.taskId, signal);
      const report = task.markdownResult || task.minimalAnswer || '';
      const start = args.offset ?? 0;
      const end = start + 6000;
      return {
        ...summary(task), question: task.question, takeaways: task.takeaways?.slice(0, 8),
        report: report.slice(start, end), nextOffset: end < report.length ? end : null,
      };
    }
    const path = { capture_idea: 'ideas', append_note: 'notes' }[name];
    if (!path) throw new Error('未开放该工具');
    const result = await request(path, signal, args);
    if (!result.ok || typeof result.added !== 'boolean') throw new Error('未能确认写入结果，请先查看工作区');
    return { added: result.added, mainlineId: result.mainlineId, stepId: result.stepId, ideaId: result.ideaId };
  }

  return { tools, call };
}
