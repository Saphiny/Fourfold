import { describe, expect, it } from 'vitest';
import {
  applyHeroSwap,
  applyMove,
  chooseSeal,
  computeFloor,
  createInitialGameState,
  formatShareSummary,
} from './grid';
import { DeterministicRng, getDailySeedFromDate, seedFromDailyString } from './prng';
import {
  getMonsterVariant,
  rollMonsterValue,
  rollResourceValue,
  spawnNextTile,
} from './spawner';
import type {
  BoardGrid,
  Direction,
  GameState,
  GridIndex,
  GridPos,
  Tile,
} from './types';

/** Construit un état sur-mesure déterministe pour tester chirurgicalement chaque règle */
function makeCustomState(
  tiles: readonly (readonly [Tile, Tile, Tile, Tile])[],
  heroPos: GridPos,
  overrides: Partial<GameState> = {},
): GameState {
  const base = createInitialGameState({ mode: 'classic', seed: 424242 });
  const grid: BoardGrid = [
    [...tiles[0]!],
    [...tiles[1]!],
    [...tiles[2]!],
    [...tiles[3]!],
  ];
  return {
    ...base,
    grid,
    heroPos,
    nextTileSeq: 100,
    ...overrides,
  };
}

function gold(id: string, value = 2): Tile {
  return { id, kind: 'gold', value };
}

function potion(id: string, value = 3): Tile {
  return { id, kind: 'potion', value };
}

function shieldTile(id: string, value = 3): Tile {
  return { id, kind: 'shield', value };
}

function monster(id: string, value: number): Tile {
  return {
    id,
    kind: 'monster',
    value,
    variant: getMonsterVariant(value),
  };
}

function trap(id: string, value: number, active: boolean): Tile {
  return { id, kind: 'trap', value, active };
}

function bomb(id: string): Tile {
  return { id, kind: 'bomb', value: 0 };
}

function hero(): Tile {
  return { id: 'hero', kind: 'hero', value: 0 };
}

function createUniformGoldGrid(heroPos: GridPos): BoardGrid {
  const rows: Tile[][] = [];
  let seq = 1;
  for (let r = 0; r < 4; r++) {
    const row: Tile[] = [];
    for (let c = 0; c < 4; c++) {
      if (r === heroPos.row && c === heroPos.col) {
        row.push(hero());
      } else {
        row.push(gold(`g-${seq++}`, 2));
      }
    }
    rows.push(row);
  }
  return rows as unknown as BoardGrid;
}

describe('Fourfold Engine — Initialisation & Garde-fou Tour 0', () => {
  it('démarre avec 10 PV, 0 Bouclier, Étage 1, Combo x1 et Héros au centre', () => {
    const state = createInitialGameState({ seed: 12345 });
    expect(state.hp).toBe(10);
    expect(state.maxHp).toBe(10);
    expect(state.shield).toBe(0);
    expect(state.maxShield).toBe(10);
    expect(state.turn).toBe(0);
    expect(state.floor).toBe(1);
    expect(state.combo).toBe(1);
    expect(state.isGameOver).toBe(false);
    expect([1, 2]).toContain(state.heroPos.row);
    expect([1, 2]).toContain(state.heroPos.col);
    expect(state.grid[state.heroPos.row][state.heroPos.col].kind).toBe('hero');
  });

  it('garantit sur 120 graines au tour 0 : >= 1 Potion, >= 1 Bouclier, aucun Monstre > 4 autour du Héros et 16 IDs uniques', () => {
    for (let seed = 1; seed <= 120; seed++) {
      const state = createInitialGameState({ seed });
      const allTiles: Tile[] = [];
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 4; c++) {
          const tile = state.grid[r as GridIndex][c as GridIndex];
          allTiles.push(tile);
          const nearHero =
            Math.abs(r - state.heroPos.row) <= 1 &&
            Math.abs(c - state.heroPos.col) <= 1;
          if (nearHero && tile.kind === 'monster') {
            expect(tile.value).toBeLessThanOrEqual(4);
            expect(tile.variant).toBe('slime');
          }
        }
      }

      expect(allTiles).toHaveLength(16);
      expect(new Set(allTiles.map((t) => t.id)).size).toBe(16);
      expect(allTiles.some((t) => t.kind === 'potion')).toBe(true);
      expect(allTiles.some((t) => t.kind === 'shield')).toBe(true);
    }
  });
});

