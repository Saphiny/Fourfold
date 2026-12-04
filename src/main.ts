import './styles/main.css';
import { SoundEngine } from './audio/soundEngine';
import {
  applyMove,
  createInitialGameState,
  formatShareSummary,
} from './engine/grid';
import { getDailySeedFromDate } from './engine/prng';
import type { Direction, GameMode, GameState, MoveResult } from './engine/types';
import { HapticsService } from './services/haptics';
import { StorageService } from './services/storage';
import { InputController } from './ui/input';
import { BoardRenderer } from './ui/renderer';
import { ScreensView } from './ui/screens';

class FourfoldApp {
  private readonly storage = new StorageService();
  private readonly sound: SoundEngine;
  private readonly haptics = new HapticsService();
  private readonly screens: ScreensView;
  private readonly renderer: BoardRenderer;

  private state: GameState;
  private isOfficialDailyAttempt = false;
  private lastRunFlags: {
    isNewBestClassic: boolean;
    lockedOfficialDaily: boolean;
  } = {
    isNewBestClassic: false,
    lockedOfficialDaily: false,
  };

  constructor(mountEl: HTMLElement) {
    this.sound = new SoundEngine(this.storage.isMuted());

    this.screens = new ScreensView(mountEl, {
      onSelectMode: (mode) => this.switchMode(mode),
      onRestart: () => this.restartCurrentMode(),
      onToggleMute: () => this.toggleMute(),
      onShare: () => this.shareRunSummary(),
    });

    this.renderer = new BoardRenderer(this.screens.boardMountEl);

    // Restaure ou démarre immédiatement une grille jouable dès la première seconde
    const initialMode = this.storage.getData().lastMode;
    this.state = this.loadOrCreateModeState(initialMode, false);
    this.renderer.renderInitial(this.state);
    this.syncHud();

    new InputController(
      this.screens.rootEl,
      this.renderer.getInteractiveElement(),
      {
        onDirection: (dir) => this.handleMove(dir),
        onFirstGesture: () => this.sound.unlock(),
        onPressStart: () => this.renderer.setHeroPressed(true),
        onPressEnd: () => this.renderer.setHeroPressed(false),
        onQuickRestart: () => this.restartCurrentMode(),
        onCloseModal: () => this.screens.closeRules(),
        getHeroPos: () => this.state.heroPos,
        isModalOpen: () => this.screens.isRulesOpen(),
        isGameOver: () => this.state.isGameOver,
      },
    );
  }

  private loadOrCreateModeState(
    mode: GameMode,
    forceFresh: boolean,
  ): GameState {
    const saved = this.storage.getData();
    const today = getDailySeedFromDate();
    this.lastRunFlags = {
      isNewBestClassic: false,
      lockedOfficialDaily: false,
    };

    if (mode === 'classic') {
      this.isOfficialDailyAttempt = false;
      if (
        !forceFresh &&
        saved.activeClassicState !== null &&
        !saved.activeClassicState.isGameOver
      ) {
        return saved.activeClassicState;
      }
      const fresh = createInitialGameState({ mode: 'classic' });
      this.storage.saveActiveClassic(fresh);
      return fresh;
    }

    // Mode Défi du Jour (Daily Run)
    const todayRecord = this.storage.getDailyRecord(today);

    // Si une session officielle du jour est déjà en cours, on la reprend (anti-reroll)
    if (
      saved.activeDailySession !== null &&
      saved.activeDailySession.date === today &&
      !saved.activeDailySession.state.isGameOver &&
      (!forceFresh || saved.activeDailySession.isOfficialAttempt)
    ) {
      this.isOfficialDailyAttempt = saved.activeDailySession.isOfficialAttempt;
      return saved.activeDailySession.state;
    }

    this.isOfficialDailyAttempt = !todayRecord?.completed;
    const dailyFresh = createInitialGameState({
      mode: 'daily',
      dailySeed: today,
    });
    this.storage.saveActiveDaily({
      date: today,
      isOfficialAttempt: this.isOfficialDailyAttempt,
      state: dailyFresh,
    });
    return dailyFresh;
  }

  private switchMode(mode: GameMode): void {
    if (this.state.mode === mode && !this.state.isGameOver) {
      return;
    }
    this.sound.playUiTap();
    this.haptics.light();
    this.storage.setLastMode(mode);

    this.state = this.loadOrCreateModeState(mode, false);
    this.renderer.renderInitial(this.state);
    this.syncHud();
  }

