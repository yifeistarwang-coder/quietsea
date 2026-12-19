export type AgentId = 'pi' | 'omp' | 'codex' | 'agy';

export type TaskTrack = 'study' | 'project' | 'research';

export type ExploreMode = 'knowledge' | 'readonly';

export type QuestStatus =
  | 'parked'
  | 'queued'
  | 'working'
  | 'tool_use'
  | 'waiting_challenge'
  | 'mastered'
  | 'error'
  | 'cancelled';

export type TriageVerdict = 'essential' | 'defer' | 'park';

export type MasteryLevel = 'unverified' | 'weak' | 'partial' | 'solid';

export interface RecallEvaluation {
  score: number;
  masteryLevel: Exclude<MasteryLevel, 'unverified'>;
  understood: string[];
  misconceptions: string[];
  feedback: string;
  nextReviewDays: number;
  evaluatedAt: number;
  userRecall: string;
}

export interface AgentModelOption {
  id: string;
  label: string;
  provider?: string;
  contextWindow?: string;
  thinking?: boolean | string;
  images?: boolean;
  isDefault?: boolean;
}

export interface AgentInfo {
  id: AgentId;
  name: string;
  creature: 'turtle' | 'dolphin' | 'octopus' | 'seal';
  emoji: string;
  role: string;
  specialty: string;
  accent: string;
  available: boolean;
  path?: string;
  version?: string;
  activeCount: number;
  defaultFast?: boolean;
  defaultModel?: string;
  selectedModel?: string;
  models?: AgentModelOption[];
}

export interface DocumentTocItem {
  level: number;
  title: string;
  page: number;
}

export interface DocumentMeta {
  id: string;
  name: string;
  title: string;
  kind: 'pdf' | 'markdown' | 'text' | 'code';
  storedFileName: string;
  mimeType: string;
  sizeBytes: number;
  pageCount: number;
  charCount: number;
  hasText: boolean;
  extractor: string;
  toc: DocumentTocItem[];
  summary?: string;
  mainlineId?: string;
  createdAt: number;
}

export interface DocumentPage {
  page: number;
  text: string;
  charCount: number;
}

export interface DocumentSearchHit {
  page: number;
  score: number;
  snippet: string;
}

export interface MainlineStep {
  id: string;
  title: string;
  description: string;
  durationMin: number;
  pageRef?: string;
  done: boolean;
  note?: string;
}

export interface SuggestedQuest {
  id: string;
  question: string;
  reason: string;
  recommendedAgent: AgentId;
  recommendedMode?: ExploreMode;
  dispatchedQuestId?: string;
}

export interface MainlineGoal {
  ideas?: { id: string; text: string; stepId?: string }[];
  id: string;
  title: string;
  rawGoal: string;
  track: TaskTrack;
  totalMinutes: number;
  plannerAgent: AgentId | 'preset' | 'manual';
  createdAt: number;
  completedAt?: number;
  steps: MainlineStep[];
  suggestedQuests: SuggestedQuest[];
  documentIds?: string[];
}

export interface QuizChallenge {
  question: string;
  hint: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  followUpPrompt?: string;
}

export interface QuestEvent {
  id: string;
  ts: number;
  kind: 'status' | 'thinking' | 'tool' | 'text' | 'system' | 'error';
  title: string;
  detail?: string;
}

export interface QuestChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  ts: number;
  agent?: AgentId;
  model?: string;
  durationMs?: number;
  commandPreview?: string;
  events?: QuestEvent[];
  isError?: boolean;
}

