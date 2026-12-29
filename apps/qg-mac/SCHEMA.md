# Schéma JSON du tableau de bord QG

`HTTPSource` fait un `GET` sur l'URL réglée au premier lancement. La réponse attendue est un objet JSON. **Tous les champs sont optionnels.** Un champ absent, `null`, ou d'un type inattendu est ignoré : le décodage ne lève pas d'erreur.

Les vraies valeurs (URL, jeton) ne sont pas dans le dépôt. Elles se règlent dans l'écran Réglages.

## Objet racine

| Champ | Type attendu | Rôle |
| --- | --- | --- |
| `hunger` | nombre ou chaîne numérique | Faim. `0...10` = segments. `>10` et `≤100` = pourcentage converti en 10 segments. |
| `water` | nombre ou chaîne numérique | Eau, même échelle que `hunger`. |
| `inventory` | tableau | Objets d'inventaire. Chaque entrée peut être une chaîne, ou un objet avec `name`, `label` ou `id`. |
| `mode` | chaîne | Contexte : `Privé`, `Bureau éloigné`, `Cyber café`, `No talking` (alias anglais acceptés). |
| `lucid` | booléen, nombre ou chaîne | `true` / `lucide` → badge **lucide**. Sinon **autopilote**. |
| `voiceFrom` | chaîne `HH:MM` | Heure à partir de laquelle la voix est active. Défaut d'affichage : `08:30`. |
| `fleet` | objet | Voir ci-dessous. |
| `usage` | objet | Voir ci-dessous. |

## `fleet`

| Champ | Type | Rôle |
| --- | --- | --- |
| `active` | nombre | Nombre de bots actifs. Si absent, somme des `count` des pôles. |
| `poles` | tableau d'objets | Regroupement par pôle. |

Chaque pôle :

| Champ | Type | Rôle |
| --- | --- | --- |
| `name` | chaîne | Libellé générique. Défaut : `Pôle`. |
| `color` | chaîne | `violet`, `blue`/`bleu`, `orange`, `cyan`, `red`/`rouge`, `yellow`/`jaune`, `green`/`vert`. |
| `count` | nombre | Effectif du pôle. |

## `usage`

| Champ | Type | Rôle |
| --- | --- | --- |
| `percent` | nombre ou chaîne | Pourcentage d'usage hebdomadaire. |
| `resetsAt` | chaîne ISO-8601, `YYYY-MM-DD`, ou timestamp Unix | Date de remise à zéro. |

## Exemple générique

```json
{
  "hunger": 7,
  "water": 5,
  "inventory": ["Carnet", "Gourde"],
  "mode": "Privé",
  "lucid": true,
  "voiceFrom": "08:30",
  "fleet": {
    "active": 3,
    "poles": [
      { "name": "Pôle A", "color": "violet", "count": 2 },
      { "name": "Pôle B", "color": "cyan", "count": 1 }
    ]
  },
  "usage": {
    "percent": 37,
    "resetsAt": "2026-07-06T00:00:00Z"
  }
}
```

## Authentification

Si un jeton est enregistré dans le Trousseau macOS, la requête envoie :

```
Authorization: Bearer <jeton>
Accept: application/json
```

Le jeton n'est jamais écrit dans `UserDefaults`, dans le code source, ni dans les journaux.
