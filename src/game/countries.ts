// El país donde se juega una partida: sus clubes son los que van completos en `w.clubs`; los de los demás países son clubes de fuera.
// Aquí está lo que cambia de un país a otro y no depende de la división: cómo se llama a los nacionales, la copa y la supercopa.
import type { LeagueId } from './leagues.js';
import type { Nationality, World } from './model.js';

export type CountryId = 'esp' | 'ita' | 'ger' | 'fra' | 'gre' | 'tur';

/**
 * Formato de la copa: `mitad` reúne a los ocho primeros al acabar la primera vuelta, en una sede; `pokal` son eliminatorias a un partido
 * desde octubre y una final a cuatro
 */
export type CupKind = 'mitad' | 'pokal';
/** Supercopa: a cuatro, a un partido o ninguna. `day`: el fin de semana (o el martes) anterior a la liga */
export type SuperKind = 'cuatro' | 'final' | null;

export interface CountryDef {
  id: CountryId;
  /** Nombre, tal como figura en las fichas de los jugadores */
  name: string;
  /** Primera división */
  league: LeagueId;
  /** Los jugadores que cuentan para el cupo de la convocatoria: en la etiqueta de la ficha, en el filtro del mercado y en una frase */
  license: string; formed: string; quota: string;
  nationality: Nationality;
  cup: { name: string; the: string; short: string; kind: CupKind };
  superCup: { name: string; the: string; short: string; kind: SuperKind; real: [string, string][] };
  junior: string; juniorChamps: string;
  /** Medios (inventados) que publican los rumores, con su fiabilidad */
  outlets: [string, number][];
}

