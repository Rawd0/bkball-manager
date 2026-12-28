// Aspecto de los retratos generados según el país de origen. Son caras inventadas y se eligen solo por el país, nunca por el nombre.
// En ningún país se parecen todos: cada uno tiene su mezcla, pensada para sus jugadores de baloncesto (aproximada, no es estadística).
export type Skin = 'clara' | 'media' | 'oscura';
export type Hair = 'rubio' | 'pelirrojo' | 'castaño' | 'negro' | 'afro';
/** Tipo de cara: tono de piel y pelo, como en el manifiesto del banco */
export type Look = `${Skin}-${Hair}`;
export const LOOKS: Look[] = ['clara-rubio', 'clara-pelirrojo', 'clara-castaño', 'clara-negro', 'media-negro', 'media-afro', 'oscura-afro'];

/** Pesos en el orden de LOOKS */
type Mix = [number, number, number, number, number, number, number];
const BALTIC: Mix = [42, 4, 44, 9, 0, 1, 0], NORDIC: Mix = [38, 6, 32, 7, 2, 6, 9], EAST: Mix = [25, 3, 52, 16, 2, 1, 1], BALKAN: Mix = [8, 1, 47, 40, 4, 0, 0],
  CENTRAL: Mix = [20, 4, 30, 10, 5, 13, 18], CAUCASUS: Mix = [2, 1, 26, 58, 13, 0, 0], AFRICA: Mix = [0, 0, 0, 0, 0, 10, 90], CARIBBEAN: Mix = [0, 0, 0, 0, 2, 22, 76],
  MAGHREB: Mix = [0, 0, 6, 34, 42, 12, 6], MIDEAST: Mix = [0, 0, 10, 58, 32, 0, 0], ASIA: Mix = [0, 0, 0, 0, 100, 0, 0], ANDES: Mix = [1, 0, 6, 20, 38, 20, 15], PLATA: Mix = [5, 1, 41, 38, 13, 1, 1],
  USA: Mix = [8, 2, 14, 4, 4, 26, 42];

const MIXES: [string[], Mix][] = [
  [['Lituania', 'Letonia', 'Estonia', 'Finlandia', 'Islandia'], BALTIC],
  [['Suecia', 'Noruega', 'Dinamarca'], NORDIC],
  [['Irlanda'], [18, 14, 44, 12, 2, 4, 6]],
  [['Polonia', 'Chequia', 'Eslovaquia', 'Hungría', 'Ucrania', 'Rusia', 'Bielorrusia', 'Eslovenia'], EAST],
  [['Serbia', 'Croacia', 'Bosnia y Herzegovina', 'Montenegro', 'Macedonia del Norte', 'Bulgaria', 'Rumanía', 'Albania', 'Kosovo', 'Moldavia'], BALKAN],
  [['Alemania', 'Austria', 'Suiza', 'Países Bajos', 'Bélgica', 'Reino Unido', 'Luxemburgo'], CENTRAL],
  [['Georgia', 'Armenia', 'Azerbaiyán'], CAUCASUS],
  [['España', 'Andorra'], [6, 2, 38, 36, 6, 5, 7]],
  [['Italia'], [7, 1, 38, 39, 4, 5, 6]],
  [['Grecia', 'Chipre'], [5, 1, 32, 53, 4, 2, 3]],
  [['Portugal'], [3, 1, 28, 35, 8, 11, 14]],
  [['Turquía'], [5, 1, 30, 48, 14, 1, 1]],
  [['Israel'], [6, 1, 30, 41, 14, 3, 5]],
  [['Francia', 'Mónaco'], [7, 1, 17, 13, 7, 20, 35]],
  [['Estados Unidos', 'EE.UU.', 'Islas Vírgenes'], USA],
  [['Canadá'], [10, 2, 18, 6, 6, 24, 34]],
  [['Australia', 'Nueva Zelanda'], [22, 3, 36, 8, 8, 11, 12]],
  [['Cabo Verde'], [0, 0, 1, 2, 12, 42, 43]],
  [['Nigeria', 'Senegal', 'Mali', 'Malí', 'Camerún', 'RD del Congo', 'Rep. Democrática del Congo', 'Congo', 'Costa de Marfil', 'Ghana', 'Gambia', 'Guinea', 'Guinea Ecuatorial', 'Guinea-Bisáu', 'Togo', 'Benín', 'Gabón',
    'Angola', 'Mozambique', 'Sudán del Sur', 'Sudán', 'República Centroafricana', 'Chad', 'Burkina Faso', 'Níger', 'Liberia', 'Sierra Leona', 'Kenia', 'Uganda', 'Ruanda', 'Tanzania'], AFRICA],
  [['Sudáfrica', 'Madagascar'], [2, 0, 6, 2, 12, 20, 58]],
  [['Jamaica', 'Haití', 'Bahamas', 'Barbados', 'San Cristóbal y Nieves', 'Trinidad y Tobago', 'San Vicente y las Granadinas', 'Antigua y Barbuda', 'Santa Lucía', 'Dominica', 'Granada', 'Bermudas'], CARIBBEAN],
  [['República Dominicana', 'Cuba'], [0, 0, 1, 3, 17, 37, 42]],
  [['Puerto Rico'], [0, 0, 5, 14, 28, 31, 22]],
  [['Venezuela', 'Colombia', 'Panamá', 'Ecuador', 'Perú'], ANDES],
  [['Brasil'], [5, 1, 21, 20, 18, 20, 15]],
  [['Argentina', 'Uruguay', 'Chile'], PLATA],
  [['México', 'Bolivia', 'Paraguay'], [1, 0, 9, 30, 55, 3, 2]],
  [['Túnez', 'Marruecos', 'Argelia', 'Egipto', 'Libia'], MAGHREB],
  [['Líbano', 'Siria', 'Irán', 'Irak', 'Jordania', 'Palestina'], MIDEAST],
  [['China', 'Japón', 'Filipinas', 'Corea del Sur', 'Taiwán'], ASIA],
];
const BY_COUNTRY = new Map(MIXES.flatMap(([names, mix]) => names.map(n => [n, mix] as const)));
export const knownCountry = (country: string): boolean => BY_COUNTRY.has(country);

/** Mezcla de un jugador: la de su país o, si no consta, la de los de su cupo */
export function mixOf(country: string | undefined, nationality: 'ESP' | 'UE' | 'EXT'): Record<Look, number> {
  const mix = (country && BY_COUNTRY.get(country)) || (nationality === 'ESP' ? BY_COUNTRY.get('España')! : nationality === 'UE' ? CENTRAL : USA);
  return Object.fromEntries(LOOKS.map((l, i) => [l, mix[i]])) as Record<Look, number>;
}