describe('Fourfold Engine — Déplacement & Glissement dans les 4 directions', () => {
  it('glisse correctement la traîne vers la DROITE et génère en (r, 0)', () => {
    const grid = createUniformGoldGrid({ row: 1, col: 2 });
    const rowBefore = [...grid[1]];
    const state = makeCustomState(grid, { row: 1, col: 2 });

    const res = applyMove(state, 'right');
    expect(res.valid).toBe(true);
    expect(res.state.heroPos).toEqual({ row: 1, col: 3 });
    expect(res.spawnedPos).toEqual({ row: 1, col: 0 });
    expect(res.state.grid[1][3].id).toBe('hero');
    // Les tuiles (1,1) et (1,0) ont glissé respectivement en (1,2) et (1,1)
    expect(res.state.grid[1][2].id).toBe(rowBefore[1]!.id);
    expect(res.state.grid[1][1].id).toBe(rowBefore[0]!.id);
    expect(res.state.grid[1][0].id).toBe(res.spawnedTile?.id);
  });

  it('glisse correctement la traîne vers la GAUCHE et génère en (r, 3)', () => {
    const grid = createUniformGoldGrid({ row: 2, col: 1 });
    const rowBefore = [...grid[2]];
    const state = makeCustomState(grid, { row: 2, col: 1 });

    const res = applyMove(state, 'left');
    expect(res.valid).toBe(true);
    expect(res.state.heroPos).toEqual({ row: 2, col: 0 });
    expect(res.spawnedPos).toEqual({ row: 2, col: 3 });
    expect(res.state.grid[2][0].id).toBe('hero');
    expect(res.state.grid[2][1].id).toBe(rowBefore[2]!.id);
    expect(res.state.grid[2][2].id).toBe(rowBefore[3]!.id);
    expect(res.state.grid[2][3].id).toBe(res.spawnedTile?.id);
  });

  it('glisse correctement la traîne vers le BAS et génère en (0, c)', () => {
    const grid = createUniformGoldGrid({ row: 2, col: 1 });
    const r0Before = grid[0][1].id;
    const r1Before = grid[1][1].id;
    const state = makeCustomState(grid, { row: 2, col: 1 });

    const res = applyMove(state, 'down');
    expect(res.valid).toBe(true);
    expect(res.state.heroPos).toEqual({ row: 3, col: 1 });
    expect(res.spawnedPos).toEqual({ row: 0, col: 1 });
    expect(res.state.grid[3][1].id).toBe('hero');
    expect(res.state.grid[2][1].id).toBe(r1Before);
    expect(res.state.grid[1][1].id).toBe(r0Before);
    expect(res.state.grid[0][1].id).toBe(res.spawnedTile?.id);
  });

  it('glisse correctement la traîne vers le HAUT et génère en (3, c)', () => {
    const grid = createUniformGoldGrid({ row: 1, col: 3 });
    const r2Before = grid[2][3].id;
    const r3Before = grid[3][3].id;
    const state = makeCustomState(grid, { row: 1, col: 3 });

    const res = applyMove(state, 'up');
    expect(res.valid).toBe(true);
    expect(res.state.heroPos).toEqual({ row: 0, col: 3 });
    expect(res.spawnedPos).toEqual({ row: 3, col: 3 });
    expect(res.state.grid[0][3].id).toBe('hero');
    expect(res.state.grid[1][3].id).toBe(r2Before);
    expect(res.state.grid[2][3].id).toBe(r3Before);
    expect(res.state.grid[3][3].id).toBe(res.spawnedTile?.id);
  });

  it('gère le cas particulier du départ depuis le bord arrière dans les 4 directions', () => {
    // Bord gauche (r, 0) -> droite : nouvelle tuile directement en (r, 0), (r, 2) et (r, 3) inchangées
    const gRight = createUniformGoldGrid({ row: 1, col: 0 });
    const keepCol2 = gRight[1][2].id;
    const keepCol3 = gRight[1][3].id;
    const resRight = applyMove(makeCustomState(gRight, { row: 1, col: 0 }), 'right');
    expect(resRight.state.heroPos).toEqual({ row: 1, col: 1 });
    expect(resRight.spawnedPos).toEqual({ row: 1, col: 0 });
    expect(resRight.state.grid[1][0].id).toBe(resRight.spawnedTile?.id);
    expect(resRight.state.grid[1][2].id).toBe(keepCol2);
    expect(resRight.state.grid[1][3].id).toBe(keepCol3);

    // Bord droit (r, 3) -> gauche
    const gLeft = createUniformGoldGrid({ row: 1, col: 3 });
    const keepCol0 = gLeft[1][0].id;
    const resLeft = applyMove(makeCustomState(gLeft, { row: 1, col: 3 }), 'left');
    expect(resLeft.state.heroPos).toEqual({ row: 1, col: 2 });
    expect(resLeft.spawnedPos).toEqual({ row: 1, col: 3 });
    expect(resLeft.state.grid[1][3].id).toBe(resLeft.spawnedTile?.id);
    expect(resLeft.state.grid[1][0].id).toBe(keepCol0);

    // Bord haut (0, c) -> bas
    const gDown = createUniformGoldGrid({ row: 0, col: 2 });
    const keepRow3 = gDown[3][2].id;
    const resDown = applyMove(makeCustomState(gDown, { row: 0, col: 2 }), 'down');
    expect(resDown.state.heroPos).toEqual({ row: 1, col: 2 });
    expect(resDown.spawnedPos).toEqual({ row: 0, col: 2 });
    expect(resDown.state.grid[0][2].id).toBe(resDown.spawnedTile?.id);
    expect(resDown.state.grid[3][2].id).toBe(keepRow3);

    // Bord bas (3, c) -> haut
    const gUp = createUniformGoldGrid({ row: 3, col: 2 });
    const keepRow0 = gUp[0][2].id;
    const resUp = applyMove(makeCustomState(gUp, { row: 3, col: 2 }), 'up');
    expect(resUp.state.heroPos).toEqual({ row: 2, col: 2 });
    expect(resUp.spawnedPos).toEqual({ row: 3, col: 2 });
    expect(resUp.state.grid[3][2].id).toBe(resUp.spawnedTile?.id);
    expect(resUp.state.grid[0][2].id).toBe(keepRow0);
  });

  it('ignore un mouvement hors grille sans incrémenter le tour ni inverser les pièges', () => {
    const grid = createUniformGoldGrid({ row: 0, col: 0 });
    grid[2][2] = trap('tr-1', 4, true);
    const state = makeCustomState(grid, { row: 0, col: 0 });

    const resUp = applyMove(state, 'up');
    expect(resUp.valid).toBe(false);
    expect(resUp.state.turn).toBe(0);
    expect(resUp.state.grid[2][2]).toEqual({ id: 'tr-1', kind: 'trap', value: 4, active: true });

    const resLeft = applyMove(state, 'left');
    expect(resLeft.valid).toBe(false);
    expect(resLeft.state.turn).toBe(0);
  });
});

