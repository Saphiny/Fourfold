export type Direction = 'up' | 'down' | 'left' | 'right';

export type GameMode = 'classic' | 'daily';

/** Format attendu : YYYY-MM-DD en date locale */
export type DailySeed = string;

export type HeroClassId = 'knight' | 'alchemist' | 'artificer';

export type SealId =
  | 'forge'
  | 'sapper'
  | 'thorns'
  | 'greed'
  | 'grace'
  | 'vampiric';

export type MonsterVariant = 'slime' | 'skeleton' | 'gargoyle' | 'guardian';

export type TileKind =
  | 'hero'
  | 'monster'
  | 'potion'
  | 'shield'
  | 'gold'
  | 'trap'
  | 'bomb'
  | 'chest'
  | 'altar'
  | 'stairs';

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
  readonly isGuardian?: boolean;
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

export interface ChestTile {
  readonly id: string;
  readonly kind: 'chest';
  readonly value: number;
  readonly trapped: boolean;
}

export interface AltarTile {
  readonly id: string;
  readonly kind: 'altar';
  readonly value: number;
}

export interface StairsTile {
  readonly id: string;
  readonly kind: 'stairs';
  readonly value: number;
}

export type Tile =
  | HeroTile
  | MonsterTile
  | PotionTile
  | ShieldTile
  | GoldTile
  | TrapTile
  | BombTile
  | ChestTile
  | AltarTile
  | StairsTile;

export type GridRow = [Tile, Tile, Tile, Tile];
export type BoardGrid = [GridRow, GridRow, GridRow, GridRow];

export interface GameStats {
  readonly monstersSlain: number;
  readonly guardiansSlain: number;
  readonly potionsDrunk: number;
  readonly goldCollected: number;
  readonly bombsDetonated: number;
  readonly maxBombHits: number;
  readonly trapsDisarmed: number;
  readonly chestsOpened: number;
  readonly altarsUsed: number;
  readonly swapsUsed: number;
  readonly maxComboReached: number;
  readonly damageTakenHp: number;
  readonly damageBlocked: number;
}

export interface GameState {
  readonly mode: GameMode;
  readonly heroClass: HeroClassId;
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
  readonly floorTurn: number;
  readonly stairsSpawnedOnFloor: boolean;
  readonly isGameOver: boolean;
  readonly heroCharge: number;
  readonly maxHeroCharge: number;
  readonly seals: readonly SealId[];
  readonly pendingSealChoices: readonly [SealId, SealId] | null;
  readonly lastGuardianFloor: number;
  readonly trapImmunityTurns: number;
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
  | 'combo-break'
  | 'guardian'
  | 'swap';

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
  readonly isSwap?: boolean;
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
  readonly heroClass?: HeroClassId;
  readonly seed?: number;
  readonly dailySeed?: DailySeed;
}

export interface SealDefinition {
  readonly id: SealId;
  readonly name: string;
  readonly shortTag: string;
  readonly description: string;
}

export interface HeroClassDefinition {
  readonly id: HeroClassId;
  readonly name: string;
  readonly maxHp: number;
  readonly startingCharge: number;
  readonly perkSummary: string;
  readonly unlockRule: string;
}

export const GRID_SIZE = 4 as const;
export const HERO_INITIAL_HP = 10 as const;
export const HERO_MAX_HP = 10 as const;
export const HERO_INITIAL_SHIELD = 0 as const;
export const HERO_MAX_SHIELD = 10 as const;
export const HERO_CHARGE_MAX = 10 as const;
export const MAX_SEALS = 3 as const;
export const MAX_COMBO = 5 as const;
export const COMBO_GRACE_TURNS = 2 as const;
export const TURNS_PER_FLOOR = 15 as const;

