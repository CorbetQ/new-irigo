# Maine en route

Maine en route est une application mobile indépendante pour se déplacer en bus et en tram dans Angers Loire Métropole. Elle réunit prochains départs, lignes et arrêts favoris, carte du réseau, perturbations et itinéraires calculés sur l’appareil. Le suivi guide la marche, l’attente au quai et les arrêts à bord.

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

Utiliser `npm run ios` sur macOS. Pour relancer Metro avec un build de développement déjà installé, exécuter `npm start`. La commande de préparation génère les deux bases sous `assets`, puis les builds les embarquent. Elle requiert Python 3, `venv` et une première connexion aux données officielles, dont un extrait OpenStreetMap régional. MapLibre utilise un client de développement natif.

La [revue des applications et références visuelles](docs/experience.md) contient les captures publiques et les décisions de design. Dans Codex, la recherche d’images du poste s’utilise avec une requête image du moteur web. Les liens permettent de reprendre le travail depuis un autre environnement.

## Horaires, carte et confidentialité

Les horaires et le calcul local restent accessibles hors ligne pour la période couverte. En ligne, les alertes, les positions de véhicules, les estimations de passage, les adresses et le fond de carte sont mis à jour depuis les services indiqués dans [les sources de données](docs/donnees.md). La géolocalisation est déclenchée par l’utilisateur. Elle sert au calcul local et au centrage de la carte. Les favoris et préférences sont stockés sur l’appareil. Les recherches d’adresses saisies sont envoyées au service de géocodage de l’IGN.

Les notifications trafic sont facultatives et filtrables sur les favoris ou l’ensemble du réseau. L’app vérifie le flux Irigo à l’ouverture et lors des créneaux d’actualisation accordés par le téléphone. Les notifications sont émises localement. Un téléphone iOS physique est nécessaire pour vérifier la planification en arrière-plan.

Pendant un trajet, le bouton **Suivi en direct** permet d’activer l’activité iOS ou la notification Android. Sur Android 16 et versions ultérieures, le système peut mettre en avant la progression si les réglages l’autorisent. Les versions antérieures affichent une notification persistante. L’actualisation avec la position pendant le verrouillage nécessite une autorisation distincte et se termine à l’arrivée ou à l’arrêt du suivi.

L’historique, les lieux et le récap restent sur l’appareil. Seuls les trajets terminés dans le suivi alimentent les statistiques. L’historique enregistre le résumé du trajet et évite de conserver les coordonnées d’un point choisi via **Ma position** ou le relevé des positions pendant le suivi. La distance à pied est estimée à partir de l’itinéraire.

## Installer la 1.1.0

- Sur Android, télécharger `Maine-en-route-v1.1.0-android.apk`. Ouvrir le fichier et autoriser son installation depuis le gestionnaire de téléchargement si Android le demande. [Téléchargements GitHub](https://github.com/CorbetQ/new-irigo/releases)
- Sur un Mac Apple Silicon, décompresser `Maine-en-route-v1.1.0-ios-simulator.zip`, ouvrir le simulateur Xcode puis glisser le fichier `.app` dans le simulateur. La commande `xcrun simctl install booted "/chemin/vers/Maineenroute.app"` permet aussi de l’installer.
- Les sommes de contrôle sont dans `SHA256SUMS.txt`.

Les crédits et les liens vers l’opérateur Irigo sont accessibles depuis l’onglet Options.