describe('Fourfold Engine — Combat, Bouclier, Soin, Combo & Mort', () => {
  it('absorbe les dégâts sur le Bouclier en priorité et transfère le surplus aux PV', () => {
    const grid = createUniformGoldGrid({ row: 1, col: 1 });
    grid[1][2] = monster('m-1', 6); // Squelette force 6
    const state = makeCustomState(grid, { row: 1, col: 1 }, {
      hp: 10,
      shield: 4,
      combo: 3,
      comboGrace: 2,
    });

    const res = applyMove(state, 'right');
    expect(res.valid).toBe(true);
    expect(res.damageAbsorbed).toBe(4);
    expect(res.state.shield).toBe(0);
    expect(res.state.hp).toBe(8); // 10 - (6 - 4) = 8
    expect(res.triggeredScreenShake).toBe(true);
    // Dégâts sur les PV => combo remis à x1, récompense de survie 6 * 10 * 1 = 60
    expect(res.state.combo).toBe(1);
    expect(res.state.score).toBe(60);
  });

  it('augmente le combo si le Bouclier absorbe 100 % du combat contre un Monstre', () => {
    const grid = createUniformGoldGrid({ row: 1, col: 1 });
    grid[1][2] = monster('m-1', 4);
    const state = makeCustomState(grid, { row: 1, col: 1 }, {
      hp: 10,
      shield: 5,
      combo: 2,
      comboGrace: 1,
    });

    const res = applyMove(state, 'right');
    expect(res.state.shield).toBe(1);
    expect(res.state.hp).toBe(10);
    expect(res.triggeredScreenShake).toBe(false);
    // Score calculé avec combo x2 avant incrément => 4 * 10 * 2 = 80, puis combo passe à x3
    expect(res.scoreDelta).toBe(80);
    expect(res.state.combo).toBe(3);
    expect(res.state.comboGrace).toBe(2);
  });

  it('déclenche un Game Over immédiat si hp <= 0 sans glissement ni tour suivant', () => {
    const grid = createUniformGoldGrid({ row: 1, col: 1 });
    grid[1][2] = monster('m-lethal', 9);
    const state = makeCustomState(grid, { row: 1, col: 1 }, {
      hp: 5,
      shield: 3, // 9 - 3 = 6 dégâts PV >= 5 PV
      turn: 7,
    });

    const res = applyMove(state, 'right');
    expect(res.valid).toBe(true);
    expect(res.state.hp).toBe(0);
    expect(res.state.shield).toBe(0);
    expect(res.state.isGameOver).toBe(true);
    expect(res.spawnedTile).toBeNull();
    expect(res.state.turn).toBe(7);

    // Tout coup ultérieur après la mort est ignoré
    const afterDeath = applyMove(res.state, 'left');
    expect(afterDeath.valid).toBe(false);
  });

  it('plafonne PV et Bouclier à 10 et octroie +10 pts si déjà au maximum', () => {
    const grid = createUniformGoldGrid({ row: 1, col: 1 });
    grid[1][2] = potion('p-1', 4);
    grid[1][3] = shieldTile('s-1', 5);

    // PV déjà à 10 => +10 pts
    const s1 = makeCustomState(grid, { row: 1, col: 1 }, { hp: 10, shield: 8 });
    const r1 = applyMove(s1, 'right');
    expect(r1.state.hp).toBe(10);
    expect(r1.scoreDelta).toBe(10);

    // Bouclier à 8 + 5 => plafonné à 10 (pas de bonus max), puis bouclier à 10 => +10 pts
    const r2 = applyMove(r1.state, 'right');
    expect(r2.state.shield).toBe(10);
    expect(r2.scoreDelta).toBe(0);

    const gridMaxShield = createUniformGoldGrid({ row: 2, col: 1 });
    gridMaxShield[2][2] = shieldTile('s-max', 3);
    const r3 = applyMove(
      makeCustomState(gridMaxShield, { row: 2, col: 1 }, { shield: 10 }),
      'right',
    );
    expect(r3.state.shield).toBe(10);
    expect(r3.scoreDelta).toBe(10);
  });

  it('maintient le combo pendant 1 tour passif et le réinitialise après 2 tours sans action offensive/or', () => {
    const grid = createUniformGoldGrid({ row: 1, col: 0 });
    grid[1][1] = gold('g-start', 2);
    grid[1][2] = potion('p-1', 2);
    grid[1][3] = shieldTile('s-1', 2);

    const s0 = makeCustomState(grid, { row: 1, col: 0 });
    const t1 = applyMove(s0, 'right'); // Or => combo x2, grâce = 2
    expect(t1.state.combo).toBe(2);
    expect(t1.state.comboGrace).toBe(2);

    const t2 = applyMove(t1.state, 'right'); // Potion (1er tour passif) => combo reste x2, grâce = 1
    expect(t2.state.combo).toBe(2);
    expect(t2.state.comboGrace).toBe(1);

    const t3 = applyMove(t2.state, 'right'); // Bouclier (2e tour passif) => grâce = 0 => retour à x1
    expect(t3.state.combo).toBe(1);
    expect(t3.state.comboGrace).toBe(0);
  });
});

