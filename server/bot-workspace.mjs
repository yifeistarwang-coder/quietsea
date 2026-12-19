import { randomUUID } from 'node:crypto';

// The focus view deliberately omits the bot configuration, other plans, files and memories.
export function focusContext(state) {
  const plan = state.mainlines.find(m => m.id === state.activeMainlineId) || state.mainlines[0];
  if (!plan) return { activeMainline: null };
  const current = plan.steps.find(step => !step.done);
  return {
    activeMainline: {
      id: plan.id,
      title: plan.title,
      track: plan.track,
      steps: plan.steps.map(({ id, title, done, pageRef }) => ({ id, title, done, pageRef })),
      currentNote: current?.note?.slice(-2000) || '',
      noteTruncated: (current?.note?.length || 0) > 2000,
      ideas: (plan.ideas || []).slice(0, 5).map(({ stepId, text }) => ({ stepId, text: text.slice(0, 300) })),
    },
  };
}

export function taskSummary({ id, mainlineId, parentStepId, question, status, agent, merged }) {
  return { id, mainlineId, parentStepId, question: question.slice(0, 300), status, agent, merged: !!merged };
}

// Resolve both IDs after the request has been read. A client may still be
// discussing the previous plan after a switch in the UI.
export function appendWorkspaceEntry(state, kind, body, { saveState, broadcast }) {
  const text = typeof body?.text === 'string' ? body.text.trim() : '';
  if (!text || text.length > 2000 || !body.mainlineId || !body.stepId) {
    return { status: 400, data: { error: '请提供主线、步骤和 1 到 2000 字的内容' } };
  }
  const plan = state.mainlines.find(m => m.id === body.mainlineId);
  const step = plan?.steps.find(s => s.id === body.stepId);
  if (!step) return { status: 404, data: { error: '主线或步骤不存在，请重新获取当前主线' } };

  const result = { ok: true, mainlineId: plan.id, stepId: step.id };
  let target, key, value;
  if (kind === 'ideas') {
    const ideas = plan.ideas || [];
    const existing = ideas.find(i => i.stepId === step.id && i.text === text);
    if (existing) return { status: 200, data: { ...result, added: false, ideaId: existing.id } };
    const idea = { id: randomUUID(), text, stepId: step.id };
    result.ideaId = idea.id;
    target = plan;
    key = 'ideas';
    value = [idea, ...ideas];
  } else if (kind === 'notes') {
    const previous = step.note || '';
    if (previous === text || previous.endsWith('\n\n' + text)) {
      return { status: 200, data: { ...result, added: false } };
    }
    target = step;
    key = 'note';
    value = previous ? previous + '\n\n' + text : text;
  } else {
    throw new Error('未知的记录类型');
  }
  // saveState is synchronous. Roll back on failure so retries never mistake
  // an unsaved entry for an already persisted one.
  const previous = target[key];
  target[key] = value;
  try {
    saveState(state);
  } catch (err) {
    if (previous === undefined) delete target[key];
    else target[key] = previous;
    throw err;
  }
  broadcast('mainline_updated', { mainline: plan, activeMainlineId: state.activeMainlineId });
  return { status: 201, data: { ...result, added: true } };
}
