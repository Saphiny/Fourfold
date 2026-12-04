import {
  createRandomSeed,
  DeterministicRng,
  getDailySeedFromDate,
  seedFromDailyString,
} from './prng';
import {
  isPityConditionMet,
  rollSealChoices,
  spawnInitialBoard,
  spawnNextTile,
} from './spawner';
import {
  COMBO_GRACE_TURNS,
  GRID_SIZE,
  HERO_CHARGE_MAX,
  HERO_CLASS_CATALOG,
  HERO_INITIAL_SHIELD,
  HERO_MAX_SHIELD,
  MAX_COMBO,
  MAX_SEALS,
  TURNS_PER_FLOOR,
  type BoardGrid,
  type BombTransmutation,
  type Direction,
  type FloatingTextEvent,
  type GameState,
  type GoldTile,
  type GridIndex,
  type GridPos,
  type GridRow,
  type InitGameOptions,
  type MoveResult,
  type SealId,
  type Tile,
} from './types';

const DIRECTION_DELTAS: Record<
  Direction,
  { readonly dr: -1 | 0 | 1; readonly dc: -1 | 0 | 1 }
> = {
  up: { dr: -1, dc: 0 },
  down: { dr: 1, dc: 0 },
  left: { dr: 0, dc: -1 },
  right: { dr: 0, dc: 1 },
};

const ORTHOGONAL_OFFSETS: readonly {
  readonly dr: -1 | 0 | 1;
  readonly dc: -1 | 0 | 1;
}[] = [
  { dr: -1, dc: 0 },
  { dr: 1, dc: 0 },
  { dr: 0, dc: -1 },
  { dr: 0, dc: 1 },
];

const DIAGONAL_OFFSETS: readonly {
  readonly dr: -1 | 0 | 1;
  readonly dc: -1 | 0 | 1;
}[] = [
  { dr: -1, dc: -1 },
  { dr: -1, dc: 1 },
  { dr: 1, dc: -1 },
  { dr: 1, dc: 1 },
];

export function isValidIndex(n: number): n is GridIndex {
  return Number.isInteger(n) && n >= 0 && n < GRID_SIZE;
}

export function getTileAt(
  grid: BoardGrid,
  row: GridIndex,
  col: GridIndex,
): Tile {
  return grid[row][col];
}

export function cloneGrid(grid: BoardGrid): [
  [Tile, Tile, Tile, Tile],
  [Tile, Tile, Tile, Tile],
  [Tile, Tile, Tile, Tile],
  [Tile, Tile, Tile, Tile],
] {
  return [
    [...grid[0]] as GridRow,
    [...grid[1]] as GridRow,
    [...grid[2]] as GridRow,
    [...grid[3]] as GridRow,
  ];
}

export function computeFloor(turn: number): number {
  return Math.floor(turn / TURNS_PER_FLOOR) + 1;
}

function hasSeal(seals: readonly SealId[], id: SealId): boolean {
  return seals.includes(id);
}

function getGraceTurns(seals: readonly SealId[]): number {
  return hasSeal(seals, 'grace') ? COMBO_GRACE_TURNS + 1 : COMBO_GRACE_TURNS;
}

/** Restaure exactement l'état uint32 du PRNG sans réinitialisation de graine */
function restoreRng(rngState: number): DeterministicRng {
  return DeterministicRng.fromState(rngState);
}

