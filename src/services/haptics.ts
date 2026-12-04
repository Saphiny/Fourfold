import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';

/**
 * Abstraction haptique unifiée :
 * - Utilise @capacitor/haptics en conteneur natif iOS / Android
 * - Bascule proprement sur navigator.vibrate sur navigateur mobile compatible
 * - Silencieuse sans erreur sur desktop / iOS Safari Web
 */
export class HapticsService {
  private enabled = true;

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public light(): void {
    if (!this.enabled) return;
    if (Capacitor.isNativePlatform()) {
      void Haptics.impact({ style: ImpactStyle.Light }).catch(() => undefined);
      return;
    }
    this.vibrateWeb(8);
  }

  public medium(): void {
    if (!this.enabled) return;
    if (Capacitor.isNativePlatform()) {
      void Haptics.impact({ style: ImpactStyle.Medium }).catch(() => undefined);
      return;
    }
    this.vibrateWeb(16);
  }

  public heavy(): void {
    if (!this.enabled) return;
    if (Capacitor.isNativePlatform()) {
      void Haptics.impact({ style: ImpactStyle.Heavy }).catch(() => undefined);
      return;
    }
    this.vibrateWeb([22, 24, 32]);
  }

  public warning(): void {
    if (!this.enabled) return;
    if (Capacitor.isNativePlatform()) {
      void Haptics.notification({ type: NotificationType.Warning }).catch(
        () => undefined,
      );
      return;
    }
    this.vibrateWeb([14, 20, 14]);
  }

  public error(): void {
    if (!this.enabled) return;
    if (Capacitor.isNativePlatform()) {
      void Haptics.notification({ type: NotificationType.Error }).catch(
        () => undefined,
      );
      return;
    }
    this.vibrateWeb([35, 40, 55]);
  }

  private vibrateWeb(pattern: number | number[]): void {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(pattern);
      } catch {
        // Ignoré sur les navigateurs bloquant la vibration
      }
    }
  }
}
