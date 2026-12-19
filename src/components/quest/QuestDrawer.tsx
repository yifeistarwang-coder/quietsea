import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  ArrowUp,
  ChevronRight,
  ChevronDown,
  Copy,
  Check,
  Loader2,
  RotateCcw,
  Square,
  GitMerge,
  CheckCircle2,
  Award,
  Sparkles,
  Search,
  AlertTriangle,
  Trash2,
  Lightbulb,
  BookOpenCheck,
  ArrowRight,
  Plus,
  FileText,
} from 'lucide-react';
import { MarkdownMath } from '../ui/MarkdownMath';
import { CustomSelect } from '../ui/CustomSelect';
import { ModelSelect } from '../ui/ModelSelect';
import { deriveQuestTitle } from '../../utils/questMeta';
import type {
  AgentId,
  AgentInfo,
  DocumentMeta,
  ExploreMode,
  QuestChatMessage,
  SideQuest,
  TaskTrack,
} from '../../types';
import { AGENT_CREATURE_META, TRACK_MECHANISM_META } from '../../types';

export { deriveQuestTitle };

interface QuestDrawerProps {
  quest: SideQuest | null;
  agents: AgentInfo[];
  documents?: DocumentMeta[];
  uploadingDoc?: boolean;
  track?: TaskTrack;
  mainlineTitle?: string;
  stepTitle?: string;
  inline?: boolean;
  showClose?: boolean;
  onBack?: () => void;
  backLabel?: string;
  onClose: () => void;
  onCancel: (id: string) => void;
  onRetry: (id: string, agent: AgentId, model?: string) => void;
  onDelete?: (id: string) => Promise<void> | void;
  onUploadDoc?: (file: File) => Promise<DocumentMeta | null>;
  onOpenDoc?: (docId: string, page?: number) => void;
  onAnswer: (id: string, optionIndex: number) => Promise<{
    correct: boolean;
    explanation: string;
    correctIndex?: number;
    reward?: { xp: number; pearls: number; firstTry?: boolean; newlyUnlockedCreatures?: string[] } | null;
  } | null>;
  onHint: (id: string) => Promise<string | null>;
  onExplain: (id: string, optionIndex?: number) => Promise<string | null>;
  onMerge?: (id: string, note: string) => Promise<void>;
  onRecall?: (id: string, recall: string) => Promise<{
    evaluation: {
      score: number;
      masteryLevel: 'weak' | 'partial' | 'solid';
      understood: string[];
      misconceptions: string[];
      feedback: string;
      nextReviewDays: number;
    };
    recordedMisconception?: boolean;
  } | null>;
  onExploreNow?: (id: string) => Promise<void>;
  onSendMessage?: (id: string, message: string, agent: AgentId, mode: ExploreMode, docIds?: string[], model?: string) => Promise<void>;
}

const STATUS_LABEL: Record<SideQuest['status'], string> = {
  parked: '已暂存',
  queued: '准备中',
  working: '思考中',
  tool_use: '查证中',
  waiting_challenge: '待验收',
  mastered: '已掌握',
  error: '异常',
  cancelled: '已取消',
};

const MASTERY_LABEL = {
  unverified: '未验证',
  weak: '仍薄弱',
  partial: '初步掌握',
  solid: '牢固掌握',
};

const VERDICT_META = {
  essential: { badge: '必须现在懂', desc: '直接影响当前主线理解，已给出最小解释' },
  defer: { badge: '可推迟', desc: '已静默转入后台整理，不打断主线专注' },
  park: { badge: '已拦截暂存', desc: '偏离当前主线目标，暂存在这里稍后再看' },
} as const;

const LONG_PROMPT_THRESHOLD = 90;

