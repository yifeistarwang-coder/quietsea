import React, { useState } from 'react';
import {
  CheckCircle2,
  Circle,
  ChevronLeft,
  ChevronRight,
  Compass,
  Plus,
  Send,
  Sparkles,
  Loader2,
  Clock,
  FileText,
} from 'lucide-react';
import type { AgentId, AgentInfo, ExploreMode, MainlineGoal, SideQuest, TaskTrack } from '../../types';
import { AGENT_CREATURE_META, TRACK_META } from '../../types';

export interface PresetMainline {
  id: string;
  track: TaskTrack;
  label: string;
  rawGoal: string;
  totalMinutes: number;
}

interface MainlinePanelProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  mainlines: MainlineGoal[];
  activeMainline: MainlineGoal | null;
  quests: SideQuest[];
  agents: AgentInfo[];
  presets: PresetMainline[];
  planning: boolean;
  onSelectMainline: (id: string) => void;
  onToggleStep: (mlId: string, stepId: string, done?: boolean, note?: string) => void;
  onPlanMainline: (payload: {
    goal?: string;
    totalMinutes?: number;
    agent?: AgentId;
    track?: TaskTrack;
    presetId?: string;
  }) => Promise<void>;
  onDispatchSuggested: (question: string, agent: AgentId, suggestedId: string, mode?: ExploreMode) => void;
  onOpenQuest: (questId: string) => void;
}

