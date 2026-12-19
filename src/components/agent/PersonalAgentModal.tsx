import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  Send,
  Settings2,
  Code2,
  MessageSquare,
  Loader2,
  Copy,
  Check,
  Trash2,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Brain,
  Lightbulb,
  Target,
  Plus,
  FileText,
} from 'lucide-react';
import { AnswerActions } from './AnswerActions';
import { QuoteSelection, UserMessage, withQuote } from './ChatQuote';
import { MarkdownMath } from '../ui/MarkdownMath';
import { ModelSelect } from '../ui/ModelSelect';
import type {
  AgentId,
  AgentInfo,
  BotBackend,
  BotMessage,
  DocumentMeta,
  MainlineGoal,
  PersonalAgentConfig,
  SideQuest,
} from '../../types';
import { AGENT_CREATURE_META, TRACK_META } from '../../types';

interface PersonalAgentModalProps {
  open: boolean;
  inline?: boolean;
  fullPage?: boolean;
  onClose: () => void;
  bot: PersonalAgentConfig;
  messages: BotMessage[];
  legacyMessages: BotMessage[];
  agents: AgentInfo[];
  quests: SideQuest[];
  documents?: DocumentMeta[];
  uploadingDoc?: boolean;
  activeMainline: MainlineGoal | null;
  memoriesCount: number;
  skillsCount: number;
  sending: boolean;
  onSendChat: (message: string, allowDispatch: boolean, docIds?: string[]) => Promise<void>;
  onUploadDoc?: (file: File) => Promise<DocumentMeta | null>;
  onOpenDoc?: (docId: string, page?: number) => void;
  onSaveConfig: (patch: Partial<PersonalAgentConfig> & { apiKey?: string; clearApiKey?: boolean }) => Promise<void>;
  onClearChat: () => Promise<void>;
  onReturn: () => void;
  onPark: (text:string) => Promise<boolean>;
  onOpenQuest: (questId: string) => void;
  onOpenArchive?: () => void;
  onOpenExplore?: () => void;
  onJumpCapture?: () => void;
}

const AVATAR_PRESETS = ['🐋', '🧭', '🪼', '🦉', '🤖', '🌊'];

const STARTER_PROMPTS = ['把这一步拆成一个五分钟能完成的动作。','给我一道自测题，先不要给答案。','我聊偏了，帮我回到当前步骤。'];

