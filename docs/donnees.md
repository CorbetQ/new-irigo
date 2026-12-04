# Provenance et génération des données

## Réseau et horaires

Le [jeu de données Irigo](https://transport.data.gouv.fr/datasets/angers-loire-metropole-reseau-irigo-gtfs-gtfs-rt-siri) est publié par Angers Loire Métropole avec le concours de RD Angers sous licence [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Le [catalogue](https://data.angers.fr/explore/dataset/angers-loire-metropole-horaires-reseau-irigo-gtfs-rt/api/) fournit les URL GTFS, passages prévus en temps réel, alertes et positions. Les couleurs et noms de ligne proviennent du GTFS. Le classement s’appuie sur les [fiches horaires du réseau](https://www.irigo.fr/services/actualites/le-reseau/rentree-2026-telechargez-vos-fiches-horaires).

L’instantané utilisé pour valider la 1.0 couvre du 3 décembre 2026 au 3 mars 2027. La commande `npm run data:prepare` génère les bases embarquées à partir des sources en vigueur lors du build. À l’ouverture en ligne, une vérification conditionnelle avec l’ETag mène à un import dans un fichier indépendant. La base active change uniquement après validation. Les données temporelles utilisent le fuseau Europe/Paris et les dates de service GTFS.

```sh
NODE_USE_ENV_PROXY=1 npm run data:transit
```

Pour utiliser une archive déjà téléchargée, exécuter `npm run data:transit -- assets/transit.db /chemin/irigo.zip`. Les bases dérivées sont redistribuées sous ODbL 1.0 avec leurs attributions et leurs scripts de génération.

Depuis la 2.4.0, les trains régionaux qui desservent au moins une gare de l’aire angevine sont extraits du [GTFS officiel de SNCF Voyageurs](https://transport.data.gouv.fr/datasets/horaires-sncf) sous [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Le script `scripts/filter-ter.py` conserve les arrêts, horaires et dates de service de ces TER dans `assets/ter.db`. Le calcul utilise leurs horaires théoriques. Les tracés reliant les gares sur la carte sont approximatifs.

## Graphe piéton et carte

Copyright [© les contributeurs OpenStreetMap](https://www.openstreetmap.org/copyright), licence ODbL 1.0. Le graphe piéton est une base séparée issue de l’[extrait Géofabrik des Pays de la Loire](https://download.geofabrik.de/europe/france/pays-de-la-loire.html). Le miroir Geofabrik et l’[extrait du Maine-et-Loire d’OpenStreetMap France](https://download.openstreetmap.fr/extracts/europe/france/pays_de_la_loire/) peuvent prendre le relais du téléchargement. L’URL effectivement utilisée figure dans les métadonnées de la base. Le fond de carte interactif est fourni par [OpenFreeMap](https://openfreemap.org/). Les adresses proviennent du [service de géocodage de la Géoplateforme IGN](https://adresse-site-refonte.mut-dev.ign.fr/outils/api-doc/adresse).

```sh
python -m venv .venv
. .venv/bin/activate
pip install osmium==4.3.2
curl -fL https://download.geofabrik.de/europe/france/pays-de-la-loire-latest.osm.pbf -o /tmp/pays-de-la-loire.osm.pbf
npm run data:walking -- /tmp/pays-de-la-loire.osm.pbf --rail assets/ter.db
```

Le graphe conserve les chemins ouverts aux piétons et l’orientation explicite à pied. Il est reconstruit avec les bases de chaque release. Le client relie les points de départ, d’arrivée et les nouveaux arrêts proches au graphe existant. Les correspondances précalculées couvrent les quais de l’instantané embarqué. Cette base contient aussi les tracés OpenStreetMap des abords des arrêts. Le plan est dessiné sur l’appareil avec les bâtiments, rues, voies, traversées, quais et abris cartographiés. La position et le terminus affiché sur chaque quai proviennent du GTFS Irigo.

## Temps réel

Le descripteur protobuf JSON est dérivé de la [spécification officielle GTFS Realtime](https://github.com/google/transit/blob/master/gtfs-realtime/proto/gtfs-realtime.proto), copyright 2015 The GTFS Specifications Authors, distribuée sous [Apache 2.0](../licenses/Apache-2.0.txt). Les alertes Irigo sont lues en protobuf malgré leur en-tête HTTP JSON. Chaque flux est renouvelé indépendamment lorsque l’application est active. Les seuils de fraîcheur sont de 90 secondes pour les passages et positions, et 10 minutes pour les alertes.

Les Tableaux Live utilisent les horaires Irigo des arrêts et terminus choisis. Les prochaines occurrences sont préparées sur l’appareil, dans le fuseau Europe/Paris. Les estimations en temps réel sont ajoutées lors des vérifications du flux. En arrière-plan, le système décide de la fréquence de ces vérifications.

## Découvertes

Le périmètre couvre les 29 communes d’Angers Loire Métropole. Les lieux correspondent à des éléments OpenStreetMap ou à des sites documentés par la Ville et Destination Angers. Le GTFS Irigo sert à trouver les arrêts les plus proches. La distance affichée est calculée à vol d’oiseau. [Périmètre INSEE](https://www.insee.fr/fr/metadonnees/geographie/intercommunalite/244900015-angers-loire-metropole) · [© les contributeurs OpenStreetMap](https://www.openstreetmap.org/copyright) · [Échappées d’art](https://www.angers.fr/vivre-a-angers/culture/arts-graphiques-et-visuels/echappees-d-art/index.html)

## Calcul d’itinéraire

Le [Connection Scan Algorithm](https://arxiv.org/abs/1703.05997) parcourt les connexions triées par heure de départ ou, à rebours, depuis une heure limite d’arrivée. La recherche couvre cinq heures en temps normal et jusqu’à trois embarquements. Le dernier retour examine la fin de journée jusqu’à 3 h le lendemain. L’accès à pied et la sortie sont limités à environ 1,3 km chacun et une distance maximale totale peut être choisie. Les correspondances utilisent les chemins piétons et un temps de changement minimal de 55 secondes. Les informations d’accessibilité des quais correspondent aux données officielles, certaines restant inconnues.

## Suivi et accessibilité

Les indications piétonnes utilisent les passages, trottoirs, voies vertes et qualifications explicitement renseignées dans OpenStreetMap. Le mode fauteuil écarte les obstacles identifiés et les quais ou véhicules signalés inaccessibles. Les informations manquantes restent à vérifier. À quai, les départs concurrents sont recherchés sur le même quai dans les deux minutes autour du départ choisi. En transport, la progression provient de la course appariée au véhicule en temps réel, avec une estimation d’après les horaires et une commande manuelle.

Pendant le suivi en premier plan, deux positions récentes et précises permettent de détecter l’arrivée à pied et de distinguer le quai choisi des quais proches. Le passage à bord s’appuie sur le déplacement de l’appareil et la position de la course attendue. Le suivi conserve des confirmations manuelles si la position ou le flux ne permettent pas de trancher.
