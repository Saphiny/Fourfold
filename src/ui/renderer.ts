import {
  GRID_SIZE,
  type Direction,
  type FloatingTextEvent,
  type GameState,
  type GridIndex,
  type GridPos,
  type HeroClassId,
  type MoveResult,
  type Tile,
} from '../engine/types';
import { Icons } from './icons';

interface TileDomEntry {
  readonly mover: HTMLDivElement;
  readonly card: HTMLDivElement;
  readonly iconWrap: HTMLDivElement;
  readonly badgeEl: HTMLSpanElement;
  readonly chargeTrackEl: HTMLDivElement | null;
  readonly chargeFillEl: HTMLDivElement | null;
  tile: Tile;
  row: GridIndex;
  col: GridIndex;
}

const TILE_GAP_PX = 8;

function computeTranslateCss(row: GridIndex, col: GridIndex): string {
  const x = `calc(${col * 100}% + ${col * TILE_GAP_PX}px)`;
  const y = `calc(${row * 100}% + ${row * TILE_GAP_PX}px)`;
  return `translate3d(${x}, ${y}, 0)`;
}

function getTileVariantClass(tile: Tile): string {
  switch (tile.kind) {
    case 'hero':
      return 'tile-hero';
    case 'monster':
      if (tile.variant === 'guardian') return 'tile-monster tile-monster-guardian';
      if (tile.variant === 'slime') return 'tile-monster tile-monster-t1';
      if (tile.variant === 'skeleton') return 'tile-monster tile-monster-t2';
      return 'tile-monster tile-monster-t3';
    case 'potion':
      return 'tile-potion';
    case 'shield':
      return 'tile-shield';
    case 'gold':
      return 'tile-gold';
    case 'trap':
      return tile.active ? 'tile-trap tile-trap-active' : 'tile-trap tile-trap-idle';
    case 'bomb':
      return 'tile-bomb';
    case 'chest':
      return tile.trapped ? 'tile-chest tile-chest-trapped' : 'tile-chest';
    case 'altar':
      return 'tile-altar';
    case 'stairs':
      return 'tile-stairs';
  }
}

function getTileBadgeText(tile: Tile): string {
  if (tile.kind === 'hero' || tile.kind === 'bomb') {
    return '';
  }
  if (tile.kind === 'chest') {
    return '?';
  }
  if (tile.kind === 'altar') {
    return `-${tile.value}`;
  }
  if (tile.kind === 'stairs') {
    return `↓${tile.value}`;
  }
  return String(tile.value);
}

function getTileAriaLabel(tile: Tile, row: number, col: number): string {
  const pos = `Ligne ${row + 1}, Colonne ${col + 1}`;
  switch (tile.kind) {
    case 'hero':
      return `Héros (${pos})`;
    case 'monster': {
      const label =
        tile.variant === 'guardian'
          ? 'Gardien'
          : tile.variant === 'slime'
            ? 'Slime'
            : tile.variant === 'skeleton'
              ? 'Squelette'
              : 'Gargouille';
      return `${label} force ${tile.value} (${pos})`;
    }
    case 'potion':
      return `Potion +${tile.value} PV (${pos})`;
    case 'shield':
      return `Bouclier +${tile.value} (${pos})`;
    case 'gold':
      return `Or valeur ${tile.value} (${pos})`;
    case 'trap':
      return tile.active
        ? `Piège actif dégâts ${tile.value} (${pos})`
        : `Piège désarmé (${pos})`;
    case 'bomb':
      return `Bombe explosive (${pos})`;
    case 'chest':
      return `Coffre scellé (${pos})`;
    case 'altar':
      return `Autel de Sang -${tile.value} PV (${pos})`;
    case 'stairs':
      return `Escalier vers l’étage ${tile.value} (${pos})`;
  }
}

function isOrthogonalNeighbor(a: GridPos, b: GridPos): boolean {
  return Math.abs(a.row - b.row) + Math.abs(a.col - b.col) === 1;
}

/**
 * Moteur de rendu DOM/SVG de la grille 4x4 accéléré GPU (translate3d).
 * Esthétique physique gravée : chaque tuile porte uniquement sa silhouette pleine
 * et sa valeur en gras (en bas à droite), avec jauge de charge intégrée au Héros.
 */
