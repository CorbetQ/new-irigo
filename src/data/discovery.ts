import almPlaces from './alm-discoveries.json';
import type { Place } from './journey';
import { meters, type Reader, type Stop } from './network';

type PointOfInterest = Place & { id: string; commune: string; category: string; idea: string; source: string };
const gardens = 'https://www.angers.fr/vivre-a-angers/la-nature-a-angers/les-parcs-et-jardins-publics/patrimoine/parcs-et-jardins/';
const museums = 'https://musees.angers.fr/lieux/';
const streetArt = 'https://www.angers.fr/vivre-a-angers/culture/arts-graphiques-et-visuels/echappees-d-art/index.html';
const angersPlaces = [
  { id: 'chateau', name: 'Château d’Angers', lat: 47.46938, lon: -.55822, category: 'Patrimoine',
    idea: 'Lève les yeux vers les tours de schiste et de tuffeau. À l’intérieur, la tapisserie de l’Apocalypse change d’échelle.',
    source: 'https://www.chateau-angers.fr/' },
  { id: 'david', name: 'Galerie David d’Angers', lat: 47.469261, lon: -.556091, category: 'Culture',
    idea: 'Des sculptures monumentales et une abbatiale sous verrière. Regarde aussi au-dessus des statues.',
    source: `${museums}galerie-david-d-angers/index.html` },
  { id: 'lurcat', name: 'Musée Jean-Lurçat', lat: 47.478054, lon: -.557043, category: 'Culture',
    idea: 'Traverse les siècles en quelques salles, entre l’ancien hôpital Saint-Jean et les grandes tapisseries contemporaines.',
    source: `${museums}musee-jean-lurcat-et-de-la-tapisserie-contemporaine/index.html` },
  { id: 'le-quai', name: 'Le Quai', lat: 47.47213, lon: -.56415, category: 'Culture',
    idea: 'Fais un détour par la cale de la Savatte. D’ici, le château et la cathédrale se retrouvent dans le même cadre.',
    source: 'https://www.lequai-angers.eu/infos-pratiques' },
  { id: 'jardin-mail', name: 'Jardin du Mail', lat: 47.47148, lon: -.54521, category: 'Plein air',
    idea: 'Trouve le kiosque et la fontaine, puis offre-toi le luxe de ne pas regarder l’heure du prochain tram.',
    source: `${gardens}jardin-du-mail/index.html` },
  { id: 'jardin-plantes', name: 'Jardin des Plantes', lat: 47.47496, lon: -.54417, category: 'Plein air',
    idea: 'Quitte les boulevards pour les allées du jardin botanique. Un bon test pour savoir si tes pas savent ralentir.',
    source: `${gardens}jardin-des-plantes/index.html` },
  { id: 'arboretum', name: 'Arboretum Gaston-Allard', lat: 47.44899, lon: -.54539, category: 'Plein air',
    idea: 'Repère les arbres qui viennent de loin, puis cherche les sculptures dans le parc.',
    source: `${gardens}parc-de-l-arboretum-gaston-allard/index.html` },
  { id: 'lac-maine', name: 'Parc du lac de Maine', lat: 47.46098, lon: -.59525, category: 'Plein air',
    idea: 'Va prendre l’air au bord de l’eau. Les oiseaux sont les seuls à décider de leur horaire de passage.',
    source: 'https://www.angers.fr/vivre-a-angers/la-nature-a-angers/les-parcs-et-jardins-publics/les-horaires-des-parcs/index.html' },
  { id: 'museum', name: 'Muséum des sciences naturelles', lat: 47.47436, lon: -.54704, category: 'Culture',
    idea: 'Un détour pour les curieux de nature, des fossiles aux collections du vivant.',
    source: `${museums}museum-des-sciences-naturelles/index.html` },
  { id: 'mur-angers', name: 'Le MUR Angers', lat: 47.45880, lon: -.556467, category: 'Street art',
    idea: 'Au 8 rue Gustave-Mareau, reviens d’une saison à l’autre pour voir le mur changer d’artiste.', source: streetArt },
  { id: 'okuda', name: 'Fresque d’Okuda', lat: 47.46908, lon: -.55290, category: 'Street art',
    idea: 'À la placette Saint-Aubin, cherche les aplats de couleur et les formes géométriques de la fresque.',
    source: 'https://www.angers.fr/actualites-sorties/65601-comment-la-ville-a-change/index.html' },
  { id: 'hobz', name: 'Fresque de Mr Hobz', lat: 47.471668, lon: -.551041, category: 'Street art',
    idea: 'Traverse la rue Cordelle pour prendre du recul sur la fresque.',
    source: 'https://www.destination-angers.com/tourisme/tout-agenda-angers/echappees-dart-decouverte-dune-selection-doeuvres-a-pied-angers-fr-4237276/' },
  { id: 'sous-station-mitterrand', name: 'Mur de la place François-Mitterrand', lat: 47.476911, lon: -.550674, category: 'Street art',
    idea: 'Repère les créations du parcours Échappées d’art autour de la sous-station du tramway.', source: streetArt },
];
export const discoveryPlaces: PointOfInterest[] = [
  ...angersPlaces.map((place) => ({ ...place, commune: 'Angers' })),
  ...almPlaces,
];

export const discoveryPlace = (id: string) => discoveryPlaces.find((place) => place.id === id);
export type Discovery = { place: PointOfInterest; stop: Stop & { distance: number } };

export async function discoveries(db: Reader): Promise<Discovery[]> {
  const stops = await db.all<Stop>(`
    SELECT s.id, s.code, s.name, s.lat, s.lon, s.wheelchair FROM stops s WHERE EXISTS (
      SELECT 1 FROM times x JOIN trips t ON t.id = x.trip JOIN routes r ON r.id = t.route
      WHERE x.stop = s.id AND x.pickup = 0 AND r.category NOT IN ('Lignes spéciales', 'Lignes scolaires')
        AND EXISTS (SELECT 1 FROM times next WHERE next.trip = x.trip AND next.seq > x.seq)
    ) ORDER BY s.id
  `);
  return discoveryPlaces.flatMap((place) => {
    let nearest: Discovery['stop'] | undefined;
    for (const stop of stops) {
      const distance = meters(stop, place);
      if (distance <= 1500 && (!nearest || distance < nearest.distance)) nearest = { ...stop, distance };
    }
    return nearest ? [{ place, stop: nearest }] : [];
  });
}

export function chooseDiscovery(pool: Discovery[], lastStop?: string, random = Math.random) {
  const groups = new Map<string, Discovery[]>();
  for (const item of pool) groups.set(item.stop.name, [...(groups.get(item.stop.name) ?? []), item]);
  const all = [...groups.keys()];
  const different = all.filter((stop) => stop !== lastStop);
  const stops = different.length ? different : all;
  if (!stops.length) return;
  const options = groups.get(stops[Math.floor(random() * stops.length)])!;
  return options[Math.floor(random() * options.length)];
}