  private restartCurrentMode(): void {
    this.sound.playUiTap();
    this.haptics.light();

    const mode = this.state.mode;
    if (mode === 'daily') {
      const today = getDailySeedFromDate();
      const todayRecord = this.storage.getDailyRecord(today);
      // Si l'essai officiel est déjà en cours et non terminé, un clic sur Recommencer
      // dans le mode Défi du Jour clôture l'essai officiel courant ou relance l'entraînement.
      if (!this.state.isGameOver && this.isOfficialDailyAttempt && this.state.turn > 0) {
        this.storage.recordCompletedRun(this.state, true);
      }
      this.isOfficialDailyAttempt = !Boolean(
        this.storage.getDailyRecord(today)?.completed ?? todayRecord?.completed,
      );
      this.lastRunFlags = {
        isNewBestClassic: false,
        lockedOfficialDaily: false,
      };
      this.state = createInitialGameState({ mode: 'daily', dailySeed: today });
      this.storage.saveActiveDaily({
        date: today,
        isOfficialAttempt: this.isOfficialDailyAttempt,
        state: this.state,
      });
    } else {
      this.lastRunFlags = {
        isNewBestClassic: false,
        lockedOfficialDaily: false,
      };
      this.state = createInitialGameState({ mode: 'classic' });
      this.storage.saveActiveClassic(this.state);
    }

    this.renderer.renderInitial(this.state);
    this.syncHud();
  }

  private toggleMute(): void {
    const muted = this.sound.toggleMute();
    this.storage.setMuted(muted);
    this.syncHud();
  }

  private handleMove(direction: Direction): void {
    const result = applyMove(this.state, direction);

    if (!result.valid) {
      this.renderer.applyMoveResult(result);
      this.sound.playBump();
      this.haptics.warning();
      return;
    }

    this.state = result.state;
    this.renderer.applyMoveResult(result);
    this.triggerFeedbackForMove(result);

    if (this.state.isGameOver) {
      this.lastRunFlags = this.storage.recordCompletedRun(
        this.state,
        this.isOfficialDailyAttempt,
      );
    } else if (this.state.mode === 'classic') {
      this.storage.saveActiveClassic(this.state);
    } else if (this.state.dailySeed !== null) {
      this.storage.saveActiveDaily({
        date: this.state.dailySeed,
        isOfficialAttempt: this.isOfficialDailyAttempt,
        state: this.state,
      });
    }

    this.syncHud();
  }

  private triggerFeedbackForMove(result: MoveResult): void {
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
        this.sound.playCombat(result.hpDelta < 0, tile.value);
        if (result.hpDelta < 0) {
          this.haptics.heavy();
        } else {
          this.haptics.medium();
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
        if (tile.active) {
          this.sound.playTrapHit(result.hpDelta < 0);
          if (result.hpDelta < 0) {
            this.haptics.heavy();
          } else {
            this.haptics.medium();
          }
        } else {
          this.sound.playTrapDisarm();
          this.haptics.light();
        }
        break;
      case 'bomb':
        this.sound.playBomb();
        this.haptics.heavy();
        break;
      case 'hero':
        break;
    }

    if (result.floorAfter > result.floorBefore) {
      this.sound.playFloorUp();
    }
  }

  private syncHud(): void {
    const today = getDailySeedFromDate();
    const persisted = this.storage.getData();

    this.screens.render({
      state: this.state,
      bestClassicScore: persisted.bestScore,
      todaySeed: today,
      todayDailyRecord: this.storage.getDailyRecord(today),
      isOfficialDailyAttempt: this.isOfficialDailyAttempt,
      muted: this.sound.isMuted(),
      isNewBestClassic: this.lastRunFlags.isNewBestClassic,
      lockedOfficialDaily: this.lastRunFlags.lockedOfficialDaily,
    });
  }

  private async shareRunSummary(): Promise<boolean> {
    this.sound.playUiTap();
    this.haptics.light();
    const summary = formatShareSummary(this.state);

    // 1. Partage natif mobile si disponible (WebView / iOS / Android)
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
        // Poursuit vers la copie presse-papiers en repli
      }
    }

    // 2. Copie dans le presse-papiers
    if (
      typeof navigator !== 'undefined' &&
      navigator.clipboard &&
      typeof navigator.clipboard.writeText === 'function'
    ) {
      try {
        await navigator.clipboard.writeText(summary);
        return true;
      } catch {
        // Repli DOM classique ci-dessous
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

// Verrouillage préventif du zoom pincement iOS Safari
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
