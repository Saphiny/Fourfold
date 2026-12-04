import {
  HERO_CLASS_CATALOG,
  HERO_MAX_SHIELD,
  SEAL_CATALOG,
  type DailySeed,
  type GameMode,
  type GameState,
  type HeroClassId,
  type SealId,
} from '../engine/types';
import type { DailyRunRecord } from '../services/storage';
import { Icons } from './icons';

export interface ScreensCallbacks {
  readonly onSelectMode: (mode: GameMode) => void;
  readonly onSelectClass: (heroClass: HeroClassId) => void;
  readonly onChooseSeal: (sealId: SealId) => void;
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
  readonly unlockedClasses: readonly HeroClassId[];
  readonly swapArmed: boolean;
  readonly muted: boolean;
  readonly isNewBestClassic?: boolean;
  readonly lockedOfficialDaily?: boolean;
}

/**
 * Interface papier gravé & encre, zéro carte flottante et zéro badge SaaS :
 * - Barre supérieure fine intégrée (Fourfold, Classique / Jour, Pion, Score brut, Combo, Étage, ?, Son)
 * - Rangée discrète de tampons Sceaux (affichée uniquement dès qu'un Sceau est actif)
 * - Carte imprimée de choix de Sceau (1 parmi 2) aux changements d'étage
 * - Modale Pions (Chevalier / Alchimiste / Artificier) et modale Règles
 * - Jauges rectangulaires segmentées en crans physiques (PV dynamiques 8..10, Bouclier 10)
 */
export class ScreensView {
  public readonly rootEl: HTMLDivElement;
  public readonly boardMountEl: HTMLDivElement;

  private readonly callbacks: ScreensCallbacks;

  private readonly modeClassicBtn: HTMLButtonElement;
  private readonly modeDailyBtn: HTMLButtonElement;
  private readonly dailyDoneMark: HTMLSpanElement;
  private readonly classBtn: HTMLButtonElement;

  private readonly scoreValueEl: HTMLSpanElement;
  private readonly comboValueEl: HTMLSpanElement;
  private readonly floorValueEl: HTMLSpanElement;
  private readonly metaLineEl: HTMLSpanElement;
  private readonly sealsStripEl: HTMLDivElement;

  private readonly hpTextEl: HTMLSpanElement;
  private readonly hpSegsEl: HTMLDivElement;
  private hpNotches: HTMLSpanElement[] = [];
  private currentMaxHp = 10;
  private readonly hpBlockEl: HTMLDivElement;
  private readonly shieldTextEl: HTMLSpanElement;
  private readonly shieldNotches: HTMLSpanElement[] = [];

  private readonly muteBtn: HTMLButtonElement;
  private readonly rulesModalBackdrop: HTMLDivElement;
  private readonly classesModalBackdrop: HTMLDivElement;
  private readonly classesListEl: HTMLDivElement;

  private readonly sealOverlay: HTMLDivElement;
  private readonly sealChoicesWrap: HTMLDivElement;
  private readonly sealFloorLabel: HTMLParagraphElement;

  private readonly gameOverOverlay: HTMLDivElement;
  private readonly goNoteEl: HTMLParagraphElement;
  private readonly goScoreEl: HTMLSpanElement;
  private readonly goFloorEl: HTMLSpanElement;
  private readonly goTurnsEl: HTMLSpanElement;
  private readonly shareBtn: HTMLButtonElement;

  private rulesOpen = false;
  private classesOpen = false;
  private shareResetTimer: number | null = null;
  private lastCombo = 1;
  private renderedSealsKey = '';
  private renderedPendingSealKey = '';

