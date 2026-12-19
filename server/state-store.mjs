import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import {
  createSeedState,
  createDefaultMemories,
  createDefaultSkills,
  createDefaultAutomation,
  createDefaultPersonalAgent,
  createDefaultBotMessages,
} from './seed-data.mjs';

export const DATA_DIR = process.env.QUIETSEA_DATA_DIR
  ? resolve(process.env.QUIETSEA_DATA_DIR)
  : join(process.cwd(), 'data');
export const STATE_FILE = join(DATA_DIR, 'state.json');

function migrateState(parsed, defaultCwd) {
  // Backfill track on older mainlines
  for (const ml of parsed.mainlines) {
    if (!ml.track) {
      ml.track = 'study';
    }
    if (Array.isArray(ml.suggestedQuests)) {
      for (const sq of ml.suggestedQuests) {
        if (!sq.recommendedMode) sq.recommendedMode = 'knowledge';
      }
    }
  }
  if (!Array.isArray(parsed.memories)) {
    parsed.memories = createDefaultMemories();
  }
  if (!Array.isArray(parsed.skills)) {
    parsed.skills = createDefaultSkills();
  }
  if (!parsed.automation) {
    parsed.automation = createDefaultAutomation();
  } else {
    parsed.automation.isRunning = false;
    if (!Array.isArray(parsed.automation.tracks) || parsed.automation.tracks.length === 0) {
      parsed.automation.tracks = ['study', 'project', 'research'];
    }
    if (!Array.isArray(parsed.automation.runs)) {
      parsed.automation.runs = [];
    }
  }
  if (!parsed.personalAgent) {
    parsed.personalAgent = createDefaultPersonalAgent();
  }
  if (!Array.isArray(parsed.botMessages)) {
    parsed.botMessages = createDefaultBotMessages();
  }
  if (!parsed.agentModels || typeof parsed.agentModels !== 'object' || Array.isArray(parsed.agentModels)) {
    parsed.agentModels = {};
  }
  if (!parsed.personalAgent.cliModels || typeof parsed.personalAgent.cliModels !== 'object' || Array.isArray(parsed.personalAgent.cliModels)) {
    parsed.personalAgent.cliModels = {};
  }
  if (!Array.isArray(parsed.documents)) {
    parsed.documents = [];
  }
  for (const ml of parsed.mainlines) {
    if (!Array.isArray(ml.documentIds)) {
      ml.documentIds = [];
    }
  }
  // Recover interrupted quests
  for (const q of parsed.quests) {
    if (q.status === 'queued' || q.status === 'working' || q.status === 'tool_use') {
      q.status = 'error';
      q.errorMessage = '服务重启导致该次探索中断，可点击重试继续。';
    }
    if (q.chatBusy) q.chatBusy = false;
  }
  parsed.cwd = parsed.cwd || defaultCwd;
  return parsed;
}

export function loadState(defaultCwd) {
  try {
    if (existsSync(STATE_FILE)) {
      const raw = readFileSync(STATE_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && parsed.ocean && Array.isArray(parsed.mainlines) && Array.isArray(parsed.quests)) {
        const migrated = migrateState(parsed, defaultCwd);
        saveState(migrated);
        return migrated;
      }
    }
  } catch {
    // fall through to seed state
  }
  const fresh = createSeedState(defaultCwd);
  saveState(fresh);
  return fresh;
}

export function saveState(state) {
  mkdirSync(dirname(STATE_FILE), { recursive: true });
  const tmp = `${STATE_FILE}.tmp`;
  writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8');
  renameSync(tmp, STATE_FILE);
}

export function evaluateUnlocks(state, context = {}) {
  const { ocean, quests, mainlines } = state;
  const newlyUnlockedCreatures = [];
  const newlyUnlockedBiomes = [];

  const masteredCount = quests.filter((q) => q.status === 'mastered').length;
  const completedMainlines = mainlines.filter((m) => m.completedAt).length;

  const grantCreature = (id) => {
    if (!ocean.unlockedCreatures.includes(id)) {
      ocean.unlockedCreatures.push(id);
      newlyUnlockedCreatures.push(id);
    }
  };

  if (masteredCount >= 1) grantCreature('blue_tang');
  if (ocean.focusSecondsTotal >= 600) grantCreature('butterflyfish');
  if (masteredCount >= 2) grantCreature('seahorse');
  if (context.firstTryCorrect) grantCreature('moon_jelly');
  if (completedMainlines >= 1) grantCreature('manta_ray');
  if (masteredCount >= 4) grantCreature('lantern_squid');

  if (ocean.xp >= 180 && !ocean.unlockedBiomes.includes('azure_trench')) {
    ocean.unlockedBiomes.push('azure_trench');
    newlyUnlockedBiomes.push('azure_trench');
  }
  if (ocean.xp >= 420 && !ocean.unlockedBiomes.includes('aurora_sea')) {
    ocean.unlockedBiomes.push('aurora_sea');
    newlyUnlockedBiomes.push('aurora_sea');
    grantCreature('aurora_whale');
  }

  const ruinsScore = Math.min(
    5,
    1 +
      (ocean.focusSecondsTotal >= 600 ? 1 : 0) +
      (masteredCount >= 2 ? 1 : 0) +
      (completedMainlines >= 1 ? 1 : 0) +
      (ocean.reviewsCompleted >= 1 ? 1 : 0),
  );
  ocean.repairedRuins = Math.max(ocean.repairedRuins, ruinsScore);

  return { newlyUnlockedCreatures, newlyUnlockedBiomes };
}
