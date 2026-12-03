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

- Le plan d’accueil dessine la Maine, les rues principales et les espaces verts d’Angers avec des nuances voisines. Ses données OpenStreetMap sont embarquées et le texte reste au premier plan. Le fond tuffeau et les contours schiste contrastent avec le violet, le citron vert et le turquoise. [OpenStreetMap](https://www.openstreetmap.org/copyright)
- Les badges s’inspirent du carré des trams, du cartouche arrondi des bus et du repère des express sur les supports Irigo. Les fiches, passages et modes de suivi utilisent des variantes plus vives de la teinte de la ligne. Les titres utilisent Bricolage Grotesque ExtraBold, distribuée sous SIL Open Font License. [Fiches horaires Irigo](https://www.irigo.fr/services/actualites/le-reseau/rentree-2026-telechargez-vos-fiches-horaires) · [Picto tram A](https://www.irigo.fr/se-deplacer/lignes-et-horaires/ligne-tram-a) · [Projet Bricolage Grotesque](https://github.com/ateliertriay/bricolage)
- Les boutons réagissent avec un ressort et les changements de mode se font avec un léger rebond. Les ressorts, transitions et points animés respectent le réglage de réduction des animations de l’appareil.
- À pied, la carte occupe la vue principale et le cadrage évolue avec la distance de l’indication. À l’arrêt, un plan dessiné à partir d’OpenStreetMap cadre le quai choisi et simplifie les formes qui l’entourent. Une flèche indique la direction des quais hors cadre. Une fois au quai, l’heure du prochain départ et les autres lignes prennent la place du plan. À bord, un tracé vertical de 16 points relie l’arrêt courant aux sept suivants, avec des repères plus grands pour l’arrêt courant et la descente.
- Les favoris restent accessibles depuis une fiche de ligne ou d’arrêt et depuis l’accueil. Les quatre onglets ont des libellés lisibles en plus des pictogrammes.
- Les surfaces et les textes suivent le thème appareil ou le choix de l’utilisateur. Les contrôles essentiels ont une cible de 44 points au minimum et les libellés s’agrandissent avec la taille de police système.
- Les pictogrammes d’interface proviennent de Lucide sous licence ISC. L’icône de l’application est originale. Les captures d’inspiration sont reliées à leur source et ne font pas partie des assets livrés.