export interface SideQuest {
  sourceAnswerId?: string;
  answerAction?: 'review' | 'explore';
  id: string;
  mainlineId?: string;
  parentStepId?: string;
  question: string;
  agent: AgentId;
  mode: ExploreMode;
  selectedModel?: string;
  track?: TaskTrack;
  status: QuestStatus;
  createdAt: number;
  startedAt?: number;
  finishedAt?: number;
  durationMs?: number;
  model?: string;
  toolName?: string;
  thinkingPreview?: string;
  markdownResult?: string;
  takeaways?: string[];
  messages?: QuestChatMessage[];
  chatBusy?: boolean;
  challenge?: QuizChallenge;
  challengeAttempts: number;
  challengeHintsUsed: number;
  challengeAnsweredCorrectly?: boolean;
  selectedOptionIndex?: number;
  userAnswerText?: string;
  chestClaimed: boolean;
  rewardXp: number;
  rewardCreatureId?: string;
  errorMessage?: string;
  events: QuestEvent[];
  commandPreview?: string;
  delegatedBy?: string;
  delegationRationale?: string;
  // QuietSea v3: Knowledge Gatekeeper triage & real closed-book mastery tracking
  verdict?: TriageVerdict;
  verdictReason?: string;
  minimalAnswer?: string;
  masteryLevel?: MasteryLevel;
  nextReviewAt?: number;
  recallHistory?: RecallEvaluation[];
  usage?: {
    inputTokens?: number;
    outputTokens?: number;
    totalTokens?: number;
  };
  explainReply?: string;
  merged?: boolean;
  mergedAt?: number;
  mergeNote?: string;
  docIds?: string[];
  focusPage?: number;
}

export interface OceanState {
  xp: number;
  pearls: number;
  focusSecondsTotal: number;
  focusSessionsCompleted: number;
  streakDays: number;
  lastStudyDate: string;
  unlockedCreatures: string[];
  repairedRuins: number; // 0..5
  biome: 'coral_bay' | 'azure_trench' | 'aurora_sea';
  unlockedBiomes: Array<'coral_bay' | 'azure_trench' | 'aurora_sea'>;
  reviewsCompleted: number;
}

export interface MemoryItem {
  id: string;
  track: TaskTrack;
  title: string;
  content: string;
  tags: string[];
  source: string;
  createdAt: number;
  updatedAt: number;
}

export interface SkillItem {
  id: string;
  slug: string;
  name: string;
  description: string;
  track: TaskTrack;
  triggers: string[];
  markdown: string;
  version: number;
  filePath?: string;
  updatedAt: number;
}

export interface ScheduleRunLog {
  id: string;
  trigger: 'manual' | 'schedule';
  agent: AgentId;
  model?: string;
  status: 'running' | 'success' | 'error';
  startedAt: number;
  finishedAt?: number;
  durationMs?: number;
  summary?: string;
  addedMemories: number;
  updatedSkills: number;
  filesWritten?: string[];
  errorMessage?: string;
}

export interface AutomationConfig {
  enabled: boolean;
  dailyTime: string; // "HH:MM" local 24h time
  agent: AgentId;
  model?: string;
  tracks: TaskTrack[];
  lastRunDate?: string; // "YYYY-MM-DD"
  lastRunAt?: number;
  nextRunAt?: number;
  isRunning?: boolean;
  memoryFilePath?: string;
  skillsDirPath?: string;
  runs: ScheduleRunLog[];
}

export type BotBackend = AgentId | 'openai_compat';

export interface PersonalAgentConfig {
  name: string;
  avatar: string;
  role: string;
  systemPrompt: string;
  backend: BotBackend;
  cliModels?: Partial<Record<AgentId, string>>;
  allowedWorkers: AgentId[];
  autoDispatch: boolean;
  includeMemoryContext: boolean;
  apiBaseUrl?: string;
  apiModel?: string;
  hasApiKey?: boolean;
  apiKeyHint?: string;
}

export interface BotDelegationRecord {
  questId: string;
  agent: AgentId;
  mode: ExploreMode;
  question: string;
  rationale: string;
}

