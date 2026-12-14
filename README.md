# Maine en route

Maine en route est une application mobile indépendante pour se déplacer en bus, en tram et en TER autour d’Angers. Elle réunit prochains départs, lignes et arrêts favoris, carte du réseau, perturbations et itinéraires calculés sur l’appareil. Le suivi guide la marche, l’attente au quai et les arrêts à bord.

Les options donnent accès à **Mes trajets**, au récap annuel et aux notifications trafic. **J’ai de la chance**, sur l’accueil, tire au sort un arrêt desservant un lieu à découvrir dans Angers. Les lieux enregistrés sont accessibles depuis l’onglet **Carte** et la recherche d’itinéraire.

## Développement

Prérequis communs : Node.js 24 et npm. Pour Android, installer un JDK 21, les outils de ligne de commande Android, la plateforme Android 37 et les Build Tools 37. Pour iOS, utiliser macOS avec Xcode 26.4 ou supérieur, un runtime simulateur iOS et CocoaPods.

```sh
npm ci
npm run data:prepare
npm run typecheck
npm test
npm run android
```

Utiliser `npm run ios` sur macOS. Pour relancer Metro avec un build de développement déjà installé, exécuter `npm start`. La commande de préparation génère sous `assets` les horaires Irigo, les horaires TER et le graphe piéton qui seront embarqués. Elle requiert Python 3, `venv` et une première connexion aux données officielles, dont un extrait OpenStreetMap régional. MapLibre utilise un client de développement natif.

La [revue des applications et références visuelles](docs/experience.md) contient les captures publiques et les décisions de design. Dans Codex, la recherche d’images du poste s’utilise avec une requête image du moteur web. Les liens permettent de reprendre le travail depuis un autre environnement.

## Horaires, carte et confidentialité

Les horaires et le calcul local restent accessibles hors ligne pour la période couverte. En ligne, les alertes, les positions de véhicules, les estimations de passage, les adresses et le fond de carte sont mis à jour depuis les services indiqués dans [les sources de données](docs/donnees.md). La géolocalisation est déclenchée par l’utilisateur. Elle sert au calcul local et au centrage de la carte. Les favoris et préférences sont stockés sur l’appareil. Les recherches d’adresses saisies sont envoyées au service de géocodage de l’IGN.

Les notifications trafic sont facultatives. Elles suivent les favoris, le réseau entier ou des règles par ligne, direction, jour et heure. Les notifications de trafic, de départ et de descente sont émises localement. L’app vérifie le flux Irigo à l’ouverture et lors des actualisations accordées par le téléphone.

Les trajets téléchargés sont conservés sur l’appareil. Les liens de partage contiennent les lieux, les étapes et les horaires du trajet choisi dans le fragment de l’URL. Les signalements d’affluence transmis au service public portent sur une course précise, son jour de service et un niveau d’affluence. Le service utilise une empreinte liée au jour pour compter une seule contribution par appareil et par course. Les observations publiques expirent après 35 minutes. Le code du service et son schéma se trouvent dans [services/trajets](services/trajets).

Pendant un trajet, le bouton **Suivi en direct** permet d’activer l’activité iOS ou la notification Android. Sur Android 16 et versions ultérieures, le système peut mettre en avant la progression si les réglages l’autorisent. Les versions antérieures affichent une notification persistante. L’actualisation avec la position pendant le verrouillage nécessite une autorisation distincte et se termine à l’arrivée ou à l’arrêt du suivi.

L’historique, les lieux et le récap restent sur l’appareil. Seuls les trajets terminés dans le suivi alimentent les statistiques. L’historique enregistre le résumé du trajet et évite de conserver les coordonnées d’un point choisi via **Ma position** ou le relevé des positions pendant le suivi. La distance à pied est estimée à partir de l’itinéraire.

## Petit Satellite

Le P’tit Tram indique le prochain départ sur le cadran de l’accueil. Touche le cadran pour consulter les horaires de l’arrêt. Dans « Mes lignes », touche une ligne autour du P’tit Tram pour afficher son prochain départ, puis la flèche pour ouvrir sa fiche. À bord, touche la carte de descente pour afficher la frise du trajet et les options de suivi. La réduction des animations suit le réglage de ton téléphone.

La carte montre les trois lignes de tram et leurs stations par défaut. Dans **Options de la carte**, choisis une ligne ou un sens pour afficher les arrêts correspondants. Tu peux masquer les arrêts et les véhicules séparément. La recherche reste disponible pour tout le réseau.

[Notes de version 2.5.2](docs/notes-2.5.2.md) · [Audit de la refonte](docs/audit-refonte.md)

## Installer la 2.5.2

- Sur Android, télécharger `Maine-en-route-v2.5.2-android.apk`. Ouvrir le fichier et autoriser son installation depuis le gestionnaire de téléchargement si Android le demande. [Téléchargements GitHub](https://github.com/CorbetQ/new-irigo/releases/tag/v2.5.2)
- Sur un Mac Apple Silicon, décompresser `Maine-en-route-v2.5.2-ios-simulator.zip`, ouvrir le simulateur Xcode puis glisser le fichier `.app` dans le simulateur. La commande `xcrun simctl install booted "/chemin/vers/Maineenroute.app"` permet aussi de l’installer.
- Les sommes de contrôle sont dans `SHA256SUMS.txt`.

Les crédits et les liens vers l’opérateur Irigo sont accessibles depuis l’onglet Options.