export const COUNTRIES: Record<CountryId, CountryDef> = {
  esp: {
    id: 'esp', name: 'España', league: 'acb', license: 'Formación', formed: 'De formación', quota: 'jugadores de formación', nationality: 'ESP',
    cup: { name: 'Copa del Rey', the: 'la Copa del Rey', short: 'Copa', kind: 'mitad' },
    superCup: { name: 'Supercopa Endesa', the: 'la Supercopa', short: 'Supercopa', kind: 'cuatro', real: [['jov', 'bkn'], ['val', 'bar']] },
    junior: 'Campeonato de España Júnior', juniorChamps: '¡Campeones de España júnior!',
    outlets: [['Diario del Parqué', 3], ['Canasta Exprés', 2], ['Radio Triple', 2], ['Rumores de Grada', 1], ['El Sexto Hombre', 1]],
  },
  ita: {
    id: 'ita', name: 'Italia', league: 'ita', license: 'Italiano', formed: 'Italianos', quota: 'jugadores italianos', nationality: 'UE',
    cup: { name: 'Copa de Italia', the: 'la Copa de Italia', short: 'Copa', kind: 'mitad' },
    superCup: { name: 'Supercopa de Italia', the: 'la Supercopa', short: 'Supercopa', kind: 'cuatro', real: [['x-tor', 'x-ven'], ['x-mil', 'x-vir']] },
    junior: 'Campeonato de Italia Júnior', juniorChamps: '¡Campeones de Italia júnior!',
    outlets: [['Corriere del Parquet', 3], ['Canestro Espresso', 2], ['Radio Tripla', 2], ['Voci di Curva', 1], ['Il Sesto Uomo', 1]],
  },
  ger: {
    id: 'ger', name: 'Alemania', league: 'ger', license: 'Alemán', formed: 'Alemanes', quota: 'jugadores alemanes', nationality: 'UE',
    cup: { name: 'Copa de Alemania', the: 'la Copa de Alemania', short: 'Copa', kind: 'pokal' },
    superCup: { name: 'Supercopa de Alemania', the: 'la Supercopa', short: 'Supercopa', kind: null, real: [] },
    junior: 'Campeonato de Alemania Júnior', juniorChamps: '¡Campeones de Alemania júnior!',
    outlets: [['Parkett-Zeitung', 3], ['Korb-Express', 2], ['Radio Dreier', 2], ['Kurvengeflüster', 1], ['Der Sechste Mann', 1]],
  },
  fra: {
    id: 'fra', name: 'Francia', league: 'fra', license: 'Formado en Francia', formed: 'Formados en Francia', quota: 'jugadores formados en Francia', nationality: 'UE',
    cup: { name: 'Leaders Cup', the: 'la Leaders Cup', short: 'Leaders Cup', kind: 'mitad' },
    superCup: { name: 'Supercopa de Francia', the: 'la Supercopa', short: 'Supercopa', kind: 'cuatro', real: [['x-roa', 'x-asv'], ['x-par', 'x-nan']] },
    junior: 'Campeonato de Francia Júnior', juniorChamps: '¡Campeones de Francia júnior!',
    outlets: [['Le Quotidien du Parquet', 3], ['Panier Express', 2], ['Radio Trois Points', 2], ['Bruits de Tribune', 1], ['Le Sixième Homme', 1]],
  },
  gre: {
    id: 'gre', name: 'Grecia', league: 'gre', license: 'Griego', formed: 'Griegos', quota: 'jugadores griegos', nationality: 'UE',
    cup: { name: 'Copa de Grecia', the: 'la Copa de Grecia', short: 'Copa', kind: 'mitad' },
    superCup: { name: 'Supercopa de Grecia', the: 'la Supercopa', short: 'Supercopa', kind: 'cuatro', real: [['x-oly', 'x-aek'], ['x-pao', 'x-pao2']] },
    junior: 'Campeonato de Grecia Júnior', juniorChamps: '¡Campeones de Grecia júnior!',
    outlets: [['Efimerida tou Parké', 3], ['Kalathi Express', 2], ['Radio Triponto', 2], ['Fimes tis Kerkidas', 1], ['O Ektos Paiktis', 1]],
  },
  tur: {
    id: 'tur', name: 'Turquía', league: 'tur', license: 'Turco', formed: 'Turcos', quota: 'jugadores turcos', nationality: 'EXT',
    cup: { name: 'Copa de Turquía', the: 'la Copa de Turquía', short: 'Copa', kind: 'mitad' },
    superCup: { name: 'Copa del Presidente', the: 'la Copa del Presidente', short: 'Presidente', kind: 'final', real: [['x-fen', 'x-bjk']] },
    junior: 'Campeonato de Turquía Júnior', juniorChamps: '¡Campeones de Turquía júnior!',
    outlets: [['Parke Gazetesi', 3], ['Pota Ekspres', 2], ['Radyo Üçlük', 2], ['Tribün Fısıltısı', 1], ['Altıncı Adam', 1]],
  },
};

export const countryIdOf = (w: Pick<World, 'country'>): CountryId => w.country ?? 'esp';
/** País de la partida */
export const countryOfGame = (w: Pick<World, 'country'>): CountryDef => COUNTRIES[countryIdOf(w)];
export const inSpain = (w: Pick<World, 'country'>): boolean => countryIdOf(w) === 'esp';
/** Liga de los filiales: la Liga U en España; en los demás países se juega con el mismo formato y un nombre genérico, porque las suyas
 * (Under 19, NBBL, Espoirs, BGL…) tienen otros límites de edad */
export const reserveLeague = (w: Pick<World, 'country'>): string => (inSpain(w) ? 'Liga U' : 'Liga U22');
/** País (por su nombre) de las ligas que se pueden jugar */
export const countryByName = (name: string | undefined): CountryDef | undefined => Object.values(COUNTRIES).find(c => c.name === name);

/** País de una liga */
export const countryOfLeague = (id: LeagueId): CountryId => (id === 'feb' ? 'esp' : (Object.values(COUNTRIES).find(c => c.league === id)?.id ?? 'esp'));

/** ¿Cuenta para el cupo de nacionales del país de la partida? Se mira dónde se formó y, si no consta, su país */
export const isLocal = (w: Pick<World, 'country'>, p: { formedIn?: string; country?: string }): boolean => (p.formedIn ?? p.country) === countryOfGame(w).name;
