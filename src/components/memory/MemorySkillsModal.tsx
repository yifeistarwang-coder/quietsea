import React, { useMemo, useState } from 'react';
import { MarkdownMath } from '../ui/MarkdownMath';
import { CustomSelect } from '../ui/CustomSelect';
import { ModelSelect } from '../ui/ModelSelect';
import {
  X,
  Clock,
  Brain,
  Sparkles,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  Copy,
  Check,
  Plus,
  Trash2,
  FolderOpen,
  Play,
} from 'lucide-react';
import type {
  AgentId,
  AgentInfo,
  AutomationConfig,
  MemoryItem,
  SkillItem,
  TaskTrack,
} from '../../types';
import { AGENT_CREATURE_META, TRACK_META } from '../../types';

interface MemorySkillsModalProps {
  open: boolean;
  inline?: boolean;
  onClose: () => void;
  automation: AutomationConfig;
  memories: MemoryItem[];
  skills: SkillItem[];
  agents: AgentInfo[];
  onSaveConfig: (patch: Partial<Pick<AutomationConfig, 'enabled' | 'dailyTime' | 'agent' | 'model' | 'tracks'>>) => Promise<void>;
  onRunNow: (agent?: AgentId, model?: string) => Promise<void>;
  onAddMemory: (payload: { track: TaskTrack; title: string; content: string; tags: string }) => Promise<void>;
  onDeleteMemory: (id: string) => Promise<void>;
  onDeleteSkill: (id: string) => Promise<void>;
}

