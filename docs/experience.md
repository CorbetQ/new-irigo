# Comparatif et références visuelles

Revue des captures et de la documentation publique effectuée le 3 décembre 2026. Les captures n’exposent pas toujours toutes les étapes d’un parcours. Les avis éclairent les points à vérifier et restent des témoignages individuels.

| Application | Prochain départ | Favoris | Perturbations | Itinéraire |
| --- | --- | --- | --- | --- |
| Irigo | Fiches horaires et carte dynamique des arrêts. Le réseau local et ses variantes sont bien couverts. | Les arrêts, trajets et lieux sont personnalisables. Des avis signalent des favoris perdus après des déconnexions. | Un écran dédié montre les événements du réseau et les déviations. | La carte, l’heure d’arrivée et les portions de marche sont regroupées. L’offre multimodale couvre aussi le vélo et d’autres modes. |
| Transit | Les départs proches constituent le contenu principal de l’accueil. L’indicateur de temps réel est visible à côté du compte à rebours. | L’utilisateur peut épingler une ligne. Elle remonte sur l’accueil lorsqu’elle est proche. | Les alertes des lignes épinglées sont accessibles depuis le réseau. | Les propositions sont comparables au premier coup d’œil. Le changement de direction par balayage mérite un libellé visible dans un parcours équivalent. |
| Citymapper | Les passages et lieux enregistrés donnent des points d’entrée rapides. | Domicile, travail et arrêts habituels accélèrent une nouvelle recherche. | Les événements sont utiles au moment du choix d’itinéraire. | Les cartes de résultats mettent en évidence durée, heure et correspondances. La richesse des modes peut densifier l’écran. |
| Bonjour RATP | Les départs par destination et par couleur se lisent vite. | Les lignes et les alertes peuvent être personnalisées. | L’onglet Trafic distingue les événements actuels et prévus. La source publique confirme que les notifications personnalisées utilisent le compte client. | Les résultats différencient les modes, l’heure et les segments du trajet. |

Sources et images d’inspiration

- [Irigo — présentation et captures officielles](https://www.irigo.fr/services-accessibilite/application-irigo-ce-quil-faut-savoir-sur-lappli-mobile), [avis App Store](https://apps.apple.com/fr/app/irigo/id598934011)
- [Transit — aide et captures officielles](https://help.transitapp.com/article/93-how-to-use-transit), [épingler une ligne](https://help.transitapp.com/article/103-save-your-favorite-transit-lines)
- [Citymapper — captures et fiche de l’éditeur](https://play.google.com/store/apps/details?id=com.citymapper.app.release)
- [Bonjour RATP — captures officielles](https://www.bonjour-ratp.fr/), [alertes personnalisées](https://www.bonjour-ratp.fr/actualites/articles/fonctionnalite-alertes-trafic/)

## Décisions de design

- Un bloc itinéraire en bleu encre donne accès au calcul dès l’accueil. La liste des départs place l’heure et son origine au même endroit sur chaque ligne.
- Les favoris sont épinglés depuis la fiche d’un arrêt ou d’une ligne, puis affichés sur l’accueil. Les quatre onglets portent des libellés lisibles en plus des pictogrammes.
- Les couleurs GTFS aident à reconnaître les lignes. Les pastilles choisissent automatiquement un texte blanc ou noir selon le contraste. Les aplats turquoise et vert clair servent à l’action, l’ambre aux états de trafic et aux véhicules.
- Les surfaces et textes suivent le thème appareil ou le choix de l’utilisateur. Les contrôles essentiels ont une cible de 44 points au minimum et les libellés s’agrandissent avec la taille de police système.
- Les pictogrammes d’interface proviennent de Lucide sous licence ISC. L’icône de l’application est originale. Les captures d’inspiration sont reliées à leur source et ne font pas partie des assets livrés.
