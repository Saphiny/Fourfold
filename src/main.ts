import './styles/main.css';
import { SoundEngine } from './audio/soundEngine';
import {
  applyHeroSwap,
  applyMove,
  chooseSeal,
  createInitialGameState,
  formatShareSummary,
} from './engine/grid';
import { getDailySeedFromDate } from './engine/prng';
import {
  ACHIEVEMENT_CATALOG,
  HERO_CLASS_CATALOG,
  type Direction,
  type GameState,
  type HeroClassId,
  type MoveResult,
  type SealId,
} from './engine/types';
import { HapticsService } from './services/haptics';
import { StorageService } from './services/storage';
import { InputController } from './ui/input';
import { BoardRenderer } from './ui/renderer';
import { ScreensView, type ActiveScreen } from './ui/screens';

function formatNumberFr(value: number): string {
  return value.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

class FourfoldApp {
  private readonly storage = new StorageService();
  private readonly sound: SoundEngine;
  private readonly haptics = new HapticsService();
  private readonly screens: ScreensView;
  private readonly renderer: BoardRenderer;

  private activeScreen: ActiveScreen = 'menu';
  private state: GameState;
  private swapArmed = false;
  private isOfficialDailyAttempt = false;
  private announcedLiveRecord = false;
  private runBaselineBest = 0;
  private lastRunFlags: {
    isNewBestClassic: boolean;
    previousBestScore: number;
    lockedOfficialDaily: boolean;
  } = {
    isNewBestClassic: false,
    previousBestScore: 0,
    lockedOfficialDaily: false,
  };

  constructor(mountEl: HTMLElement) {
    this.sound = new SoundEngine(this.storage.isMuted());
    this.haptics.setEnabled(this.storage.isHapticsEnabled());

    this.screens = new ScreensView(mountEl, {
      onContinue: () => this.continueActiveRun(),
      onStartNewGameWithClass: (heroClass) =>
        this.startNewClassicRun(heroClass),
      onStartDaily: () => this.startOrResumeDailyRun(),
      onOpenScreen: (screen) => this.openScreen(screen),
      onChooseSeal: (sealId) => this.handleChooseSeal(sealId),
      onSkipTutorial: () => this.skipTutorial(),
      onRestart: () => this.restartCurrentMode(),
      onToggleMute: () => this.toggleMute(),
      onToggleHaptics: () => this.toggleHaptics(),
      onResetAllData: () => this.resetAllData(),
      onShare: () => this.shareRunSummary(),
    });

    this.renderer = new BoardRenderer(this.screens.boardMountEl);

    const restored = this.findContinuableRun();
    if (restored) {
      this.state = restored.state;
      this.isOfficialDailyAttempt = restored.isOfficialDaily;
    } else {
      this.state = createInitialGameState({
        mode: 'classic',
        heroClass: this.storage.getData().selectedClass,
      });
    }
    this.runBaselineBest = this.storage.getData().bestScore;
    this.announcedLiveRecord =
      this.state.mode === 'classic' &&
      this.runBaselineBest > 0 &&
      this.state.score > this.runBaselineBest;

    this.renderer.renderInitial(this.state);
    this.syncHud();

    new InputController(
      this.screens.rootEl,
      this.renderer.getInteractiveElement(),
      {
        onDirection: (dir) => this.handleMove(dir),
        onHeroTap: () => this.handleHeroTap(),
        onFirstGesture: () => this.sound.unlock(),
        onPressStart: () => {
          if (this.activeScreen === 'game') {
            this.renderer.setHeroPressed(true);
          }
        },
        onPressEnd: () => this.renderer.setHeroPressed(false),
        onQuickRestart: () => this.restartCurrentMode(),
        onCloseModal: () => {
          if (this.screens.isRulesOpen()) {
            this.screens.closeRules();
          } else if (
            this.activeScreen !== 'menu' &&
            this.activeScreen !== 'game'
          ) {
            this.openScreen('menu');
          }
        },
        getHeroPos: () => this.state.heroPos,
        isModalOpen: () =>
          this.activeScreen !== 'game' ||
          this.screens.isRulesOpen() ||
          this.state.pendingSealChoices !== null,
        isGameOver: () =>
          this.activeScreen !== 'game' || this.state.isGameOver,
      },
    );
  }

  private findContinuableRun(): {
    readonly state: GameState;
    readonly isOfficialDaily: boolean;
  } | null {
    const saved = this.storage.getData();
    const today = getDailySeedFromDate();

    if (
      saved.lastMode === 'daily' &&
      saved.activeDailySession !== null &&
      saved.activeDailySession.date === today &&
      !saved.activeDailySession.state.isGameOver
    ) {
      return {
        state: saved.activeDailySession.state,
        isOfficialDaily: saved.activeDailySession.isOfficialAttempt,
      };
    }

    if (
      saved.activeClassicState !== null &&
      !saved.activeClassicState.isGameOver
    ) {
      return {
        state: saved.activeClassicState,
        isOfficialDaily: false,
      };
    }

    if (
      saved.activeDailySession !== null &&
      saved.activeDailySession.date === today &&
      !saved.activeDailySession.state.isGameOver
    ) {
      return {
        state: saved.activeDailySession.state,
        isOfficialDaily: saved.activeDailySession.isOfficialAttempt,
      };
    }

    return null;
  }

  private openScreen(screen: ActiveScreen): void {
    this.sound.playUiTap();
    this.haptics.light();
    this.swapArmed = false;
    this.renderer.setSwapArmed(false);
    this.activeScreen = screen;
    this.syncHud();
  }

  private skipTutorial(): void {
    this.sound.playUiTap();
    this.storage.completeTutorial();
    this.syncHud();
  }

  private continueActiveRun(): void {
    const found = this.findContinuableRun();
    if (!found) {
      return;
    }
    this.sound.playUiTap();
    this.haptics.light();
    this.swapArmed = false;
    this.state = found.state;
    this.isOfficialDailyAttempt = found.isOfficialDaily;
    this.runBaselineBest = this.storage.getData().bestScore;
    this.announcedLiveRecord =
      this.state.mode === 'classic' &&
      this.runBaselineBest > 0 &&
      this.state.score > this.runBaselineBest;
    this.lastRunFlags = {
      isNewBestClassic: false,
      previousBestScore: this.runBaselineBest,
      lockedOfficialDaily: false,
    };
    this.activeScreen = 'game';
    this.renderer.renderInitial(this.state);
    this.syncHud();
  }

  private startNewClassicRun(heroClass: HeroClassId): void {
    this.sound.playUiTap();
    this.haptics.medium();
    this.storage.setSelectedClass(heroClass);
    this.storage.setLastMode('classic');

    this.swapArmed = false;
    this.isOfficialDailyAttempt = false;
    this.runBaselineBest = this.storage.getData().bestScore;
    this.announcedLiveRecord = false;
    this.lastRunFlags = {
      isNewBestClassic: false,
      previousBestScore: this.runBaselineBest,
      lockedOfficialDaily: false,
    };
    this.state = createInitialGameState({
      mode: 'classic',
      heroClass,
    });
    this.storage.saveActiveClassic(this.state);
    this.activeScreen = 'game';
    this.renderer.renderInitial(this.state);
    this.syncHud();
  }

  private startOrResumeDailyRun(): void {
    this.sound.playUiTap();
    this.haptics.medium();
    this.storage.setLastMode('daily');
    this.swapArmed = false;
    this.announcedLiveRecord = false;
    this.lastRunFlags = {
      isNewBestClassic: false,
      previousBestScore: 0,
      lockedOfficialDaily: false,
    };

    const today = getDailySeedFromDate();
    const saved = this.storage.getData();
    const todayRecord = this.storage.getDailyRecord(today);

    if (
      saved.activeDailySession !== null &&
      saved.activeDailySession.date === today &&
      !saved.activeDailySession.state.isGameOver
    ) {
      this.state = saved.activeDailySession.state;
      this.isOfficialDailyAttempt = saved.activeDailySession.isOfficialAttempt;
    } else {
      this.isOfficialDailyAttempt = !todayRecord?.completed;
      this.state = createInitialGameState({
        mode: 'daily',
        dailySeed: today,
      });
      this.storage.saveActiveDaily({
        date: today,
        isOfficialAttempt: this.isOfficialDailyAttempt,
        state: this.state,
      });
    }

    this.activeScreen = 'game';
    this.renderer.renderInitial(this.state);
    this.syncHud();
  }

  private handleChooseSeal(sealId: SealId): void {
    const next = chooseSeal(this.state, sealId);
    if (next === this.state) {
      return;
    }
    this.state = next;
    this.sound.playSealPick();
    this.haptics.medium();
    this.persistActiveState();
    this.syncHud();
  }

  private handleHeroTap(): void {
    if (
      this.activeScreen !== 'game' ||
      this.state.isGameOver ||
      this.state.pendingSealChoices !== null ||
      this.state.heroCharge < this.state.maxHeroCharge
    ) {
      return;
    }
    this.swapArmed = !this.swapArmed;
    this.renderer.setSwapArmed(this.swapArmed);
    this.sound.playUiTap();
    this.haptics.light();
    this.syncHud();
  }

  private restartCurrentMode(): void {
    this.sound.playUiTap();
    this.haptics.light();
    this.swapArmed = false;
    this.announcedLiveRecord = false;

    const mode = this.state.mode;
    if (mode === 'daily') {
      const today = getDailySeedFromDate();
      const todayRecord = this.storage.getDailyRecord(today);
      if (
        !this.state.isGameOver &&
        this.isOfficialDailyAttempt &&
        this.state.turn > 0
      ) {
        this.storage.recordCompletedRun(this.state, true);
      }
      this.isOfficialDailyAttempt = !Boolean(
        this.storage.getDailyRecord(today)?.completed ?? todayRecord?.completed,
      );
      this.lastRunFlags = {
        isNewBestClassic: false,
        previousBestScore: 0,
        lockedOfficialDaily: false,
      };
      this.state = createInitialGameState({ mode: 'daily', dailySeed: today });
      this.storage.saveActiveDaily({
        date: today,
        isOfficialAttempt: this.isOfficialDailyAttempt,
        state: this.state,
      });
    } else {
      this.runBaselineBest = this.storage.getData().bestScore;
      this.lastRunFlags = {
        isNewBestClassic: false,
        previousBestScore: this.runBaselineBest,
        lockedOfficialDaily: false,
      };
      this.state = createInitialGameState({
        mode: 'classic',
        heroClass: this.state.heroClass,
      });
      this.storage.saveActiveClassic(this.state);
    }

    this.activeScreen = 'game';
    this.renderer.renderInitial(this.state);
    this.syncHud();
  }

  private toggleMute(): void {
    const muted = this.sound.toggleMute();
    this.storage.setMuted(muted);
    this.syncHud();
  }

  private toggleHaptics(): void {
    const next = !this.haptics.isEnabled();
    this.haptics.setEnabled(next);
    this.storage.setHapticsEnabled(next);
    this.sound.playUiTap();
    if (next) {
      this.haptics.medium();
    }
    this.syncHud();
  }

  private resetAllData(): void {
    this.sound.playUiTap();
    this.storage.resetAllData();
    this.runBaselineBest = 0;
    this.announcedLiveRecord = false;
    this.state = createInitialGameState({ mode: 'classic', heroClass: 'knight' });
    this.renderer.renderInitial(this.state);
    this.syncHud();
  }

  private persistActiveState(): void {
    if (this.state.mode === 'classic') {
      this.storage.saveActiveClassic(this.state);
    } else if (this.state.dailySeed !== null) {
      this.storage.saveActiveDaily({
        date: this.state.dailySeed,
        isOfficialAttempt: this.isOfficialDailyAttempt,
        state: this.state,
      });
    }
  }

  private handleMove(direction: Direction): void {
    if (this.activeScreen !== 'game' || this.state.pendingSealChoices !== null) {
      return;
    }
    this.screens.clearSealTooltip();

    const usingSwap = this.swapArmed;
    const result = usingSwap
      ? applyHeroSwap(this.state, direction)
      : applyMove(this.state, direction);

    if (!result.valid) {
      this.renderer.applyMoveResult(result);
      this.sound.playBump();
      this.haptics.warning();
      return;
    }

    if (usingSwap) {
      this.swapArmed = false;
      this.renderer.setSwapArmed(false);
    }

    this.state = result.state;
    this.renderer.applyMoveResult(result);
    this.triggerFeedbackForMove(result);

    // Progression automatique du tutoriel de la 1ère partie (3 coups)
    if (!this.storage.hasCompletedTutorial() && this.state.turn >= 3) {
      this.storage.completeTutorial();
    }

    // Détection en direct d'un Nouveau Record Classique
    if (
      this.state.mode === 'classic' &&
      !this.state.isGameOver &&
      !this.announcedLiveRecord &&
      this.runBaselineBest > 0 &&
      this.state.score > this.runBaselineBest
    ) {
      this.announcedLiveRecord = true;
      this.sound.playNewRecord();
      this.haptics.heavy();
      this.screens.showToast(
        'Nouveau Record !',
        `${formatNumberFr(this.state.score)} pts — ancien record battu`,
        'record',
      );
    }

    // Évaluation en direct des classes débloquées & Succès
    const newClasses = this.storage.evaluateClassUnlocks(this.state);
    const newAchievements = this.storage.evaluateAchievements(this.state);

    if (newClasses.length > 0) {
      const clsName = HERO_CLASS_CATALOG[newClasses[0]!].name;
      this.sound.playAchievement();
      this.screens.showToast(
        `Classe débloquée : ${clsName}`,
        'Disponible dans Nouvelle Partie',
        'record',
      );
    } else if (newAchievements.length > 0) {
      const ach = ACHIEVEMENT_CATALOG[newAchievements[0]!];
      this.sound.playAchievement();
      this.screens.showToast(`Succès : ${ach.name}`, ach.description, 'achievement');
    }

    if (this.state.isGameOver) {
      this.lastRunFlags = this.storage.recordCompletedRun(
        this.state,
        this.isOfficialDailyAttempt,
      );
      if (this.lastRunFlags.isNewBestClassic) {
        this.sound.playNewRecord();
      }
    } else {
      this.persistActiveState();
    }

    this.syncHud();
  }

  private triggerFeedbackForMove(result: MoveResult): void {
    if (result.isSwap) {
      this.sound.playSwap();
      this.haptics.medium();
      return;
    }

    const tile = result.resolvedTile;
    if (!tile) return;

    if (result.state.isGameOver) {
      this.sound.playGameOver();
      this.haptics.error();
      return;
    }

    this.sound.playMove();

    switch (tile.kind) {
      case 'monster':
        if (tile.isGuardian) {
          this.sound.playGuardianSlain();
          this.haptics.heavy();
        } else {
          this.sound.playCombat(result.hpDelta < 0, tile.value);
          if (result.hpDelta < 0) {
            this.haptics.heavy();
          } else {
            this.haptics.medium();
          }
        }
        break;
      case 'potion':
        this.sound.playPotion();
        this.haptics.light();
        break;
      case 'shield':
        this.sound.playShield();
        this.haptics.medium();
        break;
      case 'gold':
        this.sound.playGold(result.comboBefore);
        this.haptics.light();
        break;
      case 'trap':
        if (tile.active && result.hpDelta < 0) {
          this.sound.playTrapHit(true);
          this.haptics.heavy();
        } else if (tile.active && result.damageAbsorbed > 0) {
          this.sound.playTrapHit(false);
          this.haptics.medium();
        } else {
          this.sound.playTrapDisarm();
          this.haptics.light();
        }
        break;
      case 'bomb':
        this.sound.playBomb();
        this.haptics.heavy();
        break;
      case 'chest':
        if (tile.trapped) {
          this.sound.playCombat(result.hpDelta < 0, tile.value);
          this.haptics.heavy();
        } else {
          this.sound.playGold(Math.min(5, result.comboBefore + 1));
          this.haptics.medium();
        }
        break;
      case 'altar':
        this.sound.playAltar();
        this.haptics.heavy();
        break;
      case 'stairs':
        this.sound.playFloorUp();
        this.haptics.medium();
        break;
      case 'hero':
        break;
    }
  }

  private syncHud(): void {
    const today = getDailySeedFromDate();
    const persisted = this.storage.getData();
    const continuable = this.findContinuableRun();

    let continueSummary = '';
    if (continuable) {
      const s = continuable.state;
      const label =
        s.mode === 'daily'
          ? 'Défi du jour'
          : HERO_CLASS_CATALOG[s.heroClass].name;
      continueSummary = `${label} · Ét. ${s.floor} · ${formatNumberFr(s.score)} pts`;
    }

    const tutorialStep =
      !persisted.hasCompletedTutorial && this.state.turn < 3
        ? this.state.turn
        : null;

    this.screens.render({
      activeScreen: this.activeScreen,
      state: this.state,
      persisted,
      hasContinuableRun: continuable !== null,
      continueSummary,
      tutorialStep,
      todaySeed: today,
      todayDailyRecord: this.storage.getDailyRecord(today),
      isOfficialDailyAttempt: this.isOfficialDailyAttempt,
      swapArmed: this.swapArmed,
      muted: this.sound.isMuted(),
      hapticsEnabled: this.haptics.isEnabled(),
      isNewBestClassic: this.lastRunFlags.isNewBestClassic,
      previousBestScore: this.lastRunFlags.previousBestScore,
      lockedOfficialDaily: this.lastRunFlags.lockedOfficialDaily,
    });
  }

  private async shareRunSummary(): Promise<boolean> {
    this.sound.playUiTap();
    this.haptics.light();
    const summary = formatShareSummary(this.state);

    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function'
    ) {
      try {
        await navigator.share({
          title: 'Fourfold',
          text: summary,
        });
        return true;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return false;
        }
      }
    }

    if (
      typeof navigator !== 'undefined' &&
      navigator.clipboard &&
      typeof navigator.clipboard.writeText === 'function'
    ) {
      try {
        await navigator.clipboard.writeText(summary);
        return true;
      } catch {
        // Repli DOM
      }
    }

    try {
      const ta = document.createElement('textarea');
      ta.value = summary;
      ta.setAttribute('readonly', 'true');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const copied = document.execCommand('copy');
      ta.remove();
      return copied;
    } catch {
      return false;
    }
  }
}

document.addEventListener(
  'gesturestart',
  (e) => {
    e.preventDefault();
  },
  { passive: false },
);

const appRoot = document.getElementById('app');
if (!appRoot) {
  throw new Error('Conteneur #app introuvable dans index.html');
}

new FourfoldApp(appRoot);
