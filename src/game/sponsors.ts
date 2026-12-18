// Patrocinador principal del club del usuario: ofertas con distintas fórmulas (fijo alto a un año, fijo más
// primas por resultados, o contrato largo y estable). Los clubes de la IA siguen con el patrocinio genérico.
import type { ClubRecord, World } from './model.js';
import { addFinance, addNews, makeRng, roundMoney } from './world.js';

export type SponsorKind = 'fijo' | 'primas' | 'largo';
export interface SponsorBonus { playoffs: number; final: number; title: number; cup: number }
export interface SponsorDeal {
  name: string; kind: SponsorKind;
  fixed: number; years: number; yearsLeft: number;
  bonus: SponsorBonus;
  signed?: number;
}

// Marcas inventadas: no se usan nombres de empresas reales
const BRANDS = [
  'Grupo Albora', 'Talleres Mediterráneo', 'Energías del Sur', 'Bodegas Cierzo', 'Seguros Atalaya', 'Transportes Ébano',
  'Cervezas Faro Norte', 'Construcciones Alcor', 'Telecom Brisa', 'Alimentación Vega Alta', 'Banca Rosales', 'Viajes Horizonte',
  'Farmacias Olivo', 'Hoteles Costa Clara', 'Lácteos Montaña Verde', 'Muebles Roble', 'Gasóleos Meseta', 'Ópticas Lince',
];

export const KIND_TEXT: Record<SponsorKind, string> = {
  fijo: 'Más dinero fijo, un solo año.',
  primas: 'Menos fijo, pero con primas por playoffs, final, título de liga y otros títulos. Dos años.',
  largo: 'Algo menos que el fijo, pero asegurado tres años, pase lo que pase.',
};

const ZERO: SponsorBonus = { playoffs: 0, final: 0, title: 0, cup: 0 };

/** Valor de mercado del patrocinio del club (lo que pagaría un patrocinador genérico) */
export const sponsorValue = (c: ClubRecord) => c.sponsorValue ?? c.sponsorIncome;

/** Tres ofertas para el club del usuario */
export function makeSponsorOffers(w: World): void {
  const c = w.clubs[w.userClubId!];
  if (!c) return;
  const rng = makeRng(w);
  const base = sponsorValue(c);
  const names = [...BRANDS].sort(() => rng.next() - 0.5).slice(0, 3);
  const r = (v: number) => roundMoney(v * rng.range(0.97, 1.03));
  w.sponsorOffers = [
    { name: names[0], kind: 'fijo', fixed: r(base * 1.06), years: 1, yearsLeft: 1, bonus: ZERO },
    { name: names[1], kind: 'primas', fixed: r(base * 0.82), years: 2, yearsLeft: 2, bonus: { playoffs: r(base * 0.07), final: r(base * 0.1), title: r(base * 0.18), cup: r(base * 0.08) } },
    { name: names[2], kind: 'largo', fixed: r(base * 0.98), years: 3, yearsLeft: 3, bonus: ZERO },
  ];
  addNews(w, 'board', 'Ofertas de patrocinio', `${c.sponsor ? 'Termina el contrato con tu patrocinador principal. ' : ''}Tienes tres ofertas de patrocinio principal: elígela en Finanzas antes de que empiece la liga (si no, el club firma la de más dinero fijo).`, { important: true });
}

export function signSponsor(w: World, index: number): SponsorDeal {
  const offers = w.sponsorOffers ?? [];
  const d = offers[index];
  if (!d) throw new Error('Esa oferta ya no existe.');
  const c = w.clubs[w.userClubId!];
  c.sponsorValue = sponsorValue(c);
  c.sponsor = { ...d, signed: w.season };
  c.sponsorIncome = d.fixed;
  w.sponsorOffers = [];
  addNews(w, 'board', `${d.name}, nuevo patrocinador principal`, `Firmado por ${d.years} ${d.years === 1 ? 'temporada' : 'temporadas'}.`);
  return c.sponsor;
}

/** Al empezar la liga, si nadie eligió, el club firma la de más dinero fijo */
export function sponsorAutoSign(w: World): void {
  if (!w.userClubId || !w.sponsorOffers?.length) return;
  const best = w.sponsorOffers.reduce((bi, o, i, a) => (o.fixed > a[bi].fixed ? i : bi), 0);
  signSponsor(w, best);
}

/** Verano: un año menos de contrato; si se acaba, el patrocinio vuelve a su valor de mercado */
export function sponsorSummer(w: World): void {
  for (const c of Object.values(w.clubs)) {
    if (!c.sponsor) continue;
    c.sponsor.yearsLeft--;
    if (c.sponsor.yearsLeft <= 0) { c.sponsor = undefined; c.sponsorIncome = sponsorValue(c); }
  }
}

/** Cambio de club del entrenador: el nuevo club tiene su patrocinio; hay ofertas si no tiene contrato */
export function sponsorOnNewClub(w: World): void {
  w.sponsorOffers = [];
  const c = w.userClubId ? w.clubs[w.userClubId] : null;
  if (c && !c.sponsor) makeSponsorOffers(w);
}

/** Primas al final de la temporada */
export function sponsorBonuses(w: World, r: { playoffs: boolean; final: boolean; champ: boolean; cups: number }): number {
  const c = w.userClubId ? w.clubs[w.userClubId] : null;
  const b = c?.sponsor?.bonus;
  if (!c || !b) return 0;
  const total = (r.playoffs ? b.playoffs : 0) + (r.final ? b.final : 0) + (r.champ ? b.title : 0) + r.cups * b.cup;
  if (total > 0) {
    addFinance(w, c.id, `Patrocinio: primas de ${c.sponsor!.name}`, total);
    addNews(w, 'board', 'Primas del patrocinador', `${c.sponsor!.name} paga ${Math.round(total / 1000)} mil € en primas por los resultados de la temporada.`);
  }
  return total;
}
