import {
  createRandomSeed,
  DeterministicRng,
  getDailySeedFromDate,
  seedFromDailyString,
} from './prng';
import { isPityConditionMet, spawnInitialBoard, spawnNextTile } from './spawner';
import {
  COMBO_GRACE_TURNS,
  GRID_SIZE,
  HERO_INITIAL_HP,
  HERO_INITIAL_SHIELD,
  HERO_MAX_HP,
  HERO_MAX_SHIELD,
  MAX_COMBO,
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
  type Tile,
} from './types';

const DIRECTION_DELTAS: Record<Direction, { readonly dr: -1 | 0 | 1; readonly dc: -1 | 0 | 1 }> = {
  up: { dr: -1, dc: 0 },
  down: { dr: 1, dc: 0 },
  left: { dr: 0, dc: -1 },
  right: { dr: 0, dc: 1 },
};

const ORTHOGONAL_OFFSETS: readonly { readonly dr: -1 | 0 | 1; readonly dc: -1 | 0 | 1 }[] = [
  { dr: -1, dc: 0 },
  { dr: 1, dc: 0 },
  { dr: 0, dc: -1 },
  { dr: 0, dc: 1 },
];

export function isValidIndex(n: number): n is GridIndex {
  return Number.isInteger(n) && n >= 0 && n < GRID_SIZE;
}

