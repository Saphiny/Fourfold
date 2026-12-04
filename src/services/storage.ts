import { getDailySeedFromDate } from '../engine/prng';
import {
  ALL_ACHIEVEMENT_IDS,
  type AchievementId,
  type DailySeed,
  type GameMode,
  type GameState,
  type HeroClassId,
} from '../engine/types';

const STORAGE_KEY = 'fourfold.save.v1';
const MAX_LEADERBOARD_ENTRIES = 10;

export interface DailyRunRecord {
  readonly date: DailySeed;
  readonly completed: boolean;
  readonly officialScore: number;
  readonly officialFloor: number;
  readonly attempts: number;
}

export interface LeaderboardEntry {
  readonly score: number;
  readonly floor: number;
  readonly turn: number;
  readonly heroClass: HeroClassId;
  readonly date: DailySeed;
}

export interface ActiveDailySession {
  readonly date: DailySeed;
  readonly isOfficialAttempt: boolean;
  readonly state: GameState;
}

export interface PersistedData {
  readonly bestScore: number;
  readonly bestFloor: number;
  readonly gamesPlayed: number;
  readonly totalTurns: number;
  readonly muted: boolean;
  readonly hapticsEnabled: boolean;
  readonly hasCompletedTutorial: boolean;
  readonly lastMode: GameMode;
  readonly selectedClass: HeroClassId;
  readonly unlockedClasses: readonly HeroClassId[];
  readonly unlockedAchievements: readonly AchievementId[];
  readonly leaderboard: readonly LeaderboardEntry[];
  readonly dailyRecords: Readonly<Record<string, DailyRunRecord>>;
  readonly activeClassicState: GameState | null;
  readonly activeDailySession: ActiveDailySession | null;
}

const DEFAULT_DATA: PersistedData = {
  bestScore: 0,
  bestFloor: 1,
  gamesPlayed: 0,
  totalTurns: 0,
  muted: false,
  hapticsEnabled: true,
  hasCompletedTutorial: false,
  lastMode: 'classic',
  selectedClass: 'knight',
  unlockedClasses: ['knight'],
  unlockedAchievements: [],
  leaderboard: [],
  dailyRecords: {},
  activeClassicState: null,
  activeDailySession: null,
};

function isObject(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null;
}

function isHeroClassId(val: unknown): val is HeroClassId {
  return val === 'knight' || val === 'alchemist' || val === 'artificer';
}

function isAchievementId(val: unknown): val is AchievementId {
  return (
    typeof val === 'string' &&
    (ALL_ACHIEVEMENT_IDS as readonly string[]).includes(val)
  );
}

function isValidSavedGameState(val: unknown): val is GameState {
  if (!isObject(val)) return false;
  return (
    (val['mode'] === 'classic' || val['mode'] === 'daily') &&
    isHeroClassId(val['heroClass']) &&
    typeof val['hp'] === 'number' &&
    typeof val['shield'] === 'number' &&
    typeof val['score'] === 'number' &&
    typeof val['turn'] === 'number' &&
    typeof val['floor'] === 'number' &&
    typeof val['floorTurn'] === 'number' &&
    typeof val['stairsSpawnedOnFloor'] === 'boolean' &&
    typeof val['combo'] === 'number' &&
    typeof val['heroCharge'] === 'number' &&
    Array.isArray(val['seals']) &&
    typeof val['isGameOver'] === 'boolean' &&
    Array.isArray(val['grid']) &&
    val['grid'].length === 4
  );
}

/**
 * Service de persistance hors-ligne localStorage avec repli mémoire sécurisé.
 * Gère le classement local Top 10, le Défi du Jour, les Succès, le Tutoriel et les Pions.
 */
export class StorageService {
  private memoryCache: PersistedData;

  constructor() {
    this.memoryCache = this.readFromDisk();
  }

