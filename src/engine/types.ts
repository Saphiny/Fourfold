export type Direction = 'up' | 'down' | 'left' | 'right';

export type GameMode = 'classic' | 'daily';

/** Format attendu : YYYY-MM-DD en date locale */
export type DailySeed = string;

export type MonsterVariant = 'slime' | 'skeleton' | 'gargoyle';

export type TileKind =
  | 'hero'
  | 'monster'
  | 'potion'
  | 'shield'
  | 'gold'
  | 'trap'
  | 'bomb';

export type GridIndex = 0 | 1 | 2 | 3;

export interface GridPos {
  readonly row: GridIndex;
  readonly col: GridIndex;
}

export interface HeroTile {
  readonly id: string;
  readonly kind: 'hero';
  readonly value: number;
}

export interface MonsterTile {
  readonly id: string;
  readonly kind: 'monster';
  readonly value: number;
  readonly variant: MonsterVariant;
}

export interface PotionTile {
  readonly id: string;
  readonly kind: 'potion';
  readonly value: number;
}

export interface ShieldTile {
  readonly id: string;
  readonly kind: 'shield';
  readonly value: number;
}

export interface GoldTile {
  readonly id: string;
  readonly kind: 'gold';
  readonly value: number;
  readonly fromBomb?: boolean;
}

export interface TrapTile {
  readonly id: string;
  readonly kind: 'trap';
  readonly value: number;
  readonly active: boolean;
}

export interface BombTile {
  readonly id: string;
  readonly kind: 'bomb';
  readonly value: number;
}

export type Tile =
  | HeroTile
  | MonsterTile
  | PotionTile
  | ShieldTile
  | GoldTile
  | TrapTile
  | BombTile;

export type GridRow = [Tile, Tile, Tile, Tile];
export type BoardGrid = [GridRow, GridRow, GridRow, GridRow];

export interface GameStats {
  readonly monstersSlain: number;
  readonly goldCollected: number;
  readonly bombsDetonated: number;
  readonly trapsDisarmed: number;
  readonly maxComboReached: number;
  readonly damageTakenHp: number;
  readonly damageBlocked: number;
}

export interface GameState {
  readonly mode: GameMode;
  readonly seed: number;
  readonly dailySeed: DailySeed | null;
  readonly rngState: number;
  readonly nextTileSeq: number;
  readonly grid: BoardGrid;
  readonly heroPos: GridPos;
  readonly hp: number;
  readonly maxHp: number;
  readonly shield: number;
  readonly maxShield: number;
  readonly score: number;
  readonly combo: number;
  readonly comboGrace: number;
  readonly turn: number;
  readonly floor: number;
  readonly isGameOver: boolean;
  readonly stats: GameStats;
}

export type FloatingTone =
  | 'damage'
  | 'shield-block'
  | 'heal'
  | 'shield-gain'
  | 'gold'
  | 'score'
  | 'bomb'
  | 'trap-disarm'
  | 'combo-break';

export interface FloatingTextEvent {
  readonly row: GridIndex;
  readonly col: GridIndex;
  readonly text: string;
  readonly tone: FloatingTone;
}

export interface BombTransmutation {
  readonly pos: GridPos;
  readonly destroyedTile: MonsterTile | TrapTile;
  readonly goldTile: GoldTile;
}

export interface MoveResult {
  readonly valid: boolean;
  readonly direction: Direction;
  readonly state: GameState;
  readonly previousHeroPos: GridPos;
  readonly targetPos: GridPos | null;
  readonly resolvedTile: Tile | null;
  readonly spawnedTile: Tile | null;
  readonly spawnedPos: GridPos | null;
  readonly hpDelta: number;
  readonly shieldDelta: number;
  readonly damageAbsorbed: number;
  readonly scoreDelta: number;
  readonly comboBefore: number;
  readonly comboAfter: number;
  readonly floorBefore: number;
  readonly floorAfter: number;
  readonly triggeredScreenShake: boolean;
  readonly pityTriggered: boolean;
  readonly bombTransmutations: readonly BombTransmutation[];
  readonly floatingTexts: readonly FloatingTextEvent[];
}

export interface InitGameOptions {
  readonly mode?: GameMode;
  readonly seed?: number;
  readonly dailySeed?: DailySeed;
}

export const GRID_SIZE = 4 as const;
export const HERO_INITIAL_HP = 10 as const;
export const HERO_MAX_HP = 10 as const;
export const HERO_INITIAL_SHIELD = 0 as const;
export const HERO_MAX_SHIELD = 10 as const;
export const MAX_COMBO = 5 as const;
export const COMBO_GRACE_TURNS = 2 as const;
export const TURNS_PER_FLOOR = 15 as const;