export class BoardRenderer {
  private readonly boardFrame: HTMLDivElement;
  private readonly socketsLayer: HTMLDivElement;
  private readonly tilesLayer: HTMLDivElement;
  private readonly fxLayer: HTMLDivElement;
  private readonly tileMap = new Map<string, TileDomEntry>();
  private shakeTimer: number | null = null;
  private heroPressTimer: number | null = null;
  private swapArmed = false;
  private currentHeroClass: HeroClassId = 'knight';

  constructor(mountContainer: HTMLElement) {
    this.boardFrame = document.createElement('div');
    this.boardFrame.className = 'board-frame';
    this.boardFrame.id = 'game-board-frame';

    const stage = document.createElement('div');
    stage.className = 'board-stage';
    stage.id = 'game-board-stage';

    this.socketsLayer = document.createElement('div');
    this.socketsLayer.className = 'board-sockets';
    for (let i = 0; i < GRID_SIZE * GRID_SIZE; i++) {
      const socket = document.createElement('div');
      socket.className = 'board-socket';
      this.socketsLayer.appendChild(socket);
    }

    this.tilesLayer = document.createElement('div');
    this.tilesLayer.className = 'board-tiles-layer';

    this.fxLayer = document.createElement('div');
    this.fxLayer.className = 'board-fx-layer';

    stage.append(this.socketsLayer, this.tilesLayer, this.fxLayer);
    this.boardFrame.appendChild(stage);
    mountContainer.appendChild(this.boardFrame);
  }

  public getInteractiveElement(): HTMLElement {
    return this.boardFrame;
  }

  /** Enfonce ou relâche physiquement la tuile Héros (translateY(2px) + ombre courte) */
  public setHeroPressed(pressed: boolean): void {
    const heroEntry = this.tileMap.get('hero');
    if (!heroEntry) return;
    heroEntry.card.classList.toggle('is-pressed', pressed);
  }

  /** Active ou désactive le surlignage visuel du Mode Permutation */
  public setSwapArmed(armed: boolean): void {
    this.swapArmed = armed;
    this.boardFrame.classList.toggle('is-swap-armed', armed);
    const heroEntry = this.tileMap.get('hero');
    if (heroEntry) {
      heroEntry.card.classList.toggle('is-swap-armed', armed);
    }
  }

  private pulseHeroPress(): void {
    const heroEntry = this.tileMap.get('hero');
    if (!heroEntry) return;
    heroEntry.card.classList.add('is-pressed');
    if (this.heroPressTimer !== null) {
      window.clearTimeout(this.heroPressTimer);
    }
    this.heroPressTimer = window.setTimeout(() => {
      heroEntry.card.classList.remove('is-pressed');
      this.heroPressTimer = null;
    }, 95);
  }

  /** Réinitialise intégralement le plateau (nouvelle partie / relance < 0.5 s) */
  public renderInitial(state: GameState): void {
    this.tileMap.clear();
    this.tilesLayer.replaceChildren();
    this.fxLayer.replaceChildren();
    this.currentHeroClass = state.heroClass;
    this.setSwapArmed(false);
    this.syncDangerState(state);

    for (let r = 0; r < GRID_SIZE; r++) {
      for (let c = 0; c < GRID_SIZE; c++) {
        const row = r as GridIndex;
        const col = c as GridIndex;
        const tile = state.grid[row][col];
        const entry = this.createTileElement(
          tile,
          row,
          col,
          state,
          'initial',
        );
        this.tileMap.set(tile.id, entry);
        this.tilesLayer.appendChild(entry.mover);
      }
    }
  }

