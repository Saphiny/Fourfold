import type { HeroClassId, MonsterVariant, SealId, Tile } from '../engine/types';

/**
 * Icônes SVG massives façon tampon d'imprimerie / pièces d'échecs modernes.
 * Silhouettes pleines (fill), 3 formes géométriques maximum par icône,
 * centrage optique strict dans un cadre 64×64.
 */
export const Icons = {
  /** Héros selon la classe (Chevalier, Alchimiste, Artificier — <= 3 formes) */
  hero(heroClass: HeroClassId = 'knight'): string {
    switch (heroClass) {
      case 'alchemist':
        return `<svg class="tile-svg" viewBox="0 0 64 64" aria-hidden="true">
          <path d="M32 9L52 25L45 53H19L12 25Z" fill="currentColor"/>
          <circle cx="32" cy="33" r="8.5" fill="#1A1917"/>
          <circle cx="32" cy="33" r="3.5" fill="#D99B26"/>
        </svg>`;
      case 'artificer':
        return `<svg class="tile-svg" viewBox="0 0 64 64" aria-hidden="true">
          <polygon points="32,8 51,21 51,43 32,56 13,43 13,21" fill="currentColor"/>
          <circle cx="25" cy="32" r="5.5" fill="#1A1917"/>
          <circle cx="39" cy="32" r="5.5" fill="#1A1917"/>
        </svg>`;
      case 'knight':
      default:
        return `<svg class="tile-svg" viewBox="0 0 64 64" aria-hidden="true">
          <path d="M16 14L32 8L48 14V36L32 54L16 36Z" fill="currentColor"/>
          <path d="M22 27H42V33H35V45H29V33H22Z" fill="#1A1917"/>
        </svg>`;
    }
  },

  /**
   * Monstres — 4 paliers par densité d'encre et masse de silhouette :
   * - Slime : tracé simple épuré
   * - Squelette : crâne plein massif
   * - Gargouille : blason cornu plein monumental
   * - Gardien : couronne souveraine pleine (Mini-Boss)
   */
  monster(variant: MonsterVariant): string {
    switch (variant) {
      case 'slime':
        return `<svg class="tile-svg tile-svg-t1" viewBox="0 0 64 64" aria-hidden="true">
          <path d="M32 16C20 16 12 27 12 39C12 47 20 51 32 51C44 51 52 47 52 39C52 27 44 16 32 16Z" fill="none" stroke="currentColor" stroke-width="5.5" stroke-linejoin="round"/>
          <circle cx="24" cy="36" r="3.6" fill="currentColor"/>
          <circle cx="40" cy="36" r="3.6" fill="currentColor"/>
        </svg>`;
      case 'skeleton':
        return `<svg class="tile-svg tile-svg-t2" viewBox="0 0 64 64" aria-hidden="true">
          <path d="M32 10C19 10 12 19 12 31C12 38 16 43 21 45V54H27V48H30V54H34V48H37V54H43V45C48 43 52 38 52 31C52 19 45 10 32 10Z" fill="currentColor"/>
          <circle cx="23.5" cy="31" r="5" fill="#F7E4E1"/>
          <circle cx="40.5" cy="31" r="5" fill="#F7E4E1"/>
        </svg>`;
      case 'gargoyle':
        return `<svg class="tile-svg tile-svg-t3" viewBox="0 0 64 64" aria-hidden="true">
          <path d="M10 10L24 20H40L54 10L56 36L32 56L8 36Z" fill="currentColor"/>
          <polygon points="18,30 29,34 21,39" fill="#F7E4E1"/>
          <polygon points="46,30 35,34 43,39" fill="#F7E4E1"/>
        </svg>`;
      case 'guardian':
        return `<svg class="tile-svg tile-svg-guardian" viewBox="0 0 64 64" aria-hidden="true">
          <polygon points="10,48 12,18 24,30 32,12 40,30 52,18 54,48" fill="currentColor"/>
          <rect x="10" y="51" width="44" height="5" fill="currentColor"/>
          <polygon points="32,31 37,39 32,45 27,39" fill="#F7E4E1"/>
        </svg>`;
    }
  },

  /** Potion : fiole pleine gravée (3 formes) */
  potion(): string {
    return `<svg class="tile-svg" viewBox="0 0 64 64" aria-hidden="true">
      <rect x="25" y="10" width="14" height="6" fill="currentColor"/>
      <path d="M27 18H37V25L49 41C51 45 48 53 41 53H23C16 53 13 45 15 41L27 25Z" fill="currentColor"/>
      <path d="M30 33H34V38H39V42H34V47H30V42H25V38H30Z" fill="#E1F2EA"/>
    </svg>`;
  },

  /** Bouclier : écu plein héraldique (2 formes) */
  shield(): string {
    return `<svg class="tile-svg" viewBox="0 0 64 64" aria-hidden="true">
      <path d="M32 10L51 17V34C51 45 43 52 32 56C21 52 13 45 13 34V17Z" fill="currentColor"/>
      <path d="M32 18L43 22V33C43 40 38 45 32 48Z" fill="#E2EEF8"/>
    </svg>`;
  },

  /** Or : losange / lingot frappé (2 formes) */
  gold(): string {
    return `<svg class="tile-svg" viewBox="0 0 64 64" aria-hidden="true">
      <polygon points="32,10 52,32 32,54 12,32" fill="currentColor"/>
      <polygon points="32,21 41,32 32,43 23,32" fill="#FBF0D1"/>
    </svg>`;
  },

  /** Piège à pics : 3 pointes pleines si actif, plaque basse rétractée si désarmé */
  trap(active: boolean): string {
    if (active) {
      return `<svg class="tile-svg" viewBox="0 0 64 64" aria-hidden="true">
        <polygon points="10,50 19,18 28,50" fill="currentColor"/>
        <polygon points="22,50 32,12 42,50" fill="currentColor"/>
        <polygon points="36,50 45,18 54,50" fill="currentColor"/>
      </svg>`;
    }
    return `<svg class="tile-svg" viewBox="0 0 64 64" aria-hidden="true">
      <rect x="12" y="29" width="40" height="8" fill="currentColor"/>
      <circle cx="22" cy="33" r="2.6" fill="#E5E0D5"/>
      <circle cx="42" cy="33" r="2.6" fill="#E5E0D5"/>
    </svg>`;
  },

  /** Bombe : sphère pleine + mèche/étincelle (3 formes) */
  bomb(): string {
    return `<svg class="tile-svg" viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="29" cy="37" r="17" fill="currentColor"/>
      <rect x="25" y="16" width="8" height="7" fill="currentColor"/>
      <polygon points="46,10 49,17 56,20 49,23 46,30 43,23 36,20 43,17" fill="currentColor"/>
    </svg>`;
  },

  /** Coffre scellé (Étage 2+) : coffre massif + serrure (indice discret rouge si Mimic) */
  chest(trapped: boolean): string {
    const lockFill = trapped ? '#C92A2A' : '#FAF8F2';
    return `<svg class="tile-svg" viewBox="0 0 64 64" aria-hidden="true">
      <rect x="11" y="17" width="42" height="12" rx="2" fill="currentColor"/>
      <rect x="13" y="32" width="38" height="20" rx="2" fill="currentColor"/>
      <rect x="28" y="27" width="8" height="10" fill="${lockFill}"/>
    </svg>`;
  },

  /** Autel de Sang (Étage 3+) : calice de pierre & goutte pleine (2 formes) */
  altar(): string {
    return `<svg class="tile-svg" viewBox="0 0 64 64" aria-hidden="true">
      <path d="M32 10C32 10 45 25 45 34C45 41.5 39.2 47 32 47C24.8 47 19 41.5 19 34C19 25 32 10 32 10Z" fill="currentColor"/>
      <rect x="14" y="50" width="36" height="6" fill="currentColor"/>
    </svg>`;
  },

  /** Escalier vers l'étage suivant : 4 marches gravées pleines (2 formes) */
  stairs(): string {
    return `<svg class="tile-svg" viewBox="0 0 64 64" aria-hidden="true">
      <polygon points="10,52 10,41 21,41 21,31 33,31 33,21 44,21 44,12 54,12 54,52" fill="currentColor"/>
      <polygon points="14,14 28,14 21,24" fill="currentColor"/>
    </svg>`;
  },

  /** Tampons minimalistes des 6 Sceaux */
  seal(sealId: SealId): string {
    switch (sealId) {
      case 'forge':
        return Icons.shield();
      case 'sapper':
        return Icons.bomb();
      case 'thorns':
        return Icons.trap(true);
      case 'greed':
        return Icons.gold();
      case 'grace':
        return `<svg class="tile-svg" viewBox="0 0 64 64" aria-hidden="true">
          <polygon points="32,8 39,25 57,25 42,36 48,54 32,43 16,54 22,36 7,25 25,25" fill="currentColor"/>
        </svg>`;
      case 'vampiric':
        return Icons.altar();
    }
  },

  forTile(tile: Tile, heroClass: HeroClassId = 'knight'): string {
    switch (tile.kind) {
      case 'hero':
        return Icons.hero(heroClass);
      case 'monster':
        return Icons.monster(tile.variant);
      case 'potion':
        return Icons.potion();
      case 'shield':
        return Icons.shield();
      case 'gold':
        return Icons.gold();
      case 'trap':
        return Icons.trap(tile.active);
      case 'bomb':
        return Icons.bomb();
      case 'chest':
        return Icons.chest(tile.trapped);
      case 'altar':
        return Icons.altar();
      case 'stairs':
        return Icons.stairs();
    }
  },

  menu(): string {
    return `<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <rect x="3" y="5" width="18" height="2.6"/>
      <rect x="3" y="10.7" width="18" height="2.6"/>
      <rect x="3" y="16.4" width="18" height="2.6"/>
    </svg>`;
  },

  soundOn(): string {
    return `<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <polygon points="3,9 8,9 14,4 14,20 8,15 3,15"/>
      <path d="M17.5 8.5A5.5 5.5 0 0 1 17.5 15.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="square"/>
    </svg>`;
  },

  soundOff(): string {
    return `<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <polygon points="3,9 8,9 14,4 14,20 8,15 3,15"/>
      <path d="M17 9L22 15M22 9L17 15" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="square"/>
    </svg>`;
  },

  restart(): string {
    return `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="square" aria-hidden="true">
      <path d="M4 12a8 8 0 1 0 2.5-5.8L4 8.5"/>
      <polygon points="3,3 3,9.5 9.5,9.5" fill="currentColor" stroke="none"/>
    </svg>`;
  },
} as const;