/** Initialise une nouvelle partie Classique ou Défi du Jour */
export function createInitialGameState(
  options: InitGameOptions = {},
): GameState {
  const mode = options.mode ?? 'classic';
  // En Défi du Jour, tout le monde joue le Chevalier pour une équité parfaite
  const heroClass = mode === 'daily' ? 'knight' : (options.heroClass ?? 'knight');
  const classDef = HERO_CLASS_CATALOG[heroClass];

  const dailySeed =
    mode === 'daily' ? (options.dailySeed ?? getDailySeedFromDate()) : null;
  const seed =
    mode === 'daily' && dailySeed !== null
      ? seedFromDailyString(dailySeed)
      : (options.seed ?? createRandomSeed());

  const rng = new DeterministicRng(seed);
  const { grid, heroPos, nextTileSeq } = spawnInitialBoard(rng, 1, heroClass);

  return {
    mode,
    heroClass,
    seed,
    dailySeed,
    rngState: rng.getState(),
    nextTileSeq,
    grid,
    heroPos,
    hp: classDef.maxHp,
    maxHp: classDef.maxHp,
    shield: HERO_INITIAL_SHIELD,
    maxShield: HERO_MAX_SHIELD,
    score: 0,
    combo: 1,
    comboGrace: 0,
    turn: 0,
    floor: 1,
    floorTurn: 0,
    stairsSpawnedOnFloor: false,
    isGameOver: false,
    heroCharge: classDef.startingCharge,
    maxHeroCharge: HERO_CHARGE_MAX,
    seals: [],
    pendingSealChoices: null,
    lastGuardianFloor: 0,
    trapImmunityTurns: heroClass === 'artificer' ? 1 : 0,
    stats: {
      monstersSlain: 0,
      guardiansSlain: 0,
      potionsDrunk: 0,
      goldCollected: 0,
      bombsDetonated: 0,
      maxBombHits: 0,
      trapsDisarmed: 0,
      chestsOpened: 0,
      altarsUsed: 0,
      swapsUsed: 0,
      maxComboReached: 1,
      damageTakenHp: 0,
      damageBlocked: 0,
    },
  };
}

function decayPassiveCombo(
  combo: number,
  comboGrace: number,
): { readonly combo: number; readonly comboGrace: number } {
  if (combo <= 1) {
    return { combo: 1, comboGrace: 0 };
  }
  const nextGrace = comboGrace - 1;
  if (nextGrace <= 0) {
    return { combo: 1, comboGrace: 0 };
  }
  return { combo, comboGrace: nextGrace };
}

function buildInvalidMoveResult(
  state: GameState,
  direction: Direction,
  isSwap = false,
): MoveResult {
  return {
    valid: false,
    direction,
    isSwap,
    state,
    previousHeroPos: state.heroPos,
    targetPos: null,
    resolvedTile: null,
    spawnedTile: null,
    spawnedPos: null,
    hpDelta: 0,
    shieldDelta: 0,
    damageAbsorbed: 0,
    scoreDelta: 0,
    comboBefore: state.combo,
    comboAfter: state.combo,
    floorBefore: state.floor,
    floorAfter: state.floor,
    triggeredScreenShake: false,
    pityTriggered: false,
    bombTransmutations: [],
    floatingTexts: [],
  };
}

/** Applique le choix d'un Sceau passif entre deux étages */
export function chooseSeal(state: GameState, sealId: SealId): GameState {
  if (
    state.isGameOver ||
    state.pendingSealChoices === null ||
    !state.pendingSealChoices.includes(sealId) ||
    state.seals.includes(sealId)
  ) {
    return state;
  }

  return {
    ...state,
    seals: [...state.seals, sealId],
    pendingSealChoices: null,
  };
}

/**
 * Action tactique en tapant sur le Héros (lorsque heroCharge >= maxHeroCharge) :
 * Permute le Héros avec une tuile orthogonale adjacente SANS la déclencher
 * et sans faire coulisser la traîne. Consomme la charge complète.
 */
export function applyHeroSwap(
  state: GameState,
  direction: Direction,
): MoveResult {
  if (
    state.isGameOver ||
    state.pendingSealChoices !== null ||
    state.heroCharge < state.maxHeroCharge
  ) {
    return buildInvalidMoveResult(state, direction, true);
  }

  const prevPos = state.heroPos;
  const delta = DIRECTION_DELTAS[direction];
  const rawRow = prevPos.row + delta.dr;
  const rawCol = prevPos.col + delta.dc;

  if (!isValidIndex(rawRow) || !isValidIndex(rawCol)) {
    return buildInvalidMoveResult(state, direction, true);
  }

  const targetPos: GridPos = { row: rawRow, col: rawCol };
  const grid = cloneGrid(state.grid);
  const heroTile = getTileAt(grid, prevPos.row, prevPos.col);
  const targetTile = getTileAt(grid, targetPos.row, targetPos.col);

  grid[targetPos.row][targetPos.col] = heroTile;
  grid[prevPos.row][prevPos.col] = targetTile;

  const nextState: GameState = {
    ...state,
    grid,
    heroPos: targetPos,
    heroCharge: 0,
    stats: {
      ...state.stats,
      swapsUsed: state.stats.swapsUsed + 1,
    },
  };

  return {
    valid: true,
    direction,
    isSwap: true,
    state: nextState,
    previousHeroPos: prevPos,
    targetPos,
    resolvedTile: targetTile,
    spawnedTile: null,
    spawnedPos: null,
    hpDelta: 0,
    shieldDelta: 0,
    damageAbsorbed: 0,
    scoreDelta: 0,
    comboBefore: state.combo,
    comboAfter: state.combo,
    floorBefore: state.floor,
    floorAfter: state.floor,
    triggeredScreenShake: false,
    pityTriggered: false,
    bombTransmutations: [],
    floatingTexts: [
      {
        row: targetPos.row,
        col: targetPos.col,
        text: 'PERMUTÉ',
        tone: 'swap',
      },
    ],
  };
}