  /** Applique visuellement le résultat d'un coup ou d'une permutation */
  public applyMoveResult(result: MoveResult): void {
    if (!result.valid) {
      this.setHeroPressed(false);
      this.triggerHeroBump(result.direction);
      return;
    }

    const { state } = result;
    this.currentHeroClass = state.heroClass;
    this.syncDangerState(state);

    const nextById = new Map<
      string,
      { readonly tile: Tile; readonly row: GridIndex; readonly col: GridIndex }
    >();

    for (let r = 0; r < GRID_SIZE; r++) {
      for (let c = 0; c < GRID_SIZE; c++) {
        const row = r as GridIndex;
        const col = c as GridIndex;
        const tile = state.grid[row][col];
        nextById.set(tile.id, { tile, row, col });
      }
    }

    // 1. Tuiles consommées ou détruites
    for (const [id, entry] of this.tileMap.entries()) {
      if (!nextById.has(id)) {
        this.tileMap.delete(id);
        entry.mover.classList.add('is-exiting');
        entry.card.classList.add('is-consumed');
        window.setTimeout(() => {
          entry.mover.remove();
        }, 145);
      }
    }

    // 2. Glissement / permutation des tuiles existantes + apparition des nouvelles
    for (const [id, item] of nextById.entries()) {
      const existing = this.tileMap.get(id);
      if (existing) {
        this.updateExistingTile(existing, item.tile, item.row, item.col, state);
      } else {
        const mode =
          item.tile.kind === 'gold' && item.tile.fromBomb
            ? 'transmuted'
            : 'spawn';
        const created = this.createTileElement(
          item.tile,
          item.row,
          item.col,
          state,
          mode,
        );
        this.tileMap.set(id, created);
        this.tilesLayer.appendChild(created.mover);

        void created.mover.offsetWidth;
        created.mover.style.transition = '';
      }
    }

    this.pulseHeroPress();

    // 3. État visuel de défaite sur le Héros
    if (state.isGameOver) {
      const heroEntry = this.tileMap.get('hero');
      if (heroEntry) {
        heroEntry.card.classList.add('is-dead');
      }
    }

    // 4. Onde en croix sur explosion de Bombe
    if (
      !result.isSwap &&
      result.resolvedTile?.kind === 'bomb' &&
      result.targetPos !== null
    ) {
      this.spawnBombCrossEffect(result.targetPos);
    }

    // 5. Textes flottants imprimés
    this.spawnFloatingTexts(result.floatingTexts);

    // 6. Screen-shake (180ms) sur perte de PV, Bombe ou Autel
    if (result.triggeredScreenShake) {
      this.triggerScreenShake();
    }
  }

  private createTileElement(
    tile: Tile,
    row: GridIndex,
    col: GridIndex,
    state: GameState,
    appearMode: 'initial' | 'spawn' | 'transmuted',
  ): TileDomEntry {
    const mover = document.createElement('div');
    mover.className = `tile-mover ${tile.kind === 'hero' ? 'is-hero-mover' : ''}`;
    mover.dataset['tileId'] = tile.id;
    mover.dataset['row'] = String(row);
    mover.dataset['col'] = String(col);

    if (appearMode !== 'initial') {
      mover.style.transition = 'none';
    }
    mover.style.transform = computeTranslateCss(row, col);

    const card = document.createElement('div');
    const adjClass =
      tile.kind !== 'hero' && isOrthogonalNeighbor({ row, col }, state.heroPos)
        ? ' is-adjacent'
        : '';
    const animClass =
      appearMode === 'transmuted'
        ? ' is-transmuted'
        : ' is-spawning';
    const chargeReadyClass =
      tile.kind === 'hero' && state.heroCharge >= state.maxHeroCharge
        ? ' is-charge-ready'
        : '';
    card.className = `tile-card ${getTileVariantClass(tile)}${adjClass}${animClass}${chargeReadyClass}`;
    card.setAttribute('role', 'img');
    card.setAttribute('aria-label', getTileAriaLabel(tile, row, col));

    const iconWrap = document.createElement('div');
    iconWrap.className = 'tile-icon-wrap';
    iconWrap.innerHTML = Icons.forTile(tile, this.currentHeroClass);

    const badgeEl = document.createElement('span');
    badgeEl.className = 'tile-value-badge';
    badgeEl.textContent = getTileBadgeText(tile);

    let chargeTrackEl: HTMLDivElement | null = null;
    let chargeFillEl: HTMLDivElement | null = null;
    if (tile.kind === 'hero') {
      chargeTrackEl = document.createElement('div');
      chargeTrackEl.className = 'hero-charge-track';
      chargeFillEl = document.createElement('div');
      chargeFillEl.className = 'hero-charge-fill';
      const pct = Math.min(
        100,
        Math.round((state.heroCharge / state.maxHeroCharge) * 100),
      );
      chargeFillEl.style.width = `${pct}%`;
      chargeTrackEl.appendChild(chargeFillEl);
      card.append(iconWrap, badgeEl, chargeTrackEl);
    } else {
      card.append(iconWrap, badgeEl);
    }

    mover.appendChild(card);

    return {
      mover,
      card,
      iconWrap,
      badgeEl,
      chargeTrackEl,
      chargeFillEl,
      tile,
      row,
      col,
    };
  }