export interface BotMessage {
  quiz?: (Omit<QuizChallenge, 'hint'> & { selectedIndex?: number })[];
  quizAgent?: AgentId;
  mainlineId?: string;
  parentStepId?: string;
  id: string;
  role: 'user' | 'assistant';
  text: string;
  ts: number;
  backendUsed?: string;
  model?: string;
  durationMs?: number;
  source?: 'ui' | 'api';
  delegations?: BotDelegationRecord[];
  error?: string;
  docIds?: string[];
}

export interface AppState {
  activeMainlineId: string | null;
  mainlines: MainlineGoal[];
  quests: SideQuest[];
  ocean: OceanState;
  memories: MemoryItem[];
  skills: SkillItem[];
  automation: AutomationConfig;
  personalAgent: PersonalAgentConfig;
  botMessages: BotMessage[];
  documents?: DocumentMeta[];
  agentModels?: Partial<Record<AgentId, string>>;
  cwd: string;
}

export const TRACK_META: Record<
  TaskTrack,
  { label: string; emoji: string; accent: string; softBg: string; placeholder: string }
> = {
  study: {
    label: '课程学习',
    emoji: '📚',
    accent: '#6ee7a8',
    softBg: 'rgba(110, 231, 168, 0.14)',
    placeholder: '例如：今天两小时复习数据库索引，为期末考试做准备…',
  },
  project: {
    label: '个人项目',
    emoji: '🛠️',
    accent: '#68e1fd',
    softBg: 'rgba(104, 225, 253, 0.14)',
    placeholder: '例如：重构 QuietSea 的状态同步链路并排查 SSE 重连问题…',
  },
  research: {
    label: '科研任务',
    emoji: '🔬',
    accent: '#c792ea',
    softBg: 'rgba(199, 146, 234, 0.16)',
    placeholder: '例如：精读一篇 KV-Cache 压缩论文并设计最小消融实验方案…',
  },
};

export interface TrackMechanismMeta {
  mainline: string;
  quest: string;
  dispatch: string;
  chest: string;
  verify: string;
  verifyVerb: string;
  merge: string;
  mergedLabel: string;
  mapTitle: string;
  mapColMain: string;
  mapColBranch: string;
  questPlaceholder: string;
}

export const TRACK_MECHANISM_META: Record<TaskTrack, TrackMechanismMeta> = {
  study: {
    mainline: '学习目标',
    quest: '衍生知识点',
    dispatch: '知识讲解',
    chest: '知识卡片',
    verify: '理解程度',
    verifyVerb: '检验理解程度',
    merge: '纳入知识体系',
    mergedLabel: '已纳入知识体系',
    mapTitle: '知识图谱',
    mapColMain: '学习目标（主线专注）',
    mapColBranch: '衍生知识点（后台副本）',
    questPlaceholder: '例如：B+ 树为什么比红黑树更适合磁盘索引？（派给伙伴后台讲解）',
  },
  research: {
    mainline: '研究课题',
    quest: '研究假设、文献调研',
    dispatch: '搜集资料、设计对比实验',
    chest: '研究发现、实验结果',
    verify: '证据是否充分',
    verifyVerb: '核验证据充分性',
    merge: '纳入研究结论',
    mergedLabel: '已纳入研究结论',
    mapTitle: '研究脉络图',
    mapColMain: '研究课题（主线推进）',
    mapColBranch: '研究假设、文献调研（后台副本）',
    questPlaceholder: '例如：设计一组公平的对照与消融实验矩阵，验证核心假设…',
  },
  project: {
    mainline: '项目目标',
    quest: '技术选型、方案验证',
    dispatch: '编写原型、测试方案',
    chest: '代码、技术报告',
    verify: '功能是否满足需求',
    verifyVerb: '验收功能需求',
    merge: '采纳技术方案',
    mergedLabel: '已采纳技术方案',
    mapTitle: '项目决策图',
    mapColMain: '项目目标（主线推进）',
    mapColBranch: '技术选型、方案验证（后台副本）',
    questPlaceholder: '例如：对比候选实现并给出最小验证原型与测试方案…',
  },
};

