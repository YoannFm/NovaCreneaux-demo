# Démo de NovaCreneaux

Démonstration en ligne de [NovaCreneaux](https://github.com/YoannFm/NovaCreneaux), la réservation de créneaux pour un CDI, une médiathèque ou un service.

Le site tourne entièrement dans le navigateur du visiteur : PHP compilé en WebAssembly exécute le vrai site, avec une base SQLite en mémoire. Aucun serveur, rien n'est envoyé. Recharger la page remet la démo à zéro.

## Comptes

Les boutons du bandeau connectent directement. Mot de passe de tous les comptes : `demo1234`.

| Compte | Adresse |
|---|---|
| Administrateur | `admin@exemple.fr` |
| Personnel (réservations, comptes, sanctions, pages) | `personnel@exemple.fr` |
| Élève | `eleve@exemple.fr` |

## Fonctionnement

- `site/build.sh` part de l'archive d'une version publiée du site, ajoute la configuration de la démo et la base remplie par `site/seed.php` (toutes les extensions du catalogue installées et activées), et produit `public/app.zip`.
- `src/php-worker.js` charge PHP 8.3, extrait cette archive en mémoire et sert le site. `public/sw.js` intercepte les adresses `.../site/...` et les lui transmet ; `src/main.js` fait le lien et propose les comptes.
- À l'ouverture, `site/boot.php` avance les dates de la base d'un nombre entier de semaines : les réservations restent autour d'aujourd'hui.
- Le workflow `Demo` reconstruit la démo à chaque envoi et chaque nuit, avec la dernière version publiée du site, puis l'essaie dans Chromium avant de la mettre en ligne.

## En local

PHP 8.3 (pdo_sqlite, zip), Node 20+, `zip` et `unzip`.

```bash
npm ci
site/build.sh novacreneaux-X.Y.Z.zip public/app.zip
npm run build
npx playwright install chromium
npm test
```

`DEMO_BASE` donne le chemin de publication (par défaut `/NovaCreneaux-demo/`), à la construction comme à l'essai.
