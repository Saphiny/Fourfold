import type { DeterministicRng } from './prng';
import type {
  BoardGrid,
  GridIndex,
  GridPos,
  GridRow,
  HeroTile,
  MonsterTile,
  MonsterVariant,
  PotionTile,
  ShieldTile,
  Tile,
  TileKind,
} from './types';

const CENTRAL_POSITIONS: readonly GridPos[] = [
  { row: 1, col: 1 },
  { row: 1, col: 2 },
  { row: 2, col: 1 },
  { row: 2, col: 2 },
];

/** Détermine la variante visuelle du monstre selon sa force exacte */
export function getMonsterVariant(value: number): MonsterVariant {
  if (value <= 4) {
    return 'slime';
  }
  if (value <= 7) {
    return 'skeleton';
  }
  return 'gargoyle';
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

/** Force d'un monstre : +0.6 en moyenne par étage, plafonnée à 12 */
export function rollMonsterValue(
  rng: DeterministicRng,
  floor: number,
  maxCap = 12,
): number {
  const floorBonus = Math.max(0, floor - 1) * 0.6;
  const raw = 2 + rng.next() * 3 + floorBonus;
  return clamp(Math.round(raw), 2, Math.min(12, maxCap));
}

/** Valeur d'une potion ou d'un bouclier : 2-5 de base, +0.3 par étage, plafonnée à 6 */
export function rollResourceValue(rng: DeterministicRng, floor: number): number {
  const floorBonus = Math.max(0, floor - 1) * 0.3;
  const raw = 2 + rng.next() * 3 + floorBonus;
  return clamp(Math.round(raw), 2, 6);
}

/** Crée une tuile typée d'une catégorie donnée */
export function createTileOfKind(
  rng: DeterministicRng,
  kind: Exclude<TileKind, 'hero'>,
  floor: number,
  id: string,
  maxMonsterValue = 12,
): Tile {
  switch (kind) {
    case 'monster': {
      const value = rollMonsterValue(rng, floor, maxMonsterValue);
      const tile: MonsterTile = {
        id,
        kind: 'monster',
        value,
        variant: getMonsterVariant(value),
      };
      return tile;
    }
    case 'potion': {
      const tile: PotionTile = {
        id,
        kind: 'potion',
        value: rollResourceValue(rng, floor),
      };
      return tile;
    }
    case 'shield': {
      const tile: ShieldTile = {
        id,
        kind: 'shield',
        value: rollResourceValue(rng, floor),
      };
      return tile;
    }
    case 'gold':
      return {
        id,
        kind: 'gold',
        value: rng.nextInt(2, 6),
      };
    case 'trap':
      return {
        id,
        kind: 'trap',
        value: rng.nextInt(3, 6),
        active: rng.next() < 0.5,
      };
    case 'bomb':
      return {
        id,
        kind: 'bomb',
        value: 0,
      };
  }
}

interface KindWeight {
  readonly kind: Exclude<TileKind, 'hero'>;
  readonly weight: number;
}

function getFloorWeights(floor: number): readonly KindWeight[] {
  const extraDanger = Math.min(8, Math.max(0, floor - 1));
  const monsterWeight = 38 + extraDanger;
  const trapWeight = Math.min(13, 9 + Math.floor((floor - 1) * 0.5));
  const goldWeight = 18;
  const potionWeight = 15;
  const shieldWeight = 15;
  const bombWeight = 5;

  return [
    { kind: 'monster', weight: monsterWeight },
    { kind: 'gold', weight: goldWeight },
    { kind: 'potion', weight: potionWeight },
    { kind: 'shield', weight: shieldWeight },
    { kind: 'trap', weight: trapWeight },
    { kind: 'bomb', weight: bombWeight },
  ];
}

function pickWeightedKind(
  rng: DeterministicRng,
  weights: readonly KindWeight[],
): Exclude<TileKind, 'hero'> {
  let total = 0;
  for (const item of weights) {
    total += item.weight;
  }
  let roll = rng.next() * total;
  for (const item of weights) {
    roll -= item.weight;
    if (roll <= 0) {
      return item.kind;
    }
  }
  return 'monster';
}

/**
 * Vérifie si le Pity System doit s'activer :
 * hp <= 3 et aucune Potion ni aucun Bouclier présent parmi les tuiles restantes.
 */
export function isPityConditionMet(
  tilesOnBoard: readonly Tile[],
  hp: number,
): boolean {
  if (hp > 3 || hp <= 0) {
    return false;
  }
  for (const tile of tilesOnBoard) {
    if (tile.kind === 'potion' || tile.kind === 'shield') {
      return false;
    }
  }
  return true;
}

/**
 * Génère la prochaine tuile à l'étage courant.
 * Si `pityActive` est vrai, exactement 65 % de chance de générer une Potion ou un Bouclier.
 */
export function spawnNextTile(
  rng: DeterministicRng,
  floor: number,
  id: string,
  pityActive: boolean,
  maxMonsterValue = 12,
): Tile {
  if (pityActive) {
    if (rng.next() < 0.65) {
      const recoveryKind = rng.next() < 0.5 ? 'potion' : 'shield';
      return createTileOfKind(rng, recoveryKind, floor, id, maxMonsterValue);
    }
    // Branche 35 % restante : exclut potion/bouclier pour respecter exactement 65 % au total
    const nonRecoveryWeights = getFloorWeights(floor).filter(
      (entry) => entry.kind !== 'potion' && entry.kind !== 'shield',
    );
    const kind = pickWeightedKind(rng, nonRecoveryWeights);
    return createTileOfKind(rng, kind, floor, id, maxMonsterValue);
  }

  const kind = pickWeightedKind(rng, getFloorWeights(floor));
  return createTileOfKind(rng, kind, floor, id, maxMonsterValue);
}

function isAroundHero(pos: GridPos, heroPos: GridPos): boolean {
  return (
    Math.abs(pos.row - heroPos.row) <= 1 && Math.abs(pos.col - heroPos.col) <= 1
  );
}

export interface InitialSpawnResult {
  readonly grid: BoardGrid;
  readonly heroPos: GridPos;
  readonly nextTileSeq: number;
}

/**
 * Génère la grille 4x4 initiale au tour 0 :
 * - Héros sur l'une des 4 cases centrales
 * - Au moins 1 Bouclier et 1 Potion
 * - Aucun Monstre > 4 autour du Héros
 */
export function spawnInitialBoard(
  rng: DeterministicRng,
  startSeq = 1,
): InitialSpawnResult {
  const heroPos = rng.pick(CENTRAL_POSITIONS);
  let seq = startSeq;

  const flatCells: Tile[] = [];
  const nonHeroIndices: number[] = [];

  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      const row = r as GridIndex;
      const col = c as GridIndex;
      if (row === heroPos.row && col === heroPos.col) {
        const heroTile: HeroTile = {
          id: 'hero',
          kind: 'hero',
          value: 0,
        };
        flatCells.push(heroTile);
      } else {
        const idx = flatCells.length;
        nonHeroIndices.push(idx);
        const cap = isAroundHero({ row, col }, heroPos) ? 4 : 12;
        const tile = spawnNextTile(rng, 1, `t-${seq++}`, false, cap);
        flatCells.push(tile);
      }
    }
  }

  // Garantie d'au moins 1 Potion sur la grille initiale
  const hasPotion = flatCells.some((t) => t.kind === 'potion');
  if (!hasPotion) {
    const candidates = nonHeroIndices.filter(
      (idx) => flatCells[idx]?.kind !== 'shield',
    );
    const chosenIdx = rng.pick(
      candidates.length > 0 ? candidates : nonHeroIndices,
    );
    flatCells[chosenIdx] = createTileOfKind(rng, 'potion', 1, `t-${seq++}`);
  }

  // Garantie d'au moins 1 Bouclier sur la grille initiale
  const hasShield = flatCells.some((t) => t.kind === 'shield');
  if (!hasShield) {
    const potionIndices = nonHeroIndices.filter(
      (idx) => flatCells[idx]?.kind === 'potion',
    );
    const protectedIdx =
      potionIndices.length === 1 ? potionIndices[0] : undefined;
    const candidates = nonHeroIndices.filter((idx) => idx !== protectedIdx);
    const chosenIdx = rng.pick(candidates);
    flatCells[chosenIdx] = createTileOfKind(rng, 'shield', 1, `t-${seq++}`);
  }

  const buildRow = (r: number): GridRow => {
    const t0 = flatCells[r * 4];
    const t1 = flatCells[r * 4 + 1];
    const t2 = flatCells[r * 4 + 2];
    const t3 = flatCells[r * 4 + 3];
    if (!t0 || !t1 || !t2 || !t3) {
      throw new Error('Grille 4x4 invalide lors de la génération initiale.');
    }
    return [t0, t1, t2, t3];
  };

  const grid: BoardGrid = [
    buildRow(0),
    buildRow(1),
    buildRow(2),
    buildRow(3),
  ];

  return {
    grid,
    heroPos,
    nextTileSeq: seq,
  };
}
