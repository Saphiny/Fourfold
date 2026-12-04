import { GRID_SIZE, type Direction, type GridIndex, type GridPos } from '../engine/types';

export interface InputCallbacks {
  readonly onDirection: (direction: Direction) => void;
  readonly onHeroTap: () => void;
  readonly onFirstGesture: () => void;
  readonly onPressStart?: () => void;
  readonly onPressEnd?: () => void;
  readonly onQuickRestart: () => void;
  readonly onCloseModal: () => void;
  readonly getHeroPos: () => GridPos;
  readonly isModalOpen: () => boolean;
  readonly isGameOver: () => boolean;
}

const SWIPE_THRESHOLD_PX = 24;
const TAP_MAX_DRIFT_PX = 14;

/**
 * Gestionnaire unifié des entrées :
 * - Swipe global sur tout l'écran (seuil strict 24px)
 * - Tap direct sur une case orthogonale adjacente au Héros
 * - Tap direct sur le Héros (ou touche Espace / E) pour armer la Permutation
 * - Clavier (Flèches + WASD + ZQSD, Entrée pour relance, Échap pour modale)
 */
export class InputController {
  private readonly root: HTMLElement;
  private readonly boardEl: HTMLElement;
  private readonly callbacks: InputCallbacks;

  private pointerActive = false;
  private activePointerId: number | null = null;
  private startX = 0;
  private startY = 0;
  private startedOnInteractiveUi = false;

  constructor(
    root: HTMLElement,
    boardEl: HTMLElement,
    callbacks: InputCallbacks,
  ) {
    this.root = root;
    this.boardEl = boardEl;
    this.callbacks = callbacks;
    this.bindEvents();
  }

  private isInteractiveControl(target: EventTarget | null): boolean {
    if (!(target instanceof Element)) {
      return false;
    }
    return Boolean(
      target.closest('button, a, [data-ui-interactive="true"], .modal-backdrop'),
    );
  }

  private bindEvents(): void {
    this.root.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerCancel);
    window.addEventListener('keydown', this.handleKeyDown);
  }

  public destroy(): void {
    this.root.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerCancel);
    window.removeEventListener('keydown', this.handleKeyDown);
  }

  private readonly handlePointerDown = (e: PointerEvent): void => {
    this.callbacks.onFirstGesture();

    if (e.button !== 0 && e.pointerType === 'mouse') {
      return;
    }

    this.startedOnInteractiveUi = this.isInteractiveControl(e.target);
    if (this.startedOnInteractiveUi) {
      this.pointerActive = false;
      return;
    }

    this.pointerActive = true;
    this.activePointerId = e.pointerId;
    this.startX = e.clientX;
    this.startY = e.clientY;
    if (!this.callbacks.isModalOpen() && !this.callbacks.isGameOver()) {
      this.callbacks.onPressStart?.();
    }
  };

  private readonly handlePointerUp = (e: PointerEvent): void => {
    if (!this.pointerActive || e.pointerId !== this.activePointerId) {
      return;
    }
    this.pointerActive = false;
    this.activePointerId = null;
    this.callbacks.onPressEnd?.();

    if (this.callbacks.isModalOpen() || this.callbacks.isGameOver()) {
      return;
    }

    const dx = e.clientX - this.startX;
    const dy = e.clientY - this.startY;
    const dist = Math.hypot(dx, dy);

    // 1. Swipe global >= 24px
    if (dist >= SWIPE_THRESHOLD_PX) {
      if (Math.abs(dx) >= Math.abs(dy)) {
        this.callbacks.onDirection(dx > 0 ? 'right' : 'left');
      } else {
        this.callbacks.onDirection(dy > 0 ? 'down' : 'up');
      }
      return;
    }

    // 2. Tap précis sur le Héros (Permutation) ou sur une case orthogonale adjacente
    if (dist <= TAP_MAX_DRIFT_PX) {
      const tappedCell = this.resolveBoardCellAt(e.clientX, e.clientY);
      if (!tappedCell) {
        return;
      }
      const hero = this.callbacks.getHeroPos();
      const dRow = tappedCell.row - hero.row;
      const dCol = tappedCell.col - hero.col;

      if (dRow === 0 && dCol === 0) {
        this.callbacks.onHeroTap();
        return;
      }

      if (Math.abs(dRow) + Math.abs(dCol) === 1) {
        if (dRow === -1) this.callbacks.onDirection('up');
        else if (dRow === 1) this.callbacks.onDirection('down');
        else if (dCol === -1) this.callbacks.onDirection('left');
        else if (dCol === 1) this.callbacks.onDirection('right');
      }
    }
  };

  private readonly handlePointerCancel = (): void => {
    this.pointerActive = false;
    this.activePointerId = null;
    this.callbacks.onPressEnd?.();
  };

  private resolveBoardCellAt(clientX: number, clientY: number): GridPos | null {
    const rect = this.boardEl.getBoundingClientRect();
    if (
      rect.width <= 0 ||
      rect.height <= 0 ||
      clientX < rect.left ||
      clientX > rect.right ||
      clientY < rect.top ||
      clientY > rect.bottom
    ) {
      return null;
    }

    const relX = (clientX - rect.left) / rect.width;
    const relY = (clientY - rect.top) / rect.height;
    const col = Math.min(GRID_SIZE - 1, Math.max(0, Math.floor(relX * GRID_SIZE))) as GridIndex;
    const row = Math.min(GRID_SIZE - 1, Math.max(0, Math.floor(relY * GRID_SIZE))) as GridIndex;

    return { row, col };
  }

  private readonly handleKeyDown = (e: KeyboardEvent): void => {
    this.callbacks.onFirstGesture();

    if (this.callbacks.isModalOpen()) {
      if (e.key === 'Escape') {
        e.preventDefault();
        this.callbacks.onCloseModal();
      }
      return;
    }

    if (this.callbacks.isGameOver()) {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        this.callbacks.onQuickRestart();
      }
      return;
    }

    const key = e.key.toLowerCase();
    const code = e.code;

    if (key === ' ' || key === 'e') {
      e.preventDefault();
      this.callbacks.onHeroTap();
      return;
    }

    let direction: Direction | null = null;
    if (key === 'arrowup' || key === 'w' || key === 'z' || code === 'KeyW') {
      direction = 'up';
    } else if (key === 'arrowdown' || key === 's' || code === 'KeyS') {
      direction = 'down';
    } else if (
      key === 'arrowleft' ||
      key === 'a' ||
      key === 'q' ||
      code === 'KeyA'
    ) {
      direction = 'left';
    } else if (key === 'arrowright' || key === 'd' || code === 'KeyD') {
      direction = 'right';
    }

    if (direction !== null) {
      e.preventDefault();
      this.callbacks.onDirection(direction);
    }
  };
}