describe('Fourfold Engine — Pièges à pics & Bombes en croix', () => {
  it('alterne chaque tour les pièges présents, inflige V dégâts + brise combo si actif, et donne +25 si désarmé', () => {
    const grid = createUniformGoldGrid({ row: 1, col: 0 });
    grid[1][1] = trap('trap-active', 4, true);
    grid[2][2] = trap('trap-watch-a', 5, false);
    grid[3][3] = trap('trap-watch-b', 3, true);

    const s0 = makeCustomState(grid, { row: 1, col: 0 }, {
      hp: 10,
      shield: 6,
      combo: 4,
      comboGrace: 2,
    });

    // Marche sur trap-active : absorbé par le bouclier, mais brise le combo !
    const r1 = applyMove(s0, 'right');
    expect(r1.state.shield).toBe(2);
    expect(r1.state.hp).toBe(10);
    expect(r1.state.combo).toBe(1);

    // Les autres pièges sur la grille ont inversé leur état !
    const afterTrapA = r1.state.grid[2][2];
    const afterTrapB = r1.state.grid[3][3];
    expect(afterTrapA.kind === 'trap' && afterTrapA.active).toBe(true);
    expect(afterTrapB.kind === 'trap' && afterTrapB.active).toBe(false);

    // Marche sur un piège désarmé => +25 pts, 0 dégât
    const gridIdle = createUniformGoldGrid({ row: 2, col: 1 });
    gridIdle[2][2] = trap('trap-idle', 6, false);
    const r2 = applyMove(makeCustomState(gridIdle, { row: 2, col: 1 }), 'right');
    expect(r2.state.hp).toBe(10);
    expect(r2.scoreDelta).toBe(25);
  });

  it('fait exploser la Bombe en croix : transforme Monstres et Pièges en Or de même valeur sans détruire Potions/Boucliers/Or ni blesser le Héros', () => {
    const grid = createUniformGoldGrid({ row: 1, col: 1 });
    // Bombe en (1, 2) ; voisines orthogonales : (0, 2), (2, 2), (1, 3) et (1, 1 = Héros)
    grid[1][2] = bomb('b-1');
    grid[0][2] = monster('m-top', 9); // Gargouille 9 -> Or 9
    grid[2][2] = trap('tr-bot', 5, true); // Piège 5 -> Or 5
    grid[1][3] = potion('p-right', 4); // Potion -> intacte !
    // Diagonale (0, 3) ne doit PAS être touchée
    grid[0][3] = monster('m-diag', 7);

    const state = makeCustomState(grid, { row: 1, col: 1 }, {
      hp: 10,
      combo: 2,
      comboGrace: 1,
    });

    const res = applyMove(state, 'right');
    expect(res.valid).toBe(true);
    expect(res.state.hp).toBe(10);
    expect(res.triggeredScreenShake).toBe(true);
    expect(res.bombTransmutations).toHaveLength(2);

    // (0, 2) et (2, 2) transformés en Or de valeur 9 et 5
    expect(res.state.grid[0][2]).toMatchObject({ kind: 'gold', value: 9, fromBomb: true });
    expect(res.state.grid[2][2]).toMatchObject({ kind: 'gold', value: 5, fromBomb: true });

    // (1, 3) Potion préservée, (0, 3) Monstre diagonal préservé
    expect(res.state.grid[1][3]).toMatchObject({ id: 'p-right', kind: 'potion', value: 4 });
    expect(res.state.grid[0][3]).toMatchObject({ id: 'm-diag', kind: 'monster', value: 7 });

    // Gain de score élevé + combo incrémenté de x2 à x3
    expect(res.scoreDelta).toBe((30 + (9 + 5) * 10) * 2);
    expect(res.state.combo).toBe(3);
  });
});

