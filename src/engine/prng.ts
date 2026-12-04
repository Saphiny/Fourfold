import type { DailySeed } from './types';

/**
 * PRNG déterministe Mulberry32 encapsulant un état 32 bits sérialisable
 * afin de garantir une reproductibilité totale (notamment pour le Défi du Jour).
 */
export class DeterministicRng {
  private state: number;

  constructor(seed: number, rawState = false) {
    if (rawState) {
      this.state = seed >>> 0;
      return;
    }
    // Évite l'état dégénéré 0 en le normalisant sur 32 bits non signés
    this.state = seed >>> 0;
    if (this.state === 0) {
      this.state = 0x6d2b79f5;
    }
  }

  /** Restaure exactement un état interne uint32 existant */
  public static fromState(rngState: number): DeterministicRng {
    return new DeterministicRng(rngState, true);
  }

  /** Retourne l'état interne courant (uint32) pour persistance dans GameState */
  public getState(): number {
    return this.state >>> 0;
  }

  /** Génère un flottant pseudo-aléatoire dans [0, 1[ via Mulberry32 */
  public next(): number {
    let t = (this.state += 0x6d2b79f5);
    this.state = t >>> 0;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Génère un entier inclusif dans [min, max] */
  public nextInt(min: number, max: number): number {
    const low = Math.ceil(Math.min(min, max));
    const high = Math.floor(Math.max(min, max));
    return Math.floor(this.next() * (high - low + 1)) + low;
  }

  /** Sélectionne un élément dans un tableau non vide */
  public pick<T>(items: readonly [T, ...T[]] | readonly T[]): T {
    if (items.length === 0) {
      throw new Error('Impossible de tirer un élément dans un tableau vide.');
    }
    const index = this.nextInt(0, items.length - 1);
    const picked = items[index];
    if (picked === undefined) {
      throw new Error('Index hors bornes lors du tirage PRNG.');
    }
    return picked;
  }
}

/** Fonction utilitaire pure Mulberry32 compatible avec les appels fonctionnels */
export function mulberry32(seed: number): () => number {
  const rng = new DeterministicRng(seed);
  return () => rng.next();
}

/** Formate une Date locale en chaîne YYYY-MM-DD */
export function getDailySeedFromDate(date: Date = new Date()): DailySeed {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Hachage FNV-1a 32 bits déterministe transformant YYYY-MM-DD en graine uint32 */
export function seedFromDailyString(dailySeed: DailySeed): number {
  const normalized = `fourfold::daily::${dailySeed.trim()}`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < normalized.length; i++) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  const unsigned = hash >>> 0;
  return unsigned === 0 ? 0x9e3779b9 : unsigned;
}

/** Génère une graine aléatoire 32 bits pour le mode Classique */
export function createRandomSeed(): number {
  const timeBits = Date.now() & 0xffffffff;
  const mathBits = Math.floor(Math.random() * 0xffffffff);
  const mixed = (timeBits ^ mathBits ^ 0x85ebca6b) >>> 0;
  return mixed === 0 ? 0xc2b2ae35 : mixed;
}
