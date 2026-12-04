import { normalize } from './gtfs';
import { lineFiveHeadsign } from './line-five';

export function departureDestination(headsign: string, inferredVia?: string | null) {
  const raw = headsign.trim();
  const direction = lineFiveHeadsign(raw);
  if (direction) return { name: direction.label, via: inferredVia || undefined };
  const split = /\s+(?:via|par)\s+(\S.*)$/iu.exec(raw);
  const terminal = split ? raw.slice(0, split.index) : raw;
  const name = terminal.replace(/(?:\p{Lu}+(?:-\p{Lu}+)+|\p{Lu}{4,}|\b(?:LES|LE|LA)\b)/gu, (word) =>
    word.toLocaleLowerCase('fr').split('-').map((part, i) =>
      i > 0 && /^(de|du|des|sur|en|sous|et)$/.test(part) ? part : part[0].toLocaleUpperCase('fr') + part.slice(1)).join('-'));
  return { name: normalize(name) === 'ecouflant eventard' ? 'Écouflant Éventard' : name, via: split?.[1] || inferredVia || undefined };
}

export const destinationKey = (headsign: string) => normalize(departureDestination(headsign).name);