export const MainlinePanel: React.FC<MainlinePanelProps> = ({
  collapsed,
  onToggleCollapse,
  mainlines,
  activeMainline,
  quests,
  agents,
  presets,
  planning,
  onSelectMainline,
  onToggleStep,
  onPlanMainline,
  onDispatchSuggested,
  onOpenQuest,
}) => {
  const [showPlanner, setShowPlanner] = useState(false);
  const [goalInput, setGoalInput] = useState('');
  const [minutes, setMinutes] = useState(90);
  const [plannerTrack, setPlannerTrack] = useState<TaskTrack>('project');
  const [plannerAgent, setPlannerAgent] = useState<AgentId>('pi');
  const [editingNoteStepId, setEditingNoteStepId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');

  if (collapsed) {
    return (
      <button
        type="button"
        className="rail-collapsed-btn glass"
        onClick={onToggleCollapse}
        title="展开学习主线"
      >
        <Compass size={16} />
        <span>主线</span>
        <ChevronRight size={14} />
      </button>
    );
  }

  const steps = activeMainline?.steps || [];
  const doneCount = steps.filter((s) => s.done).length;
  const pct = steps.length ? Math.round((doneCount / steps.length) * 100) : 0;

  const handlePlanSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!goalInput.trim() || planning) return;
    await onPlanMainline({
      goal: goalInput.trim(),
      totalMinutes: minutes,
      agent: plannerAgent,
      track: plannerTrack,
    });
    setGoalInput('');
    setShowPlanner(false);
  };

  const curTrack = activeMainline?.track || 'study';
  const curTrackMeta = TRACK_META[curTrack];
  const trackPresets = presets.filter((p) => !p.track || p.track === plannerTrack);

  return (
    <aside className="mainline-rail glass">
      <div className="rail-header">
        <div className="rail-title-group">
          <div className="rail-eyebrow-row">
            <span className="rail-eyebrow">当前主线</span>
            <span
              className="track-chip-xs"
              style={{ color: curTrackMeta.accent, background: curTrackMeta.softBg }}
            >
              {curTrackMeta.emoji} {curTrackMeta.label}
            </span>
          </div>
          {mainlines.length > 1 ? (
            <select
              className="mainline-switcher"
              value={activeMainline?.id || ''}
              onChange={(e) => onSelectMainline(e.target.value)}
            >
              {mainlines.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title}
                </option>
              ))}
            </select>
          ) : (
            <h2 className="rail-title">{activeMainline?.title || '尚未设定主线'}</h2>
          )}
        </div>
        <div className="rail-header-actions">
          <button
            type="button"
            className="icon-btn-sm"
            onClick={() => setShowPlanner((v) => !v)}
            title="AI 规划新主线"
          >
            <Plus size={15} />
          </button>
          <button
            type="button"
            className="icon-btn-sm"
            onClick={onToggleCollapse}
            title="收起主线面板"
          >
            <ChevronLeft size={15} />
          </button>
        </div>
      </div>

      {showPlanner ? (
        <div className="planner-box">
          <div className="planner-heading">
            <Sparkles size={14} />
            <span>拆解新主线（学习 / 项目 / 科研）</span>
          </div>
          <div className="track-switch-row">
            {(['study', 'project', 'research'] as TaskTrack[]).map((tr) => {
              const tm = TRACK_META[tr];
              const active = plannerTrack === tr;
              return (
                <button
                  key={tr}
                  type="button"
                  className={`track-switch-btn ${active ? 'active' : ''}`}
                  style={active ? { color: tm.accent, borderColor: tm.accent, background: tm.softBg } : undefined}
                  onClick={() => setPlannerTrack(tr)}
                >
                  {tm.emoji} {tr === 'study' ? '学习' : tr === 'project' ? '项目' : '科研'}
                </button>
              );
            })}
          </div>
          <div className="preset-chips">
            {trackPresets.map((p) => (
              <button
                key={p.id}
                type="button"
                className="preset-chip"
                disabled={planning}
                onClick={async () => {
                  await onPlanMainline({ presetId: p.id });
                  setShowPlanner(false);
                }}
              >
                {p.label}
              </button>
            ))}
          </div>
          <form onSubmit={handlePlanSubmit} className="planner-form">
            <textarea
              rows={3}
              placeholder={TRACK_META[plannerTrack].placeholder}
              value={goalInput}
              onChange={(e) => setGoalInput(e.target.value)}
              className="planner-textarea"
            />
            <div className="planner-row">
              <div className="minute-pills">
                {[60, 90, 120].map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={`mini-pill ${minutes === m ? 'active' : ''}`}
                    onClick={() => setMinutes(m)}
                  >
                    {m}m
                  </button>
                ))}
              </div>
              <select
                className="mini-select"
                value={plannerAgent}
                onChange={(e) => setPlannerAgent(e.target.value as AgentId)}
              >
                {agents.map((a) => (
                  <option key={a.id} value={a.id} disabled={!a.available}>
                    {a.emoji} {a.name} 规划{a.available ? '' : '（未装）'}
                  </option>
                ))}
              </select>
            </div>
            <div className="planner-actions">
              <button
                type="button"
                className="ghost-btn-sm"
                onClick={() => setShowPlanner(false)}
              >
                取消
              </button>
              <button
                type="submit"
                className="primary-btn-sm"
                disabled={planning || !goalInput.trim()}
              >
                {planning ? (
                  <>
                    <Loader2 size={13} className="spin" />
                    <span>规划中…</span>
                  </>
                ) : (
                  <>
                    <Sparkles size={13} />
                    <span>生成主线</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      ) : activeMainline ? (
        <div className="rail-scroll">
          {/* Progress */}
          <div className="progress-block">
            <div className="progress-meta">
              <span>
                已完成 {doneCount}/{steps.length}
                {activeMainline.completedAt ? ' · 已达成' : ''}
              </span>
              <span className="progress-time">
                <Clock size={11} />
                {activeMainline.totalMinutes} 分钟
              </span>
            </div>
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${pct}%` }} />
            </div>
          </div>

          {/* Steps */}
          <div className="steps-list">
            {steps.map((step, idx) => {
              const isEditing = editingNoteStepId === step.id;
              return (
                <div key={step.id} className={`step-card ${step.done ? 'done' : ''}`}>
                  <div className="step-main">
                    <button
                      type="button"
                      className="step-check"
                      onClick={() => onToggleStep(activeMainline.id, step.id)}
                      title={step.done ? '标记为未完成' : '完成该主线步骤'}
                    >
                      {step.done ? (
                        <CheckCircle2 size={17} className="check-icon-done" />
                      ) : (
                        <Circle size={17} className="check-icon-todo" />
                      )}
                    </button>
                    <div className="step-content">
                      <div className="step-title-row">
                        <span className="step-index">{idx + 1}</span>
                        <span className="step-title">{step.title}</span>
                        <span className="step-min">{step.durationMin}m</span>
                      </div>
                      <p className="step-desc">{step.description}</p>
                      {isEditing ? (
                        <div className="note-editor">
                          <input
                            type="text"
                            autoFocus
                            value={noteDraft}
                            onChange={(e) => setNoteDraft(e.target.value)}
                            placeholder="记一句话收获…"
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                onToggleStep(activeMainline.id, step.id, step.done, noteDraft.trim());
                                setEditingNoteStepId(null);
                              } else if (e.key === 'Escape') {
                                setEditingNoteStepId(null);
                              }
                            }}
                          />
                          <button
                            type="button"
                            className="mini-save-btn"
                            onClick={() => {
                              onToggleStep(activeMainline.id, step.id, step.done, noteDraft.trim());
                              setEditingNoteStepId(null);
                            }}
                          >
                            保存
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="step-note-btn"
                          onClick={() => {
                            setEditingNoteStepId(step.id);
                            setNoteDraft(step.note || '');
                          }}
                        >
                          <FileText size={11} />
                          <span>{step.note ? step.note : '添加学习笔记'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Suggested side-quests */}
          {activeMainline.suggestedQuests.length > 0 && (
            <div className="suggested-section">
              <div className="section-label">
                <span>防套娃 · 一键派伙伴探索</span>
              </div>
              <div className="suggested-list">
                {activeMainline.suggestedQuests.map((sq) => {
                  const meta = AGENT_CREATURE_META[sq.recommendedAgent];
                  const existing = sq.dispatchedQuestId
                    ? quests.find((q) => q.id === sq.dispatchedQuestId)
                    : undefined;
                  const statusLabel = !existing
                    ? `派 ${meta.emoji} ${meta.name}`
                    : existing.status === 'waiting_challenge'
                    ? '待验收宝箱'
                    : existing.status === 'mastered'
                    ? '已掌握'
                    : existing.status === 'error'
                    ? '重试'
                    : '探索中…';

                  return (
                    <button
                      key={sq.id}
                      type="button"
                      className={`suggested-card ${existing ? `status-${existing.status}` : ''}`}
                      onClick={() => {
                        if (existing) onOpenQuest(existing.id);
                        else onDispatchSuggested(sq.question, sq.recommendedAgent, sq.id, sq.recommendedMode || 'knowledge');
                      }}
                    >
                      <div className="suggested-q">
                        {sq.recommendedMode === 'readonly' && (
                          <span className="readonly-mini-tag">只读</span>
                        )}
                        {sq.question}
                      </div>
                      <div className="suggested-foot">
                        <span className="suggested-reason">{sq.reason}</span>
                        <span
                          className="suggested-cta"
                          style={{
                            color: existing?.status === 'waiting_challenge' ? '#ffe082' : meta.accent,
                            background: existing?.status === 'waiting_challenge'
                              ? 'rgba(255, 209, 102, 0.16)'
                              : meta.softBg,
                          }}
                        >
                          {!existing && <Send size={10} />}
                          <span>{statusLabel}</span>
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="empty-state">
          <p>点击右上角 + 设定今天的学习主线。</p>
        </div>
      )}
    </aside>
  );
};