export const SEAL_CATALOG: Readonly<Record<SealId, SealDefinition>> = {
  forge: {
    id: 'forge',
    name: 'Sceau de Forge',
    shortTag: 'Forge',
    description: 'Vaincre un monstre sans perdre de PV octroie +1 Bouclier.',
  },
  sapper: {
    id: 'sapper',
    name: 'Sceau du Sapeur',
    shortTag: 'Sapeur',
    description: 'Bombes plus fréquentes et explosion étendue en carré 3×3.',
  },
  thorns: {
    id: 'thorns',
    name: 'Sceau d’Épines',
    shortTag: 'Épines',
    description: 'Désarmer un piège rétracté restaure +1 PV.',
  },
  greed: {
    id: 'greed',
    name: 'Sceau d’Avarice',
    shortTag: 'Avarice',
    description: 'L’Or rapporte +50 % de points, mais les nouveaux monstres ont +1.',
  },
  grace: {
    id: 'grace',
    name: 'Sceau de Survie',
    shortTag: 'Survie',
    description: 'La grâce du Combo passe de 2 à 3 tours.',
  },
  vampiric: {
    id: 'vampiric',
    name: 'Sceau de Sang',
    shortTag: 'Sang',
    description: 'Chaque descente d’étage restaure immédiatement +2 PV.',
  },
};

export const ALL_SEAL_IDS: readonly SealId[] = [
  'forge',
  'sapper',
  'thorns',
  'greed',
  'grace',
  'vampiric',
];

export const HERO_CLASS_CATALOG: Readonly<
  Record<HeroClassId, HeroClassDefinition>
> = {
  knight: {
    id: 'knight',
    name: 'Chevalier',
    maxHp: 10,
    startingCharge: 0,
    perkSummary: '10 PV max. Équilibré et endurant.',
    unlockRule: 'Disponible dès le départ',
  },
  alchemist: {
    id: 'alchemist',
    name: 'Alchimiste',
    maxHp: 8,
    startingCharge: 0,
    perkSummary: '8 PV max. Le soin excédentaire des Potions devient du Bouclier.',
    unlockRule: 'Boire 5 Potions en une seule partie',
  },
  artificer: {
    id: 'artificer',
    name: 'Artificier',
    maxHp: 9,
    startingCharge: HERO_CHARGE_MAX,
    perkSummary: '9 PV max. Permutation chargée, bombes accrues, 1er tour d’étage immunisé aux pièges.',
    unlockRule: 'Détruire 3 cibles avec une seule Bombe',
  },
};

export type AchievementId =
  | 'first_blood'
  | 'combo_master'
  | 'bomber_trio'
  | 'alchemist_brew'
  | 'guardian_bane'
  | 'deep_delver'
  | 'score_2500'
  | 'tactician'
  | 'blood_pact'
  | 'daily_challenger';

export interface AchievementDefinition {
  readonly id: AchievementId;
  readonly name: string;
  readonly description: string;
}

export const ACHIEVEMENT_CATALOG: Readonly<
  Record<AchievementId, AchievementDefinition>
> = {
  first_blood: {
    id: 'first_blood',
    name: 'Premier Sang',
    description: 'Vaincre votre premier monstre.',
  },
  combo_master: {
    id: 'combo_master',
    name: 'Cadence Parfaite',
    description: 'Atteindre un Combo ×5.',
  },
  bomber_trio: {
    id: 'bomber_trio',
    name: 'Artificier-né',
    description: 'Détruire 3 cibles avec une seule Bombe.',
  },
  alchemist_brew: {
    id: 'alchemist_brew',
    name: 'Maître des Fioles',
    description: 'Boire 5 Potions en une seule partie.',
  },
  guardian_bane: {
    id: 'guardian_bane',
    name: 'Tueur de Gardien',
    description: 'Vaincre un Gardien d’Étage.',
  },
  deep_delver: {
    id: 'deep_delver',
    name: 'Plongeur',
    description: 'Descendre jusqu’à l’Étage 4.',
  },
  score_2500: {
    id: 'score_2500',
    name: 'Collectionneur',
    description: 'Dépasser 2 500 points en une partie.',
  },
  tactician: {
    id: 'tactician',
    name: 'Passe-Muraille',
    description: 'Utiliser la Permutation tactique du Héros.',
  },
  blood_pact: {
    id: 'blood_pact',
    name: 'Pacte de Sang',
    description: 'Activer un Autel de Sang.',
  },
  daily_challenger: {
    id: 'daily_challenger',
    name: 'Rendez-vous Quotidien',
    description: 'Terminer un Défi du jour.',
  },
};

export const ALL_ACHIEVEMENT_IDS: readonly AchievementId[] = [
  'first_blood',
  'combo_master',
  'bomber_trio',
  'alchemist_brew',
  'guardian_bane',
  'deep_delver',
  'score_2500',
  'tactician',
  'blood_pact',
  'daily_challenger',
];