export function getTileAt(grid: BoardGrid, row: GridIndex, col: GridIndex): Tile {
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

/** Restaure exactement l'état uint32 du PRNG sans réinitialisation de graine */
function restoreRng(rngState: number): DeterministicRng {
  return DeterministicRng.fromState(rngState);
}

/** Initialise une nouvelle partie Classique ou Défi du Jour */
export function createInitialGameState(options: InitGameOptions = {}): GameState {
  const mode = options.mode ?? 'classic';
  const dailySeed =
    mode === 'daily' ? (options.dailySeed ?? getDailySeedFromDate()) : null;
  const seed =
    mode === 'daily' && dailySeed !== null
      ? seedFromDailyString(dailySeed)
      : (options.seed ?? createRandomSeed());

  const rng = new DeterministicRng(seed);
  const { grid, heroPos, nextTileSeq } = spawnInitialBoard(rng, 1);

  return {
    mode,
    seed,
    dailySeed,
    rngState: rng.getState(),
    nextTileSeq,
    grid,
    heroPos,
    hp: HERO_INITIAL_HP,
    maxHp: HERO_MAX_HP,
    shield: HERO_INITIAL_SHIELD,
    maxShield: HERO_MAX_SHIELD,
    score: 0,
    combo: 1,
    comboGrace: 0,
    turn: 0,
    floor: 1,
    isGameOver: false,
    stats: {
      monstersSlain: 0,
      goldCollected: 0,
      bombsDetonated: 0,
      trapsDisarmed: 0,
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

/**
 * Applique un coup orthogonal atomique selon les 4 étapes exactes :
 * 1. Résolution de la tuile cible
 * 2. Vérification de survie (hp <= 0 => fin immédiate)
 * 3. Glissement directionnel de la traîne + génération sur la bordure libérée
 * 4. Effets de fin de tour (turn++, inversion des pièges, recalcul de floor)
 */
export function applyMove(state: GameState, direction: Direction): MoveResult {
  const previousHeroPos = state.heroPos;

  if (state.isGameOver) {
    return {
      valid: false,
      direction,
      state,
      previousHeroPos,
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

  const delta = DIRECTION_DELTAS[direction];
  const rawTargetRow = previousHeroPos.row + delta.dr;
  const rawTargetCol = previousHeroPos.col + delta.dc;

  // Hors grille : mouvement ignoré, le tour n'avance pas
  if (!isValidIndex(rawTargetRow) || !isValidIndex(rawTargetCol)) {
    return {
      valid: false,
      direction,
      state,
      previousHeroPos,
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

  const targetRow: GridIndex = rawTargetRow;
  const targetCol: GridIndex = rawTargetCol;
  const targetPos: GridPos = { row: targetRow, col: targetCol };

  const grid = cloneGrid(state.grid);
  const rng = restoreRng(state.rngState);
  const resolvedTile = getTileAt(grid, targetRow, targetCol);

  let hp = state.hp;
  let shield = state.shield;
  let score = state.score;
  let combo = state.combo;
  let comboGrace = state.comboGrace;
  let nextTileSeq = state.nextTileSeq;
  let damageAbsorbed = 0;
  let triggeredScreenShake = false;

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
        const points = dmg * 10 * combo;
        score += points;
        floatingTexts.push({
          row: targetRow,
          col: targetCol,
          text: `+${points}`,
          tone: 'score',
        });

        if (hpLoss === 0) {
          combo = Math.min(MAX_COMBO, combo + 1);
          comboGrace = COMBO_GRACE_TURNS;
          stats.maxComboReached = Math.max(stats.maxComboReached, combo);
        }
      }
      break;
    }

    case 'potion': {
      const val = resolvedTile.value;
      if (hp >= state.maxHp) {
        score += 10;
        floatingTexts.push({
          row: targetRow,
          col: targetCol,
          text: '+10 MAX',
          tone: 'score',
        });
      } else {
        const gained = Math.min(state.maxHp, hp + val) - hp;
        hp += gained;
        floatingTexts.push({
          row: targetRow,
          col: targetCol,
          text: `+${gained} PV`,
          tone: 'heal',
        });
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
      const points = val * 15 * combo;
      score += points;
      stats.goldCollected += val;
      floatingTexts.push({
        row: targetRow,
        col: targetCol,
        text: `+${points}`,
        tone: 'gold',
      });

      combo = Math.min(MAX_COMBO, combo + 1);
      comboGrace = COMBO_GRACE_TURNS;
      stats.maxComboReached = Math.max(stats.maxComboReached, combo);
      break;
    }

    case 'trap': {
      const dmg = resolvedTile.value;
      if (resolvedTile.active) {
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
          text: '+25',
          tone: 'trap-disarm',
        });
        const decayed = decayPassiveCombo(combo, comboGrace);
        combo = decayed.combo;
        comboGrace = decayed.comboGrace;
      }
      break;
    }

    case 'bomb': {
      triggeredScreenShake = true;
      stats.bombsDetonated += 1;

      let convertedSum = 0;
      for (const offset of ORTHOGONAL_OFFSETS) {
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
          bombTransmutations.push({
            pos: { row: nr, col: nc },
            destroyedTile: neighbor,
            goldTile,
          });
          if (neighbor.kind === 'monster') {
            stats.monstersSlain += 1;
          } else {
            stats.trapsDisarmed += 1;
          }
        }
      }

      const bombPoints = (30 + convertedSum * 10) * combo;
      score += bombPoints;
      floatingTexts.push({
        row: targetRow,
        col: targetCol,
        text: `BOUM ! +${bombPoints}`,
        tone: 'bomb',
      });

      combo = Math.min(MAX_COMBO, combo + 1);
      comboGrace = COMBO_GRACE_TURNS;
      stats.maxComboReached = Math.max(stats.maxComboReached, combo);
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

  // Collecte les 15 tuiles déjà en place (hors la case de bordure sur le point d'être générée)
  const remainingTiles: Tile[] = [];
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      if (r === spawnedPos.row && c === spawnedPos.col) {
        continue;
      }
      remainingTiles.push(grid[r as GridIndex][c as GridIndex]);
    }
  }

  const pityTriggered = isPityConditionMet(remainingTiles, hp);
  const spawnedTile = spawnNextTile(
    rng,
    state.floor,
    `t-${nextTileSeq++}`,
    pityTriggered,
  );
  grid[spawnedPos.row][spawnedPos.col] = spawnedTile;

  // ---------------------------------------------------------------------------
  // ÉTAPE 4 : Effets de fin de tour (turn++, pièges alternés, étage recalculé)
  // ---------------------------------------------------------------------------
  const nextTurn = state.turn + 1;
  const nextFloor = computeFloor(nextTurn);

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
    isGameOver: false,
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
      : 'Classique';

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
            tile.variant === 'gargoyle'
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
      }
    }
    emojiRows.push(rowStr);
  }

  return `Fourfold — ${modeLabel} | Étage ${state.floor} | ${formattedScore} pts\n${emojiRows.join('\n')}`;
}