function formatClock(ts?: number): string {
  if (!ts) return '';
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function formatDuration(ms?: number): string {
  if (!ms) return '';
  const s = ms / 1000;
  if (s >= 60) {
    const m = Math.floor(s / 60);
    const rem = Math.round(s % 60);
    return `${m}m ${rem}s`;
  }
  return `${s.toFixed(1)}s`;
}

export const QuestDrawer: React.FC<QuestDrawerProps> = ({
  quest,
  agents,
  documents = [],
  uploadingDoc = false,
  track,
  mainlineTitle,
  stepTitle,
  inline = false,
  showClose = false,
  onBack,
  backLabel = '返回主脑',
  onClose,
  onCancel,
  onRetry,
  onDelete,
  onUploadDoc,
  onOpenDoc,
  onAnswer,
  onHint,
  onExplain,
  onMerge,
  onRecall,
  onExploreNow,
  onSendMessage,
}) => {
  const [composerText, setComposerText] = useState('');
  const [composerAgent, setComposerAgent] = useState<AgentId>('pi');
  const [composerModel, setComposerModel] = useState('');
  const [composerMode, setComposerMode] = useState<ExploreMode>('knowledge');
  const [sending, setSending] = useState(false);
  const [pendingDocIds, setPendingDocIds] = useState<string[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Per-message collapsible trace & collapsible long initial prompt
  const [expandedTraceIds, setExpandedTraceIds] = useState<Record<string, boolean>>({});
  const [promptExpanded, setPromptExpanded] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Clean focused tool panels (verify = quiz/recall, merge = write back to mainline)
  const [activeTool, setActiveTool] = useState<'none' | 'verify' | 'merge'>('none');
  const [verifyTab, setVerifyTab] = useState<'quiz' | 'recall'>('quiz');
  const [recallText, setRecallText] = useState('');
  const [gradingRecall, setGradingRecall] = useState(false);
  const [mergeNote, setMergeNote] = useState('');
  const [merging, setMerging] = useState(false);

  // Quick multiple-choice quiz state
  const [quizBusy, setQuizBusy] = useState(false);
  const [quizHint, setQuizHint] = useState<string | null>(null);
  const [loadingHint, setLoadingHint] = useState(false);
  const [quizFeedback, setQuizFeedback] = useState<{
    correct: boolean;
    explanation: string;
    selectedIndex: number;
  } | null>(null);
  const [explainBusy, setExplainBusy] = useState(false);
  const [explainText, setExplainText] = useState<string | null>(null);

  // Inline 2-step delete confirmation
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const threadEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const prevMsgCountRef = useRef<number>(0);

  // Build unified multi-turn thread (seamlessly upgrades legacy quests!)
  const threadMessages = useMemo<QuestChatMessage[]>(() => {
    if (!quest) return [];
    if (Array.isArray(quest.messages) && quest.messages.length > 0) {
      return quest.messages;
    }
    const items: QuestChatMessage[] = [
      {
        id: `${quest.id}-u0`,
        role: 'user',
        text: quest.question,
        ts: quest.createdAt,
      },
    ];
    if (quest.markdownResult) {
      items.push({
        id: `${quest.id}-a0`,
        role: 'assistant',
        text: quest.markdownResult,
        ts: quest.finishedAt || quest.createdAt,
        agent: quest.agent,
        model: quest.model,
        durationMs: quest.durationMs,
        commandPreview: quest.commandPreview,
        events: quest.events,
      });
    }
    return items;
  }, [quest]);

  useEffect(() => {
    if (!quest) return;
    setComposerAgent(quest.agent);
    setComposerModel(quest.selectedModel || '');
    setComposerMode(quest.mode || 'knowledge');
    setActiveTool(quest.answerAction === 'review' && !quest.recallHistory?.length ? 'verify' : 'none');
    setVerifyTab(quest.challenge && !quest.challengeAnsweredCorrectly ? 'quiz' : 'recall');
    setRecallText('');
    setMergeNote(quest.mergeNote || quest.takeaways?.[0] || '');
    setExpandedTraceIds({});
    setPromptExpanded(false);
    setQuizHint(quest.challengeHintsUsed ? quest.challenge?.hint || null : null);
    setQuizFeedback(
      quest.challenge && typeof quest.selectedOptionIndex === 'number' && typeof quest.challengeAnsweredCorrectly === 'boolean'
        ? {
            correct: quest.challengeAnsweredCorrectly,
            explanation: quest.challenge.explanation,
            selectedIndex: quest.selectedOptionIndex,
          }
        : null,
    );
    setExplainText(quest.explainReply || null);
    setConfirmDelete(false);
    prevMsgCountRef.current = threadMessages.length;
    scrollContainerRef.current?.scrollTo({ top: 0 });
  }, [quest?.id]);

  // Only auto-scroll to bottom when a NEW follow-up message arrives (not on initial quest open)
  useEffect(() => {
    if (activeTool !== 'none') return;
    if (threadMessages.length > prevMsgCountRef.current || quest?.chatBusy) {
      window.setTimeout(() => {
        threadEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
      }, 60);
    }
    prevMsgCountRef.current = threadMessages.length;
  }, [threadMessages.length, quest?.chatBusy, activeTool]);

  if (!quest) return null;

  const meta = AGENT_CREATURE_META[quest.agent];
  const resolvedTrack: TaskTrack = track || quest.track || 'study';
  const mech = TRACK_MECHANISM_META[resolvedTrack];
  const displayTitle = deriveQuestTitle(quest.question, 52);
  const isRunning = quest.status === 'queued' || quest.status === 'working' || quest.status === 'tool_use';
  const isBusy = isRunning || Boolean(quest.chatBusy) || sending;
  const isVerified = Boolean(
    quest.challengeAnsweredCorrectly || quest.masteryLevel === 'solid' || quest.status === 'mastered',
  );
  const hasQuiz = Boolean(quest.challenge && quest.challenge.options?.length > 0);
  const canVerify = Boolean(quest.markdownResult && (hasQuiz || onRecall));
  const canMerge = Boolean(quest.markdownResult && onMerge);
  const primaryAction: 'verify' | 'merge' | 'none' = !quest.markdownResult
    ? 'none'
    : !isVerified && canVerify
    ? 'verify'
    : !quest.merged && canMerge
    ? 'merge'
    : 'none';

  const openVerify = () => {
    setVerifyTab(hasQuiz && !quest.challengeAnsweredCorrectly ? 'quiz' : onRecall ? 'recall' : 'quiz');
    setActiveTool((t) => (t === 'verify' ? 'none' : 'verify'));
  };

  const toggleTrace = (id: string) => {
    setExpandedTraceIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleCopy = (id: string, text: string) => {
    void navigator.clipboard?.writeText(text);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1600);
  };

  const handleSend = async () => {
    const clean = composerText.trim();
    if (!clean || !onSendMessage || isBusy) return;
    setSending(true);
    setComposerText('');
    const attached = pendingDocIds.slice();
    setPendingDocIds([]);
    setActiveTool('none');
    try {
      await onSendMessage(
        quest.id,
        clean,
        composerAgent,
        composerMode,
        attached.length ? attached : undefined,
        composerModel || undefined,
      );
    } finally {
      setSending(false);
    }
  };

  const handleUploadFiles = async (files: FileList | null) => {
    if (!files || !onUploadDoc) return;
    for (const file of Array.from(files).slice(0, 3)) {
      const doc = await onUploadDoc(file);
      if (doc) setPendingDocIds((prev) => (prev.includes(doc.id) ? prev : [...prev, doc.id]));
    }
  };

  const handleMergeSubmit = async () => {
    if (!onMerge || merging) return;
    setMerging(true);
    try {
      await onMerge(quest.id, mergeNote.trim() || quest.takeaways?.[0] || displayTitle);
      setActiveTool('none');
    } finally {
      setMerging(false);
    }
  };

  const handleQuizSelect = async (idx: number) => {
    if (quizBusy || !quest.challenge) return;
    setQuizBusy(true);
    try {
      const res = await onAnswer(quest.id, idx);
      if (res) {
        setQuizFeedback({
          correct: res.correct,
          explanation: res.explanation,
          selectedIndex: idx,
        });
      }
    } finally {
      setQuizBusy(false);
    }
  };

  const handleRequestHint = async () => {
    if (loadingHint || quizHint) return;
    setLoadingHint(true);
    try {
      const hint = await onHint(quest.id);
      if (hint) setQuizHint(hint);
    } finally {
      setLoadingHint(false);
    }
  };

  const handleRequestExplain = async () => {
    if (explainBusy) return;
    setExplainBusy(true);
    try {
      const reply = await onExplain(quest.id, quizFeedback?.selectedIndex);
      if (reply) setExplainText(reply);
    } finally {
      setExplainBusy(false);
    }
  };

  const handleDeleteClick = async () => {
    if (!onDelete || deleting) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      window.setTimeout(() => setConfirmDelete(false), 4000);
      return;
    }
    setDeleting(true);
    try {
      await onDelete(quest.id);
    } finally {
      setDeleting(false);
      setConfirmDelete(false);
    }
  };

  const composerAgentInfo = agents.find((a) => a.id === composerAgent);
  const composerDefaultHint = composerAgentInfo?.selectedModel || composerAgentInfo?.defaultModel;
  const handleSelectComposerAgent = (nextAgent: AgentId) => {
    setComposerAgent(nextAgent);
    setComposerModel(nextAgent === quest.agent ? quest.selectedModel || '' : '');
  };
  const latestEval = quest.recallHistory?.[0];
  const hasTakeaways = Array.isArray(quest.takeaways) && quest.takeaways.length > 0;
  const verdictMeta = quest.verdict ? VERDICT_META[quest.verdict] : null;
  const showComposer = Boolean(onSendMessage && activeTool !== 'verify' && quest.status !== 'parked');

  return (
    <aside className={inline ? 'qt-shell surface-card' : 'quest-drawer glass qt-shell'}>
      {/* Focused Header: readable title, context pills, single clear primary CTA */}
      <header className="qt-header">
        <div className="qt-header-left">
          {onBack && (
            <button type="button" className="drawer-back-btn" onClick={onBack}>
              ← {backLabel}
            </button>
          )}
          <div className="qt-title-line">
            <h3 className="qt-title" title={quest.question}>
              {displayTitle}
            </h3>
          </div>
          <div className="qt-meta-line">
            <span className={`status-pill pill-${quest.merged ? 'merged' : quest.status}`}>
              {quest.merged ? '已合并' : STATUS_LABEL[quest.status]}
            </span>
            {quest.masteryLevel && quest.masteryLevel !== 'unverified' && (
              <span className={`mastery-pill m-${quest.masteryLevel}`}>
                {MASTERY_LABEL[quest.masteryLevel]}
              </span>
            )}
            {stepTitle && <span className="qt-context-chip">{stepTitle}</span>}
            {!stepTitle && mainlineTitle && <span className="qt-context-chip">{mainlineTitle}</span>}
            {(quest.docIds || []).map((did) => {
              const doc = documents.find((d) => d.id === did);
              return doc ? (
                <button
                  key={did}
                  type="button"
                  className="doc-chip compact qt-doc-chip"
                  onClick={() => onOpenDoc?.(doc.id, quest.focusPage)}
                  title={`${doc.title}（${doc.pageCount} 页）`}
                >
                  <FileText size={10} />
                  <span className="doc-chip-name">{doc.name}</span>
                  <small>{quest.focusPage ? `p.${quest.focusPage}` : `${doc.pageCount}p`}</small>
                </button>
              ) : null;
            })}
            <span className="qt-meta-dim">
              {meta.emoji} {meta.name} · {quest.mode === 'readonly' ? '只读查证' : '知识探索'}
            </span>
            {quest.delegatedBy && <span className="delegated-chip">主脑派发</span>}
          </div>
        </div>

        <div className="qt-header-actions">
          {canVerify && (
            <button
              type="button"
              className={`qt-head-btn ${activeTool === 'verify' ? 'active' : ''} ${
                primaryAction === 'verify' && activeTool === 'none' ? 'is-primary' : ''
              }`}
              onClick={openVerify}
              title="通过快测题或闭卷复述检验掌握度"
            >
              <Award size={13} />
              <span>{isVerified ? '再验收' : '验收'}</span>
            </button>
          )}
          {canMerge && (
            <button
              type="button"
              className={`qt-head-btn ${activeTool === 'merge' ? 'active' : ''} ${
                primaryAction === 'merge' && activeTool === 'none' ? 'is-primary' : ''
              }`}
              onClick={() => setActiveTool((t) => (t === 'merge' ? 'none' : 'merge'))}
              title={mech.merge}
            >
              <GitMerge size={13} />
              <span>{quest.merged ? '已合并' : '合并'}</span>
            </button>
          )}
          {onDelete && (
            <button
              type="button"
              className={`qt-head-btn icon-only ${confirmDelete ? 'is-danger-confirm' : 'is-subtle'}`}
              disabled={deleting}
              onClick={() => void handleDeleteClick()}
              title={confirmDelete ? '再次点击确认删除该探索任务' : '删除该探索任务'}
              aria-label={confirmDelete ? '确认删除' : '删除任务'}
            >
              {deleting ? (
                <Loader2 size={13} className="spin" />
              ) : (
                <>
                  <Trash2 size={13} />
                  {confirmDelete && <span>确认?</span>}
                </>
              )}
            </button>
          )}
          {(!inline || showClose) && (
            <button type="button" className="icon-btn-sm" onClick={onClose} aria-label="关闭抽屉">
              <X size={15} />
            </button>
          )}
        </div>
      </header>

      {/* Scrollable Body: Summary → Decision → Full Report */}
      <div className="qt-scroll" ref={scrollContainerRef}>
        {/* Optional verdict strip */}
        {verdictMeta && quest.verdict && (
          <div className={`verdict-banner v-${quest.verdict}`}>
            <div className="vb-head">
              <span>守门员判定：{verdictMeta.badge}</span>
              <span className="vb-sub">{verdictMeta.desc}</span>
            </div>
            {quest.verdictReason && <div className="vb-reason">{quest.verdictReason}</div>}
          </div>
        )}

        {/* ===== Focused Verification View (hides report so recall is genuine) ===== */}
        {activeTool === 'verify' ? (
          <section className="drawer-section recall-card qt-verify-panel">
            <div className="challenge-head">
              <div className="section-head">
                <Award size={15} className="gold-icon" />
                <span>知识验收 · {mech.verify}</span>
              </div>
              <button type="button" className="ghost-btn-xs" onClick={() => setActiveTool('none')}>
                返回报告
              </button>
            </div>

            {hasQuiz && onRecall && (
              <div className="qt-verify-tabs" role="tablist" aria-label="选择验收方式">
                <button
                  type="button"
                  role="tab"
                  aria-selected={verifyTab === 'quiz'}
                  className={`mini-pill ${verifyTab === 'quiz' ? 'active' : ''}`}
                  onClick={() => setVerifyTab('quiz')}
                >
                  快测选择题
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={verifyTab === 'recall'}
                  className={`mini-pill ${verifyTab === 'recall' ? 'active' : ''}`}
                  onClick={() => setVerifyTab('recall')}
                >
                  闭卷复述
                </button>
              </div>
            )}

            {verifyTab === 'quiz' && quest.challenge ? (
              <div className="qt-quiz-body">
                <div className="recall-hidden-note">已隐藏报告正文，用一道核心题快速核验理解</div>
                <div className="qt-quiz-q">{quest.challenge.question}</div>
                <div className="qt-quiz-options">
                  {quest.challenge.options.map((opt, idx) => {
                    const chosen = quizFeedback?.selectedIndex === idx;
                    const isRightOpt = idx === quest.challenge?.correctIndex;
                    const tone = quizFeedback
                      ? isRightOpt
                        ? 'is-correct'
                        : chosen && !quizFeedback.correct
                        ? 'is-wrong'
                        : 'is-muted'
                      : '';
                    return (
                      <button
                        key={idx}
                        type="button"
                        disabled={quizBusy}
                        className={`qt-quiz-opt ${tone}`}
                        onClick={() => void handleQuizSelect(idx)}
                      >
                        <span className="qt-opt-key">{String.fromCharCode(65 + idx)}</span>
                        <span className="qt-opt-text">{opt}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="qt-quiz-tools">
                  {!quizFeedback?.correct && (
                    <button
                      type="button"
                      className="ghost-btn-xs"
                      disabled={loadingHint || Boolean(quizHint)}
                      onClick={() => void handleRequestHint()}
                    >
                      <Lightbulb size={12} />
                      <span>{loadingHint ? '加载提示…' : quizHint ? '已显示提示' : '查看提示'}</span>
                    </button>
                  )}
                  {quizFeedback && (
                    <button
                      type="button"
                      className="ghost-btn-xs"
                      disabled={explainBusy}
                      onClick={() => void handleRequestExplain()}
                    >
                      {explainBusy ? <Loader2 size={12} className="spin" /> : <Sparkles size={12} />}
                      <span>{explainBusy ? 'AI 讲解中…' : 'AI 讲透这题'}</span>
                    </button>
                  )}
                  {quizFeedback?.correct && !quest.merged && canMerge && (
                    <button
                      type="button"
                      className="primary-btn-sm ml-auto"
                      onClick={() => setActiveTool('merge')}
                    >
                      <GitMerge size={13} />
                      <span>下一步：{mech.merge}</span>
                    </button>
                  )}
                </div>

                {quizHint && (
                  <div className="qt-quiz-hint">
                    <strong>提示：</strong>{quizHint}
                  </div>
                )}

                {quizFeedback && (
                  <div className={`qt-quiz-feedback ${quizFeedback.correct ? 'ok' : 'warn'}`}>
                    <strong>{quizFeedback.correct ? '回答正确，验收通过！' : '还差一点，再想想看'}</strong>
                    <p>{quizFeedback.explanation}</p>
                  </div>
                )}

                {explainText && (
                  <div className="qt-quiz-explain markdown-body">
                    <div className="qt-explain-label">AI 补充讲解</div>
                    <MarkdownMath>{explainText}</MarkdownMath>
                  </div>
                )}
              </div>
            ) : onRecall ? (
              <div className="qt-recall-body">
                <div className="recall-hidden-note">已隐藏对话与结论卡，请用自己的话复述核心要点</div>
                <textarea
                  rows={5}
                  className="clean-textarea"
                  placeholder="像讲给同学听一样复述核心机制、前提条件或关键权衡…"
                  value={recallText}
                  onChange={(e) => setRecallText(e.target.value)}
                />
                <div className="challenge-actions">
                  <button
                    type="button"
                    className="primary-btn-sm"
                    disabled={gradingRecall || recallText.trim().length < 6}
                    onClick={async () => {
                      setGradingRecall(true);
                      try {
                        const res = await onRecall(quest.id, recallText.trim());
                        if (res) {
                          setRecallText('');
                          setActiveTool('none');
                        }
                      } finally {
                        setGradingRecall(false);
                      }
                    }}
                  >
                    {gradingRecall ? <Loader2 size={13} className="spin" /> : <CheckCircle2 size={13} />}
                    <span>{gradingRecall ? '诊断中…' : '提交 AI 诊断'}</span>
                  </button>
                </div>
              </div>
            ) : null}
          </section>
        ) : (
          <>
            {/* Optional inline Merge Panel */}
            {activeTool === 'merge' && onMerge && (
              <section className={`drawer-section merge-card ${quest.merged ? 'merged' : ''}`}>
                <div className="merge-head">
                  <div className="section-head">
                    <GitMerge size={14} />
                    <span>{quest.merged ? mech.mergedLabel : mech.merge}</span>
                  </div>
                  <button type="button" className="ghost-btn-xs" onClick={() => setActiveTool('none')}>
                    收起
                  </button>
                </div>
                {quest.merged ? (
                  <div className="merge-done-body">
                    <div className="merge-done-note">{quest.mergeNote}</div>
                    <div className="merge-done-hint">已回写至父主线步骤笔记并同步至 MEMORY.md。</div>
                  </div>
                ) : (
                  <div className="merge-form">
                    <p className="merge-desc">提炼一句结论合并回主线步骤笔记，并写入长期记忆库。</p>
                    <div className="merge-input-row">
                      <input
                        type="text"
                        className="merge-note-input"
                        value={mergeNote}
                        onChange={(e) => setMergeNote(e.target.value)}
                        placeholder="一句话总结最终结论…"
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void handleMergeSubmit();
                        }}
                      />
                      <button
                        type="button"
                        className="primary-btn-sm merge-btn"
                        disabled={merging}
                        onClick={() => void handleMergeSubmit()}
                      >
                        {merging ? <Loader2 size={13} className="spin" /> : <GitMerge size={13} />}
                        <span>{mech.merge}</span>
                      </button>
                    </div>
                  </div>
                )}
              </section>
            )}

            {/* At-a-glance TL;DR card using already-generated takeaways */}
            {hasTakeaways && !isRunning && (
              <section className="qt-takeaways-card" aria-label="核心结论摘要">
                <div className="qt-tk-head">
                  <span className="qt-tk-title">
                    <BookOpenCheck size={14} />
                    <span>核心结论</span>
                  </span>
                  {primaryAction === 'verify' && (
                    <button type="button" className="qt-tk-cta" onClick={openVerify}>
                      <span>下一步：去验收</span>
                      <ArrowRight size={12} />
                    </button>
                  )}
                  {primaryAction === 'merge' && (
                    <button
                      type="button"
                      className="qt-tk-cta"
                      onClick={() => setActiveTool('merge')}
                    >
                      <span>下一步：{mech.merge}</span>
                      <ArrowRight size={12} />
                    </button>
                  )}
                </div>
                <ul className="qt-tk-list">
                  {quest.takeaways!.slice(0, 3).map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </section>
            )}

            {/* Latest Recall Evaluation Summary inside thread */}
            {latestEval && (
              <div className={`recall-result m-${latestEval.masteryLevel}`}>
                <div className="rr-head">
                  <span>
                    闭卷复述：{latestEval.score} 分 · {MASTERY_LABEL[latestEval.masteryLevel]}
                  </span>
                  <span className="rr-review">建议 {latestEval.nextReviewDays} 天后复习</span>
                </div>
                <div className="markdown-body rr-feedback">
                  <MarkdownMath>{latestEval.feedback}</MarkdownMath>
                </div>
                {latestEval.misconceptions.length > 0 && (
                  <div className="rr-list warn">
                    <strong>需补缺口（已记入记忆）：</strong>
                    {latestEval.misconceptions.join('；')}
                  </div>
                )}
              </div>
            )}

            {/* Full Exploration Report / Follow-up Thread */}
            <div className="qt-thread">
              {threadMessages.map((msg, idx) => {
                if (msg.role === 'user') {
                  const isLongInitial =
                    idx === 0 && msg.text.trim().length > LONG_PROMPT_THRESHOLD;
                  if (isLongInitial) {
                    return (
                      <div key={msg.id} className="qt-prompt-fold">
                        <button
                          type="button"
                          className="qt-prompt-toggle"
                          onClick={() => setPromptExpanded((v) => !v)}
                        >
                          {promptExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                          <span>查看完整提问要求（{msg.text.trim().length} 字）</span>
                        </button>
                        {promptExpanded && <div className="qt-prompt-full">{msg.text}</div>}
                      </div>
                    );
                  }
                  return (
                    <div key={msg.id} className="qt-user-row">
                      <div className="qt-user-bubble">{msg.text}</div>
                    </div>
                  );
                }

                const msgEvents = msg.events || [];
                const toolEvents = msgEvents.filter((e) => e.kind === 'tool');
                const traceOpen = Boolean(expandedTraceIds[msg.id]);
                const dur = formatDuration(msg.durationMs);
                const traceSummary = dur
                  ? `工作了 ${dur}${toolEvents.length ? ` · 调用了 ${toolEvents.length} 个工具` : ''}`
                  : msgEvents.length
                  ? `查看执行过程（${msgEvents.length}）`
                  : '';
                const agentInfo = msg.agent ? AGENT_CREATURE_META[msg.agent] : meta;

                return (
                  <div key={msg.id} className={`qt-assistant-turn ${msg.isError ? 'is-error' : ''}`}>
                    {traceSummary && (
                      <button
                        type="button"
                        className="qt-trace-toggle"
                        onClick={() => toggleTrace(msg.id)}
                      >
                        {traceOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                        <span>{traceSummary}</span>
                      </button>
                    )}

                    {traceOpen && (
                      <div className="qt-trace-body">
                        {msg.commandPreview && (
                          <code className="cmd-preview">$ {msg.commandPreview}</code>
                        )}
                        {msgEvents.map((ev) => (
                          <div key={ev.id} className={`event-item ev-${ev.kind}`}>
                            <div className="ev-dot" />
                            <div className="ev-body">
                              <div className="ev-title">{ev.title}</div>
                              {ev.detail && <div className="ev-detail">{ev.detail}</div>}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="markdown-body qt-md">
                      <MarkdownMath>{msg.text}</MarkdownMath>
                    </div>

                    <div className="qt-turn-foot">
                      <button
                        type="button"
                        className="qt-foot-icon"
                        title="复制本条回复"
                        onClick={() => handleCopy(msg.id, msg.text)}
                      >
                        {copiedId === msg.id ? <Check size={12} /> : <Copy size={12} />}
                      </button>
                      <span className="qt-foot-meta">
                        {agentInfo.emoji} {agentInfo.name}
                        {msg.model ? ` · ${msg.model}` : ''}
                        {msg.ts ? ` · ${formatClock(msg.ts)}` : ''}
                      </span>
                    </div>
                  </div>
                );
              })}

              {/* Parked curiosity callout */}
              {quest.status === 'parked' && (
                <div className="parked-box">
                  <p className="parked-desc">
                    这个问题已先拦截至暂存箱，未占用当前主线时间。主线告一段落后，随时可展开探索。
                  </p>
                  {onExploreNow && (
                    <button
                      type="button"
                      className="primary-btn-sm"
                      onClick={() => void onExploreNow(quest.id)}
                    >
                      <Sparkles size={13} />
                      <span>现在展开探索</span>
                    </button>
                  )}
                </div>
              )}

              {/* Live running indicator right inside the thread */}
              {isBusy && (
                <div className="qt-working-row">
                  <Loader2 size={14} className="spin" />
                  <span>
                    {quest.status === 'tool_use'
                      ? `正在调用工具：${quest.toolName || '只读工具'}…`
                      : quest.thinkingPreview || `${meta.name} 正在思考并整理回复…`}
                  </span>
                  {isRunning && (
                    <button
                      type="button"
                      className="danger-btn-xs ml-auto"
                      onClick={() => onCancel(quest.id)}
                    >
                      <Square size={10} />
                      <span>停止</span>
                    </button>
                  )}
                </div>
              )}

              {/* Initial task error recovery */}
              {quest.status === 'error' && (
                <div className="error-banner">
                  <div className="error-banner-head">
                    <AlertTriangle size={14} />
                    <span>{quest.errorMessage || '执行异常，可以重试或切换伙伴'}</span>
                  </div>
                  <div className="retry-row">
                    <CustomSelect
                      ariaLabel="切换重试伙伴"
                      value={composerAgent}
                      onChange={(val) => handleSelectComposerAgent(val as AgentId)}
                      options={agents.map((a) => ({
                        value: a.id,
                        label: `${a.emoji} ${a.name}`,
                        disabled: !a.available,
                      }))}
                    />
                    <ModelSelect
                      compact
                      ariaLabel="切换重试模型"
                      value={composerModel}
                      models={composerAgentInfo?.models}
                      defaultLabel={composerAgentInfo?.selectedModel ? '跟随全局默认' : 'CLI 默认'}
                      defaultHint={composerDefaultHint}
                      onChange={setComposerModel}
                    />
                    <button
                      type="button"
                      className="primary-btn-sm"
                      onClick={() => onRetry(quest.id, composerAgent, composerModel || undefined)}
                    >
                      <RotateCcw size={12} />
                      <span>重试</span>
                    </button>
                  </div>
                </div>
              )}

              <div ref={threadEndRef} />
            </div>
          </>
        )}
      </div>

      {/* Quiet, compact secondary follow-up composer */}
      {showComposer && (
        <div className="qt-composer-wrap is-quiet">
          <div className="qt-composer">
            {pendingDocIds.length > 0 && (
              <div className="composer-doc-strip">
                {pendingDocIds.map((did) => {
                  const d = documents.find((item) => item.id === did);
                  if (!d) return null;
                  return (
                    <span key={did} className="doc-chip compact">
                      <FileText size={10} />
                      <span className="doc-chip-name">{d.name}</span>
                      <button
                        type="button"
                        className="doc-chip-x"
                        aria-label={`移除 ${d.name}`}
                        onClick={() => setPendingDocIds((prev) => prev.filter((id) => id !== did))}
                      >
                        <X size={10} />
                      </button>
                    </span>
                  );
                })}
              </div>
            )}
            <textarea
              ref={textareaRef}
              rows={1}
              className="qt-composer-input"
              placeholder="还有疑问？继续追问…（Enter 发送，Shift+Enter 换行）"
              value={composerText}
              onChange={(e) => setComposerText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void handleSend();
                }
              }}
            />
            <div className="qt-composer-bar">
              <div className="qt-composer-left">
                {onUploadDoc && (
                  <>
                    <input
                      ref={fileInputRef}
                      type="file"
                      hidden
                      accept=".pdf,.md,.markdown,.txt,.tex,.rst,.csv,.json,.py,.cu,.cuh,.cpp,.c,.h,.ts,.tsx,.js,.mjs,.yml,.yaml"
                      onChange={(e) => {
                        void handleUploadFiles(e.target.files);
                        e.target.value = '';
                      }}
                    />
                    <button
                      type="button"
                      className="attach-plus-btn sm"
                      disabled={uploadingDoc}
                      onClick={() => fileInputRef.current?.click()}
                      title="上传 PDF 或参考文档"
                      aria-label="上传 PDF 或文档"
                    >
                      {uploadingDoc ? <Loader2 size={12} className="spin" /> : <Plus size={14} strokeWidth={2.2} />}
                    </button>
                  </>
                )}
                <CustomSelect
                  ariaLabel="选择回复伙伴"
                  placement="top"
                  value={composerAgent}
                  onChange={(val) => handleSelectComposerAgent(val as AgentId)}
                  options={agents.map((a) => ({
                    value: a.id,
                    label: `${a.emoji} ${a.name}`,
                    disabled: !a.available,
                  }))}
                />
                <ModelSelect
                  compact
                  placement="top"
                  ariaLabel="选择回复模型"
                  value={composerModel}
                  models={composerAgentInfo?.models}
                  defaultLabel={composerAgentInfo?.selectedModel ? '跟随全局默认' : 'CLI 默认'}
                  defaultHint={composerDefaultHint}
                  onChange={setComposerModel}
                />
                <button
                  type="button"
                  className={`mode-chip ${composerMode === 'readonly' ? 'on' : ''}`}
                  onClick={() => setComposerMode((m) => (m === 'readonly' ? 'knowledge' : 'readonly'))}
                  title="只读模式允许检查本地项目文件"
                >
                  <Search size={11} />
                  <span>{composerMode === 'readonly' ? '只读' : '知识'}</span>
                </button>
              </div>
              <button
                type="button"
                className="qt-send-circle"
                disabled={isBusy || !composerText.trim()}
                onClick={() => void handleSend()}
                aria-label="发送追问"
              >
                {isBusy ? <Loader2 size={14} className="spin" /> : <ArrowUp size={15} strokeWidth={2.5} />}
              </button>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
};
