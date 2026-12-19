import { AGENT_CREATURE_META, type MainlineGoal, type QuestStatus, type SideQuest } from '../../types';
import { getQuestBucket, type QuestBucket } from '../../utils/questMeta';
import { questHighlights } from '../../utils/questMap';
import './QuestSwimlane.css';

interface QuestSwimlaneProps {
  mainline: MainlineGoal | null;
  quests: SideQuest[];
  onSelectQuest: (id: string) => void;
}

const stages: { id: QuestBucket; label: string }[] = [
  { id: 'parked', label: '暂存箱' },
  { id: 'running', label: '探索中' },
  { id: 'todo', label: '待处理' },
  { id: 'archived', label: '已归档' },
];

const statusText: Record<QuestStatus, string> = {
  parked: '已暂存', queued: '排队中', working: '探索中', tool_use: '查证中',
  waiting_challenge: '待验收', mastered: '已掌握', error: '异常', cancelled: '已取消',
};

export function QuestSwimlane({ mainline, quests, onSelectQuest }: QuestSwimlaneProps) {
  if (!mainline || !quests.length) {
    return <p className="qs-empty">{mainline ? '当前主线暂无探索任务，发起探索后将在这里显示任务进展。' : '请先选择一条主线。'}</p>;
  }

  const rows = mainline.steps.map((step, index) => ({
    id: step.id, label: step.title, number: index + 1, tasks: [] as SideQuest[],
  }));
  const byStep = new Map(rows.map(row => [row.id, row]));
  const free = { id: '__free__', label: '自由探索', number: 0, tasks: [] as SideQuest[] };
  const totals: Record<QuestBucket, number> = { parked: 0, running: 0, todo: 0, archived: 0 };

  for (const q of quests) {
    const row = byStep.get(q.parentStepId ?? '') ?? free;
    row.tasks.push(q);
    totals[getQuestBucket(q)]++;
  }
  if (free.tasks.length) rows.push(free);

  return (
    <section className="qs-board" aria-label="探索任务泳道图">
      <header><strong>{mainline.title}</strong><span>{quests.length} 个探索任务</span></header>
      <div className="qs-scroll" tabIndex={0} role="region" aria-label="按主线步骤和任务状态浏览">
        <table aria-label="各步骤的探索进度">
          <thead>
            <tr>
              <th scope="col">主线步骤</th>
              {stages.map(({ id, label }) => (
                <th key={id} scope="col" className={`qs-${id}`} data-empty={!totals[id]}>
                  {label} <b>{totals[id]}</b>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(row => (
              <tr key={row.id}>
                <th scope="row">
                  <span>{row.number ? String(row.number).padStart(2, '0') : '＋'}</span>
                  {row.label}
                </th>
                {!row.tasks.length ? (
                  <td colSpan={stages.length} className="qs-vacant">暂无探索任务</td>
                ) : stages.map(({ id }) => (
                  <td key={id} className={`qs-${id}`}>
                    {row.tasks.filter(q => getQuestBucket(q) === id).map(q => {
                      const agent = AGENT_CREATURE_META[q.agent];
                      const summary = questHighlights(q)[0] || q.question;
                      return (
                        <button
                          key={q.id}
                          type="button"
                          title={q.question}
                          onClick={() => onSelectQuest(q.id)}
                        >
                          <small>
                            <span>{agent.emoji} {agent.name}</span>
                            {q.merged ? '已合并' : statusText[q.status]}
                          </small>
                          {summary}
                        </button>
                      );
                    })}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
