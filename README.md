# IronCoins

PWA mobile-first de suivi sportif 100 % vanilla (**HTML, CSS, JavaScript**) et **100 % `localStorage`**, conçue pour fonctionner intégralement **hors-ligne** dès la deuxième ouverture.

## Programme inclus
- **Lundi** : Tractions · Chest press · Seated cable rows · Leaning lateral raise · Pushdown straight bar
- **Mardi** : Vertical leg press · Soulevé de terre roumain · Cable curl · Hip thrust haltères · Face pull
- **Jeudi** : Tractions · Chest press · Seated cable rows · Leaning lateral raise · Cable overhead extension
- **Vendredi** : Vertical leg press · Soulevé de terre roumain · Brachialis curl · Hip thrust haltères · Face pull

## Fonctionnalités
- **Surcharge progressive stricte** : 3 séries obligatoires + série 4 facultative ; chaque série démarre au minimum réalisé lors de la séance précédente de cet exercice (impossible de descendre en dessous).
- **Feedback Dark Arcade** : animation de pièce d'or 3D volante à chaque répétition ajoutée, célébration de complétion à la 3e série validée, vibrations tactiles (silencieux hors chrono).
- **Chrono 80s persistant** : pilule compacte toujours visible en haut à droite, démarrage manuel au tap, basé sur timestamp absolu (résiste à la veille et aux rechargements), bip sonore synthétisé + vibration à 0s.
- **Statistiques & Gains** : KPIs globaux, courbe SVG d'évolution par exercice, bilan des gains sur les 12 exercices, historique des séances et export/import JSON.
- **100 % Hors-Ligne** : Service Worker (Cache-First) pour l'App Shell + synchronisation automatique des 12 illustrations en Data URL dans `localStorage`.
