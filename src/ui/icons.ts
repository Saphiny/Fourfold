import type { MonsterVariant, Tile } from '../engine/types';

/**
 * Catalogue d'icônes vectorielles SVG sur-mesure dessinées en code.
 * Conçues pour une lisibilité immédiate sur écran mobile OLED en moins de 200 ms.
 */
export const Icons = {
  hero(): string {
    return `<svg class="tile-svg" viewBox="0 0 64 64" aria-hidden="true">
      <path d="M16 17L32 11L48 17V36L32 53L16 36Z" fill="currentColor"/>
      <polygon points="21,28 43,28 41,34 23,34" fill="#18120B"/>
      <polygon points="29.5,32 34.5,32 34.5,46 32,49.5 29.5,46" fill="#18120B"/>
    </svg>`;
  },

  monster(variant: MonsterVariant): string {
    switch (variant) {
      case 'slime':
        return `<svg class="tile-svg" viewBox="0 0 64 64" aria-hidden="true">
          <path d="M32 14C21 14 13 25 13 37C13 46 20 51 32 51C44 51 51 46 51 37C51 25 43 14 32 14Z" fill="currentColor"/>
          <polygon points="21,34 29,37 23,41" fill="#16090C"/>
          <polygon points="43,34 35,37 41,41" fill="#16090C"/>
          <circle cx="24" cy="24" r="2.6" fill="#FFFFFF" fill-opacity="0.24"/>
        </svg>`;
      case 'skeleton':
        return `<svg class="tile-svg" viewBox="0 0 64 64" aria-hidden="true">
          <path d="M32 12C20.5 12 14 20 14 30C14 36.5 17.5 41 22 43.5V51H27V46H30.5V51H33.5V46H37V51H42V43.5C46.5 41 50 36.5 50 30C50 20 43.5 12 32 12Z" fill="currentColor"/>
          <polygon points="21,28 29,30 27,36 20,34" fill="#17080D"/>
          <polygon points="43,28 35,30 37,36 44,34" fill="#17080D"/>
          <polygon points="32,35 29.2,40.5 34.8,40.5" fill="#17080D"/>
        </svg>`;
      case 'gargoyle':
        return `<svg class="tile-svg" viewBox="0 0 64 64" aria-hidden="true">
          <path d="M14 14L25 23H39L50 14L53 35L32 53L11 35Z" fill="currentColor"/>
          <polygon points="19,30 29,34 21,38" fill="#17050C"/>
          <polygon points="45,30 35,34 43,38" fill="#17050C"/>
          <polygon points="27,43 32,47 37,43 35,40 29,40" fill="#17050C"/>
        </svg>`;
    }
  },

  potion(): string {
    return `<svg class="tile-svg" viewBox="0 0 64 64" aria-hidden="true">
      <rect x="26" y="11" width="12" height="5" rx="2" fill="currentColor"/>
      <path d="M28 16H36V23L48 39C50.5 42.5 48 51 41 51H23C16 51 13.5 42.5 16 39L28 23Z" fill="currentColor" fill-opacity="0.24" stroke="currentColor" stroke-width="3.5" stroke-linejoin="round"/>
      <path d="M19.5 39.5C24 37.5 29 41.5 34 39.5C38 38 42 38.5 44.5 39.5C46 42.5 44.2 47.5 40.2 47.5H23.8C19.8 47.5 18 42.5 19.5 39.5Z" fill="currentColor"/>
      <path d="M32 29V37M28 33H36" stroke="#0B2219" stroke-width="2.6" stroke-linecap="round"/>
    </svg>`;
  },

  shield(): string {
    return `<svg class="tile-svg" viewBox="0 0 64 64" aria-hidden="true">
      <path d="M32 12L49 18V33C49 43.5 41.5 50.2 32 54C22.5 50.2 15 43.5 15 33V18Z" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="3.6" stroke-linejoin="round"/>
      <path d="M32 19L42 22.8V32.2C42 38.8 37.6 43.5 32 46.4V19Z" fill="currentColor"/>
    </svg>`;
  },

  gold(): string {
    return `<svg class="tile-svg" viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="33" r="18" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="3.6"/>
      <path d="M32 21L41 33L32 45L23 33Z" fill="currentColor"/>
      <circle cx="32" cy="33" r="3.2" fill="#241E09"/>
    </svg>`;
  },

  trap(active: boolean): string {
    if (active) {
      return `<svg class="tile-svg" viewBox="0 0 64 64" aria-hidden="true">
        <polygon points="13,48 20,20 27,48" fill="currentColor"/>
        <polygon points="25,48 32,14 39,48" fill="currentColor"/>
        <polygon points="37,48 44,20 51,48" fill="currentColor"/>
        <rect x="11" y="47" width="42" height="4.5" rx="2" fill="currentColor" fill-opacity="0.65"/>
      </svg>`;
    }
    return `<svg class="tile-svg" viewBox="0 0 64 64" aria-hidden="true">
      <rect x="13" y="22" width="38" height="24" rx="5" fill="none" stroke="currentColor" stroke-width="2.8" stroke-dasharray="5 4"/>
      <circle cx="23" cy="34" r="3" fill="currentColor"/>
      <circle cx="32" cy="34" r="3" fill="currentColor"/>
      <circle cx="41" cy="34" r="3" fill="currentColor"/>
    </svg>`;
  },

  bomb(): string {
    return `<svg class="tile-svg" viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="30" cy="36" r="15.5" fill="currentColor"/>
      <path d="M38 22L42 18" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>
      <path d="M41 19C44 15 49 15 51 18" fill="none" stroke="#FFE066" stroke-width="2.8" stroke-linecap="round"/>
      <polygon points="51,11 52.8,15.2 57,17 52.8,18.8 51,23 49.2,18.8 45,17 49.2,15.2" fill="#FFE066"/>
      <path d="M30 28V44M22 36H38" stroke="#291606" stroke-width="3.2" stroke-linecap="round"/>
    </svg>`;
  },

  forTile(tile: Tile): string {
    switch (tile.kind) {
      case 'hero':
        return Icons.hero();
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
    }
  },

  heartMini(): string {
    return `<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 21s-7.2-4.6-9.5-8.9C.7 8.7 2.8 4.5 6.8 4.5c2.2 0 3.9 1.2 5.2 2.9 1.3-1.7 3-2.9 5.2-2.9 4 0 6.1 4.2 4.3 7.6C19.2 16.4 12 21 12 21z"/>
    </svg>`;
  },

  shieldMini(): string {
    return `<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 2L20 5.2v6.3c0 5.3-3.4 9.3-8 10.8-4.6-1.5-8-5.5-8-10.8V5.2L12 2z"/>
    </svg>`;
  },

  soundOn(): string {
    return `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor" fill-opacity="0.18"/>
      <path d="M15.5 8.5a5 5 0 0 1 0 7"/>
      <path d="M18.8 5.8a9 9 0 0 1 0 12.4"/>
    </svg>`;
  },

  soundOff(): string {
    return `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/>
      <line x1="22" y1="9" x2="16" y2="15"/>
      <line x1="16" y1="9" x2="22" y2="15"/>
    </svg>`;
  },

  restart(): string {
    return `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M3 12a9 9 0 1 0 3-6.7L3 8"/>
      <polyline points="3 3 3 8 8 8"/>
    </svg>`;
  },

  share(): string {
    return `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <circle cx="18" cy="5" r="3"/>
      <circle cx="6" cy="12" r="3"/>
      <circle cx="18" cy="19" r="3"/>
      <line x1="8.6" y1="13.5" x2="15.4" y2="17.5"/>
      <line x1="15.4" y1="6.5" x2="8.6" y2="10.5"/>
    </svg>`;
  },
} as const;
