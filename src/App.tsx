import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Flag, ScanLine, Clock3, Check, Route, Lightbulb, Bookmark, BookOpen, FlaskConical, Folder, LayoutDashboard,
  ArrowRight, ChevronRight,
  Play,
  Pause,
  RotateCcw,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Send,
  Waves,
  Sparkles,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Brain,
  Inbox,
  Plus,
  FileText,
  Lock,
  Zap,
  RefreshCw,
  Settings,
  X,
  GitCommitHorizontal,
  Columns3,
  Network,
  Trash2,
} from 'lucide-react';
import { NightSea } from './components/ocean/NightSea';
import { OceanCanvas } from './components/ocean/OceanCanvas';

import { PersonalAgentModal } from './components/agent/PersonalAgentModal';
import { ThemeSwitcher, useTheme } from './components/ui/ThemeSwitcher';
import { PlanSwitcher } from './components/planning/PlanSwitcher';
import { CustomSelect } from './components/ui/CustomSelect';
import { ModelSelect } from './components/ui/ModelSelect';
import { MarkdownMath } from './components/ui/MarkdownMath';
import { DesktopDataSection } from './components/ui/DesktopDataSection';
import { type PresetMainline } from './components/planning/MainlinePanel';
import { mapQuests } from './utils/questMap';
import { deriveQuestTitle, getQuestBucket, type QuestBucket } from './utils/questMeta';
import { useNoiseMonitor } from './hooks/useNoiseMonitor';
import { oceanAudio } from './audio/oceanAudio';
import type {
  AgentId,
  AgentInfo,
  AppState,
  AutomationConfig,
  DocumentMeta,
  ExploreMode,
  MainlineGoal,
  OceanState,
  PersonalAgentConfig,
  SideQuest,
  TaskTrack,
} from './types';
import {
  AGENT_CREATURE_META,
  BIOME_META,
  CREATURE_CATALOG,
  TRACK_MECHANISM_META,
  TRACK_META,
} from './types';

const QuestDrawer = React.lazy(() => import('./components/quest/QuestDrawer').then(m => ({ default: m.QuestDrawer })));
const DocumentReader = React.lazy(() => import('./components/reader/DocumentReader').then(m => ({ default: m.DocumentReader })));
const MemorySkillsModal = React.lazy(() => import('./components/memory/MemorySkillsModal').then(m => ({ default: m.MemorySkillsModal })));
const QuestSwimlane = React.lazy(() => import('./components/planning/QuestSwimlane').then(m => ({default:m.QuestSwimlane})));
const ProgressMindmap = React.lazy(() => import('./components/planning/ProgressMindmap').then(m => ({default:m.ProgressMindmap})));
const RoadmapProgress = React.lazy(() => import('./components/planning/RoadmapProgress').then(m => ({default:m.RoadmapProgress})));

type NavView = 'plan' | 'bot' | 'explore' | 'archive';
type PlanVisual = 'roadmap' | 'mindmap' | 'swimlane';
type QuestFilter = QuestBucket;
type QuestScope = 'current' | 'all';

