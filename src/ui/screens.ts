import { TURNS_PER_FLOOR, type DailySeed, type GameMode, type GameState } from '../engine/types';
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
 * Couche d'interface utilisateur minimaliste orientée utilisation à un pouce :
 * - En-tête compact (Titre Fourfold, sélecteur Classique / Défi du Jour, ?, Son, Relance discrète)
 * - Bandeau télémétrique (Score tabular-nums, Combo dynamique + points de grâce, Étage + jauge 15 tours)
 * - Zone centrale : conteneur de la grille 4x4 + Overlay Game Over (< 0,5 s de relance)
 * - Zone inférieure : Barres claires PV (hp/10) et Bouclier (shield/10)
 * - Modale Règles synthétique en 4 lignes visuelles
 */
export class ScreensView {
  public readonly rootEl: HTMLDivElement;
  public readonly boardMountEl: HTMLDivElement;

  private readonly modeClassicBtn: HTMLButtonElement;
  private readonly modeDailyBtn: HTMLButtonElement;
  private readonly dailyCheckBadge: HTMLSpanElement;
  private readonly modeContextLabel: HTMLSpanElement;

  private readonly scoreValueEl: HTMLSpanElement;
  private readonly scoreSubEl: HTMLSpanElement;
  private readonly comboBadgeEl: HTMLDivElement;
  private readonly comboValueEl: HTMLSpanElement;
  private readonly graceDot1: HTMLSpanElement;
  private readonly graceDot2: HTMLSpanElement;
  private readonly floorValueEl: HTMLSpanElement;
  private readonly floorProgressFill: HTMLDivElement;

  private readonly hpTextEl: HTMLSpanElement;
  private readonly hpFillEl: HTMLDivElement;
  private readonly hpCardEl: HTMLDivElement;
  private readonly shieldTextEl: HTMLSpanElement;
  private readonly shieldFillEl: HTMLDivElement;

  private readonly muteBtn: HTMLButtonElement;
  private readonly rulesModalBackdrop: HTMLDivElement;

  private readonly gameOverOverlay: HTMLDivElement;
  private readonly goSubtitleEl: HTMLParagraphElement;
  private readonly goScoreEl: HTMLSpanElement;
  private readonly goFloorEl: HTMLSpanElement;
  private readonly goTurnsEl: HTMLSpanElement;
  private readonly goBadgeEl: HTMLDivElement;
  private readonly shareBtnLabel: HTMLSpanElement;

  private rulesOpen = false;
  private shareResetTimer: number | null = null;
  private lastCombo = 1;