  private readFromDisk(): PersistedData {
    if (typeof window === 'undefined' || !window.localStorage) {
      return DEFAULT_DATA;
    }
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        return DEFAULT_DATA;
      }
      const parsed: unknown = JSON.parse(raw);
      if (!isObject(parsed)) {
        return DEFAULT_DATA;
      }

      const bestScore =
        typeof parsed['bestScore'] === 'number' ? parsed['bestScore'] : 0;
      const bestFloor =
        typeof parsed['bestFloor'] === 'number' ? parsed['bestFloor'] : 1;
      const gamesPlayed =
        typeof parsed['gamesPlayed'] === 'number' ? parsed['gamesPlayed'] : 0;
      const totalTurns =
        typeof parsed['totalTurns'] === 'number' ? parsed['totalTurns'] : 0;
      const muted =
        typeof parsed['muted'] === 'boolean' ? parsed['muted'] : false;
      const hapticsEnabled =
        typeof parsed['hapticsEnabled'] === 'boolean'
          ? parsed['hapticsEnabled']
          : true;
      const hasCompletedTutorial =
        typeof parsed['hasCompletedTutorial'] === 'boolean'
          ? parsed['hasCompletedTutorial']
          : gamesPlayed > 0;
      const lastMode: GameMode =
        parsed['lastMode'] === 'daily' ? 'daily' : 'classic';

      const unlockedSet = new Set<HeroClassId>(['knight']);
      if (Array.isArray(parsed['unlockedClasses'])) {
        for (const item of parsed['unlockedClasses']) {
          if (isHeroClassId(item)) {
            unlockedSet.add(item);
          }
        }
      }
      const unlockedClasses = Array.from(unlockedSet);

      const achSet = new Set<AchievementId>();
      if (Array.isArray(parsed['unlockedAchievements'])) {
        for (const item of parsed['unlockedAchievements']) {
          if (isAchievementId(item)) {
            achSet.add(item);
          }
        }
      }
      const unlockedAchievements = Array.from(achSet);

      const rawSelected = parsed['selectedClass'];
      const selectedClass: HeroClassId =
        isHeroClassId(rawSelected) && unlockedSet.has(rawSelected)
          ? rawSelected
          : 'knight';

      const leaderboard: LeaderboardEntry[] = [];
      if (Array.isArray(parsed['leaderboard'])) {
        for (const item of parsed['leaderboard']) {
          if (
            isObject(item) &&
            typeof item['score'] === 'number' &&
            typeof item['floor'] === 'number' &&
            typeof item['turn'] === 'number' &&
            isHeroClassId(item['heroClass']) &&
            typeof item['date'] === 'string'
          ) {
            leaderboard.push({
              score: item['score'],
              floor: item['floor'],
              turn: item['turn'],
              heroClass: item['heroClass'],
              date: item['date'],
            });
          }
        }
      }

      const dailyRecords: Record<string, DailyRunRecord> = {};
      if (isObject(parsed['dailyRecords'])) {
        for (const [k, v] of Object.entries(parsed['dailyRecords'])) {
          if (
            isObject(v) &&
            typeof v['date'] === 'string' &&
            typeof v['completed'] === 'boolean' &&
            typeof v['officialScore'] === 'number' &&
            typeof v['officialFloor'] === 'number'
          ) {
            dailyRecords[k] = {
              date: v['date'],
              completed: v['completed'],
              officialScore: v['officialScore'],
              officialFloor: v['officialFloor'],
              attempts: typeof v['attempts'] === 'number' ? v['attempts'] : 1,
            };
          }
        }
      }

      const activeClassicState = isValidSavedGameState(
        parsed['activeClassicState'],
      )
        ? parsed['activeClassicState']
        : null;