function formatTimer(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function App() {
  const { theme, setTheme } = useTheme();

  const [state, setState] = useState<AppState | null>(null);
  const [agents, setAgents] = useState<AgentInfo[]>([]);
  const [presets, setPresets] = useState<PresetMainline[]>([]);
  const [connected, setConnected] = useState(false);

  // Only 3 clear destinations
  const [view, setView] = useState<NavView>('plan');
  const [planVisual, setPlanVisual] = useState<PlanVisual>('mindmap');
  const [byContent, setByContent] = useState(true);
  const [questFilter, setQuestFilter] = useState<QuestFilter>('todo');
  const [questScope, setQuestScope] = useState<QuestScope>('current');
  const [selectedQuestId, setSelectedQuestId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ text: string; tone?: 'gold' | 'info' | 'warn' } | null>(null);
  const [burstSeq, setBurstSeq] = useState(0);

  // Right slide-over panel for inspecting quests from non-explore views
  const [sidePanel, setSidePanel] = useState<
    | null
    | { kind: 'quest'; questId: string; fromBot?: boolean }
  >(null);

  // Unified input mode on Plan page: default goes through Gatekeeper; optional direct CLI agent selection
  const [directAgent, setDirectAgent] = useState<AgentId | null>(null);
  const [directModel, setDirectModel] = useState('');
  const [capturePulse, setCapturePulse] = useState(0);

  // Lightweight utility overlays
  const [manual, setManual] = useState(false);
  const [manualSteps, setManualSteps] = useState('');
  const [savingIdea, setSavingIdea] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [plannerOpen, setPlannerOpen] = useState(false);
  const [oceanOpen, setOceanOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  // Planner form
  const [goalInput, setGoalInput] = useState('');
  const [planMinutes, setPlanMinutes] = useState(90);
  const [planTrack, setPlanTrack] = useState<TaskTrack>('study');
  const [planAgent, setPlanAgent] = useState<AgentId>('pi');
  const [planModel, setPlanModel] = useState('');
  const [planning, setPlanning] = useState(false);
  const [plannerDocIds, setPlannerDocIds] = useState<string[]>([]);
  const [plannerDragOver, setPlannerDragOver] = useState(false);

  // Step edit & add state
  const [editingNoteStepId, setEditingNoteStepId] = useState<string | null>(null);
  const [stepTitleDraft, setStepTitleDraft] = useState('');
  const [stepDescDraft, setStepDescDraft] = useState('');
  const [stepDurDraft, setStepDurDraft] = useState(25);
  const [stepPageDraft, setStepPageDraft] = useState('');
  const [noteDraft, setNoteDraft] = useState('');
  const [baseNote, setBaseNote] = useState('');
  const [addingStep, setAddingStep] = useState(false);
  const [newStepTitle, setNewStepTitle] = useState('');
  const [newStepPage, setNewStepPage] = useState('');

  // Document upload & reader drawer
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [hubDragOver, setHubDragOver] = useState(false);
  const [readerState, setReaderState] = useState<{ docId: string; page?: number } | null>(null);
  const hubFileInputRef = useRef<HTMLInputElement | null>(null);
  const plannerFileInputRef = useRef<HTMLInputElement | null>(null);

  // Quick dispatch bar & Knowledge Gatekeeper triage
  const [questionInput, setQuestionInput] = useState('');
  const [exploreMode, setExploreMode] = useState<ExploreMode>('knowledge');
  const [dispatching, setDispatching] = useState(false);
  const [triaging, setTriaging] = useState(false);
  const [latestTriage, setLatestTriage] = useState<{
    questId: string;
    question: string;
    verdict: 'essential' | 'defer' | 'park';
    verdictReason: string;
    minimalAnswer: string;
  } | null>(null);
  const [botSending, setBotSending] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Focus timer (synced live to homepage KPI + backend!)
  const [timerDurationMin, setTimerDurationMin] = useState(25);
  const [remainingSec, setRemainingSec] = useState(25 * 60);
  const [timerRunning, setTimerRunning] = useState(false);
  const [liveUnsyncedSec, setLiveUnsyncedSec] = useState(0);
  const unsyncedFocusRef = useRef(0);
  const [ambienceOn, setAmbienceOn] = useState(false);
  const noise = useNoiseMonitor();

  const showToast = useCallback((text: string, tone: 'gold' | 'info' | 'warn' = 'info') => {
    setToast({ text, tone });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 3400);
  }, []);

  const openExploreWithFilter = useCallback((filter: QuestFilter) => {
    const activeId = state?.activeMainlineId || state?.mainlines[0]?.id;
    const all = state?.quests || [];
    const currentCount = all.filter(
      (q) => q.mainlineId === activeId && getQuestBucket(q) === filter,
    ).length;
    const totalCount = all.filter((q) => getQuestBucket(q) === filter).length;
    setQuestScope(currentCount === 0 && totalCount > 0 ? 'all' : 'current');
    setQuestFilter(filter);
    setSidePanel(null);
    setView('explore');
  }, [state]);

  const jumpToCapture = useCallback(() => {
    setView('plan');
    setSidePanel(null);
    window.setTimeout(() => {
      inputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      inputRef.current?.focus();
      setCapturePulse((n) => n + 1);
    }, 45);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        jumpToCapture();
      } else if (e.key === 'Escape') {
        setMapOpen(false);
        setEditingNoteStepId(null);
        setPlannerOpen(false);
        setOceanOpen(false);
        setSidePanel(null);
        setReaderState(null);
        setSettingsOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [jumpToCapture]);

  // Real-time SSE sync
  useEffect(() => {
    let es: EventSource | null = null;
    let retryTimer: number | null = null;
    let disposed = false;

    const connect = () => {
      if (disposed) return;
      es = new EventSource('/api/stream');
      es.onopen = () => setConnected(true);
      es.onerror = () => {
        setConnected(false);
        es?.close();
        if (!disposed) retryTimer = window.setTimeout(connect, 2200);
      };
      es.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'snapshot') {
            setState(msg.payload.state);
            setAgents(msg.payload.agents || []);
            setPresets(msg.payload.presets || []);
          } else if (msg.type === 'agents_updated') {
            setAgents(msg.payload || []);
          } else if (msg.type === 'ocean_updated') {
            setState((prev) => (prev ? { ...prev, ocean: msg.payload } : prev));
          } else if (msg.type === 'automation_updated') {
            const { automation, memories, skills } = msg.payload;
            setState((prev) => (prev ? { ...prev, automation, memories, skills } : prev));
          } else if (msg.type === 'bot_updated') {
            const { personalAgent, botMessages } = msg.payload;
            setState((prev) => (prev ? { ...prev, personalAgent, botMessages } : prev));
          } else if (msg.type === 'documents_updated') {
            setState((prev) => (prev ? { ...prev, documents: msg.payload || [] } : prev));
          } else if (msg.type === 'mainline_deleted') {
            const { id, activeMainlineId } = msg.payload as { id: string; activeMainlineId: string | null };
            setState((prev) =>
              prev
                ? {
                    ...prev,
                    activeMainlineId,
                    mainlines: prev.mainlines.filter((m) => m.id !== id),
                  }
                : prev,
            );
          } else if (msg.type === 'mainline_updated') {
            const { mainline, activeMainlineId } = msg.payload as {
              mainline: MainlineGoal;
              activeMainlineId: string;
            };
            setState((prev) => {
              if (!prev) return prev;
              const exists = prev.mainlines.some((m) => m.id === mainline.id);
              const nextMainlines = exists
                ? prev.mainlines.map((m) => (m.id === mainline.id ? mainline : m))
                : [mainline, ...prev.mainlines];
              return { ...prev, activeMainlineId, mainlines: nextMainlines };
            });
          } else if (msg.type === 'quest_updated') {
            const q = msg.payload as SideQuest;
            setState((prev) => {
              if (!prev) return prev;
              const exists = prev.quests.some((item) => item.id === q.id);
              const nextQuests = exists
                ? prev.quests.map((item) => (item.id === q.id ? q : item))
                : [q, ...prev.quests];
              return { ...prev, quests: nextQuests };
            });
          } else if (msg.type === 'quest_deleted') {
            const { id } = msg.payload as { id: string };
            setState((prev) => {
              if (!prev) return prev;
              return { ...prev, quests: prev.quests.filter((item) => item.id !== id) };
            });
            setSelectedQuestId((prev) => (prev === id ? null : prev));
            setSidePanel((prev) => (prev?.kind === 'quest' && prev.questId === id ? null : prev));
          }
        } catch {
          // ignore malformed SSE chunk
        }
      };
    };

    connect();
    return () => {
      disposed = true;
      es?.close();
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, []);

  const flushFocusTick = useCallback(async (seconds: number, completedSession = false) => {
    if (seconds <= 0 && !completedSession) return;
    try {
      const res = await fetch('/api/focus/tick', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ seconds, completedSession }),
      });
      if (res.ok && completedSession) {
        const data = await res.json();
        setBurstSeq((b) => b + 1);
        oceanAudio.playChime('chest');
        const cNames = (data.unlocks?.newlyUnlockedCreatures || [])
          .map((id: string) => CREATURE_CATALOG.find((c) => c.id === id)?.name)
          .filter(Boolean);
        showToast(`专注完成 +35 XP${cNames.length ? ` · 解锁 ${cNames.join('、')}` : ''}`, 'gold');
      }
    } catch {
      // ignore transient error
    }
  }, [showToast]);

  useEffect(() => {
    if (!timerRunning) return;
    // Count elapsed seconds even when a background tab throttles intervals.
    const start = Date.now();
    const initial = remainingSec;
    let counted = 0;
    const id = window.setInterval(() => {
      const elapsed = Math.min(initial, Math.floor((Date.now() - start) / 1000));
      if (elapsed <= counted) return;
      unsyncedFocusRef.current += elapsed - counted;
      counted = elapsed;
      const finished = elapsed >= initial;
      if (finished || unsyncedFocusRef.current >= 30) {
        void flushFocusTick(unsyncedFocusRef.current, finished);
        unsyncedFocusRef.current = 0;
        setLiveUnsyncedSec(0);
      } else {
        setLiveUnsyncedSec(unsyncedFocusRef.current);
      }
      if (finished) setTimerRunning(false);
      setRemainingSec(finished ? timerDurationMin * 60 : initial - elapsed);
    }, 250);
    return () => clearInterval(id);
  }, [timerRunning, timerDurationMin, flushFocusTick, state?.activeMainlineId]);

  const toggleAmbience = () => {
    if (ambienceOn) {
      oceanAudio.stopAmbience();
      setAmbienceOn(false);
    } else {
      oceanAudio.startAmbience();
      setAmbienceOn(true);
    }
  };

  // Stay on the current page! Open quest right in the unified slide-over drawer (or inline in 探索).
  const openQuest = useCallback(
    (questId: string, fromBot = false) => {
      setSelectedQuestId(questId);
      setOceanOpen(false);
      if (view === 'explore') {
        setSidePanel(fromBot ? { kind: 'quest', questId, fromBot: true } : null);
      } else {
        setSidePanel({ kind: 'quest', questId, fromBot });
      }
    },
    [view],
  );

  const openBotPage = useCallback(() => {
    setOceanOpen(false);
    setSidePanel(null);
    setView('bot');
  }, []);

  const handleDispatch = async (
    question: string,
    agent: AgentId,
    mode: ExploreMode = exploreMode,
    suggestedId?: string,
    model?: string,
  ) => {
    const clean = question.trim();
    if (!clean || dispatching) return;
    setDispatching(true);
    try {
      const res = await fetch('/api/quests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: clean,
          agent,
          mode,
          ...(model ? { model } : {}),
          mainlineId: state?.activeMainlineId,
          parentStepId: current?.id,
          suggestedId: suggestedId || undispatchedSuggestions.find(q => q.question === clean)?.id,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || '派发失败', 'warn');
        return;
      }
      oceanAudio.playChime('dispatch');
      setQuestionInput('');
      showToast(`已派 ${AGENT_CREATURE_META[agent].emoji} ${AGENT_CREATURE_META[agent].name} 后台探索`, 'info');
    } catch {
      showToast('无法连接本地服务', 'warn');
    } finally {
      setDispatching(false);
    }
  };

  const handleUploadDocument = useCallback(
    async (file: File, targetMainlineId?: string): Promise<DocumentMeta | null> => {
      setUploadingDoc(true);
      try {
        const params = new URLSearchParams({ name: file.name });
        if (targetMainlineId) params.set('mainlineId', targetMainlineId);
        const res = await fetch(`/api/documents?${params.toString()}`, {
          method: 'POST',
          headers: { 'Content-Type': file.type || 'application/octet-stream' },
          body: file,
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.document) {
          showToast(data.error || '文档上传解析失败', 'warn');
          return null;
        }
        const doc = data.document as DocumentMeta;
        setState((prev) => {
          if (!prev) return prev;
          const prevDocs = prev.documents || [];
          const nextDocs = [doc, ...prevDocs.filter((d) => d.id !== doc.id)];
          const nextMainlines = data.mainline
            ? prev.mainlines.map((m) => (m.id === data.mainline.id ? data.mainline : m))
            : prev.mainlines;
          return { ...prev, documents: nextDocs, mainlines: nextMainlines };
        });
        showToast(
          `已解析「${doc.name}」· ${doc.pageCount} 页${doc.hasText ? '' : '（未检测到文字，可能为扫描版）'}`,
          doc.hasText ? 'gold' : 'warn',
        );
        return doc;
      } catch {
        showToast('上传失败，请检查本地服务连接', 'warn');
        return null;
      } finally {
        setUploadingDoc(false);
      }
    },
    [showToast],
  );

  const handleDeleteDocument = useCallback(
    async (docId: string) => {
      const res = await fetch(`/api/documents/${docId}`, { method: 'DELETE' });
      if (!res.ok) {
        showToast('删除文档失败', 'warn');
        return;
      }
      setReaderState((prev) => (prev?.docId === docId ? null : prev));
      setPlannerDocIds((prev) => prev.filter((id) => id !== docId));
      showToast('已删除参考文档', 'info');
    },
    [showToast],
  );

  const [deletePlanId, setDeletePlanId] = useState<string | null>(null);
  const [deletingPlan, setDeletingPlan] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const deletePlan = state?.mainlines.find(m => m.id === deletePlanId);
  const deleteDialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    setDeleteError('');
    if (deletePlanId) deleteDialogRef.current?.showModal();
  }, [deletePlanId]);

  const handleDeleteMainline = async () => {
    if (!deletePlan || deletingPlan) return;
    const id = deletePlan.id;
    setDeletingPlan(true);
    setDeleteError('');
    try {
      const res = await fetch(`/api/mainlines/${encodeURIComponent(id)}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) {
        setDeleteError(data.error || '删除失败，请重试');
        return;
      }
      // The stream may already have applied this deletion.
      setState(prev => prev?.mainlines.some(m => m.id === id) ? {
        ...prev,
        mainlines: prev.mainlines.filter(m => m.id !== id),
        activeMainlineId: prev.activeMainlineId === id ? data.activeMainlineId : prev.activeMainlineId,
      } : prev);
      setDeletePlanId(null);
      showToast(`已删除主线「${deletePlan.title}」`, 'info');
    } catch {
      setDeleteError('未能确认删除结果，请检查连接后重试');
    } finally {
      setDeletingPlan(false);
    }
  };

  const handleAddStep = async (mlId: string) => {
    const title = newStepTitle.trim();
    if (!title) return;
    const res = await fetch(`/api/mainlines/${mlId}/steps`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title,
        durationMin: 20,
        pageRef: newStepPage.trim() || undefined,
      }),
    });
    if (res.ok) {
      setNewStepTitle('');
      setNewStepPage('');
      setAddingStep(false);
      showToast('已添加步骤', 'info');
    } else {
      showToast('添加步骤失败', 'warn');
    }
  };

  const handleUpdateStepDetails = async (
    mlId: string,
    stepId: string,
    patch: { title?: string; description?: string; durationMin?: number; pageRef?: string; note?: string },
  ) => {
    const res = await fetch(`/api/mainlines/${mlId}/steps/${stepId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...patch, baseNote }),
    });
    if (res.ok) {
      setEditingNoteStepId(null);
      showToast('步骤已更新', 'info');
    } else if (res.status === 409) {
      showToast('笔记已更新，草稿已保留，请核对后再保存', 'warn');
    } else {
      showToast('保存失败，请重试', 'warn');
    }
  };

  const handleDeleteStep = async (mlId: string, stepId: string) => {
    const res = await fetch(`/api/mainlines/${mlId}/steps/${stepId}`, { method: 'DELETE' });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      setEditingNoteStepId(null);
      showToast('已删除步骤', 'info');
    } else {
      showToast(data.error || '无法删除步骤', 'warn');
    }
  };

  const handleOpenDoc = useCallback((docId: string, page?: number) => {
    setReaderState({ docId, page });
  }, []);

  const handleAskAboutDoc = useCallback(
    (prompt: string, docId: string, page?: number) => {
      setReaderState(null);
      setQuestionInput(prompt);
      const ml = state?.mainlines.find((m) => m.id === state.activeMainlineId) || state?.mainlines[0];
      if (ml && !(ml.documentIds || []).includes(docId)) {
        void fetch(`/api/documents/${docId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ attachMainlineId: ml.id }),
        });
      }
      setView('plan');
      window.setTimeout(() => {
        inputRef.current?.focus();
        setCapturePulse((n) => n + 1);
      }, 60);
      if (page) showToast(`已带上第 ${page} 页上下文`, 'info');
    },
    [state?.activeMainlineId, state?.mainlines, showToast],
  );

  const handlePlanMainline = async (payload: {
    goal?: string;
    totalMinutes?: number;
    agent?: AgentId;
    model?: string;
    track?: TaskTrack;
    presetId?: string;
    steps?: string[];
    documentIds?: string[];
  }) => {
    setPlanning(true);
    try {
      const res = await fetch('/api/mainlines/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || '创建失败', 'warn');
        return;
      }
      oceanAudio.playChime('step');
      setPlannerOpen(false);
      setGoalInput('');
      setManualSteps('');
      setPlannerDocIds([]);
      setView('plan');
      showToast(`已切换至「${data.mainline.title}」`, 'info');
    } catch {
      showToast('规划请求失败', 'warn');
    } finally {
      setPlanning(false);
    }
  };

  const handleSelectMainline = async (id: string) => {
    try {
      const res = await fetch(`/api/mainlines/${id}/select`, { method: 'POST' });
      if (!res.ok) throw new Error();
    } catch { showToast('切换失败，请检查本地服务', 'warn'); }
  };

  const handleToggleStep = async (mlId: string, stepId: string, done?: boolean, note?: string, originalNote?: string) => {
    try {
      const res = await fetch(`/api/mainlines/${mlId}/steps/${stepId}/toggle`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ done, note, baseNote: originalNote }),
      });
      if (res.status === 409) return showToast('笔记已更新，请核对后再保存', 'warn');
      if (res.ok) {
        const data = await res.json();
        setEditingNoteStepId(null);
        if (note !== undefined && done === undefined) showToast('笔记已保存');
        if (data.reward) {
          setBurstSeq((b) => b + 1);
          oceanAudio.playChime(data.reward.mainlineCompleted ? 'chest' : 'step');
          showToast(
            data.reward.mainlineCompleted
              ? `主线完成！+${data.reward.xp} XP · 星斑蝠鲼已解锁`
              : `完成一步 +${data.reward.xp} XP`,
            data.reward.mainlineCompleted ? 'gold' : 'info',
          );
        }
      } else throw new Error();
    } catch { showToast('步骤更新失败，请重试','warn'); }
  };

  const handleCancelQuest = async (id: string) => {
    await fetch(`/api/quests/${id}/cancel`, { method: 'POST' });
    showToast('已召回伙伴', 'info');
  };

  const handleDeleteQuest = async (id: string) => {
    const res = await fetch(`/api/quests/${id}`, { method: 'DELETE' });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      showToast(err.error || '删除失败，请检查是否已重启本地服务', 'warn');
      return;
    }
    setState((prev) => (prev ? { ...prev, quests: prev.quests.filter((q) => q.id !== id) } : prev));
    setSelectedQuestId((prev) => (prev === id ? null : prev));
    setSidePanel((prev) => (prev?.kind === 'quest' && prev.questId === id ? null : prev));
    showToast('已删除该探索任务', 'info');
  };

  const handleRetryQuest = async (id: string, agent: AgentId, model?: string) => {
    await fetch(`/api/quests/${id}/retry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ agent, model: model || '' }),
    });
    oceanAudio.playChime('dispatch');
    showToast(`已重新派给 ${AGENT_CREATURE_META[agent].name}`, 'info');
  };

  const handleAnswerChallenge = async (id: string, optionIndex: number) => {
    const res = await fetch(`/api/quests/${id}/challenge/answer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ optionIndex }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (data.correct && data.reward) {
      setBurstSeq((b) => b + 1);
      oceanAudio.playChime('chest');
      showToast(`验收通过 +${data.reward.xp} XP · +${data.reward.pearls} 珍珠`, 'gold');
    }
    return data;
  };

  const handleHint = async (id: string) => {
    const res = await fetch(`/api/quests/${id}/challenge/hint`, { method: 'POST' });
    return res.ok ? (await res.json()).hint : null;
  };

  const handleTriage = async (rawQuestion: string) => {
    const clean = rawQuestion.trim();
    if (!clean || triaging) return;
    setTriaging(true);
    try {
      const remMins = Math.max(1, Math.round(remainingSec / 60));
      const res = await fetch('/api/triage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: clean,
          mode: exploreMode,
          mainlineId: state?.activeMainlineId,
          remainingMinutes: remMins,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error || '守门员判断失败', 'warn');
        return;
      }
      setQuestionInput('');
      setLatestTriage({
        questId: data.quest.id,
        question: clean,
        verdict: data.verdict,
        verdictReason: data.verdictReason,
        minimalAnswer: data.minimalAnswer || '',
      });
      oceanAudio.playChime(data.verdict === 'essential' ? 'step' : 'dispatch');
      showToast(
        data.verdict === 'essential'
          ? '🔴 必须现在懂 · 已给出最小解释'
          : data.verdict === 'defer'
          ? '🟡 可以推迟 · 已静默转入后台整理'
          : '⚪ 偏离目标 · 已拦截至好奇心清单',
        'info',
      );
    } catch {
      showToast('无法连接本地 QuietSea 服务', 'warn');
    } finally {
      setTriaging(false);
    }
  };

  const handleExploreNow = async (id: string) => {
    const res = await fetch(`/api/quests/${id}/explore-now`, { method: 'POST' });
    if (res.ok) {
      oceanAudio.playChime('dispatch');
      showToast('已开始后台整理这个问题', 'info');
    }
  };

  const handleQuestSendMessage = async (
    id: string,
    message: string,
    agent: AgentId,
    mode: ExploreMode,
    docIds?: string[],
    model?: string,
  ) => {
    const res = await fetch(`/api/quests/${id}/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, agent, mode, docIds, model: model || '' }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      showToast(err.error || '追问发送失败', 'warn');
    }
  };

  const handleRecall = async (id: string, recall: string) => {
    const res = await fetch(`/api/quests/${id}/recall`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ recall }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      showToast(data.error || '闭卷复述评估失败', 'warn');
      return null;
    }
    const lv = data.evaluation?.masteryLevel;
    if (lv === 'solid') {
      setBurstSeq((b) => b + 1);
      oceanAudio.playChime('chest');
      showToast(`牢固掌握！${data.evaluation.score} 分 · 建议 ${data.evaluation.nextReviewDays} 天后复习`, 'gold');
    } else {
      showToast(
        `诊断完成：${data.evaluation.score} 分（${lv === 'partial' ? '初步掌握' : '仍薄弱'}）${
          data.recordedMisconception ? ' · 误区已记入记忆' : ''
        }`,
        'info',
      );
    }
    return data;
  };

  const handleExplain = async (id: string, optionIndex?: number) => {
    const res = await fetch(`/api/quests/${id}/explain`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ optionIndex }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      showToast(err.error || 'AI 讲解失败', 'warn');
      return null;
    }
    return (await res.json()).reply;
  };

  const handleMergeQuest = async (id: string, note: string) => {
    const res = await fetch(`/api/quests/${id}/merge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ note, addToMemory: true }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      showToast(data.error || '合并失败', 'warn');
      return;
    }
    setBurstSeq((b) => b + 1);
    oceanAudio.playChime('chest');
    const qTrack = (data.quest?.track || activeMainline?.track || 'study') as TaskTrack;
    showToast(
      `${TRACK_MECHANISM_META[qTrack].mergedLabel}${data.reward ? ` · +${data.reward.xp} XP` : ''}`,
      'gold',
    );
  };

  const handleSwitchBiome = async (biome: OceanState['biome']) => {
    await fetch('/api/ocean/biome', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ biome }),
    });
  };

  const handleRefreshAgents = async () => {
    const res = await fetch('/api/agents/status');
    if (res.ok) {
      const data = await res.json();
      setAgents(data.agents || []);
      showToast('已重新探测本地 CLI 与模型列表', 'info');
    }
  };

  const handleSaveAgentModel = async (agent: AgentId, model: string) => {
    const res = await fetch('/api/agents/models', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ agent, model }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      showToast(data.error || '模型保存失败', 'warn');
      return;
    }
    if (Array.isArray(data.agents)) setAgents(data.agents);
    setState((prev) => (prev ? { ...prev, agentModels: data.agentModels || {} } : prev));
    showToast(
      model
        ? `${AGENT_CREATURE_META[agent].name} 默认模型已切换为 ${model}`
        : `${AGENT_CREATURE_META[agent].name} 已恢复 CLI 默认模型`,
      'info',
    );
  };

  const handleDemoBoost = async () => {
    const res = await fetch('/api/ocean/demo-boost', { method: 'POST' });
    if (res.ok) {
      setBurstSeq((b) => b + 1);
      oceanAudio.playChime('chest');
      showToast('演示加速：+10m 专注 / +95 XP', 'gold');
    }
  };

  const handleReset = async () => {
    const res = await fetch('/api/reset', { method: 'POST' });
    if (res.ok) {
      setSelectedQuestId(null);
      setSettingsOpen(false);
      showToast('已重置为初始示例数据', 'info');
    }
  };

  const handleSaveAutomationConfig = async (
    patch: Partial<Pick<AutomationConfig, 'enabled' | 'dailyTime' | 'agent' | 'model' | 'tracks'>>,
  ) => {
    const res = await fetch('/api/automation/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (res.ok) showToast('定时设置已保存', 'info');
  };

  const handleRunDistillationNow = async (agent?: AgentId, model?: string) => {
    const res = await fetch('/api/automation/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ agent, ...(model ? { model } : {}) }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      showToast(data.error || '更新失败', 'warn');
      return;
    }
    setBurstSeq((b) => b + 1);
    oceanAudio.playChime('chest');
    showToast(`新增 ${data.runLog?.addedMemories ?? 0} 条记忆 · 更新 ${data.runLog?.updatedSkills ?? 0} 个 Skill`, 'gold');
  };

  const handleAddMemory = async (payload: {
    track: TaskTrack;
    title: string;
    content: string;
    tags: string;
  }) => {
    const res = await fetch('/api/memories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) showToast('已保存到 MEMORY.md', 'info');
  };

  const handleDeleteMemory = async (id: string) => {
    await fetch(`/api/memories/${id}`, { method: 'DELETE' });
  };

  const handleDeleteSkill = async (id: string) => {
    await fetch(`/api/skills/${id}`, { method: 'DELETE' });
  };

  const handleBotSendChat = async (message: string, allowDispatch: boolean, docIds?: string[]) => {
    setBotSending(true);
    try {
      const res = await fetch('/api/bot/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message,
          allowDispatch,
          docIds,
          source: 'ui',
          mainlineId: state?.activeMainlineId,
          stepId: current?.id,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error || '主脑响应失败', 'warn');
        return;
      }
      const count = data.delegatedQuests?.length || 0;
      if (count > 0) {
        oceanAudio.playChime('dispatch');
        showToast(`主脑已自动派发 ${count} 个子任务`, 'gold');
      }
    } catch {
      showToast('主脑请求异常', 'warn');
    } finally {
      setBotSending(false);
    }
  };

  const handleBotSaveConfig = async (
    patch: Partial<PersonalAgentConfig> & { apiKey?: string; clearApiKey?: boolean },
  ) => {
    const res = await fetch('/api/bot/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (res.ok) showToast('Bot 配置已保存', 'info');
  };

  const handleBotClearChat = async () => {
    await fetch('/api/bot/clear', { method: 'POST', body: JSON.stringify({ mainlineId: activeMainline?.id }) });
  };

  const activeMainline = useMemo(
    () => state?.mainlines.find((m) => m.id === state.activeMainlineId) || state?.mainlines[0] || null,
    [state],
  );

  const steps = activeMainline?.steps || [];
  const current = steps.find(step => !step.done);
  const done = steps.filter(step => step.done).length;
  const percent = steps.length ? Math.round(done / steps.length * 100) : 0;
  const editing = steps.find(step => step.id === editingNoteStepId);
  const latestNote = editing?.note || '';
  // Keep the user's unsaved edits when an MCP client appends a paragraph.
  useEffect(() => {
    if (!editing || latestNote === baseNote) return;
    // The stream can acknowledge our own save before the HTTP response.
    if (latestNote === noteDraft.trim()) {
      setBaseNote(latestNote);
      return;
    }
    if (baseNote && !latestNote.startsWith(baseNote + '\n\n')) return;
    const addition = latestNote.slice(baseNote ? baseNote.length + 2 : 0);
    setNoteDraft(draft => draft ? draft + '\n\n' + addition : addition);
    setBaseNote(latestNote);
    showToast('新增笔记已附在草稿末尾');
  }, [editing, latestNote, baseNote, noteDraft, showToast]);
  const editStep = (step: MainlineGoal['steps'][number]) => {
    setEditingNoteStepId(step.id);
    setStepTitleDraft(step.title);
    setStepDescDraft(step.description || '');
    setStepDurDraft(step.durationMin || 25);
    setStepPageDraft(step.pageRef || '');
    setNoteDraft(step.note || '');
    setBaseNote(step.note || '');
  };
  const resetClock = useCallback(() => {
    setTimerRunning(false);
    setRemainingSec(timerDurationMin * 60);
    void flushFocusTick(unsyncedFocusRef.current);
    unsyncedFocusRef.current = 0;
    setLiveUnsyncedSec(0);
  }, [timerDurationMin, flushFocusTick]);
  useEffect(resetClock, [current?.id, activeMainline?.id, resetClock]);
  useEffect(() => { setQuestionInput(''); setEditingNoteStepId(null); setDirectAgent(null); setDirectModel(''); }, [activeMainline?.id]);

  const parkIdea = async (text: string, removeId?: string) => {
    if (savingIdea || !activeMainline) return false;
    setSavingIdea(true);
    try {
      const res = await fetch(`/api/mainlines/${activeMainline.id}/ideas`, {
        method: 'POST', body: JSON.stringify({ text, removeId, stepId: current?.id }),
      });
      if (!res.ok) throw new Error();
      showToast(removeId ? '已移除' : '已暂存到这条主线，稍后再探索');
      return true;
    } catch {
      showToast('暂存更新失败，请重试', 'warn');
      return false;
    } finally { setSavingIdea(false); }
  };

  const waitingQuests = useMemo(
    () => (state?.quests || []).filter((q) => getQuestBucket(q) === 'todo'),
    [state],
  );
  const runningQuests = useMemo(
    () => (state?.quests || []).filter((q) => getQuestBucket(q) === 'running'),
    [state],
  );
  const parkedQuests = useMemo(
    () => (state?.quests || []).filter((q) => getQuestBucket(q) === 'parked'),
    [state],
  );

  const mainlineById = useMemo(() => {
    const map = new Map<string, MainlineGoal>();
    for (const ml of state?.mainlines || []) map.set(ml.id, ml);
    return map;
  }, [state]);

  const currentScopeQuests = useMemo(() => {
    const list = state?.quests || [];
    if (!activeMainline) return list;
    return list.filter((q) => q.mainlineId === activeMainline.id);
  }, [state, activeMainline]);

  const mappedQuests = useMemo(
    () => mapOpen && activeMainline ? mapQuests(activeMainline, currentScopeQuests) : [],
    [mapOpen, activeMainline, currentScopeQuests],
  );
  const mapItems = byContent ? mappedQuests : currentScopeQuests;
  const selectMapQuest = (id: string) => {
    const quest = currentScopeQuests.find(q => q.id === id);
    if (view === 'explore' && quest) setQuestFilter(getQuestBucket(quest));
    setMapOpen(false);
    openQuest(id);
  };

  const scopedQuests = useMemo(
    () => (questScope === 'current' ? currentScopeQuests : state?.quests || []),
    [questScope, currentScopeQuests, state],
  );

  const bucketCounts = useMemo(() => {
    const counts: Record<QuestBucket, number> = { todo: 0, running: 0, parked: 0, archived: 0 };
    for (const q of scopedQuests) counts[getQuestBucket(q)] += 1;
    return counts;
  }, [scopedQuests]);

  const allBucketCounts = useMemo(() => {
    const counts: Record<QuestBucket, number> = { todo: 0, running: 0, parked: 0, archived: 0 };
    for (const q of state?.quests || []) counts[getQuestBucket(q)] += 1;
    return counts;
  }, [state]);

  const filteredQuests = useMemo(() => {
    const list = scopedQuests.filter((q) => getQuestBucket(q) === questFilter);
    // Surface errors first inside todo bucket so failures never get buried
    if (questFilter === 'todo') {
      return [...list].sort((a, b) => {
        if (a.status === 'error' && b.status !== 'error') return -1;
        if (b.status === 'error' && a.status !== 'error') return 1;
        return (b.finishedAt || b.createdAt) - (a.finishedAt || a.createdAt);
      });
    }
    return list;
  }, [scopedQuests, questFilter]);

  const activeQuest = useMemo(() => {
    if (filteredQuests.length === 0) return null;
    if (selectedQuestId) {
      const found = filteredQuests.find((q) => q.id === selectedQuestId);
      if (found) return found;
    }
    return filteredQuests[0];
  }, [selectedQuestId, filteredQuests]);

  if (!state) {
    return (
      <div className="loading-screen">
        <Waves size={26} className="pulse-icon" />
        <p>正在打开静界 QuietSea…</p>
      </div>
    );
  }

  const curTrack: TaskTrack = activeMainline?.track || 'study';
  const trackMeta = TRACK_META[curTrack];

  const trackPresets = presets.filter((p) => !p.track || p.track === planTrack);
  const totalFocusSecLive = state.ocean.focusSecondsTotal + liveUnsyncedSec;
  const focusMins = Math.floor(totalFocusSecLive / 60);
  const focusSecsRem = totalFocusSecLive % 60;
  const focusDisplay = focusMins > 0 ? `${focusMins} 分钟` : `${focusSecsRem} 秒`;
  const onlineCli = agents.filter((a) => a.available).length;
  const botShortName = (state.personalAgent?.name || '鲸汐').split('·')[0].trim() || '鲸汐';
  const undispatchedSuggestions = (activeMainline?.suggestedQuests || []).filter(
    (s) => !s.dispatchedQuestId,
  );
  const allDocuments = state.documents || [];
  const activeMainlineDocs = allDocuments.filter(
    (d) =>
      activeMainline &&
      ((activeMainline.documentIds || []).includes(d.id) || d.mainlineId === activeMainline.id),
  );
  const activeReaderDoc = readerState
    ? allDocuments.find((d) => d.id === readerState.docId) || null
    : null;
  const parsePageStart = (ref?: string): number | undefined => {
    const m = String(ref || '').match(/(\d{1,3})/);
    return m ? Number(m[1]) : undefined;
  };

  return (
    <div className="v2-shell">
      {/* ========== Minimal Calm Sidebar (3 tabs only) ========== */}
      <aside className="v2-sidebar">
        <div className="sea-brand"><Waves size={28}/>QuietSea</div>
        <nav className="sb-nav" aria-label="主导航">
          <button
            type="button"
            className={`sb-item ${view === 'plan' ? 'active' : ''}`}
            onClick={() => setView('plan')}
          >
            <LayoutDashboard size={17} />
            <span>工作区</span>
          </button>

          <button
            type="button"
            className={`sb-item ${view === 'explore' ? 'active' : ''}`}
            onClick={() => setView('explore')}
          >
            <Inbox size={16} />
            <span>探索任务</span>
            {(waitingQuests.length > 0 || runningQuests.length > 0) && (
              <span className={`sb-badge ${waitingQuests.length > 0 ? 'is-waiting' : 'is-running'}`}>
                {waitingQuests.length > 0 ? waitingQuests.length : `${runningQuests.length}…`}
              </span>
            )}
          </button>

          <button
            type="button"
            className={`sb-item ${view === 'archive' ? 'active' : ''}`}
            onClick={() => setView('archive')}
          >
            <Brain size={16} />
            <span>知识沉淀</span>
            {state.automation?.isRunning ? (
              <Loader2 size={12} className="spin ml-auto" />
            ) : state.automation?.enabled ? (
              <span className="sb-mini-dot ml-auto" title={`每日 ${state.automation.dailyTime} 自动更新`} />
            ) : null}
          </button>
        </nav>

        <button
          type="button"
          className={`sb-bot-entry ${view === 'bot' ? 'active' : ''}`}
          onClick={openBotPage}
          title={`打开主脑对话（${state.personalAgent?.name || '鲸汐'} · 自动拆解与派发）`}
        >
          <span className="sbe-avatar">{state.personalAgent?.avatar || '🐋'}</span>
          <span className="sbe-body">
            <strong>主脑 · {botShortName}</strong>
            <small>
              <i className={`sb-dot ${connected ? 'on' : 'off'}`} />
              {connected ? `${onlineCli} 个本地 Agent 在线` : '本地服务离线'}
            </small>
          </span>
          <ChevronRight size={15} className="sbe-arrow" />
        </button>
        <div className="my-plans">
          <div>我的主线<button aria-label="添加主线" onClick={() => setPlannerOpen(true)}><Plus size={16}/></button></div>
          {state.mainlines.map(m => (
            <section key={m.id} className={`plan-row ${m.id === activeMainline?.id ? 'chosen' : ''}`}>
              <button type="button" title={m.title} className="plan-select"
                onClick={() => { setView('plan'); void handleSelectMainline(m.id); }}>
                {m.track === 'project' ? <Folder size={16}/> : m.track === 'research' ? <FlaskConical size={16}/> : <BookOpen size={16}/>}
                <span>{m.title}</span>
              </button>
              <button type="button" className="ps-item-del" title="删除主线"
                aria-label={`删除主线「${m.title}」`} onClick={() => setDeletePlanId(m.id)}>
                <Trash2 size={14}/>
              </button>
            </section>
          ))}

        </div>

        <div className="sb-footer">
          {/* Calm ambient ocean micro-window (click to open Sanctuary & Mic controls) */}
          <button
            type="button"
            className="ocean-mini-card"
            onClick={() => setOceanOpen(true)}
            title="打开海洋生态与环境音量"
          >
            <OceanCanvas
              variant="micro"
              ocean={state.ocean}
              agents={agents}
              quests={state.quests}
              noiseState={noise.noiseState}
              noiseLevel={noise.level}
              burstSeq={burstSeq}
              selectedQuestId={null}
              onSelectQuest={() => setOceanOpen(true)}
            />
            <div className="omc-overlay">
              <span className="omc-xp">{state.ocean.xp} XP</span>
              <span className="omc-biome">
                {noise.noiseState === 'noisy' ? '偏吵' : BIOME_META[state.ocean.biome].name}
              </span>
            </div>
          </button>

          {timerRunning && <button className="sb-item" onClick={() => setView('plan')}><Clock3 size={16}/>{formatTimer(remainingSec)} · 返回专注</button>}
          <ThemeSwitcher theme={theme} onChange={setTheme} />

          <div className="sb-bottom-actions">
            <button
              type="button"
              className={`sb-micro-btn ${noise.enabled ? 'on' : ''}`}
              onClick={noise.toggle}
              title="本地麦克风检测（不录音）"
            >
              {noise.enabled ? <Mic size={13} /> : <MicOff size={13} />}
              <span>{noise.enabled ? '收音' : '静音'}</span>
            </button>
            <span className="sb-status"><span className={`sb-dot ${connected?'on':'off'}`}/>{connected ? onlineCli+' 在线':'离线'}</span>
            <button
              type="button"
              className="sb-micro-btn icon-only"
              onClick={() => setSettingsOpen(true)}
              title="设置与 CLI 状态"
              aria-label="设置与 CLI 状态"
            >
              <Settings size={13} />
            </button>
          </div>
        </div>
      </aside>

      {/* ========== Clean Single-Focus Main Stage ========== */}
      <main className={`v2-main ${view === 'explore' || view === 'archive' || view === 'bot' ? 'locked-scroll' : ''}`}>
        {toast && (
          <div className={`toast-banner tone-${toast.tone || 'info'}`}>
            {toast.tone === 'gold' ? (
              <Sparkles size={14} />
            ) : toast.tone === 'warn' ? (
              <AlertCircle size={14} />
            ) : (
              <CheckCircle2 size={14} />
            )}
            <span>{toast.text}</span>
          </div>
        )}

        {/* ===== TAB 1: 计划 (Home + Mainline Progress + Quick Dispatch) ===== */}
        {view === 'plan' && (
          <div className="plan-page workspace">
            <header className="work-head">
              <div className="work-head-title">
                <h1>个人工作区</h1>
                <span className="work-tagline">让好奇心自由探索，让注意力留在主线</span>
              </div>
              <button className="plain mobile-settings" onClick={() => setSettingsOpen(true)} aria-label="偏好设置"><Settings size={16}/></button>
              <button className="plain" onClick={toggleAmbience} title="海浪白噪音">
                {ambienceOn ? <Volume2 size={17}/> : <VolumeX size={17}/>} 海浪声
              </button>
              <button className="outline new-mainline-btn" onClick={() => setPlannerOpen(true)}><Plus size={16}/>新建主线</button>
            </header>
            <section className="voyage">
              <NightSea/>
              <div className="voyage-copy">
                <div className="voyage-type"><Flag size={15}/> 当前主线 <i/> {trackMeta.label}</div>
                <PlanSwitcher plans={state.mainlines} activePlan={activeMainline}
                  onSelect={id => void handleSelectMainline(id)}
                  onDelete={setDeletePlanId}
                  onCreateNew={() => setPlannerOpen(true)}/>
                <div className="journey"><div><div style={{width: percent + '%'}}/></div><b>{percent}%</b></div>
                <div className="voyage-actions">
                  <span className="voyage-stat">已完成 {done} / {steps.length} 步</span>
                  <span className="voyage-stat-sep">·</span>
                  <span className="voyage-stat">累计专注 <b>{focusDisplay}</b></span>
                  {runningQuests.length > 0 && (
                    <button
                      type="button"
                      className="voyage-chip is-running"
                      onClick={() => openExploreWithFilter('running')}
                    >
                      探索中 {runningQuests.length} 个
                      <ArrowRight size={12} />
                    </button>
                  )}
                  <button
                    type="button"
                    className={`voyage-chip ${waitingQuests.length > 0 ? 'is-waiting' : ''}`}
                    onClick={() => openExploreWithFilter('todo')}
                    title="前往探索任务查看并处理待验收或异常问题"
                  >
                    待处理 {waitingQuests.length} 个
                    <ArrowRight size={12} />
                  </button>
                  <button
                    type="button"
                    className="voyage-chip"
                    onClick={() => openExploreWithFilter('parked')}
                    title="前往探索任务查看被拦截暂存的问题"
                  >
                    暂存箱 {parkedQuests.length} 个
                    <ArrowRight size={12} />
                  </button>
                </div>
              </div>
            </section>

            {/* Primary Product Entry: Elevated Gatekeeper / Master Bot / Direct Local Agent Hub */}
            <section
              className={`work-card capture command-hub ${capturePulse > 0 ? 'is-pulsing' : ''} ${hubDragOver ? 'is-dragover' : ''}`}
              key={capturePulse > 0 ? `hub-${capturePulse}` : 'hub-0'}
              aria-label="防套娃守门员与快速提问入口"
              onDragOver={(e) => { e.preventDefault(); setHubDragOver(true); }}
              onDragLeave={() => setHubDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setHubDragOver(false);
                const files = Array.from(e.dataTransfer.files).slice(0, 3);
                for (const f of files) void handleUploadDocument(f, activeMainline?.id);
              }}
            >
              <div className="work-label hub-head">
                <Lightbulb size={19}/>
                <span>防套娃守门员</span>
                <span className="muted">先判「必须懂 / 可推迟 / 先跳过」，不打断主线</span>
                <kbd className="hub-kbd" title="在任意页面按 ⌘K 或 Ctrl+K 回到这里">⌘K</kbd>
                <button
                  type="button"
                  className="hub-bot-btn"
                  disabled={botSending}
                  onClick={() => {
                    const text = questionInput.trim();
                    openBotPage();
                    if (text) {
                      void handleBotSendChat(text, state.personalAgent.autoDispatch);
                      setQuestionInput('');
                    }
                  }}
                  title={questionInput.trim() ? '将当前问题交给主脑对话并自动拆解' : `打开主脑 ${state.personalAgent?.name || '鲸汐'} 对话`}
                >
                  <span className="hub-bot-emoji">{state.personalAgent?.avatar || '🐋'}</span>
                  <span>{questionInput.trim() ? `发给${botShortName}` : `问主脑 · ${botShortName}`}</span>
                  <ArrowRight size={13} />
                </button>
              </div>

              <form className="capture-form hub-form" onSubmit={e => {
                e.preventDefault();
                if (!questionInput.trim()) return;
                void handleTriage(questionInput);
              }}>
                <input
                  ref={hubFileInputRef}
                  type="file"
                  hidden
                  accept=".pdf,.md,.markdown,.txt,.tex,.rst,.csv,.json,.py,.cu,.cuh,.cpp,.c,.h,.ts,.tsx,.js,.mjs,.yml,.yaml"
                  onChange={(e) => {
                    const files = Array.from(e.target.files || []).slice(0, 3);
                    for (const f of files) void handleUploadDocument(f, activeMainline?.id);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  className="attach-plus-btn"
                  disabled={uploadingDoc}
                  onClick={() => hubFileInputRef.current?.click()}
                  title="上传 PDF 论文或参考文档（支持拖入）"
                  aria-label="上传 PDF 或参考文档"
                >
                  {uploadingDoc ? <Loader2 size={15} className="spin" /> : <Plus size={16} strokeWidth={2.2} />}
                </button>
                <input
                  ref={inputRef}
                  placeholder={
                    directAgent
                      ? `输入问题，可「先判优先级」或直接派给 ${AGENT_CREATURE_META[directAgent].emoji} ${AGENT_CREATURE_META[directAgent].name}…`
                      : activeMainlineDocs.length > 0
                      ? `围绕《${activeMainlineDocs[0].title.slice(0, 18)}》提问，回车先判优先级…`
                      : '冒出疑问、想法或代码问题？点 + 上传 PDF，回车先判优先级…'
                  }
                  value={questionInput}
                  maxLength={2000}
                  onChange={e => setQuestionInput(e.target.value)}
                />
                <button
                  type="button"
                  className="plain park"
                  disabled={!activeMainline || savingIdea || !questionInput.trim()}
                  onClick={async () => { if (await parkIdea(questionInput)) setQuestionInput(''); }}
                  title="不调用 AI，直接先记下稍后再看"
                >
                  <Bookmark size={15}/>仅暂存
                </button>
                <button type="submit" className="solid hub-submit" disabled={triaging || !questionInput.trim()}>
                  {triaging ? <Loader2 size={15} className="spin"/> : <Sparkles size={15}/>}
                  {triaging ? '判断中…' : '先判优先级'}
                </button>
              </form>

              <div className="hub-entry-row">
                <div className="hub-agents">
                  <span className="hub-row-label">直派助手</span>
                  {agents.map((a) => {
                    const active = directAgent === a.id;
                    return (
                      <button
                        key={a.id}
                        type="button"
                        disabled={!a.available}
                        className={`hub-agent-pill ${active ? 'active' : ''}`}
                        onClick={() => {
                          setDirectAgent(prev => {
                            const next = prev === a.id ? null : a.id;
                            if (next !== prev) setDirectModel('');
                            return next;
                          });
                          inputRef.current?.focus();
                        }}
                        title={a.available ? `${a.role}（点击切换直派给 ${a.name}）` : `${a.name} 未安装`}
                      >
                        <i className={`sb-dot ${a.available ? 'on' : 'off'}`} />
                        <span>{a.emoji} {a.name}</span>
                      </button>
                    );
                  })}
                  {directAgent && (
                    <div className="hub-direct-controls">
                      {(() => {
                        const dInfo = agents.find((a) => a.id === directAgent);
                        return (
                          <ModelSelect
                            compact
                            ariaLabel={`选择 ${AGENT_CREATURE_META[directAgent].name} 模型`}
                            value={directModel}
                            models={dInfo?.models}
                            defaultLabel={dInfo?.selectedModel ? '跟随全局默认' : 'CLI 默认'}
                            defaultHint={dInfo?.selectedModel || dInfo?.defaultModel}
                            onChange={setDirectModel}
                          />
                        );
                      })()}
                      <button
                        type="button"
                        className="ghost-btn-xs"
                        onClick={() => setExploreMode(m => m === 'readonly' ? 'knowledge' : 'readonly')}
                        title="切换探索权限模式"
                      >
                        {exploreMode === 'readonly' ? '只读查代码' : '纯知识探索'}
                      </button>
                      <button
                        type="button"
                        className="hub-direct-send"
                        disabled={dispatching || !questionInput.trim()}
                        onClick={() => {
                          const text = questionInput.trim();
                          if (!text || !directAgent) return;
                          void handleDispatch(text, directAgent, exploreMode, undefined, directModel || undefined);
                        }}
                        title="跳过守门员，直接派给所选助手后台执行"
                      >
                        <Send size={12} />
                        <span>直派给 {AGENT_CREATURE_META[directAgent].name}</span>
                      </button>
                      <button
                        type="button"
                        className="plain hub-direct-clear"
                        aria-label="取消直派"
                        onClick={() => {
                          setDirectAgent(null);
                          setDirectModel('');
                        }}
                      >
                        <X size={13} />
                      </button>
                    </div>
                  )}
                </div>

                <div className="hub-docs-strip">
                  <span className="hub-row-label">参考资料</span>
                  {activeMainlineDocs.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      className="doc-chip"
                      onClick={() => handleOpenDoc(d.id)}
                      title={`${d.title}（点击打开阅读器 / 目录 / 全文检索）`}
                    >
                      <FileText size={12} />
                      <span className="doc-chip-name">{d.name}</span>
                      <small>{d.pageCount}p</small>
                    </button>
                  ))}
                  <button
                    type="button"
                    className="doc-chip is-add"
                    disabled={uploadingDoc}
                    onClick={() => hubFileInputRef.current?.click()}
                  >
                    <Plus size={12} />
                    <span>{uploadingDoc ? '解析中…' : activeMainlineDocs.length ? '继续上传' : '上传 PDF / 资料'}</span>
                  </button>
                </div>
              </div>

              {undispatchedSuggestions.length > 0 && (
                <div className="hub-sug-row">
                  <span className="hub-row-label">推荐探索</span>
                  <div className="hub-sug-list">
                    {undispatchedSuggestions.slice(0, 3).map((s) => {
                      const recMeta = AGENT_CREATURE_META[s.recommendedAgent];
                      return (
                        <button
                          key={s.id}
                          type="button"
                          className="hub-sug-chip"
                          title={`${s.question}\n推荐原因：${s.reason}`}
                          onClick={() => {
                            setQuestionInput(s.question);
                            if (agents.some((a) => a.id === s.recommendedAgent && a.available)) {
                              setDirectAgent(s.recommendedAgent);
                            }
                            if (s.recommendedMode) setExploreMode(s.recommendedMode);
                            inputRef.current?.focus();
                          }}
                        >
                          <span>{recMeta.emoji}</span>
                          <span className="hub-sug-text">{s.question}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {latestTriage && (
                <div className={`triage-result-card v-${latestTriage.verdict}`}>
                  <div className="trc-head">
                    <span className="trc-badge">
                      {latestTriage.verdict === 'essential'
                        ? '🔴 必须现在懂 · 最小必要解释'
                        : latestTriage.verdict === 'defer'
                        ? '🟡 可以推迟 · 已静默转入后台'
                        : '⚪ 偏离目标 · 已拦截暂存'}
                    </span>
                    <button
                      type="button"
                      className="plain"
                      onClick={() => openQuest(latestTriage.questId)}
                    >
                      查看详情 →
                    </button>
                  </div>
                  <div className="trc-q">问题：{latestTriage.question}</div>
                  <div className="trc-reason">{latestTriage.verdictReason}</div>
                  {latestTriage.minimalAnswer && (
                    <div className="markdown-body trc-answer">
                      <MarkdownMath>{latestTriage.minimalAnswer}</MarkdownMath>
                    </div>
                  )}
                </div>
              )}

              {activeMainline?.ideas?.map(idea => <div className="idea" key={idea.id}>
                <Bookmark size={14}/><span>{idea.text}</span><small>{steps.find(s => s.id===idea.stepId)?.title}</small>
                <button className="plain" onClick={() => {setQuestionInput(idea.text);inputRef.current?.focus()}}>填入</button>
                <button className="plain" aria-label="移除想法" onClick={() => void parkIdea('',idea.id)}><X size={15}/></button>
              </div>)}
            </section>

            <div className="work-grid">
              <section className="work-card now">
                <div className="work-label"><ScanLine size={19}/>当前专注
                  <span className="duration">
                    {current && <><Clock3 size={14}/>预计 {current.durationMin} 分钟 · </>}已专注 {focusDisplay}
                  </span>
                </div>
                {current && activeMainline ? <>
                  <div className="now-title-row">
                    <h2>{current.title}</h2>
                    {current.pageRef && activeMainlineDocs[0] && (
                      <button
                        type="button"
                        className="page-ref-chip"
                        onClick={() => handleOpenDoc(activeMainlineDocs[0].id, parsePageStart(current.pageRef))}
                        title="打开参考论文跳转到对应页码"
                      >
                        <FileText size={11} />
                        <span>{current.pageRef}</span>
                      </button>
                    )}
                  </div>
                  <p>{current.description || '写下这一步的完成标准，结束时对照检查。'}</p>
                  <div className="clock-row">
                    <button className="time" onClick={() => setSettingsOpen(true)} title="点击调整专注时长">{formatTimer(remainingSec)}</button>
                    <button className="solid" onClick={() => {
                      if (timerRunning) {
                        void flushFocusTick(unsyncedFocusRef.current);
                        unsyncedFocusRef.current = 0;
                        setLiveUnsyncedSec(0);
                      }
                      setTimerRunning(v => !v);
                    }}>
                      {timerRunning ? <Pause size={15} fill="currentColor"/> : <Play size={15} fill="currentColor"/>}
                      {timerRunning ? '暂停专注' : remainingSec < timerDurationMin*60 ? '继续专注' : '开始专注'}
                    </button>
                    <button className="plain" aria-label="重置专注" title="重置专注计时" onClick={resetClock}><RotateCcw size={17}/></button>
                  </div>
                  <div className="bottom-line">
                    <button className="plain note-link" onClick={() => editStep(current)}>
                      <FileText size={16}/><span>{current.note || '记录进展'}</span>
                    </button>
                    <button className="outline" onClick={() => void handleToggleStep(activeMainline.id,current.id,true)}>
                      <Check size={16}/>完成此步
                    </button>
                  </div>
                </> : <>
                  <h2>{activeMainline ? '主线已完成' : '从一个明确的目标开始'}</h2>
                  <p>{activeMainline ? '回顾步骤笔记，整理暂存的想法，再决定下一条主线。' : '选择模板或自己列出步骤。'}</p>
                  <button className="solid" onClick={() => setPlannerOpen(true)}><Plus size={15}/>新建主线</button>
                </>}
              </section>
              <section className="work-card route">
                <div className="work-label"><Route size={19}/>主线路径
                  {activeMainline && (
                    <button type="button" className="plain route-add-btn" onClick={() => setAddingStep((v) => !v)}>
                      <Plus size={14}/>加步骤
                    </button>
                  )}
                  <button className="plain" onClick={() => setMapOpen(true)}><Network size={15}/>查看全图</button>
                </div>
                {steps.map((step,i) => <button key={step.id} className={'waypoint '+(step.done?'past':current===step?'present':'')} onClick={() => editStep(step)}>
                  <span>{step.done ? <Check size={14} strokeWidth={3}/> : i+1}</span>
                  <strong>{step.title}</strong>
                  {step.pageRef && <em className="wp-page-ref">{step.pageRef}</em>}
                  <small>{current===step?'进行中':step.durationMin+' min'}</small>
                </button>)}
                {addingStep && activeMainline && (
                  <form
                    className="add-step-inline"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleAddStep(activeMainline.id);
                    }}
                  >
                    <input
                      autoFocus
                      type="text"
                      placeholder="新步骤标题…"
                      value={newStepTitle}
                      onChange={(e) => setNewStepTitle(e.target.value)}
                    />
                    <input
                      type="text"
                      className="asi-page"
                      placeholder="页码如 p.4-6"
                      value={newStepPage}
                      onChange={(e) => setNewStepPage(e.target.value)}
                    />
                    <button type="submit" className="ghost-btn-xs" disabled={!newStepTitle.trim()}>添加</button>
                  </form>
                )}
                {!steps.length && <p>创建计划后，这里会显示你的步骤。</p>}
              </section>
            </div>
          </div>
        )}
        {/* ===== TAB 1.5: 主脑对话 (Full-Page Personal Agent Studio) ===== */}
        {view === 'bot' && state.personalAgent && (
          <div className="bot-page-wrap">
            <PersonalAgentModal
              open
              fullPage
              key={activeMainline?.id}
              onClose={() => setView('plan')}
              bot={state.personalAgent}
              legacyMessages={(state.botMessages || []).filter(m => !m.mainlineId)}
              messages={(state.botMessages || []).filter(m => m.mainlineId === activeMainline?.id)}
              agents={agents}
              quests={state.quests}
              documents={allDocuments}
              uploadingDoc={uploadingDoc}
              activeMainline={activeMainline}
              memoriesCount={(state.memories || []).length}
              skillsCount={(state.skills || []).length}
              sending={botSending}
              onPark={parkIdea}
              onUploadDoc={(file) => handleUploadDocument(file, activeMainline?.id)}
              onOpenDoc={handleOpenDoc}
              onReturn={() => {
                setSidePanel(null);
                setView('plan');
                document.querySelector('.v2-main')?.scrollTo(0, 0);
              }}
              onSendChat={handleBotSendChat}
              onSaveConfig={handleBotSaveConfig}
              onClearChat={handleBotClearChat}
              onOpenQuest={(qid) => setSidePanel({ kind: 'quest', questId: qid, fromBot: true })}
              onOpenArchive={() => {
                setSidePanel(null);
                setView('archive');
              }}
              onOpenExplore={() => {
                setSidePanel(null);
                setView('explore');
              }}
              onJumpCapture={jumpToCapture}
            />
          </div>
        )}

        {/* ===== TAB 2: 探索 (Focused Scoped Inbox + Summary → Verify → Merge) ===== */}
        {view === 'explore' && (
          <React.Suspense fallback="正在载入探索任务…">
            <div className="inbox-layout">
              <div className="inbox-list-col surface-card">
                <div className="il-head">
                  <h2 className="il-title">探索任务</h2>
                  <div className="il-scope-toggle" role="tablist" aria-label="任务范围">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={questScope === 'current'}
                      className={`il-scope-btn ${questScope === 'current' ? 'active' : ''}`}
                      onClick={() => setQuestScope('current')}
                      title={activeMainline ? `仅看「${activeMainline.title}」` : '当前主线'}
                    >
                      当前主线 <span>{currentScopeQuests.length}</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={questScope === 'all'}
                      className={`il-scope-btn ${questScope === 'all' ? 'active' : ''}`}
                      onClick={() => setQuestScope('all')}
                    >
                      全部 <span>{state.quests.length}</span>
                    </button>
                  </div>
                </div>

                {questScope === 'current' && activeMainline && (
                  <div className="il-scope-note" title={activeMainline.title}>
                    <span className="il-scope-name">{activeMainline.title}</span>
                    <button className="il-other-link" onClick={() => setMapOpen(true)}><Network size={13}/>查看全图</button>
                    {allBucketCounts.todo > bucketCounts.todo && (
                      <button
                        type="button"
                        className="il-other-link"
                        onClick={() => {
                          setQuestScope('all');
                          setQuestFilter('todo');
                        }}
                      >
                        其他主线待处理 +{allBucketCounts.todo - bucketCounts.todo}
                      </button>
                    )}
                  </div>
                )}

                <div className="il-filters" role="tablist" aria-label="状态筛选">
                  {(
                    [
                      ['todo', '待处理'],
                      ['running', '进行中'],
                      ['parked', '暂存箱'],
                      ['archived', '已归档'],
                    ] as Array<[QuestFilter, string]>
                  ).map(([k, lbl]) => {
                    const count = bucketCounts[k];
                    return (
                      <button
                        key={k}
                        type="button"
                        role="tab"
                        aria-selected={questFilter === k}
                        className={`il-bucket-tab ${questFilter === k ? 'active' : ''} ${
                          k === 'todo' && count > 0 ? 'has-todo' : ''
                        }`}
                        onClick={() => setQuestFilter(k)}
                      >
                        <span>{lbl}</span>
                        <span className="il-bucket-count">{count}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="il-items">
                  {filteredQuests.length === 0 ? (
                    <div className="simple-empty il-empty-box">
                      <span>
                        {questScope === 'current'
                          ? `当前主线「${
                              questFilter === 'todo'
                                ? '待处理'
                                : questFilter === 'running'
                                ? '进行中'
                                : questFilter === 'parked'
                                ? '暂存箱'
                                : '已归档'
                            }」暂无任务`
                          : '该分类下暂无任务'}
                      </span>
                      {questScope === 'current' && allBucketCounts[questFilter] > 0 && (
                        <button
                          type="button"
                          className="ghost-btn-xs"
                          onClick={() => setQuestScope('all')}
                        >
                          查看全部主线（{allBucketCounts[questFilter]}）
                        </button>
                      )}
                      {questFilter !== 'todo' && bucketCounts.todo > 0 && (
                        <button
                          type="button"
                          className="ghost-btn-xs"
                          onClick={() => setQuestFilter('todo')}
                        >
                          去看待处理（{bucketCounts.todo}）
                        </button>
                      )}
                    </div>
                  ) : (
                    filteredQuests.map((q) => {
                      const meta = AGENT_CREATURE_META[q.agent];
                      const active = activeQuest?.id === q.id;
                      const ml = q.mainlineId ? mainlineById.get(q.mainlineId) : undefined;
                      const stepName = ml?.steps.find((s) => s.id === q.parentStepId)?.title;
                      const contextText =
                        questScope === 'all'
                          ? ml?.title || '未关联主线'
                          : stepName || '自由探索';
                      const pillClass = q.merged ? 'merged' : q.status;
                      const pillText = q.merged
                        ? '已合并'
                        : q.status === 'parked'
                        ? '已暂存'
                        : q.status === 'waiting_challenge'
                        ? '待验收'
                        : q.status === 'mastered'
                        ? '已掌握'
                        : q.status === 'error'
                        ? '异常'
                        : q.status === 'cancelled'
                        ? '已取消'
                        : q.status === 'tool_use'
                        ? '查证中'
                        : '探索中';
                      const masteryText =
                        q.masteryLevel === 'weak'
                          ? '仍薄弱'
                          : q.masteryLevel === 'partial'
                          ? '初步掌握'
                          : q.masteryLevel === 'solid'
                          ? '已掌握'
                          : '';
                      const verdictLabel =
                        q.verdict === 'essential'
                          ? '必懂'
                          : q.verdict === 'defer'
                          ? '可推迟'
                          : q.verdict === 'park'
                          ? '偏离'
                          : '';

                      return (
                        <button
                          key={q.id}
                          type="button"
                          className={`il-item tone-${getQuestBucket(q)} ${
                            q.status === 'error' ? 'is-error' : ''
                          } ${active ? 'active' : ''}`}
                          onClick={() => setSelectedQuestId(q.id)}
                        >
                          <div className="ili-head">
                            <span className="ili-q" title={q.question}>
                              {deriveQuestTitle(q.question)}
                            </span>
                            <span className={`status-pill pill-${pillClass}`}>{pillText}</span>
                          </div>
                          <div className="ili-meta-row">
                            <span className="ili-ctx" title={contextText}>
                              {contextText}
                            </span>
                            {verdictLabel && <span className={`ili-verdict v-${q.verdict}`}>{verdictLabel}</span>}
                            {masteryText && q.masteryLevel && (
                              <span className={`ili-mastery m-${q.masteryLevel}`}>{masteryText}</span>
                            )}
                            <span className="ili-agent" title={`${meta.name} · ${q.mode === 'readonly' ? '只读查证' : '知识探索'}`}>
                              {meta.emoji} {meta.name}
                            </span>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              <div className="inbox-detail-col">
                {activeQuest ? (
                  (() => {
                    const qMl = activeQuest.mainlineId
                      ? mainlineById.get(activeQuest.mainlineId)
                      : undefined;
                    const qStep = qMl?.steps.find((s) => s.id === activeQuest.parentStepId)?.title;
                    return (
                      <QuestDrawer
                        inline
                        quest={activeQuest}
                        track={activeQuest.track || curTrack}
                        mainlineTitle={qMl?.title}
                        stepTitle={qStep}
                        agents={agents}
                        documents={allDocuments}
                        uploadingDoc={uploadingDoc}
                        onClose={() => setSelectedQuestId(null)}
                        onCancel={(id) => void handleCancelQuest(id)}
                        onRetry={(id, agent, model) => void handleRetryQuest(id, agent, model)}
                        onDelete={handleDeleteQuest}
                        onUploadDoc={(file) => handleUploadDocument(file, activeQuest.mainlineId || activeMainline?.id)}
                        onOpenDoc={handleOpenDoc}
                        onAnswer={handleAnswerChallenge}
                        onHint={handleHint}
                        onExplain={handleExplain}
                        onMerge={handleMergeQuest}
                        onRecall={handleRecall}
                        onExploreNow={handleExploreNow}
                        onSendMessage={handleQuestSendMessage}
                      />
                    );
                  })()
                ) : (
                  <div className="surface-card empty-detail il-empty-detail">
                    <Inbox size={26} />
                    <strong>
                      {questFilter === 'todo'
                        ? '当前没有待处理的探索任务'
                        : questFilter === 'running'
                        ? '后台暂无正在执行的探索'
                        : questFilter === 'parked'
                        ? '暂存箱是空的'
                        : '暂无已归档的探索记录'}
                    </strong>
                    <p>
                      {questFilter === 'todo'
                        ? '注意力可以安心留在主线上。有疑问时按 ⌘K 交给守门员分流。'
                        : '切换左侧范围或状态标签查看其他任务。'}
                    </p>
                    <div className="il-empty-actions">
                      {questScope === 'current' && allBucketCounts[questFilter] > 0 && (
                        <button
                          type="button"
                          className="outline"
                          onClick={() => setQuestScope('all')}
                        >
                          查看全部主线（{allBucketCounts[questFilter]}）
                        </button>
                      )}
                      {questFilter !== 'todo' && bucketCounts.todo > 0 && (
                        <button
                          type="button"
                          className="solid"
                          onClick={() => setQuestFilter('todo')}
                        >
                          处理待办（{bucketCounts.todo}）
                        </button>
                      )}
                      <button type="button" className="plain" onClick={jumpToCapture}>
                        回到工作区提问 ⌘K
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </React.Suspense>
        )}

        {/* ===== TAB 3: 沉淀 (Daily Memory & Skills) ===== */}
        {view === 'archive' && (
          <div className="page-container">
            <div className="archive-entry-bar">
              <button type="button" className="ghost-btn-xs" onClick={jumpToCapture}>
                <Lightbulb size={12} />
                <span>快速提问 ⌘K</span>
              </button>
              <button type="button" className="ghost-btn-xs" onClick={openBotPage}>
                <span>{state.personalAgent?.avatar || '🐋'}</span>
                <span>问主脑 · {botShortName}</span>
              </button>
              {waitingQuests.length > 0 && (
                <button
                  type="button"
                  className="ghost-btn-xs archive-wait-btn"
                  onClick={() => openExploreWithFilter('todo')}
                >
                  <span>待处理 {waitingQuests.length} 个</span>
                  <ArrowRight size={12} />
                </button>
              )}
            </div>
            <React.Suspense fallback="正在载入知识沉淀…">
            <MemorySkillsModal
              open
              inline
              onClose={() => setView('plan')}
              automation={state.automation}
              memories={state.memories || []}
              skills={state.skills || []}
              agents={agents}
              onSaveConfig={handleSaveAutomationConfig}
              onRunNow={handleRunDistillationNow}
              onAddMemory={handleAddMemory}
              onDeleteMemory={handleDeleteMemory}
              onDeleteSkill={handleDeleteSkill}
            />
            </React.Suspense>
          </div>
        )}
      </main>

      {deletePlan && (
        <dialog ref={deleteDialogRef} className="delete-plan-dialog" aria-labelledby="delete-plan-title"
          onCancel={e => { e.preventDefault(); if (!deletingPlan) setDeletePlanId(null); }}
          onKeyDown={e => e.stopPropagation()}>
          <h2 id="delete-plan-title">删除主线「{deletePlan.title}」？</h2>
          <p>这条主线及其 {deletePlan.steps.length} 个步骤和步骤笔记将被删除，无法撤销。</p>
          <p>探索任务和文档会保留。主脑对话记录会保留，但无法再从这条主线打开。</p>
          {state.mainlines.length === 1 && <p>这是最后一条主线，删除后可重新创建。</p>}
          {deleteError && <p role="alert">{deleteError}</p>}
          <footer>
            <button type="button" className="outline" autoFocus disabled={deletingPlan}
              onClick={() => setDeletePlanId(null)}>取消</button>
            <button type="button" className="delete-plan-confirm" disabled={deletingPlan}
              onClick={() => void handleDeleteMainline()}>{deletingPlan ? '删除中…' : '确认删除'}</button>
          </footer>
        </dialog>
      )}

      {mapOpen && <div className="modal-backdrop" onClick={() => setMapOpen(false)}>
        <div className="modal-card glass full-route" role="dialog" aria-modal="true" aria-label="主线全图视图" onClick={e => e.stopPropagation()}>
          <div className="route-heading">
            <div className="progress-mode-switch" role="tablist" aria-label="切换进度视图">
              {([
                ['mindmap', '思维导图', Network],
                ['swimlane', '泳道图', Columns3],
                ['roadmap', '进度路线', GitCommitHorizontal],
              ] as const).map(([mode, label, Icon]) => (
                <button type="button" key={mode} role="tab" aria-selected={planVisual === mode}
                  className={`pms-btn ${planVisual === mode ? 'active' : ''}`}
                  onClick={() => setPlanVisual(mode)}>
                  <Icon size={14} /><span>{label}</span>
                </button>
              ))}
            </div>
            {planVisual !== 'roadmap' && (
              <label className="route-grouping" title="根据问题和结论中的关键词匹配步骤，不改变任务原始关联">
                <input type="checkbox" checked={byContent} onChange={e => setByContent(e.target.checked)} />
                按内容归类
              </label>
            )}
            <button className="icon-btn-sm" onClick={() => setMapOpen(false)} aria-label="关闭全图"><X size={16}/></button>
          </div>
          <section className="plan-visual-section"><React.Suspense fallback="正在加载全图…">
              {planVisual === 'roadmap' ? (
                <RoadmapProgress
                  mainline={activeMainline}
                  quests={currentScopeQuests}
                  onSelectQuest={selectMapQuest}
                  onToggleStep={(mlId, stepId) => void handleToggleStep(mlId, stepId)}
                />
              ) : planVisual === 'swimlane' ? (
                <QuestSwimlane mainline={activeMainline} quests={mapItems} onSelectQuest={selectMapQuest} />
              ) : (
                <ProgressMindmap
                  mainline={activeMainline}
                  quests={mapItems}
                  agents={agents}
                  onSelectQuest={selectMapQuest}
                  onToggleStep={(mlId, stepId) => void handleToggleStep(mlId, stepId)}
                />
              )}
            </React.Suspense></section>


        </div>
      </div>}
      {editing && activeMainline && <div className="modal-backdrop" onClick={() => setEditingNoteStepId(null)}>
        <div className="modal-card compact-modal glass step-edit" role="dialog" aria-modal="true" aria-label={`编辑步骤：${editing.title}`} onClick={e => e.stopPropagation()}>
          <div className="modal-head">
            <h2 className="modal-title">编辑步骤与笔记</h2>
            <button className="icon-btn-sm" onClick={() => setEditingNoteStepId(null)} aria-label="关闭笔记"><X size={16}/></button>
          </div>
          <div className="step-edit-grid">
            <label className="sc-field">
              <span>步骤标题</span>
              <input type="text" className="sc-input" value={stepTitleDraft} onChange={(e) => setStepTitleDraft(e.target.value)} />
            </label>
            <label className="sc-field">
              <span>预计时长 (min)</span>
              <input type="number" min={5} max={180} className="sc-input" value={stepDurDraft} onChange={(e) => setStepDurDraft(Number(e.target.value) || 20)} />
            </label>
            <label className="sc-field">
              <span>对应页码</span>
              <input type="text" className="sc-input" placeholder="如 p.4-6" value={stepPageDraft} onChange={(e) => setStepPageDraft(e.target.value)} />
            </label>
          </div>
          <label className="sc-field">
            <span>完成标准 / 说明</span>
            <input type="text" className="sc-input" value={stepDescDraft} onChange={(e) => setStepDescDraft(e.target.value)} placeholder="这一步具体做什么、怎样算完成" />
          </label>
          <label className="sc-field">
            <span>进展笔记</span>
            <textarea autoFocus className="clean-textarea" rows={5} value={noteDraft} onChange={e => setNoteDraft(e.target.value)}
              placeholder="已经完成了什么？还有什么疑问？下次从哪里继续？"/>
          </label>
          {latestNote !== baseNote && (
            <div className="sc-field" role="status">
              <span>另一处修改了笔记，请先核对最新内容。上方草稿会保留。</span>
              <textarea className="clean-textarea" rows={3} readOnly value={latestNote} aria-label="最新笔记" />
              <button type="button" className="outline" onClick={() => setBaseNote(latestNote)}>已核对，继续编辑草稿</button>
            </div>
          )}
          <div className="bottom-line">
            <div className="step-edit-left">
              {steps.length > 1 && (
                <button
                  type="button"
                  className="ghost-btn-xs danger-text"
                  onClick={() => {
                    if (window.confirm(`确认删除步骤「${editing.title}」？`)) {
                      void handleDeleteStep(activeMainline.id, editing.id);
                    }
                  }}
                >
                  <Trash2 size={12}/>
                  <span>删除步骤</span>
                </button>
              )}
              {stepPageDraft.trim() && activeMainlineDocs[0] && (
                <button
                  type="button"
                  className="ghost-btn-xs"
                  onClick={() => {
                    const p = parsePageStart(stepPageDraft);
                    setEditingNoteStepId(null);
                    handleOpenDoc(activeMainlineDocs[0].id, p);
                  }}
                >
                  <FileText size={12}/>
                  <span>打开原文 {stepPageDraft}</span>
                </button>
              )}
            </div>
            <div className="step-edit-right">
              <button className="plain" disabled={latestNote !== baseNote} onClick={() => void handleToggleStep(activeMainline.id,editing.id,!editing.done,noteDraft.trim(),baseNote)}>
                {editing.done?'重新打开此步':'保存并完成此步'}</button>
              <button className="solid" disabled={latestNote !== baseNote} onClick={() => void handleUpdateStepDetails(activeMainline.id,editing.id,{
                title: stepTitleDraft.trim() || editing.title,
                description: stepDescDraft.trim(),
                durationMin: Math.max(5, Math.min(180, Number(stepDurDraft) || 20)),
                pageRef: stepPageDraft.trim(),
                note: noteDraft.trim(),
              })}>保存更改</button>
            </div>
          </div>
        </div>
      </div>}
      {/* ===== LIGHTWEIGHT OVERLAY: 新建计划 ===== */}
      {plannerOpen && (
        <div className="modal-backdrop" onClick={() => setPlannerOpen(false)}>
          <div
            className={`modal-card compact-modal glass ${plannerDragOver ? 'is-dragover' : ''}`}
            role="dialog"
            aria-modal="true"
            aria-label="新建主线计划"
            onClick={(e) => e.stopPropagation()}
            onDragOver={(e) => { e.preventDefault(); setPlannerDragOver(true); }}
            onDragLeave={() => setPlannerDragOver(false)}
            onDrop={async (e) => {
              e.preventDefault();
              setPlannerDragOver(false);
              for (const f of Array.from(e.dataTransfer.files).slice(0, 3)) {
                const doc = await handleUploadDocument(f);
                if (doc) {
                  setPlannerDocIds((prev) => (prev.includes(doc.id) ? prev : [...prev, doc.id]));
                  setPlanTrack('research');
                  setGoalInput((prev) => prev.trim() ? prev : `精读论文《${doc.title}》，理清核心问题、方法、实验与局限`);
                }
              }
            }}
          >
            <div className="modal-head">
              <div>
                <div className="rail-eyebrow">新建主线计划</div>
                <h2 className="modal-title">选择模板、上传论文或制定自己的计划</h2>
              </div>
              <button
                type="button"
                className="icon-btn-sm"
                onClick={() => setPlannerOpen(false)}
                aria-label="关闭新建计划"
              >
                <X size={16} />
              </button>
            </div>
            <div className="inline-planner">
              <div className="track-switch-row">
                {(['study', 'research', 'project'] as TaskTrack[]).map((tr) => {
                  const tm = TRACK_META[tr];
                  const active = planTrack === tr;
                  return (
                    <button
                      key={tr}
                      type="button"
                      className={`track-switch-btn ${active ? 'active' : ''}`}
                      style={active ? { color: tm.accent, borderColor: tm.accent, background: tm.softBg } : undefined}
                      onClick={() => setPlanTrack(tr)}
                    >
                      {tm.emoji} {tr === 'study' ? '学习' : tr === 'research' ? '科研' : '项目'}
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
                    onClick={() => void handlePlanMainline({ presetId: p.id })}
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              {/* PDF / Document Upload Zone */}
              <div className="planner-upload-zone">
                <input
                  ref={plannerFileInputRef}
                  type="file"
                  hidden
                  accept=".pdf,.md,.markdown,.txt,.tex,.rst,.csv,.json,.py,.cu,.cuh,.cpp,.c,.h,.ts,.tsx,.js,.mjs,.yml,.yaml"
                  onChange={async (e) => {
                    const files = Array.from(e.target.files || []).slice(0, 3);
                    e.target.value = '';
                    for (const f of files) {
                      const doc = await handleUploadDocument(f);
                      if (doc) {
                        setPlannerDocIds((prev) => (prev.includes(doc.id) ? prev : [...prev, doc.id]));
                        if (doc.kind === 'pdf' && !goalInput.trim()) {
                          setPlanTrack('research');
                          setGoalInput(`精读论文《${doc.title}》，梳理核心问题、方法、实验证据与局限`);
                        }
                      }
                    }
                  }}
                />
                <button
                  type="button"
                  className="puz-trigger"
                  disabled={uploadingDoc}
                  onClick={() => plannerFileInputRef.current?.click()}
                >
                  <span className="attach-plus-btn sm">
                    {uploadingDoc ? <Loader2 size={13} className="spin" /> : <Plus size={14} strokeWidth={2.2} />}
                  </span>
                  <span>
                    {uploadingDoc
                      ? '正在上传并提取目录与正文…'
                      : '上传 PDF 论文 / Markdown / 文本（支持拖入，AI 将按真实章节与页码拆解）'}
                  </span>
                </button>
                {plannerDocIds.length > 0 && (
                  <div className="puz-chips">
                    {plannerDocIds.map((did) => {
                      const d = allDocuments.find((item) => item.id === did);
                      if (!d) return null;
                      return (
                        <span key={did} className="doc-chip">
                          <FileText size={11} />
                          <span className="doc-chip-name">{d.name}</span>
                          <small>{d.pageCount} 页 · {d.toc?.length || 0} 节</small>
                          <button
                            type="button"
                            className="doc-chip-x"
                            aria-label={`移除 ${d.name}`}
                            onClick={() => setPlannerDocIds((prev) => prev.filter((id) => id !== did))}
                          >
                            <X size={10} />
                          </button>
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="minute-pills">
                <button className={`mini-pill ${!manual?'active':''}`} onClick={() => setManual(false)}>AI 拆解</button>
                <button className={`mini-pill ${manual?'active':''}`} onClick={() => setManual(true)}>手动列步骤</button>
              </div>
              <textarea
                rows={manual ? 2 : 3}
                className="clean-textarea"
                placeholder={TRACK_META[planTrack].placeholder}
                value={goalInput}
                onChange={(e) => setGoalInput(e.target.value)}
              />

              {manual && <textarea className="clean-textarea" rows={5} placeholder="每行一个可完成的步骤，最多 20 步" value={manualSteps} onChange={e => setManualSteps(e.target.value)}/>}
              <div className="planner-row">
                <div className="minute-pills">
                  {[60, 90, 120, 180].map((m) => (
                    <button
                      key={m}
                      type="button"
                      className={`mini-pill ${planMinutes === m ? 'active' : ''}`}
                      onClick={() => setPlanMinutes(m)}
                    >
                      {m}m
                    </button>
                  ))}
                  <input
                    type="number"
                    min={15}
                    max={480}
                    step={15}
                    aria-label="自定义总时长（分钟）"
                    className="plan-min-input"
                    value={planMinutes}
                    onChange={(e) => setPlanMinutes(Math.max(15, Math.min(480, Number(e.target.value) || 90)))}
                  />
                </div>
                {!manual && (
                  <>
                    <CustomSelect
                      ariaLabel="选择拆解伙伴"
                      placement="top"
                      value={planAgent}
                      onChange={(val) => {
                        setPlanAgent(val as AgentId);
                        setPlanModel('');
                      }}
                      options={agents.map((a) => ({
                        value: a.id,
                        label: `${a.emoji} ${a.name} 拆解`,
                        hint: a.available ? `v${a.version || 'ready'}` : '未安装',
                        disabled: !a.available,
                      }))}
                    />
                    {(() => {
                      const pInfo = agents.find((a) => a.id === planAgent);
                      return (
                        <ModelSelect
                          compact
                          placement="top"
                          ariaLabel="选择拆解模型"
                          value={planModel}
                          models={pInfo?.models}
                          defaultLabel={pInfo?.selectedModel ? '跟随全局默认' : 'CLI 默认'}
                          defaultHint={pInfo?.selectedModel || pInfo?.defaultModel}
                          onChange={setPlanModel}
                        />
                      );
                    })()}
                  </>
                )}
                <button
                  type="button"
                  className="primary-btn-sm ml-auto"
                  disabled={planning || uploadingDoc || !goalInput.trim() || (manual && !manualSteps.trim())}
                  onClick={() =>
                    void handlePlanMainline({
                      goal: goalInput.trim(),
                      totalMinutes: planMinutes,
                      steps: manual ? manualSteps.split('\n') : undefined,
                      agent: planAgent,
                      model: !manual && planModel ? planModel : undefined,
                      track: planTrack,
                      documentIds: plannerDocIds.length ? plannerDocIds : undefined,
                    })
                  }
                >
                  {planning ? <Loader2 size={13} className="spin" /> : <Sparkles size={13} />}
                  <span>{planning ? '创建中…' : manual ? '创建计划' : '生成计划'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===== LIGHTWEIGHT OVERLAY: 海洋生态与环境音量 ===== */}
      {oceanOpen && (
        <div className="modal-backdrop" onClick={() => setOceanOpen(false)}>
          <div className="modal-card ocean-modal glass" role="dialog" aria-modal="true" aria-label="海洋生态与环境音" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div>
                <div className="rail-eyebrow">海洋生态与环境音</div>
                <h2 className="modal-title">
                  {BIOME_META[state.ocean.biome].name} · {state.ocean.xp} XP · 专注 {focusMins}m
                </h2>
              </div>
              <button
                type="button"
                className="icon-btn-sm"
                onClick={() => setOceanOpen(false)}
                aria-label="关闭海洋生态"
              >
                <X size={16} />
              </button>
            </div>

            <div className="sanctuary-canvas-wrap compact">
              <OceanCanvas
                variant="full"
                ocean={state.ocean}
                agents={agents}
                quests={state.quests}
                noiseState={noise.noiseState}
                noiseLevel={noise.level}
                burstSeq={burstSeq}
                selectedQuestId={selectedQuestId}
                onSelectQuest={openQuest}
              />
              {noise.noiseState === 'noisy' && (
                <div className="sanctuary-noise-banner">海域有点吵，鱼群已躲进珊瑚礁…</div>
              )}
            </div>

            <div className="ocean-modal-controls">
              <div className="noise-ctrl-row">
                <button type="button" className="ghost-btn-sm" onClick={noise.toggle}>
                  {noise.enabled ? <Mic size={13} /> : <MicOff size={13} />}
                  <span>{noise.enabled ? '关闭麦克风' : '开启麦克风（不录音）'}</span>
                </button>
                <button type="button" className="ghost-btn-sm" onClick={toggleAmbience}>
                  {ambienceOn ? <Volume2 size={13} /> : <VolumeX size={13} />}
                  <span>{ambienceOn ? '关闭海浪' : '海浪白噪音'}</span>
                </button>
                <button type="button" className="ghost-btn-sm" onClick={() => noise.simulateSpike('noisy')}>
                  模拟嘈杂
                </button>
                <div className="noise-bar-track wide">
                  <div
                    className={`noise-bar-fill state-${noise.noiseState}`}
                    style={{ width: `${Math.max(noise.enabled || noise.level > 0 ? 6 : 0, noise.level)}%` }}
                  />
                </div>
              </div>

              <div className="biome-grid">
                {(Object.keys(BIOME_META) as OceanState['biome'][]).map((bKey) => {
                  const b = BIOME_META[bKey];
                  const unlocked = state.ocean.unlockedBiomes.includes(bKey);
                  const active = state.ocean.biome === bKey;
                  return (
                    <button
                      key={bKey}
                      type="button"
                      disabled={!unlocked}
                      className={`biome-card biome-${bKey} ${active ? 'active' : ''}`}
                      onClick={() => void handleSwitchBiome(bKey)}
                    >
                      <div className="biome-name">
                        {!unlocked && <Lock size={11} />}
                        <span>{b.name}</span>
                      </div>
                      <div className="biome-sub">{unlocked ? b.subtitle : `${b.unlockXp} XP`}</div>
                    </button>
                  );
                })}
              </div>

              <div className="creature-grid-8">
                {CREATURE_CATALOG.map((c) => {
                  const unlocked = state.ocean.unlockedCreatures.includes(c.id);
                  return (
                    <div key={c.id} className={`creature-tile ${unlocked ? 'unlocked' : 'locked'}`}>
                      <span className="ct-emoji">{unlocked ? c.emoji : '？'}</span>
                      <div className="ct-name">{unlocked ? c.name : '待发现'}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===== QUEST SLIDE-OVER DRAWER (inspect child tasks without leaving current page) ===== */}
      {sidePanel && (
        <div className="side-drawer-shell">
          <div className="side-drawer-backdrop" onClick={() => setSidePanel(null)} />
          <div className="side-drawer-panel" role="dialog" aria-label="详情侧栏">
            {sidePanel.kind === 'quest' ? (
              (() => {
                const q = state.quests.find((item) => item.id === sidePanel.questId) || null;
                const qMl = q?.mainlineId ? mainlineById.get(q.mainlineId) : undefined;
                const qStep = qMl?.steps.find((s) => s.id === q?.parentStepId)?.title;
                return q ? (
                  <React.Suspense fallback="正在载入探索任务…"><QuestDrawer
                    inline
                    showClose
                    quest={q}
                    track={q.track || curTrack}
                    mainlineTitle={qMl?.title}
                    stepTitle={qStep}
                    agents={agents}
                    documents={allDocuments}
                    uploadingDoc={uploadingDoc}
                    onBack={sidePanel.fromBot ? () => { setSidePanel(null); setView('bot'); } : undefined}
                    backLabel="返回主脑"
                    onClose={() => setSidePanel(null)}
                    onCancel={(id) => void handleCancelQuest(id)}
                    onRetry={(id, agent, model) => void handleRetryQuest(id, agent, model)}
                    onDelete={handleDeleteQuest}
                    onUploadDoc={(file) => handleUploadDocument(file, q.mainlineId || activeMainline?.id)}
                    onOpenDoc={handleOpenDoc}
                    onAnswer={handleAnswerChallenge}
                    onHint={handleHint}
                    onExplain={handleExplain}
                    onMerge={handleMergeQuest}
                    onRecall={handleRecall}
                    onExploreNow={handleExploreNow}
                    onSendMessage={handleQuestSendMessage}
                  /></React.Suspense>
                ) : null;
              })()
            ) : null}
          </div>
        </div>
      )}

      {/* ===== LIGHTWEIGHT OVERLAY: 设置与 CLI 状态 ===== */}
      {settingsOpen && (
        <div className="modal-backdrop" onClick={() => setSettingsOpen(false)}>
          <div className="modal-card compact-modal glass" role="dialog" aria-modal="true" aria-label="系统设置" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div>
                <div className="rail-eyebrow">系统设置</div>
                <h2 className="modal-title">CLI 伙伴与偏好</h2>
              </div>
              <button
                type="button"
                className="icon-btn-sm"
                onClick={() => setSettingsOpen(false)}
                aria-label="关闭设置"
              >
                <X size={16} />
              </button>
            </div>

            <div className="settings-stack">
              <div className="sc-field">
                <span>专注时长</span>
                <div className="minute-pills">
                  {[1, 10, 25, 45].map((m) => (
                    <button
                      key={m}
                      type="button"
                      className={`mini-pill ${timerDurationMin === m ? 'active' : ''}`}
                      onClick={() => {
                        setTimerDurationMin(m);
                        setRemainingSec(m * 60);
                        setTimerRunning(false);
                      }}
                    >
                      {m === 1 ? '1m 演示' : `${m}m`}
                    </button>
                  ))}
                </div>
              </div>

              <div className="sc-field">
                <div className="scb-title-row">
                  <span>本地 CLI 与默认模型</span>
                  <button type="button" className="ghost-btn-xs" onClick={handleRefreshAgents}>
                    <RefreshCw size={11} />
                    <span>重新探测</span>
                  </button>
                </div>
                <div className="settings-cli-list">
                  {agents.map((a) => (
                    <div key={a.id} className="scli-row">
                      <div className="scli-row-head">
                        <span className="scli-name">{a.emoji} {a.name}</span>
                        <span className="scli-ver">
                          {a.available ? `v${a.version || 'ready'}${a.models?.length ? ` · ${a.models.length} 模型` : ''}` : '未安装'}
                        </span>
                      </div>
                      <ModelSelect
                        full
                        align="right"
                        ariaLabel={`选择 ${a.name} 全局默认模型`}
                        disabled={!a.available}
                        value={a.selectedModel || ''}
                        models={a.models}
                        defaultLabel="CLI 默认"
                        defaultHint={a.defaultModel}
                        onChange={(model) => void handleSaveAgentModel(a.id, model)}
                      />
                    </div>
                  ))}
                </div>
              </div>

              <DesktopDataSection />

              <div className="settings-actions">
                <button type="button" className="ghost-btn-sm" onClick={() => void handleDemoBoost()}>
                  <Zap size={13} />
                  <span>演示加速（+10m / +95 XP）</span>
                </button>
                <button
                  type="button"
                  className="ghost-btn-sm"
                  onClick={() => {
                    if (window.confirm('确认重置为初始示例数据？')) void handleReset();
                  }}
                >
                  <RotateCcw size={13} />
                  <span>重置示例</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* ===== DOCUMENT READER DRAWER (PDF Preview / TOC / Full-Text Search) ===== */}
      {activeReaderDoc && (
        <React.Suspense fallback={null}>
          <DocumentReader
            doc={activeReaderDoc}
            initialPage={readerState?.page || 1}
            onClose={() => setReaderState(null)}
            onDelete={handleDeleteDocument}
            onAskAboutDoc={handleAskAboutDoc}
            onSaveExcerptNote={
              activeMainline && current
                ? async (text) => {
                    const nextNote = current.note ? `${current.note}\n${text}` : text;
                    await handleToggleStep(activeMainline.id, current.id, undefined, nextNote, current.note || '');
                  }
                : undefined
            }
          />
        </React.Suspense>
      )}
    </div>
  );
}