  constructor(container: HTMLElement, callbacks: ScreensCallbacks) {
    this.callbacks = callbacks;
    this.rootEl = document.createElement('div');
    this.rootEl.className = 'app-shell';

    // -------------------------------------------------------------------------
    // 1. BARRE SUPÉRIEURE FINE INTÉGRÉE
    // -------------------------------------------------------------------------
    const header = document.createElement('header');
    header.className = 'hud-header';

    const topStrip = document.createElement('div');
    topStrip.className = 'top-strip';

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

    const sep2 = document.createElement('span');
    sep2.className = 'mode-sep';
    sep2.setAttribute('aria-hidden', 'true');
    sep2.textContent = '·';

    this.classBtn = document.createElement('button');
    this.classBtn.type = 'button';
    this.classBtn.id = 'btn-open-classes';
    this.classBtn.className = 'mode-link class-link';
    this.classBtn.textContent = 'Chevalier';
    this.classBtn.addEventListener('click', () => this.openClasses());

    modeSwitch.append(
      this.modeClassicBtn,
      slashSep,
      this.modeDailyBtn,
      sep2,
      this.classBtn,
    );
    leftCluster.append(title, modeSwitch);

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

    this.sealsStripEl = document.createElement('div');
    this.sealsStripEl.id = 'hud-seals-strip';
    this.sealsStripEl.className = 'seals-strip is-hidden';

    header.append(topStrip, this.sealsStripEl);

    // -------------------------------------------------------------------------
    // 2. ZONE CENTRALE : PLATEAU 4x4, CHOIX DE SCEAU & CARTE GAME OVER
    // -------------------------------------------------------------------------
    const mainArea = document.createElement('main');
    mainArea.className = 'arena-area';

    this.boardMountEl = document.createElement('div');
    this.boardMountEl.className = 'board-mount';

    // Overlay choix de Sceau (1 parmi 2 entre les étages)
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

    // Overlay Game Over imprimé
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

    this.boardMountEl.append(this.sealOverlay, this.gameOverOverlay);
    mainArea.appendChild(this.boardMountEl);

    // -------------------------------------------------------------------------
    // 3. ZONE INFÉRIEURE : DEUX JAUGES SEGMENTÉES EN CRANS PHYSIQUES
    // -------------------------------------------------------------------------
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

    // -------------------------------------------------------------------------
    // 4. MODALES IMPRIMÉES (Règles & Pions)
    // -------------------------------------------------------------------------
    this.rulesModalBackdrop = this.buildRulesModal();
    const classesModal = this.buildClassesModal();
    this.classesModalBackdrop = classesModal.backdrop;
    this.classesListEl = classesModal.listEl;

    this.rootEl.append(
      header,
      mainArea,
      footer,
      this.rulesModalBackdrop,
      this.classesModalBackdrop,
    );
    container.appendChild(this.rootEl);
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
        heading: 'Glissez ou permutez',
        desc: 'Déplacez le pion noir d’1 case. Quand sa barre dorée est pleine, tapez sur le Héros pour permuter sans combat.',
      },
      {
        iconHtml: Icons.monster('guardian'),
        toneClass: 'rule-stamp-guardian',
        heading: 'Gardiens & Sceaux',
        desc: 'Choisissez 1 Sceau passif à chaque étage. Aux étages pairs, vaincre le Gardien couronné recharge +3 Bouclier.',
      },
      {
        iconHtml: Icons.chest(false),
        toneClass: 'rule-stamp-chest',
        heading: 'Coffres & Autels',
        desc: 'Étage 2+ : Coffres scellés (trésor ou Mimic, observez la serrure). Étage 3+ : l’Autel sacrifie 2 PV pour changer la ligne en Or.',
      },
      {
        iconHtml: Icons.bomb(),
        toneClass: 'rule-stamp-bomb',
        heading: 'Bombes & Pièges',
        desc: 'La Bombe transmute monstres et pièges en Or. Les pics alternent chaque tour (+25 pts une fois rétractés).',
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

  private buildClassesModal(): {
    readonly backdrop: HTMLDivElement;
    readonly listEl: HTMLDivElement;
  } {
    const backdrop = document.createElement('div');
    backdrop.id = 'classes-modal';
    backdrop.className = 'modal-backdrop is-hidden';
    backdrop.dataset['uiInteractive'] = 'true';
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) {
        this.closeClasses();
      }
    });

    const sheet = document.createElement('div');
    sheet.className = 'modal-sheet';
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'true');
    sheet.setAttribute('aria-labelledby', 'classes-modal-title');

    const head = document.createElement('div');
    head.className = 'modal-head';
    const title = document.createElement('h2');
    title.id = 'classes-modal-title';
    title.className = 'modal-title';
    title.textContent = 'Pions du Donjon';

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.id = 'btn-close-classes';
    closeBtn.className = 'ink-tool-btn';
    closeBtn.setAttribute('aria-label', 'Fermer les pions');
    closeBtn.textContent = '✕';
    closeBtn.addEventListener('click', () => this.closeClasses());
    head.append(title, closeBtn);

    const listEl = document.createElement('div');
    listEl.className = 'classes-list';

    sheet.append(head, listEl);
    backdrop.appendChild(sheet);
    return { backdrop, listEl };
  }

  public isAnyModalOpen(): boolean {
    return this.rulesOpen || this.classesOpen;
  }

  public closeAllModals(): void {
    this.closeRules();
    this.closeClasses();
  }

  public openRules(): void {
    this.classesOpen = false;
    this.classesModalBackdrop.classList.add('is-hidden');
    this.rulesOpen = true;
    this.rulesModalBackdrop.classList.remove('is-hidden');
  }

  public closeRules(): void {
    this.rulesOpen = false;
    this.rulesModalBackdrop.classList.add('is-hidden');
  }

  public openClasses(): void {
    this.rulesOpen = false;
    this.rulesModalBackdrop.classList.add('is-hidden');
    this.classesOpen = true;
    this.classesModalBackdrop.classList.remove('is-hidden');
  }

  public closeClasses(): void {
    this.classesOpen = false;
    this.classesModalBackdrop.classList.add('is-hidden');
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

  private renderClassesList(
    activeClass: HeroClassId,
    unlockedClasses: readonly HeroClassId[],
    isDailyMode: boolean,
  ): void {
    this.classesListEl.replaceChildren();
    const order: readonly HeroClassId[] = ['knight', 'alchemist', 'artificer'];

    for (const classId of order) {
      const def = HERO_CLASS_CATALOG[classId];
      const unlocked = unlockedClasses.includes(classId);
      const selected = activeClass === classId;

      const card = document.createElement('button');
      card.type = 'button';
      card.id = `btn-class-${classId}`;
      card.className = `class-option-card ${selected ? 'is-selected' : ''} ${unlocked ? '' : 'is-locked'}`;
      card.disabled = !unlocked || isDailyMode;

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
      stateEl.textContent = selected
        ? 'Actif'
        : unlocked
          ? isDailyMode
            ? 'Classique'
            : 'Choisir'
          : 'Verrouillé';
      titleRow.append(nameEl, stateEl);

      const desc = document.createElement('p');
      desc.textContent = unlocked ? def.perkSummary : def.unlockRule;

      info.append(titleRow, desc);
      card.append(stamp, info);

      if (unlocked && !isDailyMode) {
        card.addEventListener('click', () => {
          this.callbacks.onSelectClass(classId);
          this.closeClasses();
        });
      }

      this.classesListEl.appendChild(card);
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

  /** Synchronise le HUD, les Sceaux actifs, la sélection de Sceau, les jauges et Game Over */
  public render(snapshot: HudSnapshot): void {
    const {
      state,
      bestClassicScore,
      todaySeed,
      todayDailyRecord,
      isOfficialDailyAttempt,
      unlockedClasses,
      swapArmed,
      muted,
    } = snapshot;

    this.muteBtn.innerHTML = muted ? Icons.soundOff() : Icons.soundOn();
    this.muteBtn.classList.toggle('is-muted', muted);

    const isDaily = state.mode === 'daily';
    this.modeClassicBtn.classList.toggle('is-active', !isDaily);
    this.modeClassicBtn.setAttribute('aria-selected', String(!isDaily));
    this.modeDailyBtn.classList.toggle('is-active', isDaily);
    this.modeDailyBtn.setAttribute('aria-selected', String(isDaily));

    const dailyDone = Boolean(todayDailyRecord?.completed);
    this.dailyDoneMark.textContent = dailyDone ? ' ✓' : '';

    this.classBtn.textContent = HERO_CLASS_CATALOG[state.heroClass].name;
    this.classBtn.classList.toggle('is-locked-daily', isDaily);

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
    }

    // Tampons Sceaux actifs (affichés uniquement si au moins 1 Sceau est acquis)
    const sealsKey = state.seals.join(',');
    if (sealsKey !== this.renderedSealsKey) {
      this.renderedSealsKey = sealsKey;
      this.sealsStripEl.replaceChildren();
      if (state.seals.length === 0) {
        this.sealsStripEl.classList.add('is-hidden');
      } else {
        this.sealsStripEl.classList.remove('is-hidden');
        for (const id of state.seals) {
          const def = SEAL_CATALOG[id];
          const item = document.createElement('span');
          item.className = 'active-seal-tag';
          item.title = def.description;
          item.innerHTML = `<span class="seal-mini-svg">${Icons.seal(id)}</span><span>${def.shortTag}</span>`;
          this.sealsStripEl.appendChild(item);
        }
      }
    }

    // Jauges crans physiques PV (adapté à maxHp de la classe : 8, 9 ou 10)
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

    // Modale Pions mise à jour
    this.renderClassesList(state.heroClass, unlockedClasses, isDaily);

    // Overlay choix de Sceau entre étages
    this.renderSealDraftOverlay(state);

    // Overlay Game Over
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
        this.goNoteEl.textContent = `${HERO_CLASS_CATALOG[state.heroClass].name} · Record ${formatNumberFr(bestClassicScore)} pts`;
      }
    } else {
      this.gameOverOverlay.classList.add('is-hidden');
      this.shareBtn.textContent = 'Partager';
    }
  }
}