      let activeDailySession: ActiveDailySession | null = null;
      if (isObject(parsed['activeDailySession'])) {
        const s = parsed['activeDailySession'];
        if (
          typeof s['date'] === 'string' &&
          typeof s['isOfficialAttempt'] === 'boolean' &&
          isValidSavedGameState(s['state'])
        ) {
          activeDailySession = {
            date: s['date'],
            isOfficialAttempt: s['isOfficialAttempt'],
            state: s['state'],
          };
        }
      }

      return {
        bestScore,
        bestFloor,
        gamesPlayed,
        totalTurns,
        muted,
        hapticsEnabled,
        hasCompletedTutorial,
        lastMode,
        selectedClass,
        unlockedClasses,
        unlockedAchievements,
        leaderboard,
        dailyRecords,
        activeClassicState,
        activeDailySession,
      };
    } catch {
      return DEFAULT_DATA;
    }
  }

  private writeToDisk(next: PersistedData): void {
    this.memoryCache = next;
    if (typeof window === 'undefined' || !window.localStorage) {
      return;
    }
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Quota dépassé ou mode privé strict
    }
  }

  public getData(): PersistedData {
    return this.memoryCache;
  }

  public isMuted(): boolean {
    return this.memoryCache.muted;
  }

  public setMuted(muted: boolean): void {
    this.writeToDisk({ ...this.memoryCache, muted });
  }

  public isHapticsEnabled(): boolean {
    return this.memoryCache.hapticsEnabled;
  }

  public setHapticsEnabled(enabled: boolean): void {
    this.writeToDisk({ ...this.memoryCache, hapticsEnabled: enabled });
  }

  public hasCompletedTutorial(): boolean {
    return this.memoryCache.hasCompletedTutorial;
  }

  public completeTutorial(): void {
    if (this.memoryCache.hasCompletedTutorial) return;
    this.writeToDisk({ ...this.memoryCache, hasCompletedTutorial: true });
  }

  public setLastMode(mode: GameMode): void {
    this.writeToDisk({ ...this.memoryCache, lastMode: mode });
  }

  public setSelectedClass(heroClass: HeroClassId): void {
    if (!this.memoryCache.unlockedClasses.includes(heroClass)) {
      return;
    }
    this.writeToDisk({ ...this.memoryCache, selectedClass: heroClass });
  }

  /** Efface toutes les sauvegardes, classements, succès et déblocages locaux */
  public resetAllData(): void {
    this.writeToDisk({
      ...DEFAULT_DATA,
      muted: this.memoryCache.muted,
      hapticsEnabled: this.memoryCache.hapticsEnabled,
    });
  }

  /** Évalue les exploits en cours de partie et retourne les nouvelles classes débloquées */
  public evaluateClassUnlocks(state: GameState): readonly HeroClassId[] {
    const current = new Set<HeroClassId>(this.memoryCache.unlockedClasses);
    const newlyUnlocked: HeroClassId[] = [];

    if (state.stats.potionsDrunk >= 5 && !current.has('alchemist')) {
      current.add('alchemist');
      newlyUnlocked.push('alchemist');
    }
    if (state.stats.maxBombHits >= 3 && !current.has('artificer')) {
      current.add('artificer');
      newlyUnlocked.push('artificer');
    }

    if (newlyUnlocked.length > 0) {
      this.writeToDisk({
        ...this.memoryCache,
        unlockedClasses: Array.from(current),
      });
    }
    return newlyUnlocked;
  }

  /** Évalue et persiste les Succès débloqués pendant ou à la fin d'une partie */
  public evaluateAchievements(state: GameState): readonly AchievementId[] {
    const current = new Set<AchievementId>(
      this.memoryCache.unlockedAchievements,
    );
    const newlyUnlocked: AchievementId[] = [];

    const check = (id: AchievementId, condition: boolean): void => {
      if (condition && !current.has(id)) {
        current.add(id);
        newlyUnlocked.push(id);
      }
    };

    check('first_blood', state.stats.monstersSlain >= 1);
    check('combo_master', state.stats.maxComboReached >= 5);
    check('bomber_trio', state.stats.maxBombHits >= 3);
    check('alchemist_brew', state.stats.potionsDrunk >= 5);
    check('guardian_bane', state.stats.guardiansSlain >= 1);
    check('deep_delver', state.floor >= 4);
    check('score_2500', state.score >= 2500);
    check('tactician', state.stats.swapsUsed >= 1);
    check('blood_pact', state.stats.altarsUsed >= 1);
    check(
      'daily_challenger',
      state.mode === 'daily' && state.isGameOver && state.turn > 0,
    );

    if (newlyUnlocked.length > 0) {
      this.writeToDisk({
        ...this.memoryCache,
        unlockedAchievements: Array.from(current),
      });
    }
    return newlyUnlocked;
  }

  public getDailyRecord(date: DailySeed): DailyRunRecord | null {
    return this.memoryCache.dailyRecords[date] ?? null;
  }

  public saveActiveClassic(state: GameState | null): void {
    this.writeToDisk({
      ...this.memoryCache,
      activeClassicState: state,
    });
  }

  public saveActiveDaily(session: ActiveDailySession | null): void {
    this.writeToDisk({
      ...this.memoryCache,
      activeDailySession: session,
    });
  }

  public recordCompletedRun(
    state: GameState,
    isOfficialDailyAttempt: boolean,
  ): {
    readonly isNewBestClassic: boolean;
    readonly previousBestScore: number;
    readonly lockedOfficialDaily: boolean;
  } {
    this.evaluateClassUnlocks(state);
    this.evaluateAchievements(state);

    const prev = this.memoryCache;
    const previousBestScore = prev.bestScore;
    let bestScore = prev.bestScore;
    let bestFloor = prev.bestFloor;
    let isNewBestClassic = false;
    let lockedOfficialDaily = false;
    let nextLeaderboard = [...prev.leaderboard];

    if (state.mode === 'classic') {
      if (state.score > prev.bestScore && state.score > 0) {
        isNewBestClassic = true;
      }
      bestScore = Math.max(prev.bestScore, state.score);
      bestFloor = Math.max(prev.bestFloor, state.floor);

      if (state.score > 0 || state.turn > 0) {
        nextLeaderboard.push({
          score: state.score,
          floor: state.floor,
          turn: state.turn,
          heroClass: state.heroClass,
          date: getDailySeedFromDate(),
        });
        nextLeaderboard.sort((a, b) => b.score - a.score || b.floor - a.floor);
        nextLeaderboard = nextLeaderboard.slice(0, MAX_LEADERBOARD_ENTRIES);
      }
    }

    const nextDailyRecords: Record<string, DailyRunRecord> = {
      ...prev.dailyRecords,
    };

    if (state.mode === 'daily' && state.dailySeed !== null) {
      const existing = nextDailyRecords[state.dailySeed];
      if (!existing || (!existing.completed && isOfficialDailyAttempt)) {
        nextDailyRecords[state.dailySeed] = {
          date: state.dailySeed,
          completed: true,
          officialScore: state.score,
          officialFloor: state.floor,
          attempts: (existing?.attempts ?? 0) + 1,
        };
        lockedOfficialDaily = true;
      } else {
        nextDailyRecords[state.dailySeed] = {
          ...existing,
          attempts: existing.attempts + 1,
        };
      }
    }

    this.writeToDisk({
      ...prev,
      bestScore,
      bestFloor,
      gamesPlayed: prev.gamesPlayed + 1,
      totalTurns: prev.totalTurns + state.turn,
      leaderboard: nextLeaderboard,
      dailyRecords: nextDailyRecords,
      activeClassicState:
        state.mode === 'classic' ? null : prev.activeClassicState,
      activeDailySession:
        state.mode === 'daily' ? null : prev.activeDailySession,
    });

    return { isNewBestClassic, previousBestScore, lockedOfficialDaily };
  }
}
