import {
  HERO_MAX_HP,
  HERO_MAX_SHIELD,
  type DailySeed,
  type GameMode,
  type GameState,
} from '../engine/types';
import type { DailyRunRecord } from '../services/storage';
import { Icons } from './icons';

export interface ScreensCallbacks {
  readonly onSelectMode: (mode: GameMode) => void;
  readonly onRestart: () => void;
  readonly onToggleMute: () => void;
  readonly onShare: () => Promise<boolean>;
}

function formatNumberFr(value: number): string {
  return value.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

export interface HudSnapshot {
  readonly state: GameState;
  readonly bestClassicScore: number;
  readonly todaySeed: DailySeed;
  readonly todayDailyRecord: DailyRunRecord | null;
  readonly isOfficialDailyAttempt: boolean;
  readonly muted: boolean;
  readonly isNewBestClassic?: boolean;
  readonly lockedOfficialDaily?: boolean;
}

/**
 * Interface papier gravé & encre, zéro carte flottante et zéro badge SaaS :
 * - Une seule barre supérieure intégrée (Fourfold, Classique / Jour, Score brut, Combo, Étage, ?, Son)
 * - Deux jauges rectangulaires segmentées en 10 crans physiques en bas (PV & Bouclier)
 * - Overlay Game Over conçu comme une carte imprimée frappée du tampon rouge DÉFAITE
 */
export class ScreensView {
  public readonly rootEl: HTMLDivElement;
  public readonly boardMountEl: HTMLDivElement;

  private readonly modeClassicBtn: HTMLButtonElement;
  private readonly modeDailyBtn: HTMLButtonElement;
  private readonly dailyDoneMark: HTMLSpanElement;

  private readonly scoreValueEl: HTMLSpanElement;
  private readonly comboValueEl: HTMLSpanElement;
  private readonly floorValueEl: HTMLSpanElement;
  private readonly metaLineEl: HTMLSpanElement;

  private readonly hpTextEl: HTMLSpanElement;
  private readonly hpNotches: HTMLSpanElement[] = [];
  private readonly hpBlockEl: HTMLDivElement;
  private readonly shieldTextEl: HTMLSpanElement;
  private readonly shieldNotches: HTMLSpanElement[] = [];

  private readonly muteBtn: HTMLButtonElement;
  private readonly rulesModalBackdrop: HTMLDivElement;

  private readonly gameOverOverlay: HTMLDivElement;
  private readonly goNoteEl: HTMLParagraphElement;
  private readonly goScoreEl: HTMLSpanElement;
  private readonly goFloorEl: HTMLSpanElement;
  private readonly goTurnsEl: HTMLSpanElement;
  private readonly shareBtn: HTMLButtonElement;

  private rulesOpen = false;
  private shareResetTimer: number | null = null;
  private lastCombo = 1;

  constructor(container: HTMLElement, callbacks: ScreensCallbacks) {
    this.rootEl = document.createElement('div');
    this.rootEl.className = 'app-shell';

    // -------------------------------------------------------------------------
    // 1. BARRE SUPÉRIEURE FINE INTÉGRÉE (Zéro carte HUD flottante)
    // -------------------------------------------------------------------------
    const header = document.createElement('header');
    header.className = 'hud-header';

    const topStrip = document.createElement('div');
    topStrip.className = 'top-strip';

    // Bloc gauche : Titre éditorial Serif + sélecteur discret Classique / Jour
    const leftCluster = document.createElement('div');
    leftCluster.className = 'brand-cluster';

    const title = document.createElement('h1');
    title.className = 'brand-title';
    title.textContent = 'Fourfold';

    const modeSwitch = document.createElement('div');
    modeSwitch.className = 'mode-switch';
    modeSwitch.setAttribute('role', 'tablist');
    modeSwitch.setAttribute('aria-label', 'Mode de jeu');

    this.modeClassicBtn = document.createElement('button');
    this.modeClassicBtn.type = 'button';
    this.modeClassicBtn.id = 'btn-mode-classic';
    this.modeClassicBtn.className = 'mode-link is-active';
    this.modeClassicBtn.setAttribute('role', 'tab');
    this.modeClassicBtn.textContent = 'Classique';
    this.modeClassicBtn.addEventListener('click', () =>
      callbacks.onSelectMode('classic'),
    );

    const slashSep = document.createElement('span');
    slashSep.className = 'mode-sep';
    slashSep.setAttribute('aria-hidden', 'true');
    slashSep.textContent = '/';

    this.modeDailyBtn = document.createElement('button');
    this.modeDailyBtn.type = 'button';
    this.modeDailyBtn.id = 'btn-mode-daily';
    this.modeDailyBtn.className = 'mode-link';
    this.modeDailyBtn.setAttribute('role', 'tab');

    const dailyText = document.createElement('span');
    dailyText.textContent = 'Jour';
    this.dailyDoneMark = document.createElement('span');
    this.dailyDoneMark.className = 'daily-done-mark';
    this.modeDailyBtn.append(dailyText, this.dailyDoneMark);
    this.modeDailyBtn.addEventListener('click', () =>
      callbacks.onSelectMode('daily'),
    );

    modeSwitch.append(this.modeClassicBtn, slashSep, this.modeDailyBtn);
    leftCluster.append(title, modeSwitch);

    // Bloc droit : Score brut en gros chiffres + Combo + Étage + outils minimalistes
    const rightCluster = document.createElement('div');
    rightCluster.className = 'score-cluster';

    const scoreRow = document.createElement('div');
    scoreRow.className = 'score-readout';

    this.scoreValueEl = document.createElement('span');
    this.scoreValueEl.id = 'hud-score';
    this.scoreValueEl.className = 'score-raw tabular';
    this.scoreValueEl.textContent = '0';

    this.comboValueEl = document.createElement('span');
    this.comboValueEl.id = 'hud-combo';
    this.comboValueEl.className = 'combo-inline tabular is-hidden';
    this.comboValueEl.textContent = '×1';

    this.floorValueEl = document.createElement('span');
    this.floorValueEl.id = 'hud-floor';
    this.floorValueEl.className = 'floor-inline tabular';
    this.floorValueEl.textContent = 'Ét. 1';

    scoreRow.append(this.scoreValueEl, this.comboValueEl, this.floorValueEl);

    const toolsRow = document.createElement('div');
    toolsRow.className = 'header-tools';

    this.metaLineEl = document.createElement('span');
    this.metaLineEl.className = 'meta-line tabular';
    this.metaLineEl.textContent = 'Record 0';

    const toolsBtns = document.createElement('div');
    toolsBtns.className = 'tool-btn-group';

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.id = 'btn-quick-reset';
    resetBtn.className = 'ink-tool-btn';
    resetBtn.setAttribute('aria-label', 'Nouvelle partie');
    resetBtn.title = 'Recommencer';
    resetBtn.innerHTML = Icons.restart();
    resetBtn.addEventListener('click', () => callbacks.onRestart());

    const rulesBtn = document.createElement('button');
    rulesBtn.type = 'button';
    rulesBtn.id = 'btn-open-rules';
    rulesBtn.className = 'ink-tool-btn ink-tool-rules';
    rulesBtn.setAttribute('aria-label', 'Règles du jeu');
    rulesBtn.textContent = '?';
    rulesBtn.addEventListener('click', () => this.openRules());

    this.muteBtn = document.createElement('button');
    this.muteBtn.type = 'button';
    this.muteBtn.id = 'btn-toggle-sound';
    this.muteBtn.className = 'ink-tool-btn';
    this.muteBtn.setAttribute('aria-label', 'Activer ou couper le son');
    this.muteBtn.innerHTML = Icons.soundOn();
    this.muteBtn.addEventListener('click', () => callbacks.onToggleMute());

    toolsBtns.append(resetBtn, rulesBtn, this.muteBtn);
    toolsRow.append(this.metaLineEl, toolsBtns);

    rightCluster.append(scoreRow, toolsRow);
    topStrip.append(leftCluster, rightCluster);
    header.appendChild(topStrip);

    // -------------------------------------------------------------------------
    // 2. ZONE CENTRALE : PLATEAU 4x4 & CARTE IMPRIMÉE GAME OVER
    // -------------------------------------------------------------------------
    const mainArea = document.createElement('main');
    mainArea.className = 'arena-area';

    this.boardMountEl = document.createElement('div');
    this.boardMountEl.className = 'board-mount';

    this.gameOverOverlay = document.createElement('div');
    this.gameOverOverlay.id = 'gameover-overlay';
    this.gameOverOverlay.className = 'gameover-overlay is-hidden';
    this.gameOverOverlay.dataset['uiInteractive'] = 'true';

    const printedCard = document.createElement('div');
    printedCard.className = 'gameover-card';

    const stamp = document.createElement('div');
    stamp.className = 'defeat-stamp';
    stamp.textContent = 'DÉFAITE';

    this.goNoteEl = document.createElement('p');
    this.goNoteEl.className = 'gameover-note';
    this.goNoteEl.textContent = 'Partie classique';

    const goStats = document.createElement('div');
    goStats.className = 'gameover-stats';

    const makeStatCol = (
      id: string,
      label: string,
    ): { readonly el: HTMLDivElement; readonly valEl: HTMLSpanElement } => {
      const col = document.createElement('div');
      col.className = 'go-stat-col';
      const valEl = document.createElement('span');
      valEl.id = id;
      valEl.className = 'go-stat-num tabular';
      valEl.textContent = '0';
      const lblEl = document.createElement('span');
      lblEl.className = 'go-stat-name';
      lblEl.textContent = label;
      col.append(valEl, lblEl);
      return { el: col, valEl };
    };

    const sScore = makeStatCol('gameover-score', 'Score');
    const sFloor = makeStatCol('gameover-floor', 'Étage');
    const sTurns = makeStatCol('gameover-turns', 'Tours');
    this.goScoreEl = sScore.valEl;
    this.goFloorEl = sFloor.valEl;
    this.goTurnsEl = sTurns.valEl;

    goStats.append(sScore.el, sFloor.el, sTurns.el);

    const goActions = document.createElement('div');
    goActions.className = 'gameover-actions';

    const replayBtn = document.createElement('button');
    replayBtn.type = 'button';
    replayBtn.id = 'btn-gameover-replay';
    replayBtn.className = 'btn-ink-solid';
    replayBtn.textContent = 'Rejouer';
    replayBtn.addEventListener('click', () => callbacks.onRestart());

    this.shareBtn = document.createElement('button');
    this.shareBtn.type = 'button';
    this.shareBtn.id = 'btn-gameover-share';
    this.shareBtn.className = 'btn-ink-outline';
    this.shareBtn.textContent = 'Partager';
    this.shareBtn.addEventListener('click', () => {
      void callbacks.onShare().then((ok) => {
        if (ok) {
          this.flashShareCopied();
        }
      });
    });

    goActions.append(replayBtn, this.shareBtn);
    printedCard.append(stamp, this.goNoteEl, goStats, goActions);
    this.gameOverOverlay.appendChild(printedCard);

    this.boardMountEl.appendChild(this.gameOverOverlay);
    mainArea.appendChild(this.boardMountEl);

    // -------------------------------------------------------------------------
    // 3. ZONE INFÉRIEURE : DEUX JAUGES SEGMENTÉES EN 10 CRANS PHYSIQUES
    // -------------------------------------------------------------------------
    const footer = document.createElement('footer');
    footer.className = 'vitals-footer';

    // Jauge PV (10 crans)
    this.hpBlockEl = document.createElement('div');
    this.hpBlockEl.className = 'gauge-block gauge-hp';

    const hpHead = document.createElement('div');
    hpHead.className = 'gauge-head';
    const hpName = document.createElement('span');
    hpName.className = 'gauge-name';
    hpName.textContent = 'Vie';
    this.hpTextEl = document.createElement('span');
    this.hpTextEl.id = 'hud-hp-value';
    this.hpTextEl.className = 'gauge-num tabular';
    this.hpTextEl.textContent = '10/10';
    hpHead.append(hpName, this.hpTextEl);

    const hpSegs = document.createElement('div');
    hpSegs.className = 'gauge-segments';
    hpSegs.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < HERO_MAX_HP; i++) {
      const notch = document.createElement('span');
      notch.className = 'gauge-notch is-filled';
      this.hpNotches.push(notch);
      hpSegs.appendChild(notch);
    }
    this.hpBlockEl.append(hpHead, hpSegs);

    // Jauge Bouclier (10 crans)
    const shieldBlock = document.createElement('div');
    shieldBlock.className = 'gauge-block gauge-shield';

    const shieldHead = document.createElement('div');
    shieldHead.className = 'gauge-head';
    const shieldName = document.createElement('span');
    shieldName.className = 'gauge-name';
    shieldName.textContent = 'Bouclier';
    this.shieldTextEl = document.createElement('span');
    this.shieldTextEl.id = 'hud-shield-value';
    this.shieldTextEl.className = 'gauge-num tabular';
    this.shieldTextEl.textContent = '0/10';
    shieldHead.append(shieldName, this.shieldTextEl);

    const shieldSegs = document.createElement('div');
    shieldSegs.className = 'gauge-segments';
    shieldSegs.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < HERO_MAX_SHIELD; i++) {
      const notch = document.createElement('span');
      notch.className = 'gauge-notch';
      this.shieldNotches.push(notch);
      shieldSegs.appendChild(notch);
    }
    shieldBlock.append(shieldHead, shieldSegs);

    footer.append(this.hpBlockEl, shieldBlock);

    // -------------------------------------------------------------------------
    // 4. FEUILLET IMPRIMÉ DES RÈGLES (4 lignes visuelles)
    // -------------------------------------------------------------------------
    this.rulesModalBackdrop = this.buildRulesModal();

    this.rootEl.append(header, mainArea, footer, this.rulesModalBackdrop);
    container.appendChild(this.rootEl);
  }

  private buildRulesModal(): HTMLDivElement {
    const backdrop = document.createElement('div');
    backdrop.id = 'rules-modal';
    backdrop.className = 'modal-backdrop is-hidden';
    backdrop.dataset['uiInteractive'] = 'true';
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) {
        this.closeRules();
      }
    });

    const sheet = document.createElement('div');
    sheet.className = 'modal-sheet';
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'true');
    sheet.setAttribute('aria-labelledby', 'rules-modal-title');

    const head = document.createElement('div');
    head.className = 'modal-head';
    const title = document.createElement('h2');
    title.id = 'rules-modal-title';
    title.className = 'modal-title';
    title.textContent = 'Règles de Fourfold';

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.id = 'btn-close-rules';
    closeBtn.className = 'ink-tool-btn';
    closeBtn.setAttribute('aria-label', 'Fermer les règles');
    closeBtn.textContent = '✕';
    closeBtn.addEventListener('click', () => this.closeRules());
    head.append(title, closeBtn);

    const list = document.createElement('div');
    list.className = 'rules-rows';

    const rows: readonly {
      readonly iconHtml: string;
      readonly toneClass: string;
      readonly heading: string;
      readonly desc: string;
    }[] = [
      {
        iconHtml: Icons.hero(),
        toneClass: 'rule-stamp-hero',
        heading: 'Glissez d’une case',
        desc: 'Déplacez le pion noir (swipe ou tap adjacent) : toute la traîne derrière lui coulisse et génère une nouvelle dalle.',
      },
      {
        iconHtml: Icons.shield(),
        toneClass: 'rule-stamp-shield',
        heading: 'Bouclier, Vie & Combo ×5',
        desc: 'Le Bouclier encaisse avant vos PV. Enchaînez monstres parés, or et bombes sans blessure pour monter jusqu’à ×5.',
      },
      {
        iconHtml: Icons.trap(true),
        toneClass: 'rule-stamp-trap',
        heading: 'Pièges à rythme',
        desc: 'Les pics alternent chaque tour : actifs ils blessent et cassent le combo ; rétractés ils offrent +25 pts.',
      },
      {
        iconHtml: Icons.bomb(),
        toneClass: 'rule-stamp-bomb',
        heading: 'Bombe en croix',
        desc: 'Détonne sur les 4 cases adjacentes et transforme monstres et pièges touchés en or de même valeur.',
      },
    ];

    for (const item of rows) {
      const rowEl = document.createElement('div');
      rowEl.className = 'rule-row';

      const stamp = document.createElement('div');
      stamp.className = `rule-stamp ${item.toneClass}`;
      stamp.innerHTML = item.iconHtml;

      const copy = document.createElement('div');
      copy.className = 'rule-copy';
      const h = document.createElement('strong');
      h.textContent = item.heading;
      const p = document.createElement('p');
      p.textContent = item.desc;
      copy.append(h, p);

      rowEl.append(stamp, copy);
      list.appendChild(rowEl);
    }

    const gotItBtn = document.createElement('button');
    gotItBtn.type = 'button';
    gotItBtn.id = 'btn-got-it-rules';
    gotItBtn.className = 'btn-ink-solid rules-confirm-btn';
    gotItBtn.textContent = 'Reprendre la partie';
    gotItBtn.addEventListener('click', () => this.closeRules());

    sheet.append(head, list, gotItBtn);
    backdrop.appendChild(sheet);
    return backdrop;
  }

  public isRulesOpen(): boolean {
    return this.rulesOpen;
  }

  public openRules(): void {
    this.rulesOpen = true;
    this.rulesModalBackdrop.classList.remove('is-hidden');
  }

  public closeRules(): void {
    this.rulesOpen = false;
    this.rulesModalBackdrop.classList.add('is-hidden');
  }

  private flashShareCopied(): void {
    this.shareBtn.textContent = 'Copié ✓';
    if (this.shareResetTimer !== null) {
      window.clearTimeout(this.shareResetTimer);
    }
    this.shareResetTimer = window.setTimeout(() => {
      this.shareBtn.textContent = 'Partager';
      this.shareResetTimer = null;
    }, 1800);
  }

  /** Synchronise le HUD minimaliste, les 20 crans vitaux et la carte Game Over */
  public render(snapshot: HudSnapshot): void {
    const {
      state,
      bestClassicScore,
      todaySeed,
      todayDailyRecord,
      isOfficialDailyAttempt,
      muted,
    } = snapshot;

    // Son
    this.muteBtn.innerHTML = muted ? Icons.soundOff() : Icons.soundOn();
    this.muteBtn.classList.toggle('is-muted', muted);

    // Sélecteur Classique / Jour
    const isDaily = state.mode === 'daily';
    this.modeClassicBtn.classList.toggle('is-active', !isDaily);
    this.modeClassicBtn.setAttribute('aria-selected', String(!isDaily));
    this.modeDailyBtn.classList.toggle('is-active', isDaily);
    this.modeDailyBtn.setAttribute('aria-selected', String(isDaily));

    const dailyDone = Boolean(todayDailyRecord?.completed);
    this.dailyDoneMark.textContent = dailyDone ? ' ✓' : '';

    // Score brut, Combo & Étage
    this.scoreValueEl.textContent = formatNumberFr(state.score);
    this.floorValueEl.textContent = `Ét. ${state.floor}`;

    if (state.combo > 1) {
      this.comboValueEl.classList.remove('is-hidden');
      this.comboValueEl.textContent = `×${state.combo}`;
      this.comboValueEl.dataset['combo'] = String(state.combo);
      if (state.combo > this.lastCombo) {
        this.comboValueEl.classList.remove('is-popping');
        void this.comboValueEl.offsetWidth;
        this.comboValueEl.classList.add('is-popping');
      }
    } else {
      this.comboValueEl.classList.add('is-hidden');
    }
    this.lastCombo = state.combo;

    // Sous-ligne discrète (record ou statut du défi)
    if (isDaily) {
      if (todayDailyRecord?.completed && !isOfficialDailyAttempt) {
        this.metaLineEl.textContent = `${todaySeed} · Entraînement (${formatNumberFr(todayDailyRecord.officialScore)})`;
      } else {
        this.metaLineEl.textContent = `Défi ${todaySeed}`;
      }
    } else {
      const liveBest = Math.max(bestClassicScore, state.score);
      this.metaLineEl.textContent = `Record ${formatNumberFr(liveBest)}`;
    }

    // Crans physiques PV (10 segments)
    this.hpTextEl.textContent = `${state.hp}/${state.maxHp}`;
    this.hpBlockEl.classList.toggle(
      'is-critical',
      !state.isGameOver && state.hp <= 3,
    );
    for (let i = 0; i < this.hpNotches.length; i++) {
      this.hpNotches[i]?.classList.toggle('is-filled', i < state.hp);
    }

    // Crans physiques Bouclier (10 segments)
    this.shieldTextEl.textContent = `${state.shield}/${state.maxShield}`;
    for (let i = 0; i < this.shieldNotches.length; i++) {
      this.shieldNotches[i]?.classList.toggle('is-filled', i < state.shield);
    }

    // Carte imprimée Game Over
    if (state.isGameOver) {
      this.gameOverOverlay.classList.remove('is-hidden');
      this.goScoreEl.textContent = formatNumberFr(state.score);
      this.goFloorEl.textContent = String(state.floor);
      this.goTurnsEl.textContent = String(state.turn);

      if (isDaily) {
        this.goNoteEl.textContent = snapshot.lockedOfficialDaily
          ? `Défi ${state.dailySeed ?? todaySeed} — Score officiel enregistré`
          : `Défi ${state.dailySeed ?? todaySeed} — Entraînement`;
      } else if (snapshot.isNewBestClassic) {
        this.goNoteEl.textContent = 'Nouveau record personnel';
      } else {
        this.goNoteEl.textContent = `Classique · Record ${formatNumberFr(bestClassicScore)} pts`;
      }
    } else {
      this.gameOverOverlay.classList.add('is-hidden');
      this.shareBtn.textContent = 'Partager';
    }
  }
}
