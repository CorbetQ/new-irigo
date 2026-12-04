import { discoveryPlace } from './discovery';

export type Outing = { id: string; name: string; area: string; theme: 'Nature' | 'Patrimoine' | 'Street art'; stops: string[] };

export const outings: Outing[] = [
  { id: 'angers-fresques', name: 'Angers fait le mur', area: 'Angers · La Fayette et centre-ville', theme: 'Street art',
    stops: ['mur-angers', 'okuda', 'hobz', 'sous-station-mitterrand'] },
  { id: 'angers-patrimoine', name: 'Des tours et des toiles', area: 'Angers · Centre historique', theme: 'Patrimoine',
    stops: ['chateau', 'david', 'beaux-arts', 'collegiale-saint-martin'] },
  { id: 'ardoisieres', name: 'Sur la piste du schiste', area: 'Trélazé', theme: 'Patrimoine',
    stops: ['musee-ardoise', 'ecuries-ardoisieres', 'parc-ardoisieres'] },
  { id: 'gemmes', name: 'Jardins au fil de la Loire', area: 'Sainte-Gemmes-sur-Loire', theme: 'Nature',
    stops: ['parc-hutreau', 'jardin-mediterraneen', 'jardins-presbytere'] },
  { id: 'avrille', name: 'Des parcs et un moulin', area: 'Avrillé', theme: 'Nature',
    stops: ['parc-brassens', 'parc-verdun', 'moulin-de-la-garde'] },
  { id: 'behuard', name: 'Venelles entre Loire et vignes', area: 'Savennières et Béhuard', theme: 'Patrimoine',
    stops: ['eglise-savennieres', 'galerie-confluence', 'notre-dame-behuard', 'logis-du-roy'] },
  { id: 'ponts-de-ce', name: 'Côté château, côté Loire', area: 'Les Ponts-de-Cé', theme: 'Patrimoine',
    stops: ['musee-coiffes', 'douves-ponts-de-ce', 'parc-claude-debussy'] },
  { id: 'ecouflant', name: 'Une échappée aux Sablières', area: 'Écouflant', theme: 'Nature',
    stops: ['vallon-arts', 'sablieres'] },
];

export const outingPlaces = (outing: Outing) => outing.stops.flatMap((id) => discoveryPlace(id) ?? []);