/** Désarme tous les pièges actifs présents sur la grille (récompense de Gardien) */
function disarmAllTrapsOnGrid(grid: BoardGrid): void {
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const row = r as GridIndex;
      const col = c as GridIndex;
      const tile = grid[row][col];
      if (tile.kind === 'trap' && tile.active) {
        grid[row][col] = { ...tile, active: false };
      }
    }
  }
}

/**
 * Applique un coup orthogonal atomique selon les 4 étapes exactes :
 * 1. Résolution de la tuile cible
 * 2. Vérification de survie (hp <= 0 => fin immédiate)
 * 3. Glissement directionnel de la traîne + génération sur la bordure libérée
 * 4. Effets de fin de tour (turn++, inversion des pièges, recalcul de floor, sceaux)
 */
export function applyMove(state: GameState, direction: Direction): MoveResult {
  const previousHeroPos = state.heroPos;

  if (state.isGameOver || state.pendingSealChoices !== null) {
    return buildInvalidMoveResult(state, direction);
  }

  const delta = DIRECTION_DELTAS[direction];
  const rawTargetRow = previousHeroPos.row + delta.dr;
  const rawTargetCol = previousHeroPos.col + delta.dc;

  // Hors grille : mouvement ignoré, le tour n'avance pas
  if (!isValidIndex(rawTargetRow) || !isValidIndex(rawTargetCol)) {
    return buildInvalidMoveResult(state, direction);
  }

  const targetRow: GridIndex = rawTargetRow;
  const targetCol: GridIndex = rawTargetCol;
  const targetPos: GridPos = { row: targetRow, col: targetCol };

  const grid = cloneGrid(state.grid);
  const rng = restoreRng(state.rngState);
  const resolvedTile = getTileAt(grid, targetRow, targetCol);
  const graceTurns = getGraceTurns(state.seals);

  let hp = state.hp;
  let shield = state.shield;
  let score = state.score;
  let combo = state.combo;
  let comboGrace = state.comboGrace;
  let nextTileSeq = state.nextTileSeq;
  let damageAbsorbed = 0;
  let triggeredScreenShake = false;
  let guardianDefeated = false;
  let descendedStairs = false;

  const stats = { ...state.stats };
  const bombTransmutations: BombTransmutation[] = [];
  const floatingTexts: FloatingTextEvent[] = [];

  // ---------------------------------------------------------------------------
  // ÉTAPE 1 : Résolution de la tuile cible
  // ---------------------------------------------------------------------------
  switch (resolvedTile.kind) {
    case 'monster': {
      const dmg = resolvedTile.value;
      const absorbed = Math.min(shield, dmg);
      const hpLoss = dmg - absorbed;

      shield -= absorbed;
      hp = Math.max(0, hp - hpLoss);
      damageAbsorbed = absorbed;
      stats.damageBlocked += absorbed;
      stats.damageTakenHp += hpLoss;

      if (hpLoss > 0) {
        triggeredScreenShake = true;
        combo = 1;
        comboGrace = 0;
        floatingTexts.push({
          row: targetRow,
          col: targetCol,
          text: `-${hpLoss} PV`,
          tone: 'damage',
        });
      } else if (absorbed > 0) {
        floatingTexts.push({
          row: targetRow,
          col: targetCol,
          text: `-${absorbed} BOUCLIER`,
          tone: 'shield-block',
        });
      }

      if (hp > 0) {
        stats.monstersSlain += 1;
        const mult = resolvedTile.isGuardian ? 25 : 10;
        const points = dmg * mult * combo;
        score += points;

        if (resolvedTile.isGuardian) {
          guardianDefeated = true;
          stats.guardiansSlain += 1;
          shield = Math.min(state.maxShield, shield + 3);
          floatingTexts.push({
            row: targetRow,
            col: targetCol,
            text: `GARDIEN +${points}`,
            tone: 'guardian',
          });
        } else {
          floatingTexts.push({
            row: targetRow,
            col: targetCol,
            text: `+${points}`,
            tone: 'score',
          });
        }

        if (hpLoss === 0) {
          combo = Math.min(MAX_COMBO, combo + 1);
          comboGrace = graceTurns;
          stats.maxComboReached = Math.max(stats.maxComboReached, combo);

          // Sceau de Forge : +1 Bouclier si vaincu sans perte de PV
          if (hasSeal(state.seals, 'forge') && shield < state.maxShield) {
            shield = Math.min(state.maxShield, shield + 1);
            floatingTexts.push({
              row: targetRow,
              col: targetCol,
              text: '+1 FORGE',
              tone: 'shield-gain',
            });
          }
        }
      }
      break;
    }

    case 'potion': {
      const val = resolvedTile.value;
      stats.potionsDrunk += 1;
      if (hp >= state.maxHp) {
        // Alchimiste : le soin excédentaire devient du Bouclier
        if (state.heroClass === 'alchemist' && shield < state.maxShield) {
          const shieldGain = Math.min(state.maxShield, shield + val) - shield;
          shield += shieldGain;
          floatingTexts.push({
            row: targetRow,
            col: targetCol,
            text: `+${shieldGain} ALCHIMIE`,
            tone: 'shield-gain',
          });
        } else {
          score += 10;
          floatingTexts.push({
            row: targetRow,
            col: targetCol,
            text: '+10 MAX',
            tone: 'score',
          });
        }
      } else {
        const gained = Math.min(state.maxHp, hp + val) - hp;
        hp += gained;
        floatingTexts.push({
          row: targetRow,
          col: targetCol,
          text: `+${gained} PV`,
          tone: 'heal',
        });

        const overflow = val - gained;
        if (
          state.heroClass === 'alchemist' &&
          overflow > 0 &&
          shield < state.maxShield
        ) {
          const shieldGain =
            Math.min(state.maxShield, shield + overflow) - shield;
          shield += shieldGain;
          floatingTexts.push({
            row: targetRow,
            col: targetCol,
            text: `+${shieldGain} ALCHIMIE`,
            tone: 'shield-gain',
          });
        }
      }
      const decayed = decayPassiveCombo(combo, comboGrace);
      combo = decayed.combo;
      comboGrace = decayed.comboGrace;
      break;
    }

    case 'shield': {
      const val = resolvedTile.value;
      if (shield >= state.maxShield) {
        score += 10;
        floatingTexts.push({
          row: targetRow,
          col: targetCol,
          text: '+10 MAX',
          tone: 'score',
        });
      } else {
        const gained = Math.min(state.maxShield, shield + val) - shield;
        shield += gained;
        floatingTexts.push({
          row: targetRow,
          col: targetCol,
          text: `+${gained} BOUCLIER`,
          tone: 'shield-gain',
        });
      }
      const decayed = decayPassiveCombo(combo, comboGrace);
      combo = decayed.combo;
      comboGrace = decayed.comboGrace;
      break;
    }

    case 'gold': {
      const val = resolvedTile.value;
      const basePoints = val * 15 * combo;
      const points = hasSeal(state.seals, 'greed')
        ? Math.round(basePoints * 1.5)
        : basePoints;
      score += points;
      stats.goldCollected += val;
      floatingTexts.push({
        row: targetRow,
        col: targetCol,
        text: `+${points}`,
        tone: 'gold',
      });

      combo = Math.min(MAX_COMBO, combo + 1);
      comboGrace = graceTurns;
      stats.maxComboReached = Math.max(stats.maxComboReached, combo);
      break;
    }

    case 'trap': {
      const dmg = resolvedTile.value;
      const immuneToTrap = state.trapImmunityTurns > 0;
      if (resolvedTile.active && !immuneToTrap) {
        const absorbed = Math.min(shield, dmg);
        const hpLoss = dmg - absorbed;
        shield -= absorbed;
        hp = Math.max(0, hp - hpLoss);
        damageAbsorbed = absorbed;
        stats.damageBlocked += absorbed;
        stats.damageTakenHp += hpLoss;

        // Le piège actif brise systématiquement le combo
        combo = 1;
        comboGrace = 0;

        if (hpLoss > 0) {
          triggeredScreenShake = true;
          floatingTexts.push({
            row: targetRow,
            col: targetCol,
            text: `-${hpLoss} PV`,
            tone: 'damage',
          });
        } else {
          floatingTexts.push({
            row: targetRow,
            col: targetCol,
            text: `-${absorbed} BOUCLIER`,
            tone: 'shield-block',
          });
        }
      } else {
        score += 25;
        stats.trapsDisarmed += 1;
        floatingTexts.push({
          row: targetRow,
          col: targetCol,
          text: immuneToTrap && resolvedTile.active ? 'ESQUIVÉ +25' : '+25',
          tone: 'trap-disarm',
        });

        // Sceau d'Épines : désarmer un piège rétracté soigne +1 PV
        if (hasSeal(state.seals, 'thorns') && hp < state.maxHp) {
          hp = Math.min(state.maxHp, hp + 1);
          floatingTexts.push({
            row: targetRow,
            col: targetCol,
            text: '+1 ÉPINES',
            tone: 'heal',
          });
        }

        const decayed = decayPassiveCombo(combo, comboGrace);
        combo = decayed.combo;
        comboGrace = decayed.comboGrace;
      }
      break;
    }

    case 'bomb': {
      triggeredScreenShake = true;
      stats.bombsDetonated += 1;

      const blastOffsets = hasSeal(state.seals, 'sapper')
        ? [...ORTHOGONAL_OFFSETS, ...DIAGONAL_OFFSETS]
        : ORTHOGONAL_OFFSETS;

      let convertedSum = 0;
      let hitCount = 0;
      for (const offset of blastOffsets) {
        const nr = targetRow + offset.dr;
        const nc = targetCol + offset.dc;
        if (!isValidIndex(nr) || !isValidIndex(nc)) {
          continue;
        }
        const neighbor = getTileAt(grid, nr, nc);
        if (neighbor.kind === 'monster' || neighbor.kind === 'trap') {
          const goldTile: GoldTile = {
            id: `t-${nextTileSeq++}`,
            kind: 'gold',
            value: neighbor.value,
            fromBomb: true,
          };
          grid[nr][nc] = goldTile;
          convertedSum += neighbor.value;
          hitCount += 1;
          bombTransmutations.push({
            pos: { row: nr, col: nc },
            destroyedTile: neighbor,
            goldTile,
          });
          if (neighbor.kind === 'monster') {
            stats.monstersSlain += 1;
            if (neighbor.isGuardian) {
              guardianDefeated = true;
              stats.guardiansSlain += 1;
              shield = Math.min(state.maxShield, shield + 3);
            }
          } else {
            stats.trapsDisarmed += 1;
          }
        }
      }

      stats.maxBombHits = Math.max(stats.maxBombHits, hitCount);
      const bombPoints = (30 + convertedSum * 10) * combo;
      score += bombPoints;
      floatingTexts.push({
        row: targetRow,
        col: targetCol,
        text: `BOUM ! +${bombPoints}`,
        tone: 'bomb',
      });

      combo = Math.min(MAX_COMBO, combo + 1);
      comboGrace = graceTurns;
      stats.maxComboReached = Math.max(stats.maxComboReached, combo);
      break;
    }

    case 'chest': {
      const val = resolvedTile.value;
      stats.chestsOpened += 1;
      if (resolvedTile.trapped) {
        // Embuscade Mimic
        const absorbed = Math.min(shield, val);
        const hpLoss = val - absorbed;
        shield -= absorbed;
        hp = Math.max(0, hp - hpLoss);
        damageAbsorbed = absorbed;
        stats.damageBlocked += absorbed;
        stats.damageTakenHp += hpLoss;

        if (hpLoss > 0) {
          triggeredScreenShake = true;
          combo = 1;
          comboGrace = 0;
          floatingTexts.push({
            row: targetRow,
            col: targetCol,
            text: `MIMIC -${hpLoss} PV`,
            tone: 'damage',
          });
        } else {
          floatingTexts.push({
            row: targetRow,
            col: targetCol,
            text: `MIMIC -${absorbed}`,
            tone: 'shield-block',
          });
        }

        if (hp > 0) {
          const points = val * 15 * combo;
          score += points;
          floatingTexts.push({
            row: targetRow,
            col: targetCol,
            text: `+${points}`,
            tone: 'gold',
          });
        }
      } else {
        // Trésor scellé : gros score + soin/bouclier + combo
        const points = val * 20 * combo;
        score += points;
        floatingTexts.push({
          row: targetRow,
          col: targetCol,
          text: `TRÉSOR +${points}`,
          tone: 'gold',
        });
        if (hp < state.maxHp) {
          const gained = Math.min(state.maxHp, hp + 2) - hp;
          hp += gained;
          floatingTexts.push({
            row: targetRow,
            col: targetCol,
            text: `+${gained} PV`,
            tone: 'heal',
          });
        } else if (shield < state.maxShield) {
          const gained = Math.min(state.maxShield, shield + 2) - shield;
          shield += gained;
          floatingTexts.push({
            row: targetRow,
            col: targetCol,
            text: `+${gained} BOUCLIER`,
            tone: 'shield-gain',
          });
        }
        combo = Math.min(MAX_COMBO, combo + 1);
        comboGrace = graceTurns;
        stats.maxComboReached = Math.max(stats.maxComboReached, combo);
      }
      break;
    }

    case 'altar': {
      // Autel de Sang : sacrifie 2 PV (ignore le Bouclier) et transmute les Monstres de la ligne en Or
      const cost = resolvedTile.value;
      hp = Math.max(0, hp - cost);
      stats.damageTakenHp += cost;
      stats.altarsUsed += 1;
      triggeredScreenShake = true;
      floatingTexts.push({
        row: targetRow,
        col: targetCol,
        text: `-${cost} PV`,
        tone: 'damage',
      });

      if (hp > 0) {
        let converted = 0;
        for (let c = 0; c < GRID_SIZE; c++) {
          const col = c as GridIndex;
          if (col === targetCol) continue;
          const cell = getTileAt(grid, targetRow, col);
          if (cell.kind === 'monster') {
            const goldTile: GoldTile = {
              id: `t-${nextTileSeq++}`,
              kind: 'gold',
              value: cell.value,
              fromBomb: true,
            };
            grid[targetRow][col] = goldTile;
            converted += 1;
            stats.monstersSlain += 1;
            if (cell.isGuardian) {
              guardianDefeated = true;
              stats.guardiansSlain += 1;
              shield = Math.min(state.maxShield, shield + 3);
            }
          }
        }
        const altarPoints = (50 + converted * 20) * combo;
        score += altarPoints;
        floatingTexts.push({
          row: targetRow,
          col: targetCol,
          text: `AUTEL +${altarPoints}`,
          tone: 'gold',
        });
      }
      break;
    }

    case 'stairs': {
      descendedStairs = true;
      const bonus = 50 * combo;
      score += bonus;
      floatingTexts.push({
        row: targetRow,
        col: targetCol,
        text: `ÉTAGE ${state.floor + 1} · +${bonus}`,
        tone: 'guardian',
      });
      break;
    }

    case 'hero':
      break;
  }

  // ---------------------------------------------------------------------------
  // ÉTAPE 2 : Vérification de survie (fin de partie immédiate si hp <= 0)
  // ---------------------------------------------------------------------------
  if (hp <= 0) {
    const deadState: GameState = {
      ...state,
      rngState: rng.getState(),
      nextTileSeq,
      grid,
      hp: 0,
      shield,
      score,
      combo: 1,
      comboGrace: 0,
      isGameOver: true,
      stats,
    };

    return {
      valid: true,
      direction,
      state: deadState,
      previousHeroPos,
      targetPos,
      resolvedTile,
      spawnedTile: null,
      spawnedPos: null,
      hpDelta: -state.hp,
      shieldDelta: shield - state.shield,
      damageAbsorbed,
      scoreDelta: score - state.score,
      comboBefore: state.combo,
      comboAfter: 1,
      floorBefore: state.floor,
      floorAfter: state.floor,
      triggeredScreenShake: true,
      pityTriggered: false,
      bombTransmutations,
      floatingTexts,
    };
  }

  // ---------------------------------------------------------------------------
  // ÉTAPE 3 : Glissement directionnel de la traîne + génération sur bordure
  // ---------------------------------------------------------------------------
  const heroRow = previousHeroPos.row;
  const heroCol = previousHeroPos.col;
  const heroTile = getTileAt(grid, heroRow, heroCol);

  grid[targetRow][targetCol] = heroTile;

  let spawnedPos: GridPos;

  switch (direction) {
    case 'right': {
      for (let c = heroCol - 1; c >= 0; c--) {
        const fromCol = c as GridIndex;
        const toCol = (c + 1) as GridIndex;
        grid[heroRow][toCol] = grid[heroRow][fromCol];
      }
      spawnedPos = { row: heroRow, col: 0 };
      break;
    }
    case 'left': {
      for (let c = heroCol + 1; c < GRID_SIZE; c++) {
        const fromCol = c as GridIndex;
        const toCol = (c - 1) as GridIndex;
        grid[heroRow][toCol] = grid[heroRow][fromCol];
      }
      spawnedPos = { row: heroRow, col: 3 };
      break;
    }
    case 'down': {
      for (let r = heroRow - 1; r >= 0; r--) {
        const fromRow = r as GridIndex;
        const toRow = (r + 1) as GridIndex;
        grid[toRow][heroCol] = grid[fromRow][heroCol];
      }
      spawnedPos = { row: 0, col: heroCol };
      break;
    }
    case 'up': {
      for (let r = heroRow + 1; r < GRID_SIZE; r++) {
        const fromRow = r as GridIndex;
        const toRow = (r - 1) as GridIndex;
        grid[toRow][heroCol] = grid[fromRow][heroCol];
      }
      spawnedPos = { row: 3, col: heroCol };
      break;
    }
  }

  const nextTurn = state.turn + 1;
  const nextFloor = descendedStairs ? state.floor + 1 : state.floor;
  const floorChanged = descendedStairs;
  const nextFloorTurn = descendedStairs ? 0 : state.floorTurn + 1;

  // Après 15 tours à l'étage courant, un Escalier apparaît dans les tuiles
  const shouldSpawnStairs =
    !descendedStairs &&
    !state.stairsSpawnedOnFloor &&
    nextFloorTurn >= TURNS_PER_FLOOR;
  const nextStairsSpawnedOnFloor = descendedStairs
    ? false
    : state.stairsSpawnedOnFloor || shouldSpawnStairs;

  // Vérifie si le Gardien d'Étage doit apparaître (1 par étage pair : 2, 4, 6...)
  const shouldSpawnGuardian =
    !shouldSpawnStairs &&
    nextFloor >= 2 &&
    nextFloor % 2 === 0 &&
    nextFloor > state.lastGuardianFloor;
  const nextLastGuardianFloor = shouldSpawnGuardian
    ? nextFloor
    : state.lastGuardianFloor;

  // Collecte les 15 tuiles déjà en place
  const remainingTiles: Tile[] = [];
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      if (r === spawnedPos.row && c === spawnedPos.col) {
        continue;
      }
      remainingTiles.push(grid[r as GridIndex][c as GridIndex]);
    }
  }

  const pityTriggered =
    !shouldSpawnStairs &&
    !shouldSpawnGuardian &&
    isPityConditionMet(remainingTiles, hp);
  const spawnedTile = spawnNextTile(
    rng,
    nextFloor,
    `t-${nextTileSeq++}`,
    pityTriggered,
    12,
    {
      seals: state.seals,
      heroClass: state.heroClass,
      forceStairs: shouldSpawnStairs,
      forceGuardian: shouldSpawnGuardian,
    },
  );
  grid[spawnedPos.row][spawnedPos.col] = spawnedTile;

  // ---------------------------------------------------------------------------
  // ÉTAPE 4 : Effets de fin de tour (pièges, charge Héros, étage, Sceaux)
  // ---------------------------------------------------------------------------
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const row = r as GridIndex;
      const col = c as GridIndex;
      const tile = grid[row][col];
      if (tile.kind === 'trap') {
        grid[row][col] = {
          ...tile,
          active: !tile.active,
        };
      }
    }
  }

  // Si un Gardien a été vaincu ce tour, tous les pièges actifs sont neutralisés !
  if (guardianDefeated) {
    disarmAllTrapsOnGrid(grid);
  }

  // Charge de l'action tactique du Héros (+1/tour, ou plein immédiat au Combo ×5)
  let nextHeroCharge = Math.min(state.maxHeroCharge, state.heroCharge + 1);
  if (combo >= MAX_COMBO) {
    nextHeroCharge = state.maxHeroCharge;
  }

  // Immunité piège Artificier (1er tour de chaque étage)
  let nextTrapImmunity = Math.max(0, state.trapImmunityTurns - 1);
  if (floorChanged && state.heroClass === 'artificer') {
    nextTrapImmunity = 1;
  }

  // Sceau de Sang : +2 PV au changement d'étage
  if (floorChanged && hasSeal(state.seals, 'vampiric') && hp < state.maxHp) {
    const healed = Math.min(state.maxHp, hp + 2) - hp;
    hp += healed;
    floatingTexts.push({
      row: targetPos.row,
      col: targetPos.col,
      text: `+${healed} SANG`,
      tone: 'heal',
    });
  }

  // Tirage de 2 Sceaux au changement d'étage (si < 3 Sceaux acquis)
  let pendingSealChoices: readonly [SealId, SealId] | null =
    state.pendingSealChoices;
  if (floorChanged && state.seals.length < MAX_SEALS) {
    pendingSealChoices = rollSealChoices(rng, state.seals);
  }

  const finalSpawnedTile = grid[spawnedPos.row][spawnedPos.col];

  const nextState: GameState = {
    ...state,
    rngState: rng.getState(),
    nextTileSeq,
    grid,
    heroPos: targetPos,
    hp,
    shield,
    score,
    combo,
    comboGrace,
    turn: nextTurn,
    floor: nextFloor,
    floorTurn: nextFloorTurn,
    stairsSpawnedOnFloor: nextStairsSpawnedOnFloor,
    isGameOver: false,
    heroCharge: nextHeroCharge,
    pendingSealChoices,
    lastGuardianFloor: nextLastGuardianFloor,
    trapImmunityTurns: nextTrapImmunity,
    stats,
  };

  return {
    valid: true,
    direction,
    state: nextState,
    previousHeroPos,
    targetPos,
    resolvedTile,
    spawnedTile: finalSpawnedTile,
    spawnedPos,
    hpDelta: hp - state.hp,
    shieldDelta: shield - state.shield,
    damageAbsorbed,
    scoreDelta: score - state.score,
    comboBefore: state.combo,
    comboAfter: combo,
    floorBefore: state.floor,
    floorAfter: nextFloor,
    triggeredScreenShake,
    pityTriggered,
    bombTransmutations,
    floatingTexts,
  };
}