describe('Fourfold Engine — Défi du Jour, Courbe d’étage, Pity System & Invariants', () => {
  it('produit une partie 100 % déterministe pour une même date YYYY-MM-DD', () => {
    const g1 = createInitialGameState({ mode: 'daily', dailySeed: '2026-12-04' });
    const g2 = createInitialGameState({ mode: 'daily', dailySeed: '2026-12-04' });
    const gOther = createInitialGameState({ mode: 'daily', dailySeed: '2026-12-05' });

    expect(g1.seed).toBe(seedFromDailyString('2026-12-04'));
    expect(g1.grid).toEqual(g2.grid);
    expect(g1.heroPos).toEqual(g2.heroPos);
    expect(g1.seed).not.toBe(gOther.seed);

    const moves: readonly Direction[] = [
      'right',
      'left',
      'down',
      'up',
      'left',
      'right',
      'up',
      'down',
    ];
    let s1 = g1;
    let s2 = g2;
    for (const dir of moves) {
      s1 = applyMove(s1, dir).state;
      s2 = applyMove(s2, dir).state;
    }
    expect(s1).toEqual(s2);
    expect(getDailySeedFromDate(new Date(2026, 11, 4))).toBe('2026-12-04');
  });

  it('calcule correctement les étages (15 tours/étage) et l’escalade des valeurs', () => {
    expect(computeFloor(0)).toBe(1);
    expect(computeFloor(14)).toBe(1);
    expect(computeFloor(15)).toBe(2);
    expect(computeFloor(30)).toBe(3);

    const rng1 = new DeterministicRng(777);
    const rng8 = new DeterministicRng(777);
    let sumM1 = 0;
    let sumM8 = 0;
    let sumR1 = 0;
    let sumR8 = 0;
    const samples = 2000;
    for (let i = 0; i < samples; i++) {
      const m1 = rollMonsterValue(rng1, 1);
      const m8 = rollMonsterValue(rng8, 8);
      const r1 = rollResourceValue(rng1, 1);
      const r8 = rollResourceValue(rng8, 8);
      expect(m1).toBeGreaterThanOrEqual(2);
      expect(m8).toBeLessThanOrEqual(12);
      expect(r1).toBeGreaterThanOrEqual(2);
      expect(r1).toBeLessThanOrEqual(5);
      expect(r8).toBeLessThanOrEqual(6);
      sumM1 += m1;
      sumM8 += m8;
      sumR1 += r1;
      sumR8 += r8;
    }
    expect(sumM8 / samples).toBeGreaterThan(sumM1 / samples + 3);
    expect(sumR8 / samples).toBeGreaterThan(sumR1 / samples + 1);
  });

  it('applique le Pity System : 65 % de Potion/Bouclier quand hp <= 3 sans soin ni bouclier en grille', () => {
    const rng = new DeterministicRng(987654321);
    const trials = 5000;
    let recoveryCount = 0;

    for (let i = 0; i < trials; i++) {
      const tile = spawnNextTile(rng, 3, `pity-${i}`, true);
      if (tile.kind === 'potion' || tile.kind === 'shield') {
        recoveryCount++;
      }
    }

    const ratio = recoveryCount / trials;
    expect(ratio).toBeGreaterThan(0.62);
    expect(ratio).toBeLessThan(0.68);

    // Vérification bout-en-bout via applyMove avec hp = 2 et 0 potion/bouclier
    const grid = createUniformGoldGrid({ row: 1, col: 1 });
    const state = makeCustomState(grid, { row: 1, col: 1 }, { hp: 2 });
    const res = applyMove(state, 'right');
    expect(res.pityTriggered).toBe(true);
  });

  it('maintient tous les invariants structurels (16 tuiles, 16 IDs uniques, 1 Héros) sur 50 parties simulées', () => {
    const dirs: readonly Direction[] = ['up', 'down', 'left', 'right'];

    for (let gameIdx = 1; gameIdx <= 50; gameIdx++) {
      let state = createInitialGameState({ seed: gameIdx * 9973 });
      const moveRng = new DeterministicRng(gameIdx * 31337);

      for (let step = 0; step < 120 && !state.isGameOver; step++) {
        const dir = moveRng.pick(dirs);
        state = applyMove(state, dir).state;

        const ids = new Set<string>();
        let heroCount = 0;
        for (let r = 0; r < 4; r++) {
          for (let c = 0; c < 4; c++) {
            const tile = state.grid[r as GridIndex][c as GridIndex];
            ids.add(tile.id);
            if (tile.kind === 'hero') {
              heroCount++;
              expect({ row: r, col: c }).toEqual(state.heroPos);
            }
          }
        }
        expect(ids.size).toBe(16);
        expect(heroCount).toBe(1);
        expect(state.hp).toBeGreaterThanOrEqual(0);
        expect(state.hp).toBeLessThanOrEqual(10);
        expect(state.shield).toBeGreaterThanOrEqual(0);
        expect(state.shield).toBeLessThanOrEqual(10);
        expect(state.combo).toBeGreaterThanOrEqual(1);
        expect(state.combo).toBeLessThanOrEqual(5);
      }

      const summary = formatShareSummary(state);
      expect(summary).toContain('Fourfold — Classique | Étage');
    }
  });
});

