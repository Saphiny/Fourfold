import {
  ACHIEVEMENT_CATALOG,
  ALL_ACHIEVEMENT_IDS,
  HERO_CLASS_CATALOG,
  HERO_MAX_SHIELD,
  SEAL_CATALOG,
  TURNS_PER_FLOOR,
  type DailySeed,
  type GameState,
  type HeroClassId,
  type SealId,
} from '../engine/types';
import type {
  DailyRunRecord,
  LeaderboardEntry,
  PersistedData,
} from '../services/storage';
import { Icons } from './icons';

export type ActiveScreen =
  | 'menu'
  | 'class-select'
  | 'leaderboard'
  | 'settings'
  | 'game';

export type ToastTone = 'achievement' | 'record';

export interface ScreensCallbacks {
  readonly onContinue: () => void;
  readonly onStartNewGameWithClass: (heroClass: HeroClassId) => void;
  readonly onStartDaily: () => void;
  readonly onOpenScreen: (screen: ActiveScreen) => void;
  readonly onChooseSeal: (sealId: SealId) => void;
  readonly onSkipTutorial: () => void;
  readonly onRestart: () => void;
  readonly onToggleMute: () => void;
  readonly onToggleHaptics: () => void;
  readonly onResetAllData: () => void;
  readonly onShare: () => Promise<boolean>;
}