  constructor(container: HTMLElement, callbacks: ScreensCallbacks) {
    this.rootEl = document.createElement('div');
    this.rootEl.className = 'app-shell';

    // -------------------------------------------------------------------------
    // 1. ZONE SUPÉRIEURE : Barre de marque + Sélecteur de mode + Télémétrie
    // -------------------------------------------------------------------------
    const header = document.createElement('header');
    header.className = 'hud-header';

    const topBar = document.createElement('div');
    topBar.className = 'top-bar';

    const brandGroup = document.createElement('div');
    brandGroup.className = 'brand-group';

    const title = document.createElement('h1');
    title.className = 'brand-title';
    title.textContent = 'FOURFOLD';

    this.modeContextLabel = document.createElement('span');
    this.modeContextLabel.className = 'brand-sub';
    this.modeContextLabel.textContent = '4×4 ROGUELIKE';

    brandGroup.append(title, this.modeContextLabel);

    const actionsGroup = document.createElement('div');
    actionsGroup.className = 'top-actions';

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.id = 'btn-quick-reset';
    resetBtn.className = 'icon-btn';
    resetBtn.setAttribute('aria-label', 'Nouvelle partie');
    resetBtn.title = 'Recommencer';
    resetBtn.innerHTML = Icons.restart();
    resetBtn.addEventListener('click', () => callbacks.onRestart());

    const rulesBtn = document.createElement('button');
    rulesBtn.type = 'button';
    rulesBtn.id = 'btn-open-rules';
    rulesBtn.className = 'icon-btn icon-btn-rules';
    rulesBtn.setAttribute('aria-label', 'Règles du jeu');
    rulesBtn.textContent = '?';
    rulesBtn.addEventListener('click', () => this.openRules());

    this.muteBtn = document.createElement('button');
    this.muteBtn.type = 'button';
    this.muteBtn.id = 'btn-toggle-sound';
    this.muteBtn.className = 'icon-btn';
    this.muteBtn.setAttribute('aria-label', 'Activer ou couper le son');
    this.muteBtn.innerHTML = Icons.soundOn();
    this.muteBtn.addEventListener('click', () => callbacks.onToggleMute());

    actionsGroup.append(resetBtn, rulesBtn, this.muteBtn);
    topBar.append(brandGroup, actionsGroup);

    // Sélecteur Classique vs Défi du Jour
    const modeSwitch = document.createElement('div');
    modeSwitch.className = 'mode-switch';
    modeSwitch.setAttribute('role', 'tablist');
    modeSwitch.setAttribute('aria-label', 'Mode de jeu');

    this.modeClassicBtn = document.createElement('button');
    this.modeClassicBtn.type = 'button';
    this.modeClassicBtn.id = 'btn-mode-classic';
    this.modeClassicBtn.className = 'mode-tab is-active';
    this.modeClassicBtn.setAttribute('role', 'tab');
    this.modeClassicBtn.textContent = 'Classique';
    this.modeClassicBtn.addEventListener('click', () =>
      callbacks.onSelectMode('classic'),
    );

    this.modeDailyBtn = document.createElement('button');
    this.modeDailyBtn.type = 'button';
    this.modeDailyBtn.id = 'btn-mode-daily';
    this.modeDailyBtn.className = 'mode-tab';
    this.modeDailyBtn.setAttribute('role', 'tab');

    const dailyText = document.createElement('span');
    dailyText.textContent = 'Défi du Jour';
    this.dailyCheckBadge = document.createElement('span');
    this.dailyCheckBadge.className = 'daily-dot';
    this.modeDailyBtn.append(dailyText, this.dailyCheckBadge);
    this.modeDailyBtn.addEventListener('click', () =>
      callbacks.onSelectMode('daily'),
    );

    modeSwitch.append(this.modeClassicBtn, this.modeDailyBtn);

    // Bandeau Score / Combo / Étage
    const statsStrip = document.createElement('div');
    statsStrip.className = 'telemetry-strip';

    const scoreBox = document.createElement('div');
    scoreBox.className = 'stat-card stat-score';
    const scoreLabel = document.createElement('span');
    scoreLabel.className = 'stat-label';
    scoreLabel.textContent = 'SCORE';
    this.scoreValueEl = document.createElement('span');
    this.scoreValueEl.id = 'hud-score';
    this.scoreValueEl.className = 'stat-value tabular';
    this.scoreValueEl.textContent = '0';
    this.scoreSubEl = document.createElement('span');
    this.scoreSubEl.className = 'stat-sub tabular';
    this.scoreSubEl.textContent = 'RECORD 0';
    scoreBox.append(scoreLabel, this.scoreValueEl, this.scoreSubEl);

    this.comboBadgeEl = document.createElement('div');
    this.comboBadgeEl.id = 'hud-combo-badge';
    this.comboBadgeEl.className = 'stat-card stat-combo combo-level-1';
    const comboLabel = document.createElement('span');
    comboLabel.className = 'stat-label';
    comboLabel.textContent = 'COMBO';
    this.comboValueEl = document.createElement('span');
    this.comboValueEl.id = 'hud-combo';
    this.comboValueEl.className = 'combo-multiplier tabular';
    this.comboValueEl.textContent = '×1';
    const graceRow = document.createElement('div');
    graceRow.className = 'combo-grace-dots';
    this.graceDot1 = document.createElement('span');
    this.graceDot1.className = 'grace-dot';
    this.graceDot2 = document.createElement('span');
    this.graceDot2.className = 'grace-dot';
    graceRow.append(this.graceDot1, this.graceDot2);
    this.comboBadgeEl.append(comboLabel, this.comboValueEl, graceRow);

    const floorBox = document.createElement('div');
    floorBox.className = 'stat-card stat-floor';
    const floorLabel = document.createElement('span');
    floorLabel.className = 'stat-label';
    floorLabel.textContent = 'ÉTAGE';
    this.floorValueEl = document.createElement('span');
    this.floorValueEl.id = 'hud-floor';
    this.floorValueEl.className = 'stat-value tabular';
    this.floorValueEl.textContent = '1';
    const floorTrack = document.createElement('div');
    floorTrack.className = 'floor-mini-track';
    this.floorProgressFill = document.createElement('div');
    this.floorProgressFill.className = 'floor-mini-fill';
    floorTrack.appendChild(this.floorProgressFill);
    floorBox.append(floorLabel, this.floorValueEl, floorTrack);

    statsStrip.append(scoreBox, this.comboBadgeEl, floorBox);
    header.append(topBar, modeSwitch, statsStrip);

    // -------------------------------------------------------------------------
    // 2. ZONE CENTRALE : Plateau 4x4 + Overlay Game Over ultra-rapide
    // -------------------------------------------------------------------------
    const mainArea = document.createElement('main');
    mainArea.className = 'arena-area';

    this.boardMountEl = document.createElement('div');
    this.boardMountEl.className = 'board-mount';

    this.gameOverOverlay = document.createElement('div');
    this.gameOverOverlay.id = 'gameover-overlay';
    this.gameOverOverlay.className = 'gameover-overlay is-hidden';
    this.gameOverOverlay.dataset['uiInteractive'] = 'true';

    const goPanel = document.createElement('div');
    goPanel.className = 'gameover-card';

    this.goBadgeEl = document.createElement('div');
    this.goBadgeEl.className = 'gameover-pill is-hidden';
    this.goBadgeEl.textContent = 'NOUVEAU RECORD';

    const goTitle = document.createElement('h2');
    goTitle.className = 'gameover-title';
    goTitle.textContent = 'CHUTE AU DONJON';

    this.goSubtitleEl = document.createElement('p');
    this.goSubtitleEl.className = 'gameover-subtitle';
    this.goSubtitleEl.textContent = 'Mode Classique';

    const goMetrics = document.createElement('div');
    goMetrics.className = 'gameover-metrics';

    const mScore = document.createElement('div');
    mScore.className = 'go-metric';
    const mScoreLbl = document.createElement('span');
    mScoreLbl.className = 'go-metric-label';
    mScoreLbl.textContent = 'SCORE';
    this.goScoreEl = document.createElement('span');
    this.goScoreEl.id = 'gameover-score';
    this.goScoreEl.className = 'go-metric-val tabular';
    this.goScoreEl.textContent = '0';
    mScore.append(mScoreLbl, this.goScoreEl);

    const mFloor = document.createElement('div');
    mFloor.className = 'go-metric';
    const mFloorLbl = document.createElement('span');
    mFloorLbl.className = 'go-metric-label';
    mFloorLbl.textContent = 'ÉTAGE';
    this.goFloorEl = document.createElement('span');
    this.goFloorEl.id = 'gameover-floor';
    this.goFloorEl.className = 'go-metric-val tabular';
    this.goFloorEl.textContent = '1';
    mFloor.append(mFloorLbl, this.goFloorEl);

    const mTurns = document.createElement('div');
    mTurns.className = 'go-metric';
    const mTurnsLbl = document.createElement('span');
    mTurnsLbl.className = 'go-metric-label';
    mTurnsLbl.textContent = 'TOURS';
    this.goTurnsEl = document.createElement('span');
    this.goTurnsEl.className = 'go-metric-val tabular';
    this.goTurnsEl.textContent = '0';
    mTurns.append(mTurnsLbl, this.goTurnsEl);

    goMetrics.append(mScore, mFloor, mTurns);

    const goButtons = document.createElement('div');
    goButtons.className = 'gameover-actions';

    const replayBtn = document.createElement('button');
    replayBtn.type = 'button';
    replayBtn.id = 'btn-gameover-replay';
    replayBtn.className = 'btn-primary-action';
    replayBtn.innerHTML = `${Icons.restart()}<span>REJOUER</span>`;
    replayBtn.addEventListener('click', () => callbacks.onRestart());

    const shareBtn = document.createElement('button');
    shareBtn.type = 'button';
    shareBtn.id = 'btn-gameover-share';
    shareBtn.className = 'btn-secondary-action';
    const shareIconWrap = document.createElement('span');
    shareIconWrap.className = 'btn-icon-inline';
    shareIconWrap.innerHTML = Icons.share();
    this.shareBtnLabel = document.createElement('span');
    this.shareBtnLabel.textContent = 'PARTAGER';
    shareBtn.append(shareIconWrap, this.shareBtnLabel);
    shareBtn.addEventListener('click', () => {
      void callbacks.onShare().then((ok) => {
        if (ok) {
          this.flashShareCopied();
        }
      });
    });

    goButtons.append(replayBtn, shareBtn);
    goPanel.append(
      this.goBadgeEl,
      goTitle,
      this.goSubtitleEl,
      goMetrics,
      goButtons,
    );
    this.gameOverOverlay.appendChild(goPanel);

    this.boardMountEl.appendChild(this.gameOverOverlay);
    mainArea.appendChild(this.boardMountEl);

    // -------------------------------------------------------------------------
    // 3. ZONE INFÉRIEURE : Barres vitales PV (hp/10) et Bouclier (shield/10)
    // -------------------------------------------------------------------------
    const footer = document.createElement('footer');
    footer.className = 'vitals-footer';

    this.hpCardEl = document.createElement('div');
    this.hpCardEl.className = 'vital-bar-card vital-hp';
    const hpHeader = document.createElement('div');
    hpHeader.className = 'vital-header';
    const hpTitle = document.createElement('span');
    hpTitle.className = 'vital-title';
    hpTitle.innerHTML = `${Icons.heartMini()}<span>SANTÉ</span>`;
    this.hpTextEl = document.createElement('span');
    this.hpTextEl.id = 'hud-hp-value';
    this.hpTextEl.className = 'vital-numbers tabular';
    this.hpTextEl.textContent = '10/10';
    hpHeader.append(hpTitle, this.hpTextEl);

    const hpTrack = document.createElement('div');
    hpTrack.className = 'vital-track';
    this.hpFillEl = document.createElement('div');
    this.hpFillEl.className = 'vital-fill vital-fill-hp';
    this.hpFillEl.style.width = '100%';
    hpTrack.appendChild(this.hpFillEl);
    this.hpCardEl.append(hpHeader, hpTrack);

    const shieldCard = document.createElement('div');
    shieldCard.className = 'vital-bar-card vital-shield';
    const shieldHeader = document.createElement('div');
    shieldHeader.className = 'vital-header';
    const shieldTitle = document.createElement('span');
    shieldTitle.className = 'vital-title';
    shieldTitle.innerHTML = `${Icons.shieldMini()}<span>BOUCLIER</span>`;
    this.shieldTextEl = document.createElement('span');
    this.shieldTextEl.id = 'hud-shield-value';
    this.shieldTextEl.className = 'vital-numbers tabular';
    this.shieldTextEl.textContent = '0/10';
    shieldHeader.append(shieldTitle, this.shieldTextEl);

    const shieldTrack = document.createElement('div');
    shieldTrack.className = 'vital-track';
    this.shieldFillEl = document.createElement('div');
    this.shieldFillEl.className = 'vital-fill vital-fill-shield';
    this.shieldFillEl.style.width = '0%';
    shieldTrack.appendChild(this.shieldFillEl);
    shieldCard.append(shieldHeader, shieldTrack);

    footer.append(this.hpCardEl, shieldCard);

    // -------------------------------------------------------------------------
    // 4. MODALE RÈGLES EN 4 LIGNES VISUELLES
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

    const dialog = document.createElement('div');
    dialog.className = 'modal-sheet';
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-labelledby', 'rules-modal-title');

    const head = document.createElement('div');
    head.className = 'modal-head';
    const title = document.createElement('h2');
    title.id = 'rules-modal-title';
    title.className = 'modal-title';
    title.textContent = 'RÈGLES TACTIQUES';

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.id = 'btn-close-rules';
    closeBtn.className = 'icon-btn';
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
        toneClass: 'rule-icon-hero',
        heading: '1. Glissez d’une case',
        desc: 'Déplacez le Héros (swipe ou tap adjacent) : la traîne derrière lui coulisse et génère une dalle au bord.',
      },
      {
        iconHtml: Icons.shield(),
        toneClass: 'rule-icon-shield',
        heading: '2. Bouclier, PV & Combo ×5',
        desc: 'Le Bouclier encaisse avant vos PV. Enchaînez Monstres parés, Or et Bombes sans perdre de PV pour monter à ×5.',
      },
      {
        iconHtml: Icons.trap(true),
        toneClass: 'rule-icon-trap',
        heading: '3. Pièges cadencés',
        desc: 'Les pics violets alternent chaque tour : dangereux actifs (brisent le combo), bonus +25 pts une fois rétractés.',
      },
      {
        iconHtml: Icons.bomb(),
        toneClass: 'rule-icon-bomb',
        heading: '4. Bombe en croix',
        desc: 'Détonne sur les 4 cases orthogonales et transmute Monstres et Pièges touchés en Or de même valeur.',
      },
    ];

    for (const item of rows) {
      const rowEl = document.createElement('div');
      rowEl.className = 'rule-row';

      const badge = document.createElement('div');
      badge.className = `rule-badge ${item.toneClass}`;
      badge.innerHTML = item.iconHtml;

      const copy = document.createElement('div');
      copy.className = 'rule-copy';
      const h = document.createElement('strong');
      h.textContent = item.heading;
      const p = document.createElement('p');
      p.textContent = item.desc;
      copy.append(h, p);

      rowEl.append(badge, copy);
      list.appendChild(rowEl);
    }

    const gotItBtn = document.createElement('button');
    gotItBtn.type = 'button';
    gotItBtn.id = 'btn-got-it-rules';
    gotItBtn.className = 'btn-primary-action rules-confirm-btn';
    gotItBtn.textContent = 'JOUER';
    gotItBtn.addEventListener('click', () => this.closeRules());

    dialog.append(head, list, gotItBtn);
    backdrop.appendChild(dialog);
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
    this.shareBtnLabel.textContent = 'COPIÉ ✓';
    if (this.shareResetTimer !== null) {
      window.clearTimeout(this.shareResetTimer);
    }
    this.shareResetTimer = window.setTimeout(() => {
      this.shareBtnLabel.textContent = 'PARTAGER';
      this.shareResetTimer = null;
    }, 1800);
  }

  /** Synchronise instantanément tous les indicateurs du HUD et l'overlay Game Over */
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

    // Onglets de mode
    const isDaily = state.mode === 'daily';
    this.modeClassicBtn.classList.toggle('is-active', !isDaily);
    this.modeClassicBtn.setAttribute('aria-selected', String(!isDaily));
    this.modeDailyBtn.classList.toggle('is-active', isDaily);
    this.modeDailyBtn.setAttribute('aria-selected', String(isDaily));

    const dailyDone = Boolean(todayDailyRecord?.completed);
    this.dailyCheckBadge.classList.toggle('is-done', dailyDone);
    this.dailyCheckBadge.textContent = dailyDone ? '✓' : '';

    if (isDaily) {
      if (dailyDone && !isOfficialDailyAttempt) {
        this.modeContextLabel.textContent = `DÉFI ${todaySeed} · ENTRAÎNEMENT`;
      } else {
        this.modeContextLabel.textContent = `DÉFI ${todaySeed} · OFFICIEL`;
      }
    } else {
      this.modeContextLabel.textContent = 'DONJON 4×4 · CLASSIQUE';
    }

    // Score & sous-label record
    this.scoreValueEl.textContent = formatNumberFr(state.score);
    if (isDaily) {
      if (todayDailyRecord?.completed) {
        this.scoreSubEl.textContent = `OFFICIEL ${formatNumberFr(todayDailyRecord.officialScore)}`;
      } else {
        this.scoreSubEl.textContent = '1ER ESSAI DU JOUR';
      }
    } else {
      const liveBest = Math.max(bestClassicScore, state.score);
      this.scoreSubEl.textContent = `RECORD ${formatNumberFr(liveBest)}`;
    }

    // Combo + points de grâce (2 tours)
    this.comboValueEl.textContent = `×${state.combo}`;
    this.comboBadgeEl.className = `stat-card stat-combo combo-level-${state.combo}`;
    if (state.combo > this.lastCombo) {
      this.comboBadgeEl.classList.remove('is-popping');
      void this.comboBadgeEl.offsetWidth;
      this.comboBadgeEl.classList.add('is-popping');
    }
    this.lastCombo = state.combo;

    this.graceDot1.classList.toggle(
      'is-lit',
      state.combo > 1 && state.comboGrace >= 1,
    );
    this.graceDot2.classList.toggle(
      'is-lit',
      state.combo > 1 && state.comboGrace >= 2,
    );

    // Étage + progression sur 15 tours
    this.floorValueEl.textContent = String(state.floor);
    const turnInFloor = state.turn % TURNS_PER_FLOOR;
    const progressPct = (turnInFloor / TURNS_PER_FLOOR) * 100;
    this.floorProgressFill.style.width = `${progressPct}%`;

    // Barres PV & Bouclier
    this.hpTextEl.textContent = `${state.hp}/${state.maxHp}`;
    const hpPct = Math.max(0, Math.min(100, (state.hp / state.maxHp) * 100));
    this.hpFillEl.style.width = `${hpPct}%`;
    this.hpCardEl.classList.toggle(
      'is-critical',
      !state.isGameOver && state.hp <= 3,
    );

    this.shieldTextEl.textContent = `${state.shield}/${state.maxShield}`;
    const shieldPct = Math.max(
      0,
      Math.min(100, (state.shield / state.maxShield) * 100),
    );
    this.shieldFillEl.style.width = `${shieldPct}%`;

    // Overlay Game Over
    if (state.isGameOver) {
      this.gameOverOverlay.classList.remove('is-hidden');
      this.goScoreEl.textContent = formatNumberFr(state.score);
      this.goFloorEl.textContent = String(state.floor);
      this.goTurnsEl.textContent = String(state.turn);

      if (isDaily) {
        this.goSubtitleEl.textContent = snapshot.lockedOfficialDaily
          ? `Défi ${state.dailySeed ?? todaySeed} — Score officiel validé`
          : `Défi ${state.dailySeed ?? todaySeed} — Session d’entraînement`;
      } else {
        this.goSubtitleEl.textContent = `Mode Classique · Record ${formatNumberFr(bestClassicScore)} pts`;
      }

      if (snapshot.isNewBestClassic) {
        this.goBadgeEl.textContent = 'NOUVEAU RECORD';
        this.goBadgeEl.classList.remove('is-hidden');
      } else if (snapshot.lockedOfficialDaily) {
        this.goBadgeEl.textContent = 'DÉFI DU JOUR TERMINÉ';
        this.goBadgeEl.classList.remove('is-hidden');
      } else {
        this.goBadgeEl.classList.add('is-hidden');
      }
    } else {
      this.gameOverOverlay.classList.add('is-hidden');
      this.shareBtnLabel.textContent = 'PARTAGER';
    }
  }
}
