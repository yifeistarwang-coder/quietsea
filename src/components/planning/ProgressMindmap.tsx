import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Ban,
  Check,
  Compass,
  GitMerge,
  Lightbulb,
  Minus,
  Plus,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import type { AgentId, AgentInfo, MainlineGoal, MainlineStep, SideQuest, SuggestedQuest } from '../../types';
import { AGENT_CREATURE_META, TRACK_MECHANISM_META, TRACK_META } from '../../types';
import { questHighlights } from '../../utils/questMap';
import './ProgressMindmap.css';

export interface ProgressMindmapProps {
  mainline: MainlineGoal | null;
  quests: SideQuest[];
  agents: AgentInfo[];
  onSelectQuest: (questId: string) => void;
  onToggleStep?: (mainlineId: string, stepId: string) => void;
}

type VisualState = 'merged' | 'mastered' | 'waiting' | 'running' | 'error' | 'cancelled' | 'parked';

type SpineGroupKind = 'step' | 'unattached' | 'suggested';

type LeafLayout =
  | {
      kind: 'quest';
      id: string;
      quest: SideQuest;
      visual: VisualState;
      x: number;
      y: number;
      w: number;
      h: number;
      centerY: number;
    }
  | {
      kind: 'suggested';
      id: string;
      suggestion: SuggestedQuest;
      x: number;
      y: number;
      w: number;
      h: number;
      centerY: number;
    }
  | {
      kind: 'empty';
      id: string;
      label: string;
      x: number;
      y: number;
      w: number;
      h: number;
      centerY: number;
    };

interface SpineGroupLayout {
  kind: SpineGroupKind;
  id: string;
  step?: MainlineStep;
  stepIndex?: number;
  title: string;
  subtitle: string;
  countLabel: string;
  x: number;
  y: number;
  w: number;
  h: number;
  centerY: number;
  edgeTone: VisualState | 'step_done' | 'idle' | 'suggested';
  leaves: LeafLayout[];
}

interface MindmapLayout {
  canvasW: number;
  canvasH: number;
  root: {
    x: number;
    y: number;
    w: number;
    h: number;
    outX: number;
    centerY: number;
  };
  groups: SpineGroupLayout[];
}

// Deterministic landscape geometry constants
const PAD_X = 36;
const PAD_Y = 14;

const ROOT_W = 264;
const ROOT_H = 192;
const ROOT_TO_STEP_GAP = 66;

const STEP_W = 232;
const STEP_H = 74;
const STEP_TO_LEAF_GAP = 64;

const LEAF_W = 354;
function questHeight(quest: SideQuest, expanded: boolean) {
  const points = questHighlights(quest).slice(0, expanded ? 3 : 1);
  // Estimate wrapped lines in the 320px text column, allowing for Latin text.
  return 44 + points.reduce((height, point) => {
    const units = point.replace(/[^\x00-\x7f]/g, 'xx').length;
    return height + 6 + Math.min(3, Math.ceil(units / 44)) * 17;
  }, 0);
}
const LEAF_SUGGEST_H = 68;
const LEAF_EMPTY_H = 38;

const LEAF_GAP = 10;
const GROUP_GAP = 14;

const MIN_ZOOM = 0.4;
const MAX_ZOOM = 2.2;
const ZOOM_STEP = 0.15;

function classifyQuest(q: SideQuest): VisualState {
  if (q.merged) return 'merged';
  if (q.status === 'mastered') return 'mastered';
  if (q.status === 'waiting_challenge') return 'waiting';
  if (q.status === 'queued' || q.status === 'working' || q.status === 'tool_use') return 'running';
  if (q.status === 'error') return 'error';
  if (q.status === 'parked') return 'parked';
  return 'cancelled';
}

function getEdgeToneForGroup(
  kind: SpineGroupKind,
  step: MainlineStep | undefined,
  attached: SideQuest[],
): SpineGroupLayout['edgeTone'] {
  if (kind === 'suggested') return 'suggested';
  if (step?.done) return 'step_done';
  if (attached.some((q) => classifyQuest(q) === 'running')) return 'running';
  if (attached.some((q) => classifyQuest(q) === 'waiting')) return 'waiting';
  if (attached.some((q) => classifyQuest(q) === 'merged')) return 'merged';
  if (attached.some((q) => classifyQuest(q) === 'mastered')) return 'mastered';
  if (attached.some((q) => classifyQuest(q) === 'error')) return 'error';
  return 'idle';
}

