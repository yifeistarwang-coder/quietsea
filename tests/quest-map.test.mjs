import test from 'node:test';
import assert from 'node:assert/strict';
import { mapQuests, questHighlights } from '../src/utils/questMap.ts';

const plan = { id: 'plan', steps: [
  { id: 'a', title: '梳理问题', description: '阅读摘要' },
  { id: 'b', title: '实验结果', description: '核实 Benchmark 指标' },
] };
const task = { mainlineId: 'plan', parentStepId: 'a', question: '请分析以下资料' };

test('uses findings, keeps bindings intact and excludes unrelated quests', () => {
  const q = { ...task, takeaways: ['Benchmark 实验结果有待确认'] };
  const items = mapQuests(plan, [q, { ...task, mainlineId: 'other' }, { question: 'legacy' }]);
  assert.equal(items.length, 1);
  assert.equal(items[0].parentStepId, 'b');
  assert.equal(q.parentStepId, 'a');
});

test('keeps weak matches, free explorations and every task in a long list', () => {
  const tasks = Array.from({ length: 10 }, (_, id) => ({ ...task, id }));
  tasks.push({ ...task, parentStepId: undefined });
  assert.deepEqual(mapQuests(plan, tasks), tasks);
  assert.deepEqual(mapQuests({ ...plan, steps: [] }, tasks), tasks);
});

test('prefers distinct takeaways, then short answer, prose or question', () => {
  const q = { ...task, markdownResult: '## 报告\n\n- **正文**', minimalAnswer: '简答' };
  assert.deepEqual(questHighlights({ ...q, takeaways: ['结论', '', '结论', '证据'] }), ['结论', '证据']);
  assert.deepEqual(questHighlights(q), ['简答']);
  assert.deepEqual(questHighlights({ ...q, minimalAnswer: '' }), ['正文']);
  assert.deepEqual(questHighlights({ ...q, status: 'parked' }), [task.question]);
  assert.deepEqual(questHighlights(task), [task.question]);
});
