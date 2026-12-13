# Refonte de Maine en route

Décembre 2026 · Base 2.4.1 (f98324f) · Branche refonte/mobilite-angers

## Orientation retenue

Petit Satellite associe le cadran d’Orbite au Citadis souriant de P’tit tram.

| Point examiné | Constat de départ | Intervention dans la branche |
| --- | --- | --- |
| Calcul | Une seule option par nombre de montées pouvait masquer un arrêt plus proche. | Conserver les compromis entre marche, arrivée et montées. Classer au choix par équilibre, temps ou marche. Écarter les détours sur la même ligne quand un trajet plus direct arrive aussi tôt, sauf priorité à la marche. |
| Correspondances | Les voyageurs qui veulent une marge supérieure ne pouvaient pas l’imposer. | Marge minimale après la marche de 55 secondes, 3 ou 5 minutes. Choix sans changement. Appliquer aussi au calcul par heure d’arrivée. |
| Dernier retour | Le calcul pouvait lire une journée de circulation. | Partir de la fin de la plage horaire, puis l’élargir tant qu’aucun trajet admissible n’est trouvé. |
| Accueil | Pour trouver l’information clé, il fallait lire plusieurs lignes de départ. | Afficher d’abord le prochain départ avec arrêt, direction, variante éventuelle, décompte et origine de l’horaire. Le cadran progresse pendant les 15 dernières minutes. Toucher le cadran ouvre la fiche d’arrêt. |
| Lignes | Les favoris se confondaient avec le catalogue. | Afficher jusqu’à six raccourcis autour du tram. Les autres restent en liste. Conserver les codes et couleurs de lignes ainsi que les catégories et la recherche. |
| Recherche et navigation | Plusieurs orthographes d’un arrêt donnaient des résultats différents. Revenir entre onglets pouvait perdre le fil de la consultation. | Harmoniser les séparateurs, privilégier les noms et codes exacts, faciliter la recherche d’un arrêt sur la ligne. Restaurer l’historique des onglets. Recentrer la carte sur les éléments choisis. |
| Simplicité | Les critères et détails occupaient une partie importante des résultats. | Regrouper les réglages, résumer les filtres choisis et ouvrir le détail à la demande. Les alertes et les préférences sont regroupées par usage. |
| Suivi | Le prochain arrêt pouvait se perdre dans la liste. | Distinguer « Arrêt actuel » et « En route vers ». La position du tram représente les étapes desservies, avec une demi-étape entre deux arrêts. Le bouton « Voir les arrêts » donne accès à la frise, aux pointillés et à la descente. Conserver le mode manuel et les alertes. |
| Identité et mouvement | Il manquait un repère commun aux trois écrans. | Ciel pastel ou nocturne, cadran et Citadis en SVG. Léger balancement et clignement animés sur le fil natif. Arrêt quand l’écran perd le focus ou que l’application passe en arrière-plan. Respect de la réduction des animations. |
| Accessibilité | Le cadran ne peut pas contenir tous les noms ou tailles de caractères. | Utiliser la liste avec de grands caractères, sur les écrans courts en suivi, ou pour les noms trop longs à bord. Le tram est décoratif. Le texte et les annonces restent indépendants de sa position. |

## Mesures reproductibles

Avec Node 24 et les bases livrées sur cette branche, lancer depuis la racine du dépôt.

```sh
node --import tsx scripts/audit-journeys.ts 2026-12-04
npm run typecheck
npm test
```

Les six recherches utilisent les horaires théoriques du 4 décembre 2026 dans le fuseau de Paris. Les segments sont les lignes renvoyées par les requêtes de correspondance horaire, comptées par le script. Les durées ci-dessous proviennent d’un seul passage sous Node. Elles varient selon le cache et la machine.

| Recherche | Segments avant / après | Millisecondes avant / après | Résultat observé après modification |
| --- | ---: | ---: | --- |
| Ralliement → Belle-Beille Campus, à partir de 7 h | 27 616 / 27 616 | 2 310 / 2 183 | Tram C à l’arrivée à 7 h 25, accès de 121 m. Début de marche affiché à 7 h 04. L’alternative avec changement arrive à 7 h 23. |
| Les Gares → Monplaisir | 27 616 / 27 616 | 1 306 / 1 639 | Trois possibilités avec arrivée à 7 h 34, dont une sans changement. |
| Roseraie → Foch-Maison Bleue | 27 616 / 27 616 | 1 235 / 1 915 | Tram C direct, arrivée à 7 h 18. |
| Hippodrome → Éventard, marche limitée à 600 m | 27 616 / 27 616 | 801 / 1 073 | Ligne 9 et 536 m à pied. |
| Ralliement → Belle-Beille Campus, arrivée avant 9 h | 14 042 / 14 042 | 958 / 1 101 | Départ à 8 h 36 et arrivée à 8 h 56. |
| Même trajet, dernier retour | 77 121 / 1 335 | 2 422 / 641 | Même tram C de 0 h 58 à 1 h 17. |

Sur le dernier retour, le nombre de segments chargés baisse de 98,3 %. Les cinq autres scénarios gardent le même volume et quatre ont pris plus de temps sur cette exécution. Il reste à profiler le calcul sur téléphone, avec plusieurs passages à froid et à chaud, avant de conclure sur sa rapidité globale.

## Vérification et limites

- 50 tests automatisés réussis. Quatre nouveaux cas couvrent le choix entre deux arrêts, la marge en aller et retour, le dernier départ et le détour sur la même ligne.
- Vérification TypeScript et exports Expo Android et iOS réussis. Les exports produisent les bundles JavaScript Hermes.
- Parcours vérifiés avec un adaptateur de rendu et des données d’essai, entre 320 et 426 px. Couverture de la recherche, des favoris, du calcul, de la consultation sur carte et du changement de vue à bord.
- À vérifier sur téléphone avant distribution, notamment la lecture TalkBack et VoiceOver, très grands caractères, franchissement réel des arrêts, perte GPS, énergie en arrière-plan, notifications et widgets. Les sources GTFS restent inchangées.