function getStatusLabel(q: SideQuest): string {
  if (q.merged) return '已合并';
  if (q.status === 'mastered') return '已验收';
  if (q.status === 'waiting_challenge') return '待验收';
  if (q.status === 'error') return '异常';
  if (q.status === 'cancelled') return '已取消';
  if (q.status === 'parked') return '已暂存';
  return '探索中';
}

function formatDuration(ms?: number): string | null {
  if (!ms || ms <= 0) return null;
  const totalSec = Math.round(ms / 1000);
  if (totalSec < 60) return `${totalSec}s`;
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return sec === 0 ? `${min}m` : `${min}m${sec}s`;
}

function bezierPath(x1: number, y1: number, x2: number, y2: number): string {
  const dx = Math.max(24, (x2 - x1) * 0.52);
  return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
}

function computeLayout(
  mainline: MainlineGoal,
  scopedQuests: SideQuest[],
  questTerm: string,
  expanded: boolean,
): MindmapLayout {
  const rootX = PAD_X;
  const rootOutX = rootX + ROOT_W;
  const stepX = rootOutX + ROOT_TO_STEP_GAP;
  const leafX = stepX + STEP_W + STEP_TO_LEAF_GAP;
  const canvasW = leafX + LEAF_W + PAD_X;

  const stepIdSet = new Set(mainline.steps.map((s) => s.id));
  const questsByStep = new Map<string, SideQuest[]>();
  const unattached: SideQuest[] = [];

  for (const q of scopedQuests) {
    if (q.parentStepId && stepIdSet.has(q.parentStepId)) {
      const bucket = questsByStep.get(q.parentStepId);
      if (bucket) {
        bucket.push(q);
      } else {
        questsByStep.set(q.parentStepId, [q]);
      }
    } else {
      unattached.push(q);
    }
  }

  const undispatchedSuggestions = (mainline.suggestedQuests || []).filter(
    (sq) => !sq.dispatchedQuestId,
  );

  interface GroupSpec {
    kind: SpineGroupKind;
    id: string;
    step?: MainlineStep;
    stepIndex?: number;
    title: string;
    subtitle: string;
    countLabel: string;
    edgeTone: SpineGroupLayout['edgeTone'];
    rawLeaves: Array<
      | { kind: 'quest'; quest: SideQuest; h: number }
      | { kind: 'suggested'; suggestion: SuggestedQuest; h: number }
      | { kind: 'empty'; label: string; h: number }
    >;
  }

  const pendingIndex = mainline.steps.findIndex(s => !s.done);
  const specs: GroupSpec[] = mainline.steps.map((step, idx) => {
    const status = step.done ? '已完成' : idx === pendingIndex ? '进行中' : '待开始';
    const attached = questsByStep.get(step.id) || [];
    const rawLeaves: GroupSpec['rawLeaves'] =
      attached.length > 0
        ? attached.map((quest) => ({ kind: 'quest' as const, quest, h: questHeight(quest, expanded) }))
        : [{ kind: 'empty' as const, label: `${status} · 暂无${questTerm}`, h: LEAF_EMPTY_H }];

    return {
      kind: 'step',
      id: step.id,
      step,
      stepIndex: idx,
      title: step.title,
      subtitle: `${step.durationMin} 分钟`,
      countLabel: attached.length > 0 ? `${attached.length} 支线` : status,
      edgeTone: getEdgeToneForGroup('step', step, attached),
      rawLeaves,
    };
  });

  if (unattached.length > 0) {
    specs.push({
      kind: 'unattached',
      id: '__unattached__',
      title: `自由${questTerm}`,
      subtitle: '未绑定步骤的支线',
      countLabel: `${unattached.length} 支线`,
      edgeTone: getEdgeToneForGroup('unattached', undefined, unattached),
      rawLeaves: unattached.map((quest) => ({ kind: 'quest', quest, h: questHeight(quest, expanded) })),
    });
  }

  if (undispatchedSuggestions.length > 0) {
    specs.push({
      kind: 'suggested',
      id: '__suggested__',
      title: '待派发建议',
      subtitle: '可选延伸探索',
      countLabel: `${undispatchedSuggestions.length} 项建议`,
      edgeTone: 'suggested',
      rawLeaves: undispatchedSuggestions.map((suggestion) => ({
        kind: 'suggested',
        suggestion,
        h: LEAF_SUGGEST_H,
      })),
    });
  }

  if (specs.length === 0) {
    const canvasH = PAD_Y * 2 + ROOT_H;
    return {
      canvasW: rootOutX + PAD_X + 260,
      canvasH,
      root: {
        x: rootX,
        y: PAD_Y,
        w: ROOT_W,
        h: ROOT_H,
        outX: rootOutX,
        centerY: PAD_Y + ROOT_H / 2,
      },
      groups: [],
    };
  }

  const groupMetrics = specs.map((spec) => {
    const leavesBlockH =
      spec.rawLeaves.reduce((sum, l) => sum + l.h, 0) +
      Math.max(0, spec.rawLeaves.length - 1) * LEAF_GAP;
    const groupH = Math.max(STEP_H, leavesBlockH);
    return { leavesBlockH, groupH };
  });

  const totalGroupsH =
    groupMetrics.reduce((sum, m) => sum + m.groupH, 0) +
    Math.max(0, groupMetrics.length - 1) * GROUP_GAP;

  const contentH = Math.max(ROOT_H, totalGroupsH);
  const canvasH = contentH + PAD_Y * 2;
  const groupsOffsetY = PAD_Y + (contentH - totalGroupsH) / 2;

  let cursorY = groupsOffsetY;
  const groups: SpineGroupLayout[] = specs.map((spec, idx) => {
    const { leavesBlockH, groupH } = groupMetrics[idx];
    const stepY = cursorY + (groupH - STEP_H) / 2;
    const stepCenterY = stepY + STEP_H / 2;

    let leafCursorY = cursorY + (groupH - leavesBlockH) / 2;
    const leaves: LeafLayout[] = spec.rawLeaves.map((rl, li) => {
      const y = leafCursorY;
      const centerY = y + rl.h / 2;
      leafCursorY += rl.h + LEAF_GAP;

      if (rl.kind === 'quest') {
        return {
          kind: 'quest',
          id: rl.quest.id,
          quest: rl.quest,
          visual: classifyQuest(rl.quest),
          x: leafX,
          y,
          w: LEAF_W,
          h: rl.h,
          centerY,
        };
      }
      if (rl.kind === 'suggested') {
        return {
          kind: 'suggested',
          id: `suggest-${rl.suggestion.id}`,
          suggestion: rl.suggestion,
          x: leafX,
          y,
          w: LEAF_W,
          h: rl.h,
          centerY,
        };
      }
      return {
        kind: 'empty',
        id: `empty-${spec.id}-${li}`,
        label: rl.label,
        x: leafX,
        y,
        w: LEAF_W,
        h: rl.h,
        centerY,
      };
    });

    cursorY += groupH + GROUP_GAP;

    return {
      kind: spec.kind,
      id: spec.id,
      step: spec.step,
      stepIndex: spec.stepIndex,
      title: spec.title,
      subtitle: spec.subtitle,
      countLabel: spec.countLabel,
      x: stepX,
      y: stepY,
      w: STEP_W,
      h: STEP_H,
      centerY: stepCenterY,
      edgeTone: spec.edgeTone,
      leaves,
    };
  });

  const rootY = PAD_Y + (contentH - ROOT_H) / 2;

  return {
    canvasW,
    canvasH,
    root: {
      x: rootX,
      y: rootY,
      w: ROOT_W,
      h: ROOT_H,
      outX: rootOutX,
      centerY: rootY + ROOT_H / 2,
    },
    groups,
  };
}

