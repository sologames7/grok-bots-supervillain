# QG — barre de menus macOS

Application SwiftUI légère pour macOS 13 ou plus récent, Apple Silicon. Elle vit dans la barre de menus (`MenuBarExtra`, `LSUIElement`) : pas d'icône dans le Dock.

Le dépôt est public. Aucune URL privée, aucun jeton, aucun nom réel. Au premier lancement, l'app affiche des données **Démo**. L'URL, le jeton et l'intervalle se règlent ensuite dans Réglages.

## Contenu

- Barres faim et eau en 10 segments, inventaire en petites cases
- Badge **lucide** ou **autopilote**, mode de contexte, règle voix dès 08:30
- Flotte par pôle (violet, bleu, orange, cyan, rouge, jaune, vert), usage hebdomadaire et date de reset
- Icône de barre de menus : mini-barre de faim

Sources : `DemoSource` (défaut) et `HTTPSource` (GET JSON). Schéma : [SCHEMA.md](SCHEMA.md).

Le jeton Bearer facultatif est gardé dans le Trousseau macOS, jamais dans `UserDefaults`.

## Batterie

- Rafraîchissement toutes les 10 minutes par défaut, timer avec tolérance 60 s
- Pause en mode économie d'énergie, écran verrouillé, veille, ou hors ligne
- Rafraîchissement immédiat à l'ouverture du menu
- Pas d'animation continue, pas de WebView, pas d'Electron

## Construire

Prérequis : macOS 13+, Xcode ou les outils Swift.

```bash
cd apps/qg-mac
swift build -c release
swift test
./Scripts/assemble-app.sh
```

L'app produite est `apps/qg-mac/dist/QG.app`, signée ad hoc.

Sur un Mac Intel, produire un binaire universel :

```bash
UNIVERSAL=1 ./Scripts/assemble-app.sh
```

Le workflow CI essaie `macos-15`, `macos-26` puis `macos-15-intel` (Intel, binaire universel). `macos-14` et `macos-13` ne sont plus fournis par GitHub. Le premier job qui réussit publie `QG-macOS.zip`. Un run annulé faute de runner n'est pas un succès. Sur le runner Intel, le test ImageRenderer est ignoré si Metal n'est pas utilisable ; les captures et le GIF viennent alors d'un runner Apple Silicon.

Captures démo (ImageRenderer) puis GIF :

```bash
swift run -c release QGSnapshots dist/snapshots
./Scripts/make-gif.sh dist/snapshots dist/qg-demo.gif
```

## Ouvrir une app non notariée

L'archive CI n'est pas notariée par Apple. macOS peut bloquer le premier lancement. Un geste par étape :

1. Télécharger `QG-macOS.zip` depuis l'artefact du workflow **QG macOS**, ou depuis le build produit hors CI si celui-ci est fourni.
2. Double-cliquer le zip pour extraire `QG.app`.
3. Placer `QG.app` dans le dossier Applications, ou le laisser dans Téléchargements.
4. Maintenir la touche Contrôle et cliquer `QG.app` (ou clic droit).
5. Choisir **Ouvrir**.
6. Dans la boîte de dialogue, cliquer encore **Ouvrir**.
7. Vérifier qu'une mini-barre apparaît dans la barre de menus, en haut à droite.
8. Cliquer cette icône pour ouvrir le HUD. Le badge **Démo** confirme les données d'exemple.
9. Ouvrir **Réglages** pour saisir l'URL et le jeton, puis **Enregistrer**.

Si macOS affiche encore un refus : ouvrir Réglages Système → Confidentialité et sécurité, puis autoriser l'ouverture de QG.

## Réglages

| Champ | Stockage |
| --- | --- |
| URL | `UserDefaults` (`qg.dashboardURL`) |
| Intervalle | `UserDefaults` (`qg.refreshIntervalSeconds`) |
| Jeton | Trousseau macOS uniquement |

URL vide = mode Démo.
