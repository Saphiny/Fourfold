# Fourfold: 4x4 Roguelike

Micro-roguelike tactique **4×4** pensé comme un jeu mobile premium à **0,99 €** (**iOS / Android / Web**) : zéro publicité, zéro achat intégré, **100 % hors-ligne**, visuels vectoriels SVG dessinés en code et synthèse sonore procédurale Web Audio API.

---

## 1. Règles du jeu & Boucle tactique

- **Héros** : Démarre au centre avec `10/10 PV` et `0/10 Bouclier`.
- **Déplacement & Glissement de la traîne** : Chaque coup déplace le Héros d'**1 case orthogonale** (swipe tactile `>= 24px`, tap sur case adjacente, ou clavier Flèches / WASD / ZQSD). Toutes les dalles situées *derrière* l'ancienne case du Héros sur le même axe glissent d'une case dans le sens du mouvement, et une nouvelle dalle apparaît sur la bordure libérée.
- **Catalogue des 6 tuiles** :
  1. **Monstre** (`Slime 2-4`, `Squelette 5-7`, `Gargouille 8-12`) : Dégâts absorbés d'abord par le Bouclier, surplus retiré aux PV. Récompense de survie `V × 10 × Combo`.
  2. **Potion** (`2-5`, jusqu'à `6` en profondeur) : Soigne les PV (`+10 pts` si PV déjà au maximum).
  3. **Bouclier** (`2-5`, jusqu'à `6` en profondeur) : Renforce l'armure (`+10 pts` si Bouclier déjà au maximum).
  4. **Or** (`2-6`) : Rapporte `V × 15 × Combo` et alimente le combo.
  5. **Piège à pics** (`3-6`) : Alterne d'état à chaque fin de tour (`actif` : inflige `V` dégâts et brise le combo ; `désarmé` : inoffensif, `+25 pts`).
  6. **Bombe** : Explose en croix sur les 4 cases orthogonales adjacentes et transmute tous les **Monstres** et **Pièges** touchés en **Or** de même valeur sans blesser le Héros.
- **Combo (`×1` → `×5`)** : Alimenté par l'Or, les Bombes et les Monstres vaincus sans perte de PV, avec une fenêtre de grâce de **2 tours**.
- **Modes de jeu** :
  - **Classique** : Graine aléatoire, sauvegarde automatique de la session et du meilleur score.
  - **Défi du Jour** : Graine déterministe Mulberry32 basée sur la date locale `YYYY-MM-DD`. Un seul score officiel validé par jour, rejouable librement en entraînement, avec partage façon Wordle.

---

## 2. Architecture du projet

```text
src/
├── engine/
│   ├── types.ts         # Types stricts (Tile, GameState, Direction, MoveResult, DailySeed)
│   ├── prng.ts          # PRNG déterministe (Mulberry32) + graine quotidienne YYYY-MM-DD
│   ├── spawner.ts       # Pondération par étage + garde-fous anti-softlock (Tour 0 & Pity 65 %)
│   ├── grid.ts          # Moteur pur : déplacement, traîne, combat, pièges alternés, bombes
│   └── grid.test.ts     # Suite complète de tests unitaires (Vitest)
├── audio/
│   └── soundEngine.ts   # Synthétiseur procédural Web Audio API (pitch d'or dynamique au combo)
├── services/
│   ├── storage.ts       # Persistance localStorage (records, session active, Défi du Jour)
│   └── haptics.ts       # Abstraction haptique (@capacitor/haptics + fallback navigator.vibrate)
├── ui/
│   ├── icons.ts         # Icônes SVG vectorielles sur-mesure
│   ├── renderer.ts      # Rendu 4x4 accéléré GPU (translate3d), textes flottants, screen-shake
│   ├── input.ts         # Swipe tactile (seuil 24px), tap orthogonal adjacent & clavier
│   └── screens.ts       # HUD à un pouce, sélecteur de mode, modale Règles, overlay Game Over
├── styles/
│   └── main.css         # Design system OLED basalte/ambre, safe-areas, animations GPU
└── main.ts              # Orchestration générale
```

---

## 3. Installation, Développement & Tests

Prérequis : **Node.js >= 20** et **npm**.

```bash
# Installer les dépendances
npm install

# Lancer le serveur de développement
npm run dev

# Exécuter la suite de tests unitaires du moteur (Vitest)
npx vitest run

# Vérification stricte TypeScript + Build de production optimisé (< 150 Ko)
npx tsc --noEmit && npm run build

# Prévisualiser le bundle de production
npm run preview
```

---

## 4. Packaging Mobile Natif (Capacitor iOS & Android)

Le projet inclut `capacitor.config.ts` (`appId: 'com.fourfold.game'`, `appName: 'Fourfold'`, `webDir: 'dist'`) ainsi que l'icône maîtresse vectorielle dans `resources/icon.svg`.

### 1. Générer le bundle web de production
```bash
npm run build
```

### 2. Ajouter les plateformes natives iOS et Android
```bash
npm install @capacitor/ios @capacitor/android
npx cap add ios
npx cap add android
```

### 3. Générer les icônes et splash screens natifs depuis `resources/icon.svg`
```bash
npx @capacitor/assets generate --iconBackgroundColor '#000000' --splashBackgroundColor '#000000'
```

### 4. Synchroniser et ouvrir dans Xcode / Android Studio
```bash
npx cap sync

# Ouvrir sur macOS pour compilation / signature App Store
npx cap open ios

# Ouvrir dans Android Studio pour génération d'AAB / APK Google Play
npx cap open android
```
