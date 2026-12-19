import React, { useMemo } from 'react';
import { Check, Clock, GitBranch, Sparkles } from 'lucide-react';
import type { MainlineGoal, SideQuest, TaskTrack } from '../../types';
import { AGENT_CREATURE_META, TRACK_MECHANISM_META } from '../../types';
import './RoadmapProgress.css';

export interface RoadmapProgressProps {
  mainline: MainlineGoal | null;
  quests: SideQuest[];
  onSelectQuest: (questId: string) => void;
  onToggleStep?: (mainlineId: string, stepId: string) => void;
}

export const RoadmapProgress: React.FC<RoadmapProgressProps> = ({
  mainline,
  quests,
  onSelectQuest,
  onToggleStep,
}) => {
  const track: TaskTrack = mainline?.track || 'study';
  const mech = TRACK_MECHANISM_META[track];

  const scopedQuests = useMemo(
    () => (mainline ? quests.filter((q) => !q.mainlineId || q.mainlineId === mainline.id) : quests),
    [mainline, quests],
  );

  if (!mainline) {
    return (
      <div className="rm-empty surface-card">
        <Sparkles size={16} />
        <span>先新建一个主线计划，这里会展示清晰的阶段进度路线。</span>
      </div>
    );
  }

  const steps = mainline.steps || [];
  const doneCount = steps.filter((s) => s.done).length;
  const pct = steps.length ? Math.round((doneCount / steps.length) * 100) : 0;
  const firstPendingIdx = steps.findIndex((s) => !s.done);

  const attachedIds = new Set<string>();
  steps.forEach((s) => {
    scopedQuests.forEach((q) => {
      if (q.parentStepId === s.id) attachedIds.add(q.id);
    });
  });
  const looseQuests = scopedQuests.filter((q) => !attachedIds.has(q.id));

  return (
    <div className="rm-wrap surface-card">
      {/* Minimal progress header bar */}
      <div className="rm-head">
        <div className="rm-summary">
          <span className="rm-pct">{pct}%</span>
          <span className="rm-meta">
            已完成 {doneCount}/{steps.length} 步 · 共 {mainline.totalMinutes} 分钟
          </span>
        </div>
        <div className="rm-rail-track" aria-hidden="true">
          <div className="rm-rail-fill" style={{ width: `${pct}%` }} />
        </div>
      </div>

      {/* Airy phase columns — wraps cleanly into balanced rows when > 4 steps */}
      <div
        className={`rm-grid ${steps.length > 4 ? 'is-wrapped' : ''}`}
        style={{
          gridTemplateColumns:
            steps.length > 4
              ? 'repeat(3, minmax(0, 1fr))'
              : `repeat(${Math.max(1, steps.length)}, minmax(170px, 1fr))`,
        }}
      >
        {steps.map((step, idx) => {
          const isCurrent = idx === firstPendingIdx;
          const branches = scopedQuests.filter((q) => q.parentStepId === step.id);
          const mergedCount = branches.filter((q) => q.merged).length;

          return (
            <div
              key={step.id}
              className={`rm-stage ${step.done ? 'is-done' : isCurrent ? 'is-current' : ''}`}
            >
              {/* Connecting timeline line + node dot */}
              <div className="rm-node-line">
                <button
                  type="button"
                  className="rm-node-dot"
                  onClick={() => onToggleStep?.(mainline.id, step.id)}
                  title={step.done ? '标记为未完成' : '完成此阶段'}
                  aria-label={`${step.done ? '取消完成' : '完成'}阶段 ${idx + 1}: ${step.title}`}
                >
                  {step.done ? <Check size={12} strokeWidth={3} /> : <span>{idx + 1}</span>}
                </button>
                {idx < steps.length - 1 && <div className="rm-connector" />}
              </div>

              {/* Clean airy card */}
              <div className="rm-stage-card">
                <div className="rm-sc-top">
                  <span className="rm-sc-state">
                    {step.done ? '已完成' : isCurrent ? '进行中' : '待开始'}
                  </span>
                  <span className="rm-sc-min">
                    <Clock size={10} />
                    {step.durationMin}m
                  </span>
                </div>
                <div className="rm-sc-title">{step.title}</div>
                {step.note ? (
                  <p className="rm-sc-note">{step.note}</p>
                ) : (
                  <p className="rm-sc-desc">{step.description}</p>
                )}

                {/* Lightweight branch summary chips (max 3 shown, crisp!) */}
                {branches.length > 0 && (
                  <div className="rm-branches">
                    <div className="rm-br-label">
                      <GitBranch size={10} />
                      <span>
                        {branches.length} 个{mech.quest.split('、')[0]}
                        {mergedCount > 0 ? ` · ${mergedCount} 已合并` : ''}
                      </span>
                    </div>
                    {branches.slice(0, 3).map((q) => {
                      const meta = AGENT_CREATURE_META[q.agent];
                      const tone = q.merged
                        ? 'merged'
                        : q.status === 'waiting_challenge'
                        ? 'waiting'
                        : q.status === 'mastered'
                        ? 'done'
                        : q.status === 'error'
                        ? 'error'
                        : 'run';
                      return (
                        <button
                          key={q.id}
                          type="button"
                          className={`rm-br-pill tone-${tone}`}
                          onClick={() => onSelectQuest(q.id)}
                          title={q.question}
                        >
                          <span className="rm-br-emoji">{meta.emoji}</span>
                          <span className="rm-br-text">{q.question}</span>
                        </button>
                      );
                    })}
                    {branches.length > 3 && (
                      <button
                        type="button"
                        className="rm-br-more"
                        onClick={() => onSelectQuest(branches[3].id)}
                      >
                        还有 {branches.length - 3} 个，点击查看 →
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Subtle footer row for unattached free quests */}
      {looseQuests.length > 0 && (
        <div className="rm-loose">
          <span className="rm-loose-label">自由探索 ({looseQuests.length})</span>
          <div className="rm-loose-list">
            {looseQuests.slice(0, 5).map((q) => (
              <button
                key={q.id}
                type="button"
                className="rm-loose-chip"
                onClick={() => onSelectQuest(q.id)}
              >
                <span>{AGENT_CREATURE_META[q.agent].emoji}</span>
                <span className="rm-br-text">{q.question}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