describe('Fourfold Engine — Escalier, Sceaux, Gardien, Permutation, Coffre, Autel & Classes', () => {
  it('fait apparaître un Escalier après 15 tours à l’étage et descend uniquement lorsqu’on le touche', () => {
    const grid = createUniformGoldGrid({ row: 1, col: 1 });
    const state = makeCustomState(grid, { row: 1, col: 1 }, {
      turn: 14,
      floorTurn: 14,
      floor: 1,
      stairsSpawnedOnFloor: false,
    });

    // 15e tour de l'étage => Escalier généré sur la bordure, on reste encore à l'étage 1
    const resSpawn = applyMove(state, 'right');
    expect(resSpawn.valid).toBe(true);
    expect(resSpawn.state.floor).toBe(1);
    expect(resSpawn.state.stairsSpawnedOnFloor).toBe(true);
    expect(resSpawn.spawnedTile).toMatchObject({ kind: 'stairs', value: 2 });

    // Marcher sur l'Escalier descend à l'étage 2, réinitialise floorTurn, propose 2 Sceaux et fait apparaître le Gardien
    const gDescend = createUniformGoldGrid({ row: 1, col: 1 });
    gDescend[1][2] = { id: 'stairs-2', kind: 'stairs', value: 2 };
    const sDescend = makeCustomState(gDescend, { row: 1, col: 1 }, {
      turn: 15,
      floorTurn: 15,
      floor: 1,
      stairsSpawnedOnFloor: true,
    });
    const res = applyMove(sDescend, 'right');
    expect(res.valid).toBe(true);
    expect(res.state.floor).toBe(2);
    expect(res.state.floorTurn).toBe(0);
    expect(res.state.stairsSpawnedOnFloor).toBe(false);
    expect(res.state.pendingSealChoices).not.toBeNull();
    expect(res.state.pendingSealChoices).toHaveLength(2);
    expect(res.state.pendingSealChoices![0]).not.toBe(res.state.pendingSealChoices![1]);
    expect(res.spawnedTile).toMatchObject({
      kind: 'monster',
      variant: 'guardian',
      isGuardian: true,
    });

    // Un coup pendant la sélection de Sceau est bloqué
    const blocked = applyMove(res.state, 'left');
    expect(blocked.valid).toBe(false);

    // Choisir le premier Sceau débloque la partie
    const chosenId = res.state.pendingSealChoices![0];
    const afterSeal = chooseSeal(res.state, chosenId);
    expect(afterSeal.pendingSealChoices).toBeNull();
    expect(afterSeal.seals).toEqual([chosenId]);

    const resumed = applyMove(afterSeal, 'left');
    expect(resumed.valid).toBe(true);
  });

  it('applique les effets des Sceaux (Forge, Épines, Sapeur 3x3, Avarice, Survie, Sang)', () => {
    // Forge (+1 bouclier si monstre vaincu sans perte PV)
    const gForge = createUniformGoldGrid({ row: 1, col: 1 });
    gForge[1][2] = monster('m-forge', 3);
    const sForge = makeCustomState(gForge, { row: 1, col: 1 }, {
      shield: 4,
      seals: ['forge'],
    });
    const rForge = applyMove(sForge, 'right');
    expect(rForge.state.shield).toBe(2); // 4 - 3 + 1 Forge = 2

    // Épines (+1 PV sur piège désarmé)
    const gThorns = createUniformGoldGrid({ row: 1, col: 1 });
    gThorns[1][2] = trap('tr-thorns', 4, false);
    const sThorns = makeCustomState(gThorns, { row: 1, col: 1 }, {
      hp: 6,
      seals: ['thorns'],
    });
    const rThorns = applyMove(sThorns, 'right');
    expect(rThorns.state.hp).toBe(7);

    // Sapeur (explosion bombe étendue aux diagonales 3x3)
    const gSapper = createUniformGoldGrid({ row: 1, col: 1 });
    gSapper[1][2] = bomb('b-sapper');
    gSapper[0][3] = monster('m-diag', 6); // Diagonale !
    const sSapper = makeCustomState(gSapper, { row: 1, col: 1 }, {
      seals: ['sapper'],
    });
    const rSapper = applyMove(sSapper, 'right');
    expect(rSapper.state.grid[0][3]).toMatchObject({ kind: 'gold', value: 6, fromBomb: true });

    // Avarice (+50% score sur Or)
    const gGreed = createUniformGoldGrid({ row: 1, col: 1 });
    gGreed[1][2] = gold('g-greed', 4); // base 4 * 15 = 60 => +50% = 90
    const sGreed = makeCustomState(gGreed, { row: 1, col: 1 }, {
      seals: ['greed'],
    });
    const rGreed = applyMove(sGreed, 'right');
    expect(rGreed.scoreDelta).toBe(90);

    // Survie (grâce combo = 3 tours)
    const gGrace = createUniformGoldGrid({ row: 1, col: 1 });
    gGrace[1][2] = gold('g-grace', 2);
    const rGrace = applyMove(
      makeCustomState(gGrace, { row: 1, col: 1 }, { seals: ['grace'] }),
      'right',
    );
    expect(rGrace.state.comboGrace).toBe(3);

    // Sang (+2 PV lors de la descente par l'Escalier)
    const gVamp = createUniformGoldGrid({ row: 1, col: 1 });
    gVamp[1][2] = { id: 'stairs-vamp', kind: 'stairs', value: 2 };
    const rVamp = applyMove(
      makeCustomState(gVamp, { row: 1, col: 1 }, {
        hp: 5,
        turn: 15,
        floorTurn: 15,
        floor: 1,
        stairsSpawnedOnFloor: true,
        seals: ['vampiric', 'forge', 'grace'],
      }),
      'right',
    );
    expect(rVamp.state.hp).toBe(7);
  });

  it('octroie les récompenses du Gardien d’Étage à sa défaite', () => {
    // Combat contre un Gardien : +25x score, +3 Bouclier et désarme tous les pièges actifs
    const gKill = createUniformGoldGrid({ row: 1, col: 1 });
    gKill[1][2] = {
      id: 'boss-1',
      kind: 'monster',
      value: 9,
      variant: 'guardian',
      isGuardian: true,
    };
    gKill[3][3] = trap('tr-active', 5, false); // deviendrait actif en fin de tour sans la mort du Gardien
    const sKill = makeCustomState(gKill, { row: 1, col: 1 }, {
      hp: 10,
      shield: 9,
    });
    const rKill = applyMove(sKill, 'right');
    expect(rKill.scoreDelta).toBe(9 * 25);
    expect(rKill.state.shield).toBe(3); // 9 - 9 + 3
    expect(rKill.state.stats.guardiansSlain).toBe(1);
    const trapAfter = rKill.state.grid[3][3];
    expect(trapAfter.kind === 'trap' && trapAfter.active).toBe(false);
  });

  it('permet la Permutation tactile du Héros à pleine charge sans déclencher la tuile cible', () => {
    const grid = createUniformGoldGrid({ row: 1, col: 1 });
    grid[1][2] = monster('m-boss', 12);
    const state = makeCustomState(grid, { row: 1, col: 1 }, {
      hp: 5,
      heroCharge: 10,
      maxHeroCharge: 10,
    });

    const res = applyHeroSwap(state, 'right');
    expect(res.valid).toBe(true);
    expect(res.isSwap).toBe(true);
    expect(res.state.hp).toBe(5);
    expect(res.state.heroPos).toEqual({ row: 1, col: 2 });
    expect(res.state.grid[1][2].id).toBe('hero');
    expect(res.state.grid[1][1].id).toBe('m-boss');
    expect(res.state.heroCharge).toBe(0);

    // Sans charge, la permutation est refusée
    const retry = applyHeroSwap(res.state, 'left');
    expect(retry.valid).toBe(false);
  });

  it('résout correctement le Coffre scellé (trésor vs Mimic) et l’Autel de Sang (ligne -> Or)', () => {
    // Coffre trésor
    const gChest = createUniformGoldGrid({ row: 1, col: 1 });
    gChest[1][2] = { id: 'ch-1', kind: 'chest', value: 5, trapped: false };
    const rChest = applyMove(
      makeCustomState(gChest, { row: 1, col: 1 }, { hp: 7 }),
      'right',
    );
    expect(rChest.scoreDelta).toBe(5 * 20);
    expect(rChest.state.hp).toBe(9);
    expect(rChest.state.combo).toBe(2);

    // Coffre Mimic
    const gMimic = createUniformGoldGrid({ row: 1, col: 1 });
    gMimic[1][2] = { id: 'ch-2', kind: 'chest', value: 5, trapped: true };
    const rMimic = applyMove(
      makeCustomState(gMimic, { row: 1, col: 1 }, { hp: 10, shield: 2 }),
      'right',
    );
    expect(rMimic.state.shield).toBe(0);
    expect(rMimic.state.hp).toBe(7); // 10 - (5 - 2)
    expect(rMimic.scoreDelta).toBe(5 * 15);

    // Autel de Sang : -2 PV (ignore bouclier) et convertit les monstres de la ligne en Or
    const gAltar = createUniformGoldGrid({ row: 1, col: 1 });
    gAltar[1][2] = { id: 'alt-1', kind: 'altar', value: 2 };
    gAltar[1][0] = monster('m-row-a', 7);
    gAltar[1][3] = monster('m-row-b', 5);
    const rAltar = applyMove(
      makeCustomState(gAltar, { row: 1, col: 1 }, { hp: 10, shield: 6 }),
      'right',
    );
    expect(rAltar.state.hp).toBe(8);
    expect(rAltar.state.shield).toBe(6); // Bouclier ignoré
    // m-row-a a glissé de (1,0) vers (1,1) en Or 7 ; m-row-b est resté en (1,3) en Or 5
    expect(rAltar.state.grid[1][1]).toMatchObject({ kind: 'gold', value: 7 });
    expect(rAltar.state.grid[1][3]).toMatchObject({ kind: 'gold', value: 5 });
  });

  it('applique les passifs des classes Alchimiste et Artificier', () => {
    // Alchimiste : 8 PV max, surplus de Potion -> Bouclier
    const alc = createInitialGameState({ heroClass: 'alchemist', seed: 101 });
    expect(alc.maxHp).toBe(8);
    const gAlc = createUniformGoldGrid({ row: 1, col: 1 });
    gAlc[1][2] = potion('p-alc', 5);
    const rAlc = applyMove(
      makeCustomState(gAlc, { row: 1, col: 1 }, {
        heroClass: 'alchemist',
        hp: 6,
        maxHp: 8,
        shield: 1,
      }),
      'right',
    );
    expect(rAlc.state.hp).toBe(8);
    expect(rAlc.state.shield).toBe(4); // 1 + (5 - 2 surplus) = 4

    // Artificier : 9 PV max, démarre à 10/10 charge et immunisé au piège actif au 1er tour d'étage
    const art = createInitialGameState({ heroClass: 'artificer', seed: 202 });
    expect(art.maxHp).toBe(9);
    expect(art.heroCharge).toBe(10);
    expect(art.trapImmunityTurns).toBe(1);

    const gArt = createUniformGoldGrid({ row: 1, col: 1 });
    gArt[1][2] = trap('tr-art', 6, true);
    const rArt = applyMove(
      makeCustomState(gArt, { row: 1, col: 1 }, {
        heroClass: 'artificer',
        hp: 9,
        maxHp: 9,
        trapImmunityTurns: 1,
      }),
      'right',
    );
    expect(rArt.state.hp).toBe(9);
    expect(rArt.scoreDelta).toBe(25);
  });
});

