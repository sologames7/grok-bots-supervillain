# Bureau 3D reconfigurable

## « Je vous supervise »

Un espace de bureau 3D générique et modulable : le poste central **CEO_Center** permet de superviser seize postes **Bot_01** à **Bot_16** répartis autour de lui. Les murs peuvent être déplacés, tournés, redimensionnés ou masqués pour faire évoluer l'aménagement et préparer de futurs locaux physiques.

La scène initiale mesure **16 m × 12 m**, avec une hauteur sous plafond de **3,20 m**. C'est une maquette conceptuelle, à faire vérifier par un professionnel avant toute construction.

## Confidentialité

Ce dépôt est public et partageable. **Zéro secret, zéro donnée personnelle (PII).** Ne versionner que du code et des exemples génériques.

- Ne jamais commiter de noms réels, d'adresses, d'identifiants, de tokens, de mots de passe, de captures privées, d'organigrammes ou de données d'activité.
- Conserver les données réelles et les scènes personnalisées uniquement en local, dans `local-data/` ou dans des fichiers `*.local.*`.
- Vérifier le contenu de chaque fichier avant de le publier. Le fichier `.gitignore` ne remplace pas cette vérification.

## Organisation de la scène

| Collection | Contenu |
| --- | --- |
| `00_Structure` | Dalle, cadre périphérique du plafond, grille de référence de 1 m et végétation |
| `01_Walls_Exterior` | Quatre murs extérieurs avec fenêtres vitrées et une entrée |
| `02_Walls_Interior_Reconfigurable` | `Wall_Partition_North`, `Wall_Partition_East`, `Wall_Partition_South`, `Wall_Partition_West` |
| `03_Zone_CEO_Center` | Poste central de supervision et son siège |
| `04_Zone_Bots` | Seize postes modulaires, de `Bot_01` à `Bot_16`, en quatre zones |
| `05_Lighting_Camera` | Éclairage architectural et caméra de vue d'ensemble |

L'origine de chaque mur se trouve au milieu de sa base. Pour dégager la vue d'ensemble, les murs sud et est ainsi que le cadre du plafond sont masqués par défaut : leur géométrie reste complète et ils peuvent être réaffichés dans l'Outliner.

## Installation locale

Prérequis : [Blender](https://www.blender.org/download/) 3.0 ou plus récent et [uv](https://docs.astral.sh/uv/).

Sur macOS, avec Homebrew :

```bash
brew install --cask blender
brew install uv
```

Installer l'extension [MCP for Blender](https://github.com/ahujasid/mcp-for-blender) (anciennement Blender MCP, projet communautaire indépendant de la Blender Foundation) :

```bash
uvx mcp-for-blender install-addon
```

Dans Blender, ouvrir **Edit → Preferences → Add-ons** et activer **Interface: MCP for Blender**. Dans la vue 3D, appuyer sur **N** et ouvrir l'onglet **MCP for Blender**. Si le serveur n'est pas démarré, cliquer sur **Start MCP Server**. Garder le serveur sur l'adresse locale (`localhost`, port `9876` par défaut).

Ajouter ensuite le serveur MCP à la configuration du client compatible :

```json
{
  "mcpServers": {
    "blender": {
      "command": "uvx",
      "args": ["mcp-for-blender"]
    }
  }
}
```

L'ancienne commande `uvx blender-mcp` reste compatible. Si le client ne trouve pas `uvx`, indiquer son chemin absolu (visible avec `which uvx`). Ne lancer qu'une seule instance du serveur MCP.

## Générer la scène

Depuis la racine du dépôt, sur macOS :

```bash
/Applications/Blender.app/Contents/MacOS/Blender --background --python scripts/generate_hq_scene.py -- local-data/hq-base.blend
open -a Blender local-data/hq-base.blend
```

Sur Linux ou Windows, utiliser la commande `blender` avec les mêmes arguments.

**Attention :** le script crée une nouvelle scène et remplace le fichier de sortie indiqué. Enregistrer les modifications manuelles sous un autre nom avant de régénérer.

## Modifier l'aménagement

- Modifier les paramètres en tête de `scripts/generate_hq_scene.py`, notamment `WIDTH`, `DEPTH`, `HEIGHT` et `PARTITIONS`, puis régénérer la scène.
- Dans Blender, sélectionner un mur : **G** pour déplacer, **R** puis **Z** pour tourner, **S** pour redimensionner, **H** pour masquer et **Alt+H** pour réafficher.
- Avec le client MCP connecté, demander par exemple : « Déplace Wall_Partition_North de 50 cm vers l'est » ou « Masque Wall_Partition_West ».

Exemple pour la console Python de Blender :

```python
import bpy, math

wall = bpy.data.objects["Wall_Partition_North"]
wall.location.x += 0.5
wall.rotation_euler.z += math.radians(90)
```