export const PersonalAgentModal: React.FC<PersonalAgentModalProps> = ({
  open,
  inline = false,
  fullPage = false,
  onClose,
  bot,
  messages, legacyMessages,
  agents,
  quests,
  documents = [],
  uploadingDoc = false,
  activeMainline,
  memoriesCount,
  skillsCount,
  sending,
  onSendChat,
  onUploadDoc,
  onOpenDoc,
  onSaveConfig,
  onClearChat,
  onPark,
  onReturn,
  onOpenQuest,
  onOpenArchive,
  onOpenExplore,
  onJumpCapture,
}) => {
  const [tab, setTab] = useState<'chat' | 'config' | 'api'>('chat');
  const current = activeMainline?.steps.find(s => !s.done);
  const doneSteps = activeMainline ? activeMainline.steps.filter(s => s.done).length : 0;
  const totalSteps = activeMainline?.steps.length || 0;
  const stepPct = totalSteps ? Math.round((doneSteps / totalSteps) * 100) : 0;
  const trackMeta = activeMainline ? TRACK_META[activeMainline.track || 'study'] : null;
  const mainlineDocs = documents.filter(
    (d) =>
      activeMainline &&
      ((activeMainline.documentIds || []).includes(d.id) || d.mainlineId === activeMainline.id),
  );
  const relatedQuests = quests
    .filter((q) => (activeMainline ? q.mainlineId === activeMainline.id : true))
    .slice(0, 6);
  const turns = messages.filter(m=>m.parentStepId===current?.id && m.role==='assistant').length;
  const [dismissed, setDismissed] = useState('');
  const reminder = current && turns > 0 && turns % 3 === 0 && dismissed !== current.id+':'+turns;
  const [draft, setDraft] = useState('');
  const [quote, setQuote] = useState('');
  const messagesRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [allowDispatch, setAllowDispatch] = useState(bot.autoDispatch);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [pendingDocIds, setPendingDocIds] = useState<string[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  // Config form state
  const [name, setName] = useState(bot.name);
  const [avatar, setAvatar] = useState(bot.avatar);
  const [role, setRole] = useState(bot.role);
  const [systemPrompt, setSystemPrompt] = useState(bot.systemPrompt);
  const [backend, setBackend] = useState<BotBackend>(bot.backend);
  const [cliModels, setCliModels] = useState<Partial<Record<AgentId, string>>>(bot.cliModels || {});
  const [allowedWorkers, setAllowedWorkers] = useState<AgentId[]>(bot.allowedWorkers);
  const [autoDispatch, setAutoDispatch] = useState(bot.autoDispatch);
  const [includeMemoryContext, setIncludeMemoryContext] = useState(bot.includeMemoryContext);
  const [apiBaseUrl, setApiBaseUrl] = useState(bot.apiBaseUrl || '');
  const [apiModel, setApiModel] = useState(bot.apiModel || '');
  const [apiKeyDraft, setApiKeyDraft] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setName(bot.name);
    setAvatar(bot.avatar);
    setRole(bot.role);
    setSystemPrompt(bot.systemPrompt);
    setBackend(bot.backend);
    setCliModels(bot.cliModels || {});
    setAllowedWorkers(bot.allowedWorkers);
    setAutoDispatch(bot.autoDispatch);

    setIncludeMemoryContext(bot.includeMemoryContext);
    setApiBaseUrl(bot.apiBaseUrl || '');
    setApiModel(bot.apiModel || '');
  }, [bot]);

  useEffect(() => setAllowDispatch(bot.autoDispatch), [bot.autoDispatch]);

  useEffect(() => {
    if (open && tab === 'chat') {
      window.setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
    }
  }, [open, tab, messages.length]);

  if (!open) return null;

  const copyText = (key: string, text: string) => {
    void navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey((p) => (p === key ? null : p)), 1800);
  };

  const handleChatSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!draft.trim() || sending) return;
    const msg = withQuote(quote, draft);
    setQuote('');
    const attached = pendingDocIds.slice();
    setDraft('');
    setPendingDocIds([]);
    await onSendChat(msg, allowDispatch, attached.length ? attached : undefined);
  };

  const handleFiles = async (files: FileList | null) => {
    if (!files || !onUploadDoc) return;
    for (const file of Array.from(files).slice(0, 3)) {
      const doc = await onUploadDoc(file);
      if (doc) {
        setPendingDocIds((prev) => (prev.includes(doc.id) ? prev : [...prev, doc.id]));
      }
    }
  };

  const toggleWorker = (wid: AgentId) => {
    setAllowedWorkers((prev) =>
      prev.includes(wid) ? prev.filter((x) => x !== wid) : [...prev, wid],
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveConfig({
        name,
        avatar,
        role,
        systemPrompt,
        backend,
        cliModels,
        allowedWorkers,
        autoDispatch,
        includeMemoryContext,
        apiBaseUrl,
        apiModel,
        ...(apiKeyDraft.trim() ? { apiKey: apiKeyDraft.trim() } : {}),
      });
      setApiKeyDraft('');
      setTab('chat');
    } finally {
      setSaving(false);
    }
  };

  const curlChat = `curl -X POST http://127.0.0.1:4310/api/bot/chat \\
  -H "Content-Type: application/json" \\
  -d '{"message":"帮我把当前课题的实验对比派给 OMP，把 package.json 只读核查派给 Pi","allowDispatch":true,"source":"api"}'`;

  const curlDispatch = `curl -X POST http://127.0.0.1:4310/api/bot/dispatch \\
  -H "Content-Type: application/json" \\
  -d '{"agent":"codex","mode":"readonly","question":"只读检查 src/types.ts 的接口定义","sender":"MyExternalBot"}'`;

  const curlContext = `curl http://127.0.0.1:4310/api/bot/context`;

  const backendAgentInfo = backend !== 'openai_compat' ? agents.find((a) => a.id === backend) : undefined;
  const activeBotAgentInfo = bot.backend !== 'openai_compat' ? agents.find((a) => a.id === bot.backend) : undefined;
  const activeBotModel =
    bot.backend !== 'openai_compat'
      ? bot.cliModels?.[bot.backend] || activeBotAgentInfo?.selectedModel || activeBotAgentInfo?.defaultModel
      : undefined;
  const engineLabel =
    bot.backend === 'openai_compat'
      ? bot.apiModel || '自定义 API'
      : `${AGENT_CREATURE_META[bot.backend].emoji} ${AGENT_CREATURE_META[bot.backend].name}${
          activeBotModel ? ` · ${activeBotModel.split('/').slice(-1)[0]}` : ' CLI'
        }`;

  const innerContent = (
    <div
      className={
        fullPage
          ? 'bot-page-shell'
          : inline
          ? 'page-panel bot-inline-panel surface-card'
          : 'modal-card bot-modal glass'
      }
      onClick={(e) => e.stopPropagation()}
    >
      <header className={fullPage ? 'bot-page-head' : 'modal-head'}>
        <div className="bot-head-left">
          <span className={fullPage ? 'bot-page-avatar' : 'bot-hero-avatar'}>{bot.avatar}</span>
          <div className="bot-head-copy">
            <div className="rail-eyebrow">Personal Agent · 主脑编排</div>
            <h1 className={fullPage ? 'bot-page-title' : 'modal-title'}>
              {bot.name} <span className="bot-role-sub">· {bot.role}</span>
            </h1>
          </div>
        </div>
        {fullPage ? (
          <div className="bot-page-head-actions">
            <div className="ms-tabs bot-head-tabs">
              <button
                type="button"
                className={`ms-tab ${tab === 'chat' ? 'active' : ''}`}
                onClick={() => setTab('chat')}
              >
                <MessageSquare size={14} />
                <span>主脑对话</span>
              </button>
              <button
                type="button"
                className={`ms-tab ${tab === 'config' ? 'active' : ''}`}
                onClick={() => setTab('config')}
              >
                <Settings2 size={14} />
                <span>自定义 Bot</span>
              </button>
              <button
                type="button"
                className={`ms-tab ${tab === 'api' ? 'active' : ''}`}
                onClick={() => setTab('api')}
              >
                <Code2 size={14} />
                <span>外部接口 API</span>
              </button>
            </div>
            <button type="button" className="ghost-btn-sm bot-return-btn" onClick={onReturn}>
              <ArrowLeft size={14} />
              <span>返回工作区</span>
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="icon-btn-sm"
            onClick={onClose}
            aria-label="关闭主脑 Bot 面板"
          >
            <X size={16} />
          </button>
        )}
      </header>

      {!fullPage && (
        <div className="ms-tabs">
          <button
            type="button"
            className={`ms-tab ${tab === 'chat' ? 'active' : ''}`}
            onClick={() => setTab('chat')}
          >
            <MessageSquare size={14} />
            <span>主脑对话与派发</span>
          </button>
          <button
            type="button"
            className={`ms-tab ${tab === 'config' ? 'active' : ''}`}
            onClick={() => setTab('config')}
          >
            <Settings2 size={14} />
            <span>自定义 Bot</span>
          </button>
          <button
            type="button"
            className={`ms-tab ${tab === 'api' ? 'active' : ''}`}
            onClick={() => setTab('api')}
          >
            <Code2 size={14} />
            <span>外部接口 API</span>
          </button>
        </div>
      )}

      {/* ---- Tab 1: Chat & Sub-CLI Delegation ---- */}
      {tab === 'chat' && (
        <div className={fullPage ? 'bot-page-grid' : 'bot-chat-wrap'}>
          <div
            className={`${fullPage ? 'bot-chat-wrap bot-page-main surface-card' : 'bot-chat-wrap'} ${dragOver ? 'is-dragover' : ''}`}
            onDragOver={(e) => {
              if (!onUploadDoc) return;
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              if (!onUploadDoc) return;
              e.preventDefault();
              setDragOver(false);
              void handleFiles(e.dataTransfer.files);
            }}
          >
            <div className="bot-ctx-bar">
              <span className="ctx-pill">主线：{activeMainline?.title || '未设定'}</span>
              {mainlineDocs.length > 0 && <span className="ctx-pill">文档 {mainlineDocs.length}</span>}
              <span className="ctx-pill">{memoriesCount} 条记忆</span>
              <span className="ctx-pill">{skillsCount} 个 Skill</span>
              <span className="ctx-pill">引擎：{engineLabel}</span>
              <button
                type="button"
                className="ghost-btn-xs ml-auto"
                onClick={() => {if(window.confirm('清空当前主线的聊天记录？')) { setQuote(''); void onClearChat(); }}}
                title="清空当前主线对话"
              >
                <Trash2 size={11} />
                <span>清空对话</span>
              </button>
            </div>

            {!fullPage && activeMainline && <button className="back-line" onClick={onReturn}>
              <span>{activeMainline.steps.find(s=>!s.done)?.title || '主线已完成'}</span>返回主线 ↗
            </button>}
            {reminder && !sending && <div className="refocus">
              这一步已聊了 {turns} 轮。现在能动手了吗？
              <button className="plain" onClick={onReturn}>返回主线</button>
              <button className="plain" onClick={()=>setDismissed(current.id+':'+turns)}>继续聊</button>
            </div>}
            <div className="bot-messages" ref={messagesRef}>
              <QuoteSelection container={messagesRef} onQuote={text => {
                setQuote(text);
                inputRef.current?.focus({ preventScroll: true });
              }} />
              <div className={fullPage ? 'bot-messages-inner' : ''}>
                {!!legacyMessages.length && activeMainline && <details className="old-chat">
                  <summary>旧版对话 · 未关联主线（{legacyMessages.length}）</summary>
                  {legacyMessages.map((m) => (
                    <div key={m.id} className="old-chat-item">
                      <strong>{m.role === 'user' ? '你' : bot.name}</strong>
                      <div className="markdown-body old-chat-md">
                        <MarkdownMath>{m.text}</MarkdownMath>
                      </div>
                    </div>
                  ))}
                </details>}
                {!messages.length && (
                  <div className="chat-intro">
                    <b>{current ? '这一步要做什么？' : `和 ${bot.name} 开始对话`}</b>
                    <p>
                      {current
                        ? current.description || current.title
                        : '让主脑帮你拆解当前目标、设计实验/排查方案，或自动把支线任务派发给 Pi / OMP / Codex。'}
                    </p>
                    {current?.note && <p>上次记录 · {current.note}</p>}
                  </div>
                )}
                {messages.map((m) => (
                  <div key={m.id} className={`bot-msg role-${m.role}`}>
                    <div className="bm-head">
                      <span>{m.role === 'user' ? '你 · '+(activeMainline?.steps.find(s=>s.id===m.parentStepId)?.title || '自由对话') : `${bot.avatar} ${bot.name}`}</span>
                      {m.source === 'api' && <span className="bm-api-badge">API 调用</span>}
                      {m.durationMs && (
                        <span className="bm-meta">{(m.durationMs / 1000).toFixed(1)}s</span>
                      )}
                      {m.model && <span className="bm-meta">{m.model}</span>}
                    </div>
                    {m.role === 'assistant' ? (
                      <div className="markdown-body bm-md">
                        <MarkdownMath>{m.text}</MarkdownMath>
                      </div>
                    ) : (
                      <UserMessage text={m.text} />
                    )}
                    {m.docIds && m.docIds.length > 0 && (
                      <div className="msg-doc-chips">
                        {m.docIds.map((did) => {
                          const d = documents.find((item) => item.id === did);
                          return d ? (
                            <button
                              key={did}
                              type="button"
                              className="doc-chip compact"
                              onClick={() => onOpenDoc?.(did)}
                            >
                              <FileText size={11} />
                              <span>{d.name}</span>
                            </button>
                          ) : null;
                        })}
                      </div>
                    )}

                    {m.role === 'assistant' && !m.error && activeMainline && (
                      <AnswerActions message={m} quests={quests} onOpenQuest={onOpenQuest}
                        onFollowUp={() => {
                          setQuote(m.text);
                          inputRef.current?.focus({ preventScroll: true });
                        }}
                      />
                    )}
                    {m.delegations && m.delegations.length > 0 && (
                      <div className="bm-delegations">
                        <div className="bmd-title">
                          <Sparkles size={12} />
                          <span>已自动派发 {m.delegations.length} 个子 CLI 任务：</span>
                        </div>
                        {m.delegations.map((del) => {
                          const meta = AGENT_CREATURE_META[del.agent];
                          const liveQ = quests.find((q) => q.id === del.questId);
                          const status = liveQ?.status || 'queued';
                          return (
                            <button
                              key={del.questId}
                              type="button"
                              className={`bmd-card status-${status}`}
                              onClick={() => {
                                onOpenQuest(del.questId);
                                if (!inline && !fullPage) onClose();
                              }}
                            >
                              <span className="bmd-emoji">{meta.emoji}</span>
                              <div className="bmd-body">
                                <div className="bmd-q">
                                  {del.mode === 'readonly' && <span className="readonly-mini-tag">只读</span>}
                                  {del.question}
                                </div>
                                <div className="bmd-sub">
                                  {meta.name} · {del.rationale}
                                </div>
                              </div>
                              <span className={`status-pill pill-${status}`}>
                                {status === 'waiting_challenge'
                                  ? '待验收'
                                  : status === 'mastered'
                                  ? '已掌握'
                                  : status === 'tool_use'
                                  ? '调用工具'
                                  : status === 'error'
                                  ? '异常'
                                  : '执行中'}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ))}
                {sending && (
                  <div className="bot-msg role-assistant thinking">
                    <Loader2 size={14} className="spin" />
                    <span>{bot.name} 正在思考…</span>
                  </div>
                )}
                <div ref={bottomRef} />
              </div>
            </div>

            <div className={fullPage ? 'bot-composer-dock' : ''}>
              {messages.length <= 2 && (
                <div className="bot-starters">
                  {STARTER_PROMPTS.map((sp, i) => (
                    <button
                      key={i}
                      type="button"
                      className="starter-chip"
                      onClick={() => setDraft(sp)}
                    >
                      {sp}
                    </button>
                  ))}
                </div>
              )}

              <form className="bot-input-bar" onSubmit={(e) => void handleChatSubmit(e)}>
                {quote && (
                  <div className="chat-quote" role="group" aria-label="引用原文">
                    <span>{quote}</span>
                    <button type="button" className="icon-btn-sm" aria-label="取消引用"
                      onClick={() => { setQuote(''); inputRef.current?.focus(); }}>
                      <X size={14} />
                    </button>
                  </div>
                )}
                {(mainlineDocs.length > 0 || pendingDocIds.length > 0) && (
                  <div className="composer-doc-strip">
                    {[...new Set([...pendingDocIds, ...mainlineDocs.map((d) => d.id)])].slice(0, 4).map((did) => {
                      const d = documents.find((item) => item.id === did);
                      if (!d) return null;
                      return (
                        <button
                          key={did}
                          type="button"
                          className="doc-chip compact"
                          onClick={() => onOpenDoc?.(d.id)}
                          title={`已关联到当前主线 · 点击打开阅读器（${d.pageCount} 页）`}
                        >
                          <FileText size={11} />
                          <span className="doc-chip-name">{d.name}</span>
                          <small>{d.pageCount}p</small>
                        </button>
                      );
                    })}
                  </div>
                )}
                <div className="bot-input-row">
                  {onUploadDoc && (
                    <>
                      <input
                        ref={fileInputRef}
                        type="file"
                        hidden
                        accept=".pdf,.md,.markdown,.txt,.tex,.rst,.csv,.json,.py,.cu,.cuh,.cpp,.c,.h,.ts,.tsx,.js,.mjs,.yml,.yaml"
                        onChange={(e) => {
                          void handleFiles(e.target.files);
                          e.target.value = '';
                        }}
                      />
                      <button
                        type="button"
                        className="attach-plus-btn"
                        disabled={uploadingDoc}
                        onClick={() => fileInputRef.current?.click()}
                        title="上传 PDF / Markdown / 文本资料"
                        aria-label="上传 PDF 或文档"
                      >
                        {uploadingDoc ? <Loader2 size={15} className="spin" /> : <Plus size={16} strokeWidth={2.2} />}
                      </button>
                    </>
                  )}
                  <textarea
                    rows={1}
                    ref={inputRef}
                    className="bot-input bot-textarea"
                    placeholder={`向 ${bot.name} 提问，或拖入 PDF / 点击 + 上传论文…`}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                        e.preventDefault();
                        void handleChatSubmit();
                      }
                    }}
                  />
                  {activeMainline && <button type="button" className="plain" disabled={!draft.trim()}
                    onClick={async () => {if(await onPark(withQuote(quote, draft))) {setDraft('');setQuote('');onReturn()}}}>暂存</button>}
                  <button
                    type="submit"
                    className="dispatch-send-btn"
                    disabled={sending || !draft.trim()}
                  >
                    {sending ? <Loader2 size={14} className="spin" /> : <Send size={14} />}
                    <span>发送</span>
                  </button>
                </div>
                <label className="auto-dispatch-toggle">
                  <input
                    type="checkbox"
                    checked={allowDispatch}
                    onChange={(e) => setAllowDispatch(e.target.checked)}
                  />
                  <span>仅在需要独立调研或验证时自动派发</span>
                </label>
              </form>
            </div>
          </div>

          {fullPage && (
            <aside className="bot-page-rail" aria-label="主脑上下文与派发状态">
              <section className="bot-rail-card surface-card">
                <div className="brc-head">
                  <Target size={14} />
                  <span>当前主线锚点</span>
                  {trackMeta && <span className="brc-tag">{trackMeta.label}</span>}
                </div>
                {activeMainline ? (
                  <>
                    <div className="brc-title">{activeMainline.title}</div>
                    <div className="brc-step">
                      {current ? `进行中：${current.title}` : '所有步骤已完成'}
                    </div>
                    {current?.description && <p className="brc-desc">{current.description}</p>}
                    <div className="brc-progress">
                      <div><span style={{ width: `${stepPct}%` }} /></div>
                      <small>{doneSteps}/{totalSteps}</small>
                    </div>
                    <div className="brc-actions">
                      <button type="button" className="ghost-btn-xs" onClick={onReturn}>
                        <ArrowLeft size={12} />
                        <span>回到专注</span>
                      </button>
                      {onJumpCapture && (
                        <button type="button" className="ghost-btn-xs" onClick={onJumpCapture}>
                          <Lightbulb size={12} />
                          <span>守门员 ⌘K</span>
                        </button>
                      )}
                    </div>
                  </>
                ) : (
                  <p className="brc-desc">暂未选择主线，回到工作区即可创建。</p>
                )}
              </section>

              <section className="bot-rail-card surface-card">
                <div className="brc-head">
                  <FileText size={14} />
                  <span>参考资料</span>
                  {onUploadDoc && (
                    <button
                      type="button"
                      className="plain brc-link"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      + 上传
                    </button>
                  )}
                </div>
                {mainlineDocs.length === 0 ? (
                  <p className="brc-desc">点击左下角 + 或拖入 PDF，主脑回答与派发任务都会按页码引用原文。</p>
                ) : (
                  <div className="brc-quest-list">
                    {mainlineDocs.map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        className="brc-quest-item"
                        onClick={() => onOpenDoc?.(d.id)}
                        title={d.title}
                      >
                        <FileText size={12} />
                        <span className="brc-quest-q">{d.name}</span>
                        <span className="status-pill pill-parked">{d.pageCount}p</span>
                      </button>
                    ))}
                  </div>
                )}
              </section>

              <section className="bot-rail-card surface-card">
                <div className="brc-head">
                  <Sparkles size={14} />
                  <span>本地助手编排</span>
                </div>
                <div className="brc-agent-list">
                  {agents.map((a) => {
                    const allowed = bot.allowedWorkers.includes(a.id);
                    const modelId = a.selectedModel || a.defaultModel;
                    return (
                      <div key={a.id} className="brc-agent-row">
                        <span className="brc-agent-name">
                          <i className={`sb-dot ${a.available ? 'on' : 'off'}`} />
                          {a.emoji} {a.name}
                          {a.available && modelId && (
                            <em className="brc-agent-model" title={modelId}>
                              {modelId.split('/').slice(-1)[0]}
                            </em>
                          )}
                        </span>
                        <small>{!a.available ? '未安装' : allowed ? '可调度' : '未启用'}</small>
                      </div>
                    );
                  })}
                </div>
                <div className="brc-meta-line">主脑驱动：{engineLabel}</div>
              </section>

              <section className="bot-rail-card surface-card brc-grow">
                <div className="brc-head">
                  <MessageSquare size={14} />
                  <span>本主线相关任务</span>
                  {onOpenExplore && (
                    <button type="button" className="plain brc-link" onClick={onOpenExplore}>
                      全部 <ArrowRight size={11} />
                    </button>
                  )}
                </div>
                {relatedQuests.length === 0 ? (
                  <p className="brc-desc">开启自动派发，主脑生成的子任务会实时显示在这里。</p>
                ) : (
                  <div className="brc-quest-list">
                    {relatedQuests.map((q) => {
                      const meta = AGENT_CREATURE_META[q.agent];
                      return (
                        <button
                          key={q.id}
                          type="button"
                          className="brc-quest-item"
                          onClick={() => onOpenQuest(q.id)}
                          title={q.question}
                        >
                          <span>{meta.emoji}</span>
                          <span className="brc-quest-q">{q.question}</span>
                          <span className={`status-pill pill-${q.merged ? 'merged' : q.status}`}>
                            {q.merged
                              ? '已合并'
                              : q.status === 'waiting_challenge'
                              ? '待验收'
                              : q.status === 'mastered'
                              ? '已掌握'
                              : q.status === 'parked'
                              ? '暂存'
                              : q.status === 'error'
                              ? '异常'
                              : '探索中'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>

              <section className="bot-rail-card surface-card">
                <div className="brc-head">
                  <Brain size={14} />
                  <span>共享上下文</span>
                  <span className="brc-tag">{bot.includeMemoryContext ? '已注入' : '未注入'}</span>
                </div>
                <div className="brc-kv-row">
                  <span>长期记忆 <b>{memoriesCount}</b></span>
                  <span>技能库 <b>{skillsCount}</b></span>
                </div>
                {onOpenArchive && (
                  <button type="button" className="ghost-btn-xs brc-full-btn" onClick={onOpenArchive}>
                    <span>查看知识沉淀</span>
                    <ArrowRight size={12} />
                  </button>
                )}
              </section>
            </aside>
          )}
        </div>
      )}

        {/* ---- Tab 2: Customize Bot Persona & Engine ---- */}
        {tab === 'config' && (
          <form className={fullPage ? 'bot-config-form bot-page-card surface-card' : 'bot-config-form'} onSubmit={handleSave}>
            <div className="bc-grid-2">
              <label className="sc-field">
                <span>Bot 名称</span>
                <input
                  type="text"
                  className="sc-input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <label className="sc-field">
                <span>角色定位</span>
                <input
                  type="text"
                  className="sc-input"
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                />
              </label>
            </div>

            <div className="sc-field">
              <span>形象头像</span>
              <div className="avatar-row">
                {AVATAR_PRESETS.map((av) => (
                  <button
                    key={av}
                    type="button"
                    className={`avatar-chip ${avatar === av ? 'active' : ''}`}
                    onClick={() => setAvatar(av)}
                  >
                    {av}
                  </button>
                ))}
              </div>
            </div>

            <label className="sc-field">
              <span>人设与编排指令（System Prompt）</span>
              <textarea
                rows={3}
                className="planner-textarea"
                value={systemPrompt}
                onChange={(e) => setSystemPrompt(e.target.value)}
              />
            </label>

            <div className="sc-field">
              <span>主脑驱动引擎</span>
              <div className="engine-pills">
                {(['pi', 'omp', 'codex', 'agy', 'openai_compat'] as BotBackend[]).map((bk) => (
                  <button
                    key={bk}
                    type="button"
                    className={`mini-pill ${backend === bk ? 'active' : ''}`}
                    onClick={() => setBackend(bk)}
                  >
                    {bk === 'openai_compat'
                      ? '🔌 自定义 OpenAI 兼容 API'
                      : `${AGENT_CREATURE_META[bk].emoji} ${AGENT_CREATURE_META[bk].name} CLI`}
                  </button>
                ))}
              </div>
            </div>

            {backend !== 'openai_compat' && (
              <div className="sc-field">
                <span>{AGENT_CREATURE_META[backend].name} 主脑模型</span>
                <ModelSelect
                  full
                  ariaLabel={`选择 ${AGENT_CREATURE_META[backend].name} 主脑模型`}
                  value={cliModels[backend] || ''}
                  models={backendAgentInfo?.models}
                  defaultLabel={backendAgentInfo?.selectedModel ? '跟随全局默认' : 'CLI 默认'}
                  defaultHint={backendAgentInfo?.selectedModel || backendAgentInfo?.defaultModel}
                  onChange={(nextModel) =>
                    setCliModels((prev) => ({ ...prev, [backend]: nextModel }))
                  }
                />
              </div>
            )}

            {backend === 'openai_compat' && (
              <div className="api-fields-box">
                <label className="sc-field">
                  <span>API Base URL</span>
                  <input
                    type="text"
                    className="sc-input"
                    placeholder="https://api.openai.com/v1"
                    value={apiBaseUrl}
                    onChange={(e) => setApiBaseUrl(e.target.value)}
                  />
                </label>
                <div className="bc-grid-2">
                  <label className="sc-field">
                    <span>Model 名称</span>
                    <input
                      type="text"
                      className="sc-input"
                      placeholder="gpt-4o-mini / deepseek-chat"
                      value={apiModel}
                      onChange={(e) => setApiModel(e.target.value)}
                    />
                  </label>
                  <label className="sc-field">
                    <span>API Key（仅存本地服务端，不回传明文）</span>
                    <input
                      type="password"
                      className="sc-input"
                      placeholder={bot.hasApiKey ? `已配置 ${bot.apiKeyHint}（留空保持）` : 'sk-...'}
                      value={apiKeyDraft}
                      onChange={(e) => setApiKeyDraft(e.target.value)}
                    />
                  </label>
                </div>
                {bot.hasApiKey && (
                  <button
                    type="button"
                    className="ghost-btn-xs"
                    onClick={() => void onSaveConfig({ clearApiKey: true })}
                  >
                    清除已保存 Key
                  </button>
                )}
              </div>
            )}

            <div className="sc-field">
              <span>允许主脑自动调度的子 CLI 伙伴</span>
              <div className="worker-checks">
                {agents.map((a) => (
                  <label key={a.id} className="worker-check">
                    <input
                      type="checkbox"
                      checked={allowedWorkers.includes(a.id)}
                      onChange={() => toggleWorker(a.id)}
                    />
                    <span>
                      {a.emoji} {a.name}（{a.available ? `v${a.version}` : '未安装'}）
                    </span>
                  </label>
                ))}
              </div>
            </div>

            <div className="bc-toggles">
              <label className="worker-check">
                <input
                  type="checkbox"
                  checked={autoDispatch}
                  onChange={(e) => setAutoDispatch(e.target.checked)}
                />
                <span>默认允许为独立调研或验证派发子任务</span>
              </label>
              <label className="worker-check">
                <input
                  type="checkbox"
                  checked={includeMemoryContext}
                  onChange={(e) => setIncludeMemoryContext(e.target.checked)}
                />
                <span>自动注入长期 Memory 与 Skills 上下文</span>
              </label>
            </div>

            <div className="sc-action-bar">
              <span className="sc-file-hint">
                配置保存到本地 <code>data/state.json</code>，API Key 绝不返回给前端。
              </span>
              <button type="submit" className="primary-btn-sm" disabled={saving}>
                {saving ? <Loader2 size={13} className="spin" /> : <CheckCircle2 size={13} />}
                <span>保存 Bot 配置</span>
              </button>
            </div>
          </form>
        )}

        {/* ---- Tab 3: External Bot REST API ---- */}
        {tab === 'api' && (
          <div className={fullPage ? 'api-doc-wrap bot-page-card surface-card' : 'api-doc-wrap'}>
            <div className="api-intro">
              <AlertTriangle size={14} className="gold-icon" />
              <span>
                任意外部 Personal Agent（飞书/Telegram Bot、脚本、n8n、OpenClaw 等）都可通过本地接口接入 QuietSea；如需鉴权，启动服务时设置环境变量 <code>QUIETSEA_BOT_TOKEN</code> 并在请求头携带 <code>Authorization: Bearer &lt;token&gt;</code>。
              </span>
            </div>

            <div className="cron-box">
              <div className="cron-head">
                <span>1. 获取实时学习上下文（主线 / Memory / Skills / 在线 CLI）</span>
                <button type="button" className="ghost-btn-xs" onClick={() => copyText('ctx', curlContext)}>
                  {copiedKey === 'ctx' ? <Check size={11} /> : <Copy size={11} />}
                  <span>{copiedKey === 'ctx' ? '已复制' : '复制'}</span>
                </button>
              </div>
              <code className="cron-code">{curlContext}</code>
            </div>

            <div className="cron-box">
              <div className="cron-head">
                <span>2. 与主脑 Bot 对话并自动派发子 CLI 任务</span>
                <button type="button" className="ghost-btn-xs" onClick={() => copyText('chat', curlChat)}>
                  {copiedKey === 'chat' ? <Check size={11} /> : <Copy size={11} />}
                  <span>{copiedKey === 'chat' ? '已复制' : '复制'}</span>
                </button>
              </div>
              <pre className="api-pre">{curlChat}</pre>
            </div>

            <div className="cron-box">
              <div className="cron-head">
                <span>3. 外部 Bot 直接派发指定 CLI 子任务（同步入海并实时推送 UI）</span>
                <button type="button" className="ghost-btn-xs" onClick={() => copyText('disp', curlDispatch)}>
                  {copiedKey === 'disp' ? <Check size={11} /> : <Copy size={11} />}
                  <span>{copiedKey === 'disp' ? '已复制' : '复制'}</span>
                </button>
              </div>
              <pre className="api-pre">{curlDispatch}</pre>
            </div>

            <div className="api-endpoints-list">
              <div><code>GET /api/bot/tasks</code> — 列出最近子任务与状态</div>
              <div><code>GET /api/bot/tasks/:id</code> — 查询单个任务的 Markdown 笔记、工具事件与验收题</div>
            </div>
          </div>
        )}
      </div>
  );

  if (inline || fullPage) return innerContent;
  return (
    <div className="modal-backdrop" onClick={onClose}>
      {innerContent}
    </div>
  );
};