/** Génère le résumé texte façon Wordle pour le partage sans spoil */
export function formatShareSummary(state: GameState): string {
  const formattedScore = state.score
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const modeLabel =
    state.mode === 'daily' && state.dailySeed !== null
      ? `Défi ${state.dailySeed}`
      : state.heroClass === 'knight'
        ? 'Classique'
        : `Classique (${HERO_CLASS_CATALOG[state.heroClass].name})`;

  const emojiRows: string[] = [];
  for (let r = 0; r < GRID_SIZE; r++) {
    let rowStr = '';
    for (let c = 0; c < GRID_SIZE; c++) {
      const tile = state.grid[r as GridIndex][c as GridIndex];
      switch (tile.kind) {
        case 'hero':
          rowStr += state.isGameOver ? '💀' : '⚔️';
          break;
        case 'monster':
          rowStr +=
            tile.variant === 'guardian'
              ? '👑'
              : tile.variant === 'gargoyle'
                ? '👹'
                : tile.variant === 'skeleton'
                  ? '🦴'
                  : '🩸';
          break;
        case 'potion':
          rowStr += '🧪';
          break;
        case 'shield':
          rowStr += '🛡️';
          break;
        case 'gold':
          rowStr += '🪙';
          break;
        case 'trap':
          rowStr += tile.active ? '🟣' : '⬛';
          break;
        case 'bomb':
          rowStr += '💣';
          break;
        case 'chest':
          rowStr += '📦';
          break;
        case 'altar':
          rowStr += '🩸';
          break;
        case 'stairs':
          rowStr += '🪜';
          break;
      }
    }
    emojiRows.push(rowStr);
  }

  return `Fourfold — ${modeLabel} | Étage ${state.floor} | ${formattedScore} pts\n${emojiRows.join('\n')}`;
}