export type NoiseState = 'quiet' | 'spike' | 'noisy';

export interface ServerEventMessage {
  type:
    | 'snapshot'
    | 'quest_updated'
    | 'quest_deleted'
    | 'quest_event'
    | 'ocean_updated'
    | 'mainline_updated'
    | 'mainline_deleted'
    | 'agents_updated'
    | 'documents_updated'
    | 'bot_updated'
    | 'automation_updated';
  payload: unknown;
}

export interface CreatureCatalogItem {
  id: string;
  name: string;
  emoji: string;
  rarity: 'common' | 'rare' | 'legendary';
  color: string;
  unlockRule: string;
}

export const CREATURE_CATALOG: CreatureCatalogItem[] = [
  { id: 'clownfish', name: '小丑鱼', emoji: '🐠', rarity: 'common', color: '#ff8a5b', unlockRule: '初始海域伙伴' },
  { id: 'blue_tang', name: '蓝吊鱼', emoji: '🐟', rarity: 'common', color: '#4cb5f5', unlockRule: '完成 1 次知识验收' },
  { id: 'butterflyfish', name: '蝶鱼', emoji: '🐡', rarity: 'common', color: '#f7d06b', unlockRule: '专注累计 10 分钟' },
  { id: 'seahorse', name: '琉璃海马', emoji: '🧡', rarity: 'rare', color: '#f4a261', unlockRule: '完成 2 个衍生副本' },
  { id: 'moon_jelly', name: '月光水母', emoji: '🪼', rarity: 'rare', color: '#a8b8ff', unlockRule: '一次答对挑战宝箱' },
  { id: 'manta_ray', name: '星斑蝠鲼', emoji: '🦈', rarity: 'legendary', color: '#64dfdf', unlockRule: '完成 1 条学习主线' },
  { id: 'lantern_squid', name: '荧光乌贼', emoji: '🦑', rarity: 'legendary', color: '#c792ea', unlockRule: '完成 4 个副本探索' },
  { id: 'aurora_whale', name: '极光幼鲸', emoji: '🐋', rarity: 'legendary', color: '#7ee8fa', unlockRule: '解锁极光星海海域' },
];

export const BIOME_META: Record<OceanState['biome'], { name: string; subtitle: string; unlockXp: number }> = {
  coral_bay: { name: '浅海珊瑚湾', subtitle: '阳光洒进清澈的浅海', unlockXp: 0 },
  azure_trench: { name: '蔚蓝深海沟', subtitle: '专注蓄能，解锁更深邃的光影', unlockXp: 180 },
  aurora_sea: { name: '极光星海', subtitle: '知识交织成漂浮的星光水母', unlockXp: 420 },
};

export const AGENT_CREATURE_META: Record<
  AgentId,
  { name: string; emoji: string; creatureName: string; role: string; accent: string; softBg: string }
> = {
  pi: {
    name: 'Pi',
    emoji: '🐢',
    creatureName: '海龟 · Pi',
    role: '快速探索 · 测验生成',
    accent: '#6ee7a8',
    softBg: 'rgba(110, 231, 168, 0.14)',
  },
  omp: {
    name: 'OMP',
    emoji: '🐬',
    creatureName: '海豚 · OMP',
    role: '结构整理 · 知识对比',
    accent: '#68e1fd',
    softBg: 'rgba(104, 225, 253, 0.14)',
  },
  codex: {
    name: 'Codex',
    emoji: '🐙',
    creatureName: '章鱼 · Codex',
    role: '代码实验 · 深潜分析',
    accent: '#ff8a65',
    softBg: 'rgba(255, 138, 101, 0.14)',
  },
  agy: {
    name: 'AGY',
    emoji: '🦭',
    creatureName: '海豹 · AGY',
    role: '多模推理 · 深度探索',
    accent: '#a78bfa',
    softBg: 'rgba(167, 139, 250, 0.16)',
  },
};