  private updateExistingTile(
    entry: TileDomEntry,
    nextTile: Tile,
    nextRow: GridIndex,
    nextCol: GridIndex,
    state: GameState,
  ): void {
    const prevTile = entry.tile;
    entry.mover.style.transition = '';
    entry.mover.style.transform = computeTranslateCss(nextRow, nextCol);
    entry.mover.dataset['row'] = String(nextRow);
    entry.mover.dataset['col'] = String(nextCol);

    const changedTrapState =
      prevTile.kind === 'trap' &&
      nextTile.kind === 'trap' &&
      prevTile.active !== nextTile.active;

    if (
      prevTile.kind !== nextTile.kind ||
      prevTile.value !== nextTile.value ||
      changedTrapState
    ) {
      entry.iconWrap.innerHTML = Icons.forTile(nextTile, this.currentHeroClass);
      entry.badgeEl.textContent = getTileBadgeText(nextTile);
    }

    if (nextTile.kind === 'hero' && entry.chargeFillEl) {
      const pct = Math.min(
        100,
        Math.round((state.heroCharge / state.maxHeroCharge) * 100),
      );
      entry.chargeFillEl.style.width = `${pct}%`;
    }

    const adjClass =
      nextTile.kind !== 'hero' &&
      isOrthogonalNeighbor({ row: nextRow, col: nextCol }, state.heroPos)
        ? ' is-adjacent'
        : '';
    const flipPulse = changedTrapState ? ' is-trap-flipped' : '';
    const preservePressed = entry.card.classList.contains('is-pressed')
      ? ' is-pressed'
      : '';
    const chargeReadyClass =
      nextTile.kind === 'hero' && state.heroCharge >= state.maxHeroCharge
        ? ' is-charge-ready'
        : '';
    const armedClass =
      nextTile.kind === 'hero' && this.swapArmed ? ' is-swap-armed' : '';

    entry.card.className = `tile-card ${getTileVariantClass(nextTile)}${adjClass}${flipPulse}${preservePressed}${chargeReadyClass}${armedClass}`;
    entry.card.setAttribute(
      'aria-label',
      getTileAriaLabel(nextTile, nextRow, nextCol),
    );

    entry.tile = nextTile;
    entry.row = nextRow;
    entry.col = nextCol;
  }

  private triggerHeroBump(direction: Direction): void {
    const heroEntry = this.tileMap.get('hero');
    if (!heroEntry) return;

    const cls = `bump-${direction}`;
    heroEntry.card.classList.remove(
      'bump-up',
      'bump-down',
      'bump-left',
      'bump-right',
    );
    void heroEntry.card.offsetWidth;
    heroEntry.card.classList.add(cls);
  }

  private syncDangerState(state: GameState): void {
    const inDanger = !state.isGameOver && state.hp <= 3;
    this.boardFrame.classList.toggle('is-danger', inDanger);
  }

  private triggerScreenShake(): void {
    this.boardFrame.classList.remove('is-shaking');
    void this.boardFrame.offsetWidth;
    this.boardFrame.classList.add('is-shaking');

    if (this.shakeTimer !== null) {
      window.clearTimeout(this.shakeTimer);
    }
    this.shakeTimer = window.setTimeout(() => {
      this.boardFrame.classList.remove('is-shaking');
      this.shakeTimer = null;
    }, 190);
  }

  private spawnBombCrossEffect(pos: GridPos): void {
    const flash = document.createElement('div');
    flash.className = 'bomb-blast-marker';
    flash.style.transform = computeTranslateCss(pos.row, pos.col);
    this.fxLayer.appendChild(flash);

    window.setTimeout(() => {
      flash.remove();
    }, 320);
  }

  private spawnFloatingTexts(events: readonly FloatingTextEvent[]): void {
    const stackCounts = new Map<string, number>();

    for (const ev of events) {
      const key = `${ev.row}:${ev.col}`;
      const count = stackCounts.get(key) ?? 0;
      stackCounts.set(key, count + 1);

      const anchor = document.createElement('div');
      anchor.className = 'float-anchor';
      anchor.style.transform = computeTranslateCss(ev.row, ev.col);

      const label = document.createElement('span');
      label.className = `float-text float-${ev.tone}`;
      label.style.setProperty('--stack-offset', `${count * -22}px`);
      label.textContent = ev.text;

      anchor.appendChild(label);
      this.fxLayer.appendChild(anchor);

      window.setTimeout(() => {
        anchor.remove();
      }, 1280);
    }
  }
}