function edgeToneClass(tone: SpineGroupLayout['edgeTone'] | VisualState): string {
  switch (tone) {
    case 'step_done':
    case 'mastered':
      return 'tone-jade';
    case 'merged':
      return 'tone-purple';
    case 'waiting':
      return 'tone-gold';
    case 'running':
      return 'tone-aqua';
    case 'error':
      return 'tone-error';
    case 'cancelled':
      return 'tone-cancelled';
    case 'suggested':
      return 'tone-suggested';
    default:
      return 'tone-idle';
  }
}

function hasGlowTone(tone: SpineGroupLayout['edgeTone'] | VisualState): boolean {
  return tone === 'step_done' || tone === 'mastered' || tone === 'merged' || tone === 'waiting';
}

export const ProgressMindmap: React.FC<ProgressMindmapProps> = ({
  mainline,
  quests,
  agents,
  onSelectQuest,
  onToggleStep,
}) => {
  const [expanded, setExpanded] = useState(false);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [zoom, setZoom] = useState<number>(1);
  const zoomRef = useRef<number>(1);
  zoomRef.current = zoom;
  const pendingScrollRef = useRef<{ left: number; top: number } | null>(null);

  const clampZoom = (value: number) =>
    Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(value * 1000) / 1000));

  const applyZoomAt = useCallback((nextRaw: number, clientX?: number, clientY?: number) => {
    const el = viewportRef.current;
    const prev = zoomRef.current;
    const next = clampZoom(nextRaw);
    if (next === prev) return;

    if (el && clientX !== undefined && clientY !== undefined) {
      const rect = el.getBoundingClientRect();
      const offsetX = clientX - rect.left;
      const offsetY = clientY - rect.top;
      const contentX = (el.scrollLeft + offsetX) / prev;
      const contentY = (el.scrollTop + offsetY) / prev;
      pendingScrollRef.current = {
        left: Math.max(0, contentX * next - offsetX),
        top: Math.max(0, contentY * next - offsetY),
      };
    }

    zoomRef.current = next;
    setZoom(next);
  }, []);

  useEffect(() => {
    if (!pendingScrollRef.current) return;
    const el = viewportRef.current;
    const target = pendingScrollRef.current;
    pendingScrollRef.current = null;
    if (el) {
      el.scrollLeft = target.left;
      el.scrollTop = target.top;
    }
  }, [zoom]);

  // Two-finger trackpad pinch (ctrl/meta + wheel), touchscreen pinch, and Safari gesture events
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    let pinchStartDist = 0;
    let pinchStartZoom = 1;
    let gestureStartZoom = 1;

    const getTouchDistance = (touches: TouchList) => {
      const dx = touches[0].clientX - touches[1].clientX;
      const dy = touches[0].clientY - touches[1].clientY;
      return Math.hypot(dx, dy);
    };

    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        // Trackpad pinch emits small deltaY; smooth exponential response feels native
        const scaleFactor = Math.exp(-e.deltaY * 0.0085);
        applyZoomAt(zoomRef.current * scaleFactor, e.clientX, e.clientY);
      }
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        pinchStartDist = getTouchDistance(e.touches);
        pinchStartZoom = zoomRef.current;
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2 && pinchStartDist > 0) {
        e.preventDefault();
        const dist = getTouchDistance(e.touches);
        const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
        const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
        applyZoomAt(pinchStartZoom * (dist / pinchStartDist), midX, midY);
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) {
        pinchStartDist = 0;
      }
    };

    const onGestureStart = (e: Event) => {
      e.preventDefault();
      gestureStartZoom = zoomRef.current;
    };

    const onGestureChange = (e: Event) => {
      e.preventDefault();
      const ge = e as Event & { scale?: number; clientX?: number; clientY?: number };
      if (typeof ge.scale === 'number') {
        applyZoomAt(gestureStartZoom * ge.scale, ge.clientX, ge.clientY);
      }
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd);
    el.addEventListener('touchcancel', onTouchEnd);
    el.addEventListener('gesturestart', onGestureStart, { passive: false } as AddEventListenerOptions);
    el.addEventListener('gesturechange', onGestureChange, { passive: false } as AddEventListenerOptions);

    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
      el.removeEventListener('gesturestart', onGestureStart);
      el.removeEventListener('gesturechange', onGestureChange);
    };
  }, [applyZoomAt]);

  const mech = TRACK_MECHANISM_META[mainline?.track || 'study'];
  const trackMeta = TRACK_META[mainline?.track || 'study'];

  const agentLookup = useMemo(() => {
    const map = new Map<AgentId, AgentInfo>();
    for (const agent of agents) {
      map.set(agent.id, agent);
    }
    return map;
  }, [agents]);

  const scopedQuests = useMemo(() => {
    if (!mainline) return [];
    return quests.filter((q) => q.mainlineId === mainline.id);
  }, [mainline, quests]);

  const stats = useMemo(() => {
    const totalSteps = mainline?.steps.length || 0;
    const doneSteps = mainline ? mainline.steps.filter((s) => s.done).length : 0;
    const progressPct = totalSteps > 0 ? Math.round((doneSteps / totalSteps) * 100) : 0;
    const runningCount = scopedQuests.filter(
      (q) => q.status === 'queued' || q.status === 'working' || q.status === 'tool_use',
    ).length;
    const waitingCount = scopedQuests.filter((q) => q.status === 'waiting_challenge').length;
    const masteredCount = scopedQuests.filter((q) => q.status === 'mastered').length;
    const mergedCount = scopedQuests.filter((q) => q.merged).length;

    return { totalSteps, doneSteps, progressPct, runningCount, waitingCount, masteredCount, mergedCount };
  }, [mainline, scopedQuests]);

  const layout = useMemo(() => {
    if (!mainline) return null;
    return computeLayout(mainline, scopedQuests, mech.quest, expanded);
  }, [mainline, scopedQuests, mech.quest, expanded]);

  const handleZoomOut = useCallback(() => {
    const el = viewportRef.current;
    const rect = el?.getBoundingClientRect();
    applyZoomAt(
      zoomRef.current - ZOOM_STEP,
      rect ? rect.left + rect.width / 2 : undefined,
      rect ? rect.top + rect.height / 2 : undefined,
    );
  }, [applyZoomAt]);

  const handleZoomIn = useCallback(() => {
    const el = viewportRef.current;
    const rect = el?.getBoundingClientRect();
    applyZoomAt(
      zoomRef.current + ZOOM_STEP,
      rect ? rect.left + rect.width / 2 : undefined,
      rect ? rect.top + rect.height / 2 : undefined,
    );
  }, [applyZoomAt]);

  const handleResetView = useCallback(() => {
    zoomRef.current = 1;
    pendingScrollRef.current = null;
    setZoom(1);
    const el = viewportRef.current;
    if (el) {
      el.scrollTo({ left: 0, top: 0, behavior: 'smooth' });
    }
  }, []);

  const ringRadius = 19;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - stats.progressPct / 100);
  const ringStroke = stats.progressPct === 100 ? 'var(--jade)' : trackMeta.accent;

  const getAgentMeta = (agentId: AgentId) => {
    const base = AGENT_CREATURE_META[agentId];
    const live = agentLookup.get(agentId);
    return {
      name: live?.name || base.name,
      emoji: live?.emoji || base.emoji,
      accent: live?.accent || base.accent,
    };
  };

  return (
    <section className="pm-root" aria-label={`${mech.mapTitle} · 横版思维导图全景`}>
      <header className="pm-toolbar">
        <div className="pm-toolbar-left">
          <div className="pm-title-wrap">
            <span className="pm-title-icon" aria-hidden="true">
              {trackMeta.emoji}
            </span>
            <h3 className="pm-title">{mech.mapTitle}</h3>
            <button className="pm-reset-btn" type="button" aria-pressed={expanded} onClick={() => setExpanded(value => !value)}>
              {expanded ? '收起要点' : '展开要点'}
            </button>
          </div>
        </div>

        <div className="pm-legend" role="list" aria-label="状态图例">
          <span className="pm-legend-pill" role="listitem">
            <i className="pm-dot pm-dot-step-done" aria-hidden="true" />
            <span>主线完成</span>
            <em className="pm-legend-count">
              {stats.doneSteps}/{stats.totalSteps}
            </em>
          </span>
          <span className="pm-legend-pill" role="listitem">
            <i className="pm-dot pm-dot-running" aria-hidden="true" />
            <span>探索中</span>
            <em className="pm-legend-count">{stats.runningCount}</em>
          </span>
          <span className="pm-legend-pill" role="listitem">
            <i className="pm-dot pm-dot-waiting" aria-hidden="true" />
            <span>待验收</span>
            <em className="pm-legend-count">{stats.waitingCount}</em>
          </span>
          <span className="pm-legend-pill" role="listitem">
            <i className="pm-dot pm-dot-mastered" aria-hidden="true" />
            <span>已验收</span>
            <em className="pm-legend-count">{stats.masteredCount}</em>
          </span>
          <span className="pm-legend-pill" role="listitem">
            <i className="pm-dot pm-dot-merged" aria-hidden="true" />
            <span>已合并</span>
            <em className="pm-legend-count">{stats.mergedCount}</em>
          </span>
        </div>

        <div className="pm-zoom-controls" aria-label="视图缩放控制">
          <button
            type="button"
            className="pm-zoom-btn"
            onClick={handleZoomOut}
            disabled={zoom <= MIN_ZOOM || !mainline}
            aria-label="缩小"
            title="缩小"
          >
            <Minus size={13} />
          </button>
          <button
            type="button"
            className="pm-zoom-readout"
            onClick={handleResetView}
            disabled={!mainline}
            title="点击恢复 100%"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            className="pm-zoom-btn"
            onClick={handleZoomIn}
            disabled={zoom >= MAX_ZOOM || !mainline}
            aria-label="放大"
            title="放大"
          >
            <Plus size={13} />
          </button>
          <button
            type="button"
            className="pm-reset-btn"
            onClick={handleResetView}
            disabled={!mainline}
            title="重置缩放与滚动位置"
          >
            <RotateCcw size={12} />
            <span>重置视图</span>
          </button>
        </div>
      </header>

      <div className="pm-viewport" ref={viewportRef}>
        {!mainline || !layout ? (
          <div className="pm-empty-state">
            <div className="pm-empty-icon" aria-hidden="true">
              <Compass size={26} strokeWidth={1.6} />
            </div>
            <div className="pm-empty-title">尚未开启{mech.mainline}</div>
            <p className="pm-empty-desc">
              创建一个主线目标后，这里将以横版三层导图呈现主线步骤、衍生支线与验收流向。
            </p>
          </div>
        ) : (
          <div className="pm-viewport-center">
            <div
              className="pm-stage-sizer"
              style={{
                width: Math.ceil(layout.canvasW * zoom),
                height: Math.ceil(layout.canvasH * zoom),
              }}
            >
              <div
                className="pm-stage"
                style={{
                  width: layout.canvasW,
                  height: layout.canvasH,
                  transform: `scale(${zoom})`,
                }}
              >
                {/* SVG cubic Bezier connector layer */}
                <svg
                  className="pm-svg"
                  width={layout.canvasW}
                  height={layout.canvasH}
                  viewBox={`0 0 ${layout.canvasW} ${layout.canvasH}`}
                  aria-hidden="true"
                >
                  {/* Root -> Tier 2 spine curves */}
                  {layout.groups.map((group) => {
                    const d = bezierPath(
                      layout.root.outX,
                      layout.root.centerY,
                      group.x,
                      group.centerY,
                    );
                    const toneCls = edgeToneClass(group.edgeTone);
                    const showHalo = hasGlowTone(group.edgeTone);

                    return (
                      <g key={`edge-root-${group.id}`} className={`pm-edge-group ${toneCls}`}>
                        {showHalo && <path d={d} className="pm-edge-halo" />}
                        <path
                          d={d}
                          className={`pm-edge${group.edgeTone === 'running' ? ' is-flowing' : ''}${
                            group.edgeTone === 'suggested' ? ' is-dashed' : ''
                          }`}
                        />
                        <circle
                          cx={group.x}
                          cy={group.centerY}
                          r={3}
                          className="pm-port-dot"
                        />
                      </g>
                    );
                  })}

                  {/* Root outgoing anchor port */}
                  {layout.groups.length > 0 && (
                    <circle
                      cx={layout.root.outX}
                      cy={layout.root.centerY}
                      r={3.5}
                      className="pm-port-root"
                      style={{ fill: ringStroke }}
                    />
                  )}

                  {/* Tier 2 -> Tier 3 branch leaf curves */}
                  {layout.groups.map((group) => {
                    const srcX = group.x + group.w;
                    const srcY = group.centerY;

                    return (
                      <g key={`edges-branch-${group.id}`}>
                        {group.leaves.length > 0 && (
                          <circle
                            cx={srcX}
                            cy={srcY}
                            r={2.8}
                            className={`pm-port-dot ${edgeToneClass(group.edgeTone)}`}
                          />
                        )}
                        {group.leaves.map((leaf) => {
                          const d = bezierPath(srcX, srcY, leaf.x, leaf.centerY);
                          const leafTone: SpineGroupLayout['edgeTone'] =
                            leaf.kind === 'quest'
                              ? leaf.visual
                              : leaf.kind === 'suggested'
                                ? 'suggested'
                                : 'idle';
                          const toneCls = edgeToneClass(leafTone);
                          const showHalo = leaf.kind === 'quest' && hasGlowTone(leaf.visual);

                          return (
                            <g key={`edge-leaf-${leaf.id}`} className={`pm-edge-group ${toneCls}`}>
                              {showHalo && <path d={d} className="pm-edge-halo" />}
                              <path
                                d={d}
                                className={`pm-edge${
                                  leaf.kind === 'quest' && leaf.visual === 'running'
                                    ? ' is-flowing'
                                    : ''
                                }${
                                  leaf.kind === 'suggested'
                                    ? ' is-dashed'
                                    : leaf.kind === 'empty'
                                      ? ' is-dotted'
                                      : leaf.kind === 'quest' && leaf.visual === 'cancelled'
                                        ? ' is-dashed'
                                        : ''
                                }`}
                              />
                              {leaf.kind !== 'empty' && (
                                <circle
                                  cx={leaf.x}
                                  cy={leaf.centerY}
                                  r={2.6}
                                  className="pm-port-dot"
                                />
                              )}
                            </g>
                          );
                        })}
                      </g>
                    );
                  })}
                </svg>

                {/* Tier 1: Root Mainline Node */}
                <article
                  className="pm-root-node"
                  style={{
                    left: layout.root.x,
                    top: layout.root.y,
                    width: layout.root.w,
                    height: layout.root.h,
                  }}
                >
                  <div className="pm-root-top">
                    <span
                      className="pm-track-badge"
                      style={{
                        color: trackMeta.accent,
                        background: trackMeta.softBg,
                        borderColor: `${trackMeta.accent}3d`,
                      }}
                    >
                      <span aria-hidden="true">{trackMeta.emoji}</span>
                      <span>{trackMeta.label}</span>
                    </span>
                    <span className="pm-root-eyebrow">{mech.mainline}</span>
                  </div>

                  <div className="pm-root-body">
                    <div className="pm-ring-wrap" aria-label={`主线进度 ${stats.progressPct}%`}>
                      <svg width={48} height={48} viewBox="0 0 48 48" className="pm-ring-svg">
                        <circle cx={24} cy={24} r={ringRadius} className="pm-ring-track" />
                        <circle
                          cx={24}
                          cy={24}
                          r={ringRadius}
                          className="pm-ring-progress"
                          stroke={ringStroke}
                          strokeDasharray={ringCircumference}
                          strokeDashoffset={ringOffset}
                          transform="rotate(-90 24 24)"
                        />
                      </svg>
                      <span className="pm-ring-text">{stats.progressPct}%</span>
                    </div>

                    <h4 className="pm-root-title" title={mainline.title}>
                      {mainline.title}
                    </h4>
                  </div>

                  <div className="pm-root-footer">
                    <span className="pm-root-metric">
                      {stats.doneSteps}/{stats.totalSteps} 步
                    </span>
                    <span className="pm-metric-sep" aria-hidden="true">
                      ·
                    </span>
                    <span className="pm-root-metric">{mainline.totalMinutes} 分钟</span>
                    <span className="pm-metric-sep" aria-hidden="true">
                      ·
                    </span>
                    <span className="pm-root-metric">{scopedQuests.length} 支线</span>
                  </div>
                </article>

                {/* Empty step placeholder when mainline has zero steps & zero quests */}
                {layout.groups.length === 0 && (
                  <div
                    className="pm-no-steps-hint"
                    style={{
                      left: layout.root.outX + 44,
                      top: layout.root.centerY - 22,
                    }}
                  >
                    暂无拆解步骤 · 添加步骤后将自动展开导图脉络
                  </div>
                )}

                {/* Tier 2: Spine Nodes (Steps + optional Unattached / Suggested groups) */}
                {layout.groups.map((group) => {
                  const isStep = group.kind === 'step' && Boolean(group.step);
                  const isInteractive = isStep && Boolean(onToggleStep);
                  const stepDone = Boolean(group.step?.done);

                  const inner = (
                    <>
                      <span
                        className={`pm-step-badge${
                          stepDone
                            ? ' is-done'
                            : group.kind === 'unattached'
                              ? ' is-special'
                              : group.kind === 'suggested'
                                ? ' is-suggested'
                                : ''
                        }`}
                        aria-hidden="true"
                      >
                        {stepDone ? (
                          <Check size={13} strokeWidth={2.6} />
                        ) : group.kind === 'unattached' ? (
                          <Sparkles size={12} />
                        ) : group.kind === 'suggested' ? (
                          <Lightbulb size={12} />
                        ) : (
                          (group.stepIndex ?? 0) + 1
                        )}
                      </span>

                      <div className="pm-step-content">
                        <div className="pm-step-title" title={group.title}>
                          {group.title}
                        </div>
                        <div className="pm-step-meta">
                          <span>{group.subtitle}</span>
                          <span className="pm-meta-dot" aria-hidden="true">
                            ·
                          </span>
                          <span>{group.countLabel}</span>
                        </div>
                      </div>
                    </>
                  );

                  const commonStyle: React.CSSProperties = {
                    left: group.x,
                    top: group.y,
                    width: group.w,
                    height: group.h,
                  };

                  const className = [
                    'pm-step-node',
                    `kind-${group.kind}`,
                    stepDone ? 'is-done' : '',
                    isInteractive ? 'is-interactive' : '',
                    edgeToneClass(group.edgeTone),
                  ]
                    .filter(Boolean)
                    .join(' ');

                  if (isInteractive && group.step) {
                    const stepId = group.step.id;
                    return (
                      <button
                        key={group.id}
                        type="button"
                        className={className}
                        style={commonStyle}
                        onClick={() => onToggleStep?.(mainline.id, stepId)}
                        title={
                          stepDone
                            ? `${group.title}（点击取消完成）`
                            : `${group.title}（点击标记完成）`
                        }
                        aria-pressed={stepDone}
                      >
                        {inner}
                      </button>
                    );
                  }

                  return (
                    <div key={group.id} className={className} style={commonStyle}>
                      {inner}
                    </div>
                  );
                })}

                {/* Tier 3: Branch Leaf Nodes */}
                {layout.groups.flatMap((group) =>
                  group.leaves.map((leaf) => {
                    const style: React.CSSProperties = {
                      left: leaf.x,
                      top: leaf.y,
                      width: leaf.w,
                      height: leaf.h,
                    };

                    if (leaf.kind === 'empty') {
                      return (
                        <div key={leaf.id} className="pm-leaf-empty" style={style}>
                          <span>{leaf.label}</span>
                        </div>
                      );
                    }

                    if (leaf.kind === 'suggested') {
                      const sq = leaf.suggestion;
                      const meta = getAgentMeta(sq.recommendedAgent);
                      return (
                        <div
                          key={leaf.id}
                          className="pm-leaf-suggested"
                          style={style}
                          title={sq.reason ? `${sq.question}\n${sq.reason}` : sq.question}
                        >
                          <span className="pm-leaf-emoji" aria-hidden="true">
                            {meta.emoji}
                          </span>
                          <div className="pm-leaf-content">
                            <div className="pm-leaf-title">{sq.question}</div>
                            <div className="pm-leaf-meta">
                              <span className="pm-leaf-suggest-label">
                                待派发建议 · {meta.name}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    }

                    const q = leaf.quest;
                    const meta = getAgentMeta(q.agent);
                    const durationText = formatDuration(q.durationMs);
                    const statusLabel = getStatusLabel(q);
                    const highlights = questHighlights(q);
                    const showErrorIcon = leaf.visual === 'error';
                    const showCancelledIcon = leaf.visual === 'cancelled';

                    return (
                      <button
                        key={leaf.id}
                        type="button"
                        className={`pm-leaf-node state-${leaf.visual}`}
                        style={style}
                        onClick={() => onSelectQuest(q.id)}
                        title={[q.question, ...highlights.filter(point => point !== q.question)].join('\n')}
                      >
                        <div className="pm-leaf-content">
                          <div className="pm-points">
                            {highlights.slice(0, expanded ? 3 : 1).map((point, index) => (
                              <span key={index}>{point}</span>
                            ))}
                          </div>
                          <div className="pm-leaf-meta">
                            <span className="pm-leaf-agent">
                              {meta.emoji} {meta.name}
                              {highlights.length > 1 && ` · 共 ${highlights.length} 条`}
                              {durationText ? ` · ${durationText}` : ''}
                            </span>

                            <div className="pm-leaf-badges">
                              {q.merged && q.status === 'mastered' && (
                                <span className="pm-mini-pill is-mastered">已验收</span>
                              )}
                              <span className={`pm-status-chip state-${leaf.visual}`}>
                                {q.merged && <GitMerge size={10} />}
                                {showErrorIcon && <AlertCircle size={10} />}
                                {showCancelledIcon && <Ban size={10} />}
                                <span>{statusLabel}</span>
                              </span>
                            </div>
                          </div>
                        </div>
                      </button>
                    );
                  }),
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