function formatDateTime(ts?: number): string {
  if (!ts) return '未安排';
  const d = new Date(ts);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${mm}-${dd} ${hh}:${mi}`;
}

export const MemorySkillsModal: React.FC<MemorySkillsModalProps> = ({
  open,
  inline = false,
  onClose,
  automation,
  memories,
  skills,
  agents,
  onSaveConfig,
  onRunNow,
  onAddMemory,
  onDeleteMemory,
  onDeleteSkill,
}) => {
  const [tab, setTab] = useState<'schedule' | 'memory' | 'skills'>('schedule');
  const [trackFilter, setTrackFilter] = useState<'all' | TaskTrack>('all');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [selectedSkillId, setSelectedSkillId] = useState<string | null>(null);

  // Manual memory composer
  const [showAddMem, setShowAddMem] = useState(false);
  const [memTrack, setMemTrack] = useState<TaskTrack>('project');
  const [memTitle, setMemTitle] = useState('');
  const [memContent, setMemContent] = useState('');
  const [memTags, setMemTags] = useState('');

  const filteredMemories = useMemo(
    () => (trackFilter === 'all' ? memories : memories.filter((m) => m.track === trackFilter)),
    [memories, trackFilter],
  );

  const filteredSkills = useMemo(
    () => (trackFilter === 'all' ? skills : skills.filter((s) => s.track === trackFilter)),
    [skills, trackFilter],
  );

  const activeSkill = useMemo(
    () => filteredSkills.find((s) => s.id === selectedSkillId) || filteredSkills[0] || null,
    [filteredSkills, selectedSkillId],
  );

  if (!open) return null;

  const [hh, mm] = (automation.dailyTime || '22:00').split(':');
  const cronSnippet = `${Number(mm) || 0} ${Number(hh) || 22} * * * curl -fsS -X POST http://127.0.0.1:4310/api/automation/run`;

  const copyText = (key: string, text: string) => {
    void navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
  };

  const handleAddMemorySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!memTitle.trim() || !memContent.trim()) return;
    await onAddMemory({
      track: memTrack,
      title: memTitle.trim(),
      content: memContent.trim(),
      tags: memTags.trim(),
    });
    setMemTitle('');
    setMemContent('');
    setMemTags('');
    setShowAddMem(false);
  };

  const innerContent = (
    <div className={inline ? 'page-panel memory-inline-panel surface-card' : 'modal-card memory-modal glass'} onClick={(e) => e.stopPropagation()}>
      <div className="modal-head">
        <div>
          <div className="rail-eyebrow">每日定时沉淀 · Memory &amp; Skills</div>
          <h2 className="modal-title">记忆与技能</h2>
        </div>
        {!inline && (
          <button
            type="button"
            className="icon-btn-sm"
            onClick={onClose}
            aria-label="关闭记忆与技能中枢"
          >
            <X size={16} />
          </button>
        )}
      </div>

        {/* Tab bar */}
        <div className="ms-tabs">
          <button
            type="button"
            className={`ms-tab ${tab === 'schedule' ? 'active' : ''}`}
            onClick={() => setTab('schedule')}
          >
            <Clock size={14} />
            <span>定时调度</span>
          </button>
          <button
            type="button"
            className={`ms-tab ${tab === 'memory' ? 'active' : ''}`}
            onClick={() => setTab('memory')}
          >
            <Brain size={14} />
            <span>长期记忆 ({memories.length})</span>
          </button>
          <button
            type="button"
            className={`ms-tab ${tab === 'skills' ? 'active' : ''}`}
            onClick={() => setTab('skills')}
          >
            <Sparkles size={14} />
            <span>技能库 ({skills.length})</span>
          </button>
        </div>

        <div className="ms-body">
          {/* ---- Tab 1: Schedule ---- */}
          {tab === 'schedule' && (
            <div className="schedule-layout">
              <div className="schedule-card">
                <div className="sc-row-top">
                  <div>
                    <div className="sc-title">每天定时蒸馏 Memory &amp; Skills</div>
                    <div className="sc-sub">
                      自动回顾当日主线笔记、个人项目排查与科研探索记录，写入本地{' '}
                      <code>data/memory/MEMORY.md</code> 与 <code>data/skills/*/SKILL.md</code>。
                    </div>
                  </div>
                  <button
                    type="button"
                    className={`switch-pill ${automation.enabled ? 'on' : ''}`}
                    onClick={() => void onSaveConfig({ enabled: !automation.enabled })}
                    aria-label="切换每日定时更新"
                  >
                    <span className="switch-knob" />
                  </button>
                </div>

                <div className="sc-controls-grid">
                  <label className="sc-field">
                    <span>每日触发时间（本地时间）</span>
                    <input
                      type="time"
                      className="sc-input"
                      value={automation.dailyTime || '22:00'}
                      onChange={(e) => void onSaveConfig({ dailyTime: e.target.value })}
                    />
                  </label>

                  <label className="sc-field">
                    <span>执行蒸馏的 Agent</span>
                    <CustomSelect
                      className="cs-full"
                      ariaLabel="执行蒸馏的 Agent"
                      value={automation.agent}
                      onChange={(val) => void onSaveConfig({ agent: val as AgentId, model: '' })}
                      options={agents.map((a) => ({
                        value: a.id,
                        label: `${a.emoji} ${a.name}`,
                        hint: a.available ? `v${a.version || 'ready'}` : '未安装',
                        disabled: !a.available,
                      }))}
                    />
                  </label>

                  <div className="sc-field">
                    <span>蒸馏模型</span>
                    {(() => {
                      const autoAgentInfo = agents.find((a) => a.id === automation.agent);
                      return (
                        <ModelSelect
                          full
                          align="right"
                          ariaLabel="选择蒸馏模型"
                          value={automation.model || ''}
                          models={autoAgentInfo?.models}
                          defaultLabel={autoAgentInfo?.selectedModel ? '跟随全局默认' : 'CLI 默认'}
                          defaultHint={autoAgentInfo?.selectedModel || autoAgentInfo?.defaultModel}
                          onChange={(model) => void onSaveConfig({ model })}
                        />
                      );
                    })()}
                  </div>

                  <div className="sc-field">
                    <span>下次自动执行</span>
                    <div className="sc-next-time">
                      {automation.enabled ? formatDateTime(automation.nextRunAt) : '已暂停'}
                    </div>
                  </div>
                </div>

                <div className="sc-action-bar">
                  <div className="sc-file-hint">
                    <FolderOpen size={13} />
                    <span>上次执行：{automation.lastRunAt ? formatDateTime(automation.lastRunAt) : '尚未运行'}</span>
                  </div>
                  <button
                    type="button"
                    className="primary-btn-sm"
                    disabled={automation.isRunning}
                    onClick={() => void onRunNow(automation.agent, automation.model || undefined)}
                  >
                    {automation.isRunning ? (
                      <>
                        <Loader2 size={13} className="spin" />
                        <span>蒸馏更新中…</span>
                      </>
                    ) : (
                      <>
                        <Play size={13} />
                        <span>立即执行今日更新</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Cron reference for offline scheduling */}
              <div className="cron-box">
                <div className="cron-head">
                  <span>可选：系统 crontab 离线触发命令</span>
                  <button
                    type="button"
                    className="ghost-btn-xs"
                    onClick={() => copyText('cron', cronSnippet)}
                  >
                    {copiedKey === 'cron' ? <Check size={11} /> : <Copy size={11} />}
                    <span>{copiedKey === 'cron' ? '已复制' : '复制'}</span>
                  </button>
                </div>
                <code className="cron-code">{cronSnippet}</code>
              </div>

              {/* Run History */}
              <div className="run-history-box">
                <div className="section-label">执行日志（最近 {automation.runs.length} 次）</div>
                {automation.runs.length === 0 ? (
                  <div className="ms-empty">
                    点击右上「立即执行今日更新」即可实测用本地 Agent 蒸馏今天的主线与探索记录并落盘。
                  </div>
                ) : (
                  <div className="run-list">
                    {automation.runs.map((run) => {
                      const meta = AGENT_CREATURE_META[run.agent];
                      return (
                        <div key={run.id} className={`run-item status-${run.status}`}>
                          <div className="run-head">
                            <span className="run-badge">
                              {run.status === 'running' ? (
                                <Loader2 size={12} className="spin" />
                              ) : run.status === 'success' ? (
                                <CheckCircle2 size={12} />
                              ) : (
                                <AlertTriangle size={12} />
                              )}
                              <span>
                                {run.trigger === 'schedule' ? '定时触发' : '手动触发'} · {meta.emoji} {meta.name}
                              </span>
                            </span>
                            <span className="run-time">
                              {formatDateTime(run.startedAt)}
                              {run.durationMs ? ` · ${(run.durationMs / 1000).toFixed(1)}s` : ''}
                            </span>
                          </div>
                          {run.summary && <div className="run-summary">{run.summary}</div>}
                          {run.errorMessage && <div className="run-error">{run.errorMessage}</div>}
                          {run.status === 'success' && (
                            <div className="run-meta">
                              <span>+{run.addedMemories} 条记忆</span>
                              <span>更新 {run.updatedSkills} 个 Skill</span>
                              {run.model && <span>{run.model}</span>}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ---- Tab 2: Memory ---- */}
          {tab === 'memory' && (
            <div className="mem-layout">
              <div className="filter-bar">
                <div className="track-filter-pills">
                  <button
                    type="button"
                    className={`mini-pill ${trackFilter === 'all' ? 'active' : ''}`}
                    onClick={() => setTrackFilter('all')}
                  >
                    全部
                  </button>
                  {(['study', 'project', 'research'] as TaskTrack[]).map((tr) => (
                    <button
                      key={tr}
                      type="button"
                      className={`mini-pill ${trackFilter === tr ? 'active' : ''}`}
                      onClick={() => setTrackFilter(tr)}
                    >
                      {TRACK_META[tr].emoji} {TRACK_META[tr].label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="ghost-btn-xs"
                  onClick={() => setShowAddMem((v) => !v)}
                >
                  <Plus size={12} />
                  <span>手动记录</span>
                </button>
              </div>

              {showAddMem && (
                <form className="add-mem-form" onSubmit={handleAddMemorySubmit}>
                  <div className="amf-row">
                    <CustomSelect
                      ariaLabel="选择记忆所属场景"
                      value={memTrack}
                      onChange={(val) => setMemTrack(val as TaskTrack)}
                      options={(['study', 'project', 'research'] as TaskTrack[]).map((tr) => ({
                        value: tr,
                        label: `${TRACK_META[tr].emoji} ${TRACK_META[tr].label}`,
                      }))}
                    />
                    <input
                      type="text"
                      className="sc-input flex-1"
                      placeholder="精炼结论标题"
                      value={memTitle}
                      onChange={(e) => setMemTitle(e.target.value)}
                    />
                  </div>
                  <textarea
                    rows={2}
                    className="planner-textarea"
                    placeholder="记录一条值得长期记住的坑点、结论或科研发现…"
                    value={memContent}
                    onChange={(e) => setMemContent(e.target.value)}
                  />
                  <div className="amf-row">
                    <input
                      type="text"
                      className="sc-input flex-1"
                      placeholder="标签（空格或逗号分隔）"
                      value={memTags}
                      onChange={(e) => setMemTags(e.target.value)}
                    />
                    <button type="submit" className="primary-btn-sm">
                      保存并同步 MEMORY.md
                    </button>
                  </div>
                </form>
              )}

              <div className="mem-list">
                {filteredMemories.map((m) => {
                  const tm = TRACK_META[m.track];
                  return (
                    <div key={m.id} className="mem-card">
                      <div className="mem-card-head">
                        <span
                          className="track-chip"
                          style={{ color: tm.accent, background: tm.softBg }}
                        >
                          {tm.emoji} {tm.label}
                        </span>
                        <span className="mem-source">{m.source}</span>
                        <button
                          type="button"
                          className="icon-btn-bare"
                          title="删除记忆"
                          onClick={() => void onDeleteMemory(m.id)}
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                      <div className="mem-title">{m.title}</div>
                      <div className="mem-content">{m.content}</div>
                      {m.tags.length > 0 && (
                        <div className="mem-tags">
                          {m.tags.map((tg) => (
                            <span key={tg} className="mem-tag">
                              #{tg}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ---- Tab 3: Skills ---- */}
          {tab === 'skills' && (
            <div className="skills-split">
              <div className="skills-list-col">
                {filteredSkills.map((sk) => {
                  const tm = TRACK_META[sk.track];
                  const active = activeSkill?.id === sk.id;
                  return (
                    <button
                      key={sk.id}
                      type="button"
                      className={`skill-item-btn ${active ? 'active' : ''}`}
                      onClick={() => setSelectedSkillId(sk.id)}
                    >
                      <div className="si-top">
                        <span className="si-name">{sk.name}</span>
                        <span className="si-ver">v{sk.version}</span>
                      </div>
                      <div className="si-desc">{sk.description}</div>
                      <div className="si-meta">
                        <span style={{ color: tm.accent }}>{tm.emoji} {tm.label}</span>
                        <span className="si-slug">{sk.slug}</span>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="skill-preview-col">
                {activeSkill ? (
                  <>
                    <div className="sp-head">
                      <div>
                        <div className="sp-title">{activeSkill.name}</div>
                        <div className="sp-path">{activeSkill.filePath || `data/skills/${activeSkill.slug}/SKILL.md`}</div>
                      </div>
                      <div className="sp-actions">
                        <button
                          type="button"
                          className="ghost-btn-xs"
                          onClick={() => copyText(activeSkill.id, activeSkill.markdown)}
                        >
                          {copiedKey === activeSkill.id ? <Check size={11} /> : <Copy size={11} />}
                          <span>{copiedKey === activeSkill.id ? '已复制' : '复制 SKILL.md'}</span>
                        </button>
                        <button
                          type="button"
                          className="icon-btn-bare"
                          title="删除技能"
                          onClick={() => void onDeleteSkill(activeSkill.id)}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                    {activeSkill.triggers.length > 0 && (
                      <div className="mem-tags">
                        {activeSkill.triggers.map((tr) => (
                          <span key={tr} className="mem-tag">
                            触发：{tr}
                          </span>
                        ))}
                      </div>
                    )}
                    <div className="markdown-body skill-md-body">
                      <MarkdownMath>
                        {activeSkill.markdown.replace(/^---[\s\S]*?---\s*/, '')}
                      </MarkdownMath>
                    </div>
                  </>
                ) : (
                  <div className="ms-empty">暂无技能卡片，点击「定时调度 → 立即执行今日更新」让 Agent 自动提炼。</div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
  );

  if (inline) return innerContent;
  return (
    <div className="modal-backdrop" onClick={onClose}>
      {innerContent}
    </div>
  );
};