function formatNumberFr(value: number): string {
  return value.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

export interface HudSnapshot {
  readonly activeScreen: ActiveScreen;
  readonly state: GameState;
  readonly persisted: PersistedData;
  readonly hasContinuableRun: boolean;
  readonly continueSummary: string;
  readonly tutorialStep: number | null;
  readonly todaySeed: DailySeed;
  readonly todayDailyRecord: DailyRunRecord | null;
  readonly isOfficialDailyAttempt: boolean;
  readonly swapArmed: boolean;
  readonly muted: boolean;
  readonly hapticsEnabled: boolean;
  readonly isNewBestClassic?: boolean;
  readonly previousBestScore?: number;
  readonly lockedOfficialDaily?: boolean;
}

const SCREEN_DEPTH: Readonly<Record<ActiveScreen, number>> = {
  menu: 0,
  'class-select': 1,
  leaderboard: 1,
  settings: 1,
  game: 2,
};

const TUTORIAL_STEPS: readonly {
  readonly badge: string;
  readonly text: string;
  readonly actionText: string;
}[] = [
  {
    badge: '1/3',
    text: 'Glissez ou tapez une case adjacente au pion noir pour avancer : toute la traîne coulisse derrière vous.',
    actionText: 'Passer',
  },
  {
    badge: '2/3',
    text: 'Le Bouclier bleu encaisse avant votre Vie. Enchaînez monstres parés, Or et Bombes pour monter le Combo ×5.',
    actionText: 'Passer',
  },
  {
    badge: '3/3',
    text: 'Après 15 tours, un Escalier (↓) apparaît pour descendre. Barre dorée pleine : tapez le Héros pour permuter !',
    actionText: 'Compris',
  },
];

/**
 * Interface papier gravé & encre complète :
 * - Transitions glissées directionnelles entre toutes les pages (dans le thème 4x4)
 * - Menu Principal, Choix de classe, Classement + Succès, Réglages
 * - Tutoriel interactif en 3 étapes lors de la 1ère partie
 * - Toasts imprimés (Succès & Nouveau Record) + mise en avant Nouveau Record en Game Over
 */
export class ScreensView {
  public readonly rootEl: HTMLDivElement;
  public readonly boardMountEl: HTMLDivElement;

  private readonly callbacks: ScreensCallbacks;

  private readonly screenEls: Record<ActiveScreen, HTMLElement>;
  private currentDisplayedScreen: ActiveScreen = 'menu';
  private transitionTimer: number | null = null;

  // Toast global (Succès / Nouveau Record en direct)
  private readonly toastEl: HTMLDivElement;
  private toastTimer: number | null = null;

  // Menu Principal
  private readonly menuContinueBtn: HTMLButtonElement;
  private readonly menuContinueSubEl: HTMLSpanElement;
  private readonly menuDailySubEl: HTMLSpanElement;
  private readonly menuLbSubEl: HTMLSpanElement;

  // Sélection de classe
  private readonly classSelectListEl: HTMLDivElement;

  // Classement & Succès
  private readonly lbSummaryEl: HTMLDivElement;
  private readonly lbTabClassicBtn: HTMLButtonElement;
  private readonly lbTabDailyBtn: HTMLButtonElement;
  private readonly lbTabAchBtn: HTMLButtonElement;
  private readonly lbRowsEl: HTMLDivElement;
  private leaderboardTab: 'classic' | 'daily' | 'achievements' = 'classic';

  // Réglages
  private readonly settingSoundBtn: HTMLButtonElement;
  private readonly settingHapticsBtn: HTMLButtonElement;
  private readonly settingResetBtn: HTMLButtonElement;
  private resetConfirmArmed = false;

  // HUD en jeu
  private readonly gameModeLabelEl: HTMLSpanElement;
  private readonly gameClassLabelEl: HTMLSpanElement;
  private readonly scoreValueEl: HTMLSpanElement;
  private readonly comboValueEl: HTMLSpanElement;
  private readonly floorValueEl: HTMLSpanElement;
  private readonly metaLineEl: HTMLSpanElement;
  private readonly sealsStripEl: HTMLDivElement;
  private readonly sealTooltipEl: HTMLDivElement;
  private inspectedSealId: SealId | null = null;

  // Tutoriel 1ère partie
  private readonly tutorialBannerEl: HTMLDivElement;
  private readonly tutorialStepEl: HTMLSpanElement;
  private readonly tutorialTextEl: HTMLSpanElement;
  private readonly tutorialSkipBtn: HTMLButtonElement;

  private readonly hpTextEl: HTMLSpanElement;
  private readonly hpSegsEl: HTMLDivElement;
  private hpNotches: HTMLSpanElement[] = [];
  private currentMaxHp = 10;
  private readonly hpBlockEl: HTMLDivElement;
  private readonly shieldTextEl: HTMLSpanElement;
  private readonly shieldNotches: HTMLSpanElement[] = [];

  private readonly muteBtn: HTMLButtonElement;
  private readonly rulesModalBackdrop: HTMLDivElement;

  private readonly sealOverlay: HTMLDivElement;
  private readonly sealChoicesWrap: HTMLDivElement;
  private readonly sealFloorLabel: HTMLParagraphElement;

  private readonly gameOverOverlay: HTMLDivElement;
  private readonly gameOverCardEl: HTMLDivElement;
  private readonly goRecordBannerEl: HTMLDivElement;
  private readonly goNoteEl: HTMLParagraphElement;
  private readonly goScoreEl: HTMLSpanElement;
  private readonly goFloorEl: HTMLSpanElement;
  private readonly goTurnsEl: HTMLSpanElement;
  private readonly shareBtn: HTMLButtonElement;

  private rulesOpen = false;
  private shareResetTimer: number | null = null;
  private lastCombo = 1;
  private renderedSealsKey = '';
  private renderedPendingSealKey = '';
  private lastSnapshot: HudSnapshot | null = null;

  constructor(container: HTMLElement, callbacks: ScreensCallbacks) {
    this.callbacks = callbacks;
    this.rootEl = document.createElement('div');
    this.rootEl.className = 'app-shell';

    const viewport = document.createElement('div');
    viewport.className = 'screens-viewport';

    // Toast global (Succès & Nouveau Record)
    this.toastEl = document.createElement('div');
    this.toastEl.id = 'game-toast';
    this.toastEl.className = 'game-toast is-hidden';
    this.toastEl.setAttribute('role', 'status');
    this.toastEl.setAttribute('aria-live', 'polite');

    // -------------------------------------------------------------------------
    // ÉCRAN 1 : MENU PRINCIPAL
    // -------------------------------------------------------------------------
    const menuScreenEl = document.createElement('section');
    menuScreenEl.id = 'main-menu-screen';
    menuScreenEl.className = 'screen-panel menu-screen is-active-screen';
    menuScreenEl.dataset['uiInteractive'] = 'true';

    const menuHero = document.createElement('div');
    menuHero.className = 'menu-hero';

    const menuEmblem = document.createElement('div');
    menuEmblem.className = 'menu-emblem';
    menuEmblem.innerHTML = Icons.hero('knight');

    const menuTitle = document.createElement('h1');
    menuTitle.className = 'menu-title';
    menuTitle.textContent = 'Fourfold';

    menuHero.append(menuEmblem, menuTitle);

    const menuNav = document.createElement('nav');
    menuNav.className = 'menu-nav';
    menuNav.setAttribute('aria-label', 'Menu principal');

    this.menuContinueBtn = document.createElement('button');
    this.menuContinueBtn.type = 'button';
    this.menuContinueBtn.id = 'btn-menu-continue';
    this.menuContinueBtn.className = 'menu-btn menu-btn-primary';
    const contLabel = document.createElement('span');
    contLabel.className = 'menu-btn-label';
    contLabel.textContent = 'Continuer';
    this.menuContinueSubEl = document.createElement('span');
    this.menuContinueSubEl.className = 'menu-btn-sub tabular';
    this.menuContinueSubEl.textContent = 'Aucune partie en cours';
    this.menuContinueBtn.append(contLabel, this.menuContinueSubEl);
    this.menuContinueBtn.addEventListener('click', () =>
      callbacks.onContinue(),
    );

    const newBtn = document.createElement('button');
    newBtn.type = 'button';
    newBtn.id = 'btn-menu-new';
    newBtn.className = 'menu-btn';
    newBtn.innerHTML = `<span class="menu-btn-label">Nouvelle Partie</span><span class="menu-btn-sub">Choisir une classe</span>`;
    newBtn.addEventListener('click', () =>
      callbacks.onOpenScreen('class-select'),
    );

    const dailyBtn = document.createElement('button');
    dailyBtn.type = 'button';
    dailyBtn.id = 'btn-menu-daily';
    dailyBtn.className = 'menu-btn';
    const dailyLabel = document.createElement('span');
    dailyLabel.className = 'menu-btn-label';
    dailyLabel.textContent = 'Défi du jour';
    this.menuDailySubEl = document.createElement('span');
    this.menuDailySubEl.className = 'menu-btn-sub tabular';
    this.menuDailySubEl.textContent = 'Graine quotidienne';
    dailyBtn.append(dailyLabel, this.menuDailySubEl);
    dailyBtn.addEventListener('click', () => callbacks.onStartDaily());

    const lbBtn = document.createElement('button');
    lbBtn.type = 'button';
    lbBtn.id = 'btn-menu-leaderboard';
    lbBtn.className = 'menu-btn';
    const lbLabel = document.createElement('span');
    lbLabel.className = 'menu-btn-label';
    lbLabel.textContent = 'Classement';
    this.menuLbSubEl = document.createElement('span');
    this.menuLbSubEl.className = 'menu-btn-sub tabular';
    this.menuLbSubEl.textContent = 'Records & Succès 0/10';
    lbBtn.append(lbLabel, this.menuLbSubEl);
    lbBtn.addEventListener('click', () =>
      callbacks.onOpenScreen('leaderboard'),
    );

    const settingsBtn = document.createElement('button');
    settingsBtn.type = 'button';
    settingsBtn.id = 'btn-menu-settings';
    settingsBtn.className = 'menu-btn';
    settingsBtn.innerHTML = `<span class="menu-btn-label">Réglages</span><span class="menu-btn-sub">Audio, haptique & règles</span>`;
    settingsBtn.addEventListener('click', () =>
      callbacks.onOpenScreen('settings'),
    );

    menuNav.append(
      this.menuContinueBtn,
      newBtn,
      dailyBtn,
      lbBtn,
      settingsBtn,
    );
    menuScreenEl.append(menuHero, menuNav);

    // -------------------------------------------------------------------------
    // ÉCRAN 2 : CHOIX DE CLASSE (NOUVELLE PARTIE)
    // -------------------------------------------------------------------------
    const classSelectScreenEl = document.createElement('section');
    classSelectScreenEl.id = 'class-select-screen';
    classSelectScreenEl.className = 'screen-panel sub-screen is-hidden';
    classSelectScreenEl.dataset['uiInteractive'] = 'true';

    const csHead = this.buildSubScreenHeader(
      'Nouvelle Partie',
      'btn-class-select-back',
      () => callbacks.onOpenScreen('menu'),
    );
    const csIntro = document.createElement('p');
    csIntro.className = 'sub-screen-intro';
    csIntro.textContent = 'Choisissez votre classe avant d’entrer dans le donjon.';

    this.classSelectListEl = document.createElement('div');
    this.classSelectListEl.className = 'classes-list';

    classSelectScreenEl.append(csHead, csIntro, this.classSelectListEl);

    // -------------------------------------------------------------------------
    // ÉCRAN 3 : CLASSEMENT & SUCCÈS
    // -------------------------------------------------------------------------
    const leaderboardScreenEl = document.createElement('section');
    leaderboardScreenEl.id = 'leaderboard-screen';
    leaderboardScreenEl.className = 'screen-panel sub-screen is-hidden';
    leaderboardScreenEl.dataset['uiInteractive'] = 'true';

    const lbHead = this.buildSubScreenHeader(
      'Classement',
      'btn-leaderboard-back',
      () => callbacks.onOpenScreen('menu'),
    );

    this.lbSummaryEl = document.createElement('div');
    this.lbSummaryEl.className = 'lb-summary-strip';

    const lbTabs = document.createElement('div');
    lbTabs.className = 'lb-tabs lb-tabs-3';

    this.lbTabClassicBtn = document.createElement('button');
    this.lbTabClassicBtn.type = 'button';
    this.lbTabClassicBtn.id = 'btn-lb-classic';
    this.lbTabClassicBtn.className = 'lb-tab is-active';
    this.lbTabClassicBtn.textContent = 'Classique';
    this.lbTabClassicBtn.addEventListener('click', () =>
      this.switchLeaderboardTab('classic'),
    );

    this.lbTabDailyBtn = document.createElement('button');
    this.lbTabDailyBtn.type = 'button';
    this.lbTabDailyBtn.id = 'btn-lb-daily';
    this.lbTabDailyBtn.className = 'lb-tab';
    this.lbTabDailyBtn.textContent = 'Jour';
    this.lbTabDailyBtn.addEventListener('click', () =>
      this.switchLeaderboardTab('daily'),
    );

    this.lbTabAchBtn = document.createElement('button');
    this.lbTabAchBtn.type = 'button';
    this.lbTabAchBtn.id = 'btn-lb-achievements';
    this.lbTabAchBtn.className = 'lb-tab';
    this.lbTabAchBtn.textContent = 'Succès (0/10)';
    this.lbTabAchBtn.addEventListener('click', () =>
      this.switchLeaderboardTab('achievements'),
    );

    lbTabs.append(this.lbTabClassicBtn, this.lbTabDailyBtn, this.lbTabAchBtn);

    this.lbRowsEl = document.createElement('div');
    this.lbRowsEl.className = 'lb-rows';

    leaderboardScreenEl.append(lbHead, this.lbSummaryEl, lbTabs, this.lbRowsEl);

    // -------------------------------------------------------------------------
    // ÉCRAN 4 : RÉGLAGES
    // -------------------------------------------------------------------------
    const settingsScreenEl = document.createElement('section');
    settingsScreenEl.id = 'settings-screen';
    settingsScreenEl.className = 'screen-panel sub-screen is-hidden';
    settingsScreenEl.dataset['uiInteractive'] = 'true';

    const setHead = this.buildSubScreenHeader(
      'Réglages',
      'btn-settings-back',
      () => {
        this.resetConfirmArmed = false;
        callbacks.onOpenScreen('menu');
      },
    );

    const setList = document.createElement('div');
    setList.className = 'settings-list';

    const soundRow = this.buildSettingRow(
      'Effets sonores',
      'Synthèse audio procédurale',
      'btn-setting-sound',
      'Activé',
      () => callbacks.onToggleMute(),
    );
    this.settingSoundBtn = soundRow.btn;

    const hapticsRow = this.buildSettingRow(
      'Vibrations haptiques',
      'Retours tactiles sur mobile',
      'btn-setting-haptics',
      'Activé',
      () => callbacks.onToggleHaptics(),
    );
    this.settingHapticsBtn = hapticsRow.btn;

    const rulesRow = this.buildSettingRow(
      'Règles du jeu',
      'Consulter le mémento visuel',
      'btn-setting-rules',
      'Ouvrir',
      () => this.openRules(),
    );

    const resetRow = this.buildSettingRow(
      'Réinitialiser les données',
      'Efface records, succès et classes',
      'btn-setting-reset',
      'Effacer',
      () => {
        if (!this.resetConfirmArmed) {
          this.resetConfirmArmed = true;
          this.settingResetBtn.textContent = 'Confirmer ?';
          this.settingResetBtn.classList.add('is-danger');
        } else {
          this.resetConfirmArmed = false;
          this.settingResetBtn.textContent = 'Effacé ✓';
          this.settingResetBtn.classList.remove('is-danger');
          callbacks.onResetAllData();
        }
      },
    );
    this.settingResetBtn = resetRow.btn;

    setList.append(soundRow.row, hapticsRow.row, rulesRow.row, resetRow.row);
    settingsScreenEl.append(setHead, setList);

    // -------------------------------------------------------------------------
    // ÉCRAN 5 : JEU (PLATEAU 4x4 + HUD + TUTO + OVERLAYS)
    // -------------------------------------------------------------------------
    const gameScreenEl = document.createElement('div');
    gameScreenEl.id = 'game-screen';
    gameScreenEl.className = 'screen-panel game-screen is-hidden';

    const header = document.createElement('header');
    header.className = 'hud-header';

    const topStrip = document.createElement('div');
    topStrip.className = 'top-strip';

    const leftCluster = document.createElement('div');
    leftCluster.className = 'brand-cluster';

    const titleRow = document.createElement('div');
    titleRow.className = 'game-title-row';

    const menuBackBtn = document.createElement('button');
    menuBackBtn.type = 'button';
    menuBackBtn.id = 'btn-open-menu';
    menuBackBtn.className = 'ink-tool-btn';
    menuBackBtn.setAttribute('aria-label', 'Retour au menu');
    menuBackBtn.title = 'Menu';
    menuBackBtn.innerHTML = Icons.menu();
    menuBackBtn.addEventListener('click', () => callbacks.onOpenScreen('menu'));

    const title = document.createElement('span');
    title.className = 'brand-title';
    title.textContent = 'Fourfold';

    titleRow.append(menuBackBtn, title);

    const subInfo = document.createElement('div');
    subInfo.className = 'mode-switch';

    this.gameModeLabelEl = document.createElement('span');
    this.gameModeLabelEl.className = 'mode-tag-inline';
    this.gameModeLabelEl.textContent = 'Classique';

    const dotSep = document.createElement('span');
    dotSep.className = 'mode-sep';
    dotSep.textContent = '·';

    this.gameClassLabelEl = document.createElement('span');
    this.gameClassLabelEl.className = 'class-link';
    this.gameClassLabelEl.textContent = 'Chevalier';

    subInfo.append(this.gameModeLabelEl, dotSep, this.gameClassLabelEl);
    leftCluster.append(titleRow, subInfo);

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
    this.metaLineEl.textContent = 'Escalier dans 15 t.';

    const toolsBtns = document.createElement('div');
    toolsBtns.className = 'tool-btn-group';

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.id = 'btn-quick-reset';
    resetBtn.className = 'ink-tool-btn';
    resetBtn.setAttribute('aria-label', 'Recommencer');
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

    this.sealsStripEl = document.createElement('div');
    this.sealsStripEl.id = 'hud-seals-strip';
    this.sealsStripEl.className = 'seals-strip is-hidden';

    this.sealTooltipEl = document.createElement('div');
    this.sealTooltipEl.id = 'seal-tooltip-box';
    this.sealTooltipEl.className = 'seal-tooltip is-hidden';
    this.sealTooltipEl.dataset['uiInteractive'] = 'true';

    header.append(topStrip, this.sealsStripEl, this.sealTooltipEl);

    // Bandeau tutoriel interactif (1ère partie uniquement)
    this.tutorialBannerEl = document.createElement('div');
    this.tutorialBannerEl.id = 'tutorial-banner';
    this.tutorialBannerEl.className = 'tutorial-banner is-hidden';
    this.tutorialBannerEl.dataset['uiInteractive'] = 'true';

    this.tutorialStepEl = document.createElement('span');
    this.tutorialStepEl.className = 'tutorial-step-num tabular';
    this.tutorialStepEl.textContent = '1/3';

    this.tutorialTextEl = document.createElement('span');
    this.tutorialTextEl.className = 'tutorial-text';

    this.tutorialSkipBtn = document.createElement('button');
    this.tutorialSkipBtn.type = 'button';
    this.tutorialSkipBtn.id = 'btn-tutorial-skip';
    this.tutorialSkipBtn.className = 'tutorial-skip-btn';
    this.tutorialSkipBtn.textContent = 'Passer';
    this.tutorialSkipBtn.addEventListener('click', () =>
      callbacks.onSkipTutorial(),
    );

    this.tutorialBannerEl.append(
      this.tutorialStepEl,
      this.tutorialTextEl,
      this.tutorialSkipBtn,
    );

    const mainArea = document.createElement('main');
    mainArea.className = 'arena-area';

    this.boardMountEl = document.createElement('div');
    this.boardMountEl.className = 'board-mount';

    // Overlay choix de Sceau
    this.sealOverlay = document.createElement('div');
    this.sealOverlay.id = 'seal-overlay';
    this.sealOverlay.className = 'gameover-overlay is-hidden';
    this.sealOverlay.dataset['uiInteractive'] = 'true';

    const sealCard = document.createElement('div');
    sealCard.className = 'seal-draft-card';

    const sealTitle = document.createElement('h2');
    sealTitle.className = 'seal-draft-title';
    sealTitle.textContent = 'Choisissez un Sceau';

    this.sealFloorLabel = document.createElement('p');
    this.sealFloorLabel.className = 'gameover-note';
    this.sealFloorLabel.textContent = 'Étage 2 atteint';

    this.sealChoicesWrap = document.createElement('div');
    this.sealChoicesWrap.className = 'seal-choices-grid';

    sealCard.append(sealTitle, this.sealFloorLabel, this.sealChoicesWrap);
    this.sealOverlay.appendChild(sealCard);

    // Overlay Game Over imprimé (avec mise en avant Nouveau Record)
    this.gameOverOverlay = document.createElement('div');
    this.gameOverOverlay.id = 'gameover-overlay';
    this.gameOverOverlay.className = 'gameover-overlay is-hidden';
    this.gameOverOverlay.dataset['uiInteractive'] = 'true';

    this.gameOverCardEl = document.createElement('div');
    this.gameOverCardEl.className = 'gameover-card';

    this.goRecordBannerEl = document.createElement('div');
    this.goRecordBannerEl.id = 'gameover-record-banner';
    this.goRecordBannerEl.className = 'new-record-banner is-hidden';
    this.goRecordBannerEl.textContent = '★ NOUVEAU RECORD ★';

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

    const goMenuLink = document.createElement('button');
    goMenuLink.type = 'button';
    goMenuLink.id = 'btn-gameover-menu';
    goMenuLink.className = 'go-menu-link';
    goMenuLink.textContent = 'Retour au menu';
    goMenuLink.addEventListener('click', () => callbacks.onOpenScreen('menu'));

    goActions.append(replayBtn, this.shareBtn);
    this.gameOverCardEl.append(
      this.goRecordBannerEl,
      stamp,
      this.goNoteEl,
      goStats,
      goActions,
      goMenuLink,
    );
    this.gameOverOverlay.appendChild(this.gameOverCardEl);

    this.boardMountEl.append(this.sealOverlay, this.gameOverOverlay);
    mainArea.appendChild(this.boardMountEl);

    const footer = document.createElement('footer');
    footer.className = 'vitals-footer';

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

    this.hpSegsEl = document.createElement('div');
    this.hpSegsEl.className = 'gauge-segments';
    this.hpSegsEl.setAttribute('aria-hidden', 'true');
    this.rebuildHpNotches(10);
    this.hpBlockEl.append(hpHead, this.hpSegsEl);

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
    gameScreenEl.append(header, this.tutorialBannerEl, mainArea, footer);

    this.screenEls = {
      menu: menuScreenEl,
      'class-select': classSelectScreenEl,
      leaderboard: leaderboardScreenEl,
      settings: settingsScreenEl,
      game: gameScreenEl,
    };

    viewport.append(
      menuScreenEl,
      classSelectScreenEl,
      leaderboardScreenEl,
      settingsScreenEl,
      gameScreenEl,
    );

    this.rulesModalBackdrop = this.buildRulesModal();
    this.rootEl.append(viewport, this.toastEl, this.rulesModalBackdrop);
    container.appendChild(this.rootEl);
  }

  private switchLeaderboardTab(tab: 'classic' | 'daily' | 'achievements'): void {
    this.leaderboardTab = tab;
    this.lbTabClassicBtn.classList.toggle('is-active', tab === 'classic');
    this.lbTabDailyBtn.classList.toggle('is-active', tab === 'daily');
    this.lbTabAchBtn.classList.toggle('is-active', tab === 'achievements');
    if (this.lastSnapshot) {
      this.renderLeaderboard(this.lastSnapshot.persisted);
    }
  }

  /** Affiche un bandeau imprimé animé (Succès débloqué ou Nouveau Record en direct) */
  public showToast(title: string, subtitle: string, tone: ToastTone): void {
    this.toastEl.className = `game-toast toast-${tone}`;
    this.toastEl.innerHTML = `<span class="toast-star">${tone === 'record' ? '★' : '✦'}</span><div class="toast-copy"><strong>${title}</strong><span>${subtitle}</span></div>`;

    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
    }
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.add('is-hidden');
      this.toastTimer = null;
    }, 2800);
  }

  /** Transition glissée physique entre écrans (thème coulissement des dalles Fourfold) */
  private transitionToScreen(next: ActiveScreen): void {
    if (next === this.currentDisplayedScreen) {
      return;
    }

    const prev = this.currentDisplayedScreen;
    const prevEl = this.screenEls[prev];
    const nextEl = this.screenEls[next];

    const goingForward = SCREEN_DEPTH[next] >= SCREEN_DEPTH[prev];

    // Nettoie toute transition en cours
    if (this.transitionTimer !== null) {
      window.clearTimeout(this.transitionTimer);
      this.transitionTimer = null;
    }
    for (const [key, el] of Object.entries(this.screenEls)) {
      el.classList.remove(
        'anim-slide-in-right',
        'anim-slide-out-left',
        'anim-slide-in-left',
        'anim-slide-out-right',
      );
      if (key !== prev && key !== next) {
        el.classList.add('is-hidden');
        el.classList.remove('is-active-screen');
      }
    }

    nextEl.classList.remove('is-hidden');
    nextEl.classList.add('is-active-screen');

    if (goingForward) {
      prevEl.classList.add('anim-slide-out-left');
      nextEl.classList.add('anim-slide-in-right');
    } else {
      prevEl.classList.add('anim-slide-out-right');
      nextEl.classList.add('anim-slide-in-left');
    }

    this.currentDisplayedScreen = next;

    this.transitionTimer = window.setTimeout(() => {
      prevEl.classList.add('is-hidden');
      prevEl.classList.remove(
        'is-active-screen',
        'anim-slide-out-left',
        'anim-slide-out-right',
      );
      nextEl.classList.remove('anim-slide-in-right', 'anim-slide-in-left');
      this.transitionTimer = null;
    }, 270);
  }

  private buildSubScreenHeader(
    titleText: string,
    backId: string,
    onBack: () => void,
  ): HTMLDivElement {
    const head = document.createElement('div');
    head.className = 'sub-screen-head';

    const backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.id = backId;
    backBtn.className = 'sub-back-btn';
    backBtn.textContent = '← Menu';
    backBtn.addEventListener('click', onBack);

    const title = document.createElement('h2');
    title.className = 'sub-screen-title';
    title.textContent = titleText;

    head.append(backBtn, title);
    return head;
  }

  private buildSettingRow(
    title: string,
    desc: string,
    btnId: string,
    initialBtnText: string,
    onClick: () => void,
  ): { readonly row: HTMLDivElement; readonly btn: HTMLButtonElement } {
    const row = document.createElement('div');
    row.className = 'setting-row';

    const copy = document.createElement('div');
    copy.className = 'setting-copy';
    const strong = document.createElement('strong');
    strong.textContent = title;
    const p = document.createElement('p');
    p.textContent = desc;
    copy.append(strong, p);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = btnId;
    btn.className = 'setting-toggle-btn';
    btn.textContent = initialBtnText;
    btn.addEventListener('click', onClick);

    row.append(copy, btn);
    return { row, btn };
  }

  private rebuildHpNotches(maxHp: number): void {
    this.currentMaxHp = maxHp;
    this.hpNotches = [];
    this.hpSegsEl.replaceChildren();
    this.hpSegsEl.style.gridTemplateColumns = `repeat(${maxHp}, 1fr)`;
    for (let i = 0; i < maxHp; i++) {
      const notch = document.createElement('span');
      notch.className = 'gauge-notch is-filled';
      this.hpNotches.push(notch);
      this.hpSegsEl.appendChild(notch);
    }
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
        iconHtml: Icons.hero('knight'),
        toneClass: 'rule-stamp-hero',
        heading: 'Déplacement & Permutation',
        desc: 'Déplacez le pion noir d’1 case (swipe ou tap). La traîne derrière vous coulisse. Barre dorée pleine : tapez le Héros pour permuter avec une case adjacente sans combat.',
      },
      {
        iconHtml: Icons.shield(),
        toneClass: 'rule-stamp-shield',
        heading: 'Combat, Bouclier & Combo ×5',
        desc: 'Le Bouclier encaisse avant vos PV. Enchaînez monstres parés sans perte de PV, Or et Bombes pour monter jusqu’à ×5 (grâce de 2 tours).',
      },
      {
        iconHtml: Icons.stairs(),
        toneClass: 'rule-stamp-stairs',
        heading: 'Escaliers & Sceaux',
        desc: 'Après 15 tours à un étage, un Escalier (↓) apparaît. Touchez-le pour descendre et choisir 1 Sceau passif (3 max). Touchez un Sceau en haut pour relire son effet.',
      },
      {
        iconHtml: Icons.monster('guardian'),
        toneClass: 'rule-stamp-guardian',
        heading: 'Gardien d’Étage (étages pairs)',
        desc: 'Mini-boss couronné rouge sang (force 9 à 14). Le vaincre au combat ou à la Bombe octroie un gros bonus de score, +3 Bouclier et désarme tous les pièges actifs.',
      },
      {
        iconHtml: Icons.chest(false),
        toneClass: 'rule-stamp-chest',
        heading: 'Coffre scellé (?, Étage 2+)',
        desc: 'Contient soit un trésor (gros score + 2 PV ou 2 Bouclier), soit un Mimic embusqué. Indice visuel : un Mimic a une serrure rouge sang.',
      },
      {
        iconHtml: Icons.altar(),
        toneClass: 'rule-stamp-altar',
        heading: 'Autel de Sang (-2, Étage 3+)',
        desc: 'Sacrifie 2 PV (ignore le Bouclier) pour transformer tous les monstres présents sur la même ligne en pièces d’Or de même valeur.',
      },
      {
        iconHtml: Icons.bomb(),
        toneClass: 'rule-stamp-bomb',
        heading: 'Bombes & Pièges',
        desc: 'La Bombe explose en croix et transmute monstres et pièges en Or sans vous blesser. Les pièges à pics alternent chaque tour : dangereux actifs, +25 pts une fois rétractés.',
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
    gotItBtn.textContent = 'Compris';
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

  public clearSealTooltip(): void {
    if (this.inspectedSealId === null) return;
    this.inspectedSealId = null;
    this.renderedSealsKey = '';
    this.sealTooltipEl.classList.add('is-hidden');
    if (this.lastSnapshot) {
      this.render(this.lastSnapshot);
    }
  }

  private toggleSealTooltip(sealId: SealId): void {
    this.inspectedSealId = this.inspectedSealId === sealId ? null : sealId;
    this.renderedSealsKey = '';
    if (this.lastSnapshot) {
      this.render(this.lastSnapshot);
    }
  }

  private renderSealTooltip(): void {
    if (this.inspectedSealId === null) {
      this.sealTooltipEl.classList.add('is-hidden');
      this.sealTooltipEl.replaceChildren();
      return;
    }
    const def = SEAL_CATALOG[this.inspectedSealId];
    this.sealTooltipEl.classList.remove('is-hidden');
    this.sealTooltipEl.replaceChildren();

    const iconWrap = document.createElement('span');
    iconWrap.className = 'seal-tooltip-icon';
    iconWrap.innerHTML = Icons.seal(this.inspectedSealId);

    const copy = document.createElement('div');
    copy.className = 'seal-tooltip-copy';
    const strong = document.createElement('strong');
    strong.textContent = def.name;
    const p = document.createElement('p');
    p.textContent = def.description;
    copy.append(strong, p);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'seal-tooltip-close';
    closeBtn.setAttribute('aria-label', 'Fermer la description du sceau');
    closeBtn.textContent = '✕';
    closeBtn.addEventListener('click', () => this.clearSealTooltip());

    this.sealTooltipEl.append(iconWrap, copy, closeBtn);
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

  private renderClassSelectList(
    unlockedClasses: readonly HeroClassId[],
    selectedClass: HeroClassId,
  ): void {
    this.classSelectListEl.replaceChildren();
    const order: readonly HeroClassId[] = ['knight', 'alchemist', 'artificer'];

    for (const classId of order) {
      const def = HERO_CLASS_CATALOG[classId];
      const unlocked = unlockedClasses.includes(classId);

      const card = document.createElement('button');
      card.type = 'button';
      card.id = `btn-start-class-${classId}`;
      card.className = `class-option-card ${unlocked && selectedClass === classId ? 'is-selected' : ''} ${unlocked ? '' : 'is-locked'}`;
      card.disabled = !unlocked;

      const stamp = document.createElement('div');
      stamp.className = 'rule-stamp rule-stamp-hero';
      stamp.innerHTML = Icons.hero(classId);

      const info = document.createElement('div');
      info.className = 'class-option-info';
      const titleRow = document.createElement('div');
      titleRow.className = 'class-option-title';
      const nameEl = document.createElement('strong');
      nameEl.textContent = def.name;
      const stateEl = document.createElement('span');
      stateEl.className = 'class-option-status';
      stateEl.textContent = unlocked ? 'Jouer →' : 'Verrouillé';
      titleRow.append(nameEl, stateEl);

      const desc = document.createElement('p');
      desc.textContent = unlocked ? def.perkSummary : def.unlockRule;

      info.append(titleRow, desc);
      card.append(stamp, info);

      if (unlocked) {
        card.addEventListener('click', () => {
          this.callbacks.onStartNewGameWithClass(classId);
        });
      }

      this.classSelectListEl.appendChild(card);
    }
  }

  private renderLeaderboard(persisted: PersistedData): void {
    const achCount = persisted.unlockedAchievements.length;
    this.lbTabAchBtn.textContent = `Succès (${achCount}/${ALL_ACHIEVEMENT_IDS.length})`;

    this.lbSummaryEl.replaceChildren();
    const makeSum = (val: string, lbl: string): HTMLDivElement => {
      const box = document.createElement('div');
      box.className = 'lb-sum-box';
      box.innerHTML = `<span class="lb-sum-val tabular">${val}</span><span class="lb-sum-lbl">${lbl}</span>`;
      return box;
    };
    this.lbSummaryEl.append(
      makeSum(formatNumberFr(persisted.bestScore), 'Record'),
      makeSum(`Ét. ${persisted.bestFloor}`, 'Profondeur'),
      makeSum(`${achCount}/${ALL_ACHIEVEMENT_IDS.length}`, 'Succès'),
    );

    this.lbRowsEl.replaceChildren();

    if (this.leaderboardTab === 'classic') {
      const entries: readonly LeaderboardEntry[] = persisted.leaderboard;
      if (entries.length === 0) {
        const empty = document.createElement('p');
        empty.className = 'lb-empty';
        empty.textContent = 'Aucune partie classique terminée pour le moment.';
        this.lbRowsEl.appendChild(empty);
        return;
      }
      entries.forEach((entry, index) => {
        const row = document.createElement('div');
        row.className = 'lb-row';
        row.innerHTML = `
          <span class="lb-rank tabular">#${index + 1}</span>
          <span class="lb-main">
            <strong class="tabular">${formatNumberFr(entry.score)} pts</strong>
            <small>${HERO_CLASS_CATALOG[entry.heroClass].name} · ${entry.date}</small>
          </span>
          <span class="lb-floor tabular">Ét. ${entry.floor}</span>
        `;
        this.lbRowsEl.appendChild(row);
      });
    } else if (this.leaderboardTab === 'daily') {
      const dailies = Object.values(persisted.dailyRecords)
        .filter((r) => r.completed)
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, 12);

      if (dailies.length === 0) {
        const empty = document.createElement('p');
        empty.className = 'lb-empty';
        empty.textContent = 'Aucun Défi du jour terminé pour le moment.';
        this.lbRowsEl.appendChild(empty);
        return;
      }
      for (const rec of dailies) {
        const row = document.createElement('div');
        row.className = 'lb-row';
        row.innerHTML = `
          <span class="lb-rank">✓</span>
          <span class="lb-main">
            <strong class="tabular">${formatNumberFr(rec.officialScore)} pts</strong>
            <small>Défi ${rec.date}</small>
          </span>
          <span class="lb-floor tabular">Ét. ${rec.officialFloor}</span>
        `;
        this.lbRowsEl.appendChild(row);
      }
    } else {
      for (const id of ALL_ACHIEVEMENT_IDS) {
        const def = ACHIEVEMENT_CATALOG[id];
        const unlocked = persisted.unlockedAchievements.includes(id);
        const row = document.createElement('div');
        row.className = `ach-row ${unlocked ? 'is-unlocked' : 'is-locked'}`;
        row.innerHTML = `
          <span class="ach-stamp">${unlocked ? '★' : '○'}</span>
          <span class="lb-main">
            <strong>${def.name}</strong>
            <small>${def.description}</small>
          </span>
        `;
        this.lbRowsEl.appendChild(row);
      }
    }
  }

  private renderSealDraftOverlay(state: GameState): void {
    if (state.isGameOver || state.pendingSealChoices === null) {
      this.sealOverlay.classList.add('is-hidden');
      this.renderedPendingSealKey = '';
      return;
    }

    this.sealOverlay.classList.remove('is-hidden');
    const key = `${state.floor}:${state.pendingSealChoices.join(',')}`;
    if (key === this.renderedPendingSealKey) {
      return;
    }
    this.renderedPendingSealKey = key;

    this.sealFloorLabel.textContent = `Étage ${state.floor} — Choisissez 1 Sceau`;
    this.sealChoicesWrap.replaceChildren();

    for (const sealId of state.pendingSealChoices) {
      const def = SEAL_CATALOG[sealId];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.id = `btn-seal-${sealId}`;
      btn.className = 'seal-choice-btn';

      const iconBox = document.createElement('div');
      iconBox.className = 'seal-choice-icon';
      iconBox.innerHTML = Icons.seal(sealId);

      const title = document.createElement('strong');
      title.className = 'seal-choice-name';
      title.textContent = def.name;

      const desc = document.createElement('span');
      desc.className = 'seal-choice-desc';
      desc.textContent = def.description;

      btn.append(iconBox, title, desc);
      btn.addEventListener('click', () => this.callbacks.onChooseSeal(sealId));
      this.sealChoicesWrap.appendChild(btn);
    }
  }

  /** Synchronise l'écran actif (avec transition glissée) et tous les états de l'interface */
  public render(snapshot: HudSnapshot): void {
    this.lastSnapshot = snapshot;
    const {
      activeScreen,
      state,
      persisted,
      hasContinuableRun,
      continueSummary,
      tutorialStep,
      todaySeed,
      todayDailyRecord,
      isOfficialDailyAttempt,
      swapArmed,
      muted,
      hapticsEnabled,
    } = snapshot;

    this.transitionToScreen(activeScreen);

    // 1. Menu Principal
    this.menuContinueBtn.disabled = !hasContinuableRun;
    this.menuContinueBtn.classList.toggle('is-disabled', !hasContinuableRun);
    this.menuContinueSubEl.textContent = hasContinuableRun
      ? continueSummary
      : 'Aucune partie en cours';

    if (todayDailyRecord?.completed) {
      this.menuDailySubEl.textContent = `${todaySeed} · ✓ ${formatNumberFr(todayDailyRecord.officialScore)} pts`;
    } else {
      this.menuDailySubEl.textContent = `${todaySeed} · Essai officiel`;
    }

    this.menuLbSubEl.textContent = `Records & Succès ${persisted.unlockedAchievements.length}/${ALL_ACHIEVEMENT_IDS.length}`;

    // 2. Sélection de classe
    if (activeScreen === 'class-select') {
      this.renderClassSelectList(
        persisted.unlockedClasses,
        persisted.selectedClass,
      );
    }

    // 3. Classement & Succès
    if (activeScreen === 'leaderboard') {
      this.renderLeaderboard(persisted);
    }

    // 4. Réglages
    this.settingSoundBtn.textContent = muted ? 'Coupé' : 'Activé';
    this.settingSoundBtn.classList.toggle('is-off', muted);
    this.settingHapticsBtn.textContent = hapticsEnabled ? 'Activé' : 'Coupé';
    this.settingHapticsBtn.classList.toggle('is-off', !hapticsEnabled);
    if (activeScreen !== 'settings' && this.resetConfirmArmed) {
      this.resetConfirmArmed = false;
      this.settingResetBtn.textContent = 'Effacer';
      this.settingResetBtn.classList.remove('is-danger');
    }

    // 5. HUD en jeu
    this.muteBtn.innerHTML = muted ? Icons.soundOff() : Icons.soundOn();
    this.muteBtn.classList.toggle('is-muted', muted);

    const isDaily = state.mode === 'daily';
    this.gameModeLabelEl.textContent = isDaily
      ? todayDailyRecord?.completed && !isOfficialDailyAttempt
        ? 'Jour (Entraînement)'
        : 'Défi du jour'
      : 'Classique';
    this.gameClassLabelEl.textContent = HERO_CLASS_CATALOG[state.heroClass].name;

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

    if (swapArmed) {
      this.metaLineEl.textContent = 'Choisissez une case à permuter';
      this.metaLineEl.classList.add('is-swap-hint');
    } else {
      this.metaLineEl.classList.remove('is-swap-hint');
      if (state.stairsSpawnedOnFloor) {
        this.metaLineEl.textContent = `Escalier ↓${state.floor + 1} présent`;
      } else {
        const remaining = Math.max(0, TURNS_PER_FLOOR - state.floorTurn);
        this.metaLineEl.textContent = `Escalier dans ${remaining} t.`;
      }
    }

    // Bandeau tutoriel interactif (1ère partie)
    if (
      activeScreen === 'game' &&
      !state.isGameOver &&
      tutorialStep !== null &&
      tutorialStep < TUTORIAL_STEPS.length
    ) {
      const stepInfo = TUTORIAL_STEPS[tutorialStep]!;
      this.tutorialBannerEl.classList.remove('is-hidden');
      this.tutorialStepEl.textContent = stepInfo.badge;
      this.tutorialTextEl.textContent = stepInfo.text;
      this.tutorialSkipBtn.textContent = stepInfo.actionText;
    } else {
      this.tutorialBannerEl.classList.add('is-hidden');
    }

    // Tampons Sceaux actifs (cliquables / tactiles)
    if (
      activeScreen !== 'game' ||
      (this.inspectedSealId !== null &&
        !state.seals.includes(this.inspectedSealId))
    ) {
      this.inspectedSealId = null;
    }

    const sealsKey = `${state.seals.join(',')}|${this.inspectedSealId ?? ''}`;
    if (sealsKey !== this.renderedSealsKey) {
      this.renderedSealsKey = sealsKey;
      this.sealsStripEl.replaceChildren();
      if (state.seals.length === 0) {
        this.sealsStripEl.classList.add('is-hidden');
        this.sealTooltipEl.classList.add('is-hidden');
      } else {
        this.sealsStripEl.classList.remove('is-hidden');
        for (const id of state.seals) {
          const def = SEAL_CATALOG[id];
          const isSelected = this.inspectedSealId === id;
          const item = document.createElement('button');
          item.type = 'button';
          item.id = `btn-active-seal-${id}`;
          item.className = `active-seal-tag ${isSelected ? 'is-selected' : ''}`;
          item.setAttribute('aria-expanded', String(isSelected));
          item.setAttribute('aria-label', `${def.name} : ${def.description}`);
          item.innerHTML = `<span class="seal-mini-svg">${Icons.seal(id)}</span><span>${def.shortTag}</span>`;
          item.addEventListener('click', () => this.toggleSealTooltip(id));
          this.sealsStripEl.appendChild(item);
        }
        this.renderSealTooltip();
      }
    }

    // Jauges crans physiques PV & Bouclier
    if (state.maxHp !== this.currentMaxHp) {
      this.rebuildHpNotches(state.maxHp);
    }
    this.hpTextEl.textContent = `${state.hp}/${state.maxHp}`;
    this.hpBlockEl.classList.toggle(
      'is-critical',
      !state.isGameOver && state.hp <= 3,
    );
    for (let i = 0; i < this.hpNotches.length; i++) {
      this.hpNotches[i]?.classList.toggle('is-filled', i < state.hp);
    }

    this.shieldTextEl.textContent = `${state.shield}/${state.maxShield}`;
    for (let i = 0; i < this.shieldNotches.length; i++) {
      this.shieldNotches[i]?.classList.toggle('is-filled', i < state.shield);
    }

    // Overlay choix de Sceau
    this.renderSealDraftOverlay(state);

    // Overlay Game Over (avec mise en avant spectaculaire du Nouveau Record)
    if (state.isGameOver) {
      this.gameOverOverlay.classList.remove('is-hidden');
      this.goScoreEl.textContent = formatNumberFr(state.score);
      this.goFloorEl.textContent = String(state.floor);
      this.goTurnsEl.textContent = String(state.turn);

      const isRecord = Boolean(snapshot.isNewBestClassic);
      this.gameOverCardEl.classList.toggle('is-new-record', isRecord);
      this.goRecordBannerEl.classList.toggle('is-hidden', !isRecord);

      if (isDaily) {
        this.goNoteEl.textContent = snapshot.lockedOfficialDaily
          ? `Défi ${state.dailySeed ?? todaySeed} — Score officiel enregistré`
          : `Défi ${state.dailySeed ?? todaySeed} — Entraînement`;
      } else if (isRecord) {
        const prevBest = snapshot.previousBestScore ?? 0;
        this.goNoteEl.textContent =
          prevBest > 0
            ? `Ancien record battu (${formatNumberFr(prevBest)} pts) !`
            : 'Premier record gravé dans le marbre !';
      } else {
        this.goNoteEl.textContent = `${HERO_CLASS_CATALOG[state.heroClass].name} · Record ${formatNumberFr(persisted.bestScore)} pts`;
      }
    } else {
      this.gameOverOverlay.classList.add('is-hidden');
      this.gameOverCardEl.classList.remove('is-new-record');
      this.goRecordBannerEl.classList.add('is-hidden');
      this.shareBtn.textContent = 'Partager';
    }
  }
}
