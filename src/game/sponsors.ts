// Patrocinadores del club del usuario.
//  - Principal: ofertas con distintas fórmulas (fijo alto a un año, fijo más primas por resultados, o contrato largo).
//  - Secundarios: espalda, pantalón, pista, ropa técnica y nombre del pabellón. Llegan ofertas durante el año, según el
//    prestigio, la afición, la competición europea y el nivel del área comercial; se pueden regatear una vez.
// Los demás clubes cobran todo su patrocinio junto.
import { addDays } from './dates.js';
import { MAIN_SHARE, euroComp, syncSponsor } from './economy.js';
import type { ClubRecord, World } from './model.js';
import { addFinance, addNews, fmtMoney, makeRng, nextId, roundMoney } from './world.js';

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
  'Aguas Sierra Alta', 'Clínicas Zafiro', 'Panaderías Trigal', 'Neumáticos Rueda Sur', 'Pinturas Cobalto', 'Café Alameda',
  'Seguridad Garita', 'Imprenta Tipo Doce', 'Autocares Vereda', 'Frutas La Vega', 'Colchones Nube', 'Academia Pizarra',
];
const KIT = ['Deportes Kanto', 'Textil Rebote', 'Zenit Sport', 'Marca Tablero', 'Ropa Contraataque'];

export const KIND_TEXT: Record<SponsorKind, string> = {
  fijo: 'Más dinero fijo, un solo año.',
  primas: 'Menos fijo, pero con primas por playoffs, final, título de liga y otros títulos. Dos años.',
  largo: 'Algo menos que el fijo, pero asegurado tres años, pase lo que pase.',
};

const ZERO: SponsorBonus = { playoffs: 0, final: 0, title: 0, cup: 0 };

/** Valor de mercado de todo el patrocinio del club (principal y secundarios) */
export const sponsorValue = (c: ClubRecord) => c.sponsorValue ?? c.sponsorIncome;
/** Lo que vale el patrocinio principal */
export const mainValue = (c: ClubRecord) => roundMoney(sponsorValue(c) * MAIN_SHARE);

/** Tres ofertas para el club del usuario */
export function makeSponsorOffers(w: World): void {
  const c = w.clubs[w.userClubId!];
  if (!c) return;
  const rng = makeRng(w);
  const base = mainValue(c);
  const taken = new Set((c.partners ?? []).map(d => d.name));
  const names = BRANDS.filter(b => !taken.has(b)).sort(() => rng.next() - 0.5).slice(0, 3);
  const r = (v: number) => roundMoney(v * rng.range(0.97, 1.03));
  w.sponsorOffers = [
    { name: names[0], kind: 'fijo', fixed: r(base * 1.06), years: 1, yearsLeft: 1, bonus: ZERO },
    { name: names[1], kind: 'primas', fixed: r(base * 0.82), years: 2, yearsLeft: 2, bonus: { playoffs: r(base * 0.07), final: r(base * 0.1), title: r(base * 0.18), cup: r(base * 0.08) } },
    { name: names[2], kind: 'largo', fixed: r(base * 0.98), years: 3, yearsLeft: 3, bonus: ZERO },
  ];
  addNews(w, 'board', 'Ofertas de patrocinio', `${c.sponsor ? 'Termina el contrato con tu patrocinador principal. ' : ''}Tienes tres ofertas de patrocinio principal: elígela en Finanzas antes de que empiece la liga (si no, el club firma la de más dinero fijo).`, { important: true, links: [{ label: 'Ver las ofertas', to: 'finanzas?ver=patrocinio' }] });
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
    if (c.sponsor.yearsLeft <= 0) { c.sponsor = undefined; syncSponsor(w, c); }
  }
}

/** Cambio de club del entrenador: el nuevo club tiene su patrocinio; hay ofertas si no tiene contrato */
export function sponsorOnNewClub(w: World): void {
  w.sponsorOffers = []; w.partnerOffers = [];
  const c = w.userClubId ? w.clubs[w.userClubId] : null;
  if (!c) return;
  c.sponsorValue = sponsorValue(c);
  syncSponsor(w, c);
  if (!c.partners?.length) initialPartners(w, c);
  if (!c.sponsor) makeSponsorOffers(w);
}

/** El entrenador se va: el club vuelve a llevar sus cuentas como los demás */
export function leaveSponsors(w: World, c: ClubRecord): void {
  const name = c.partners?.find(d => d.slot === 'pabellon');
  if (name?.original !== undefined) c.arenaName = name.original || undefined;
  c.partners = [];
  w.partnerOffers = []; w.sponsorOffers = [];
  const value = sponsorValue(c), main = c.sponsor ? c.sponsor.fixed : null;
  c.sponsorIncome = main == null ? value : roundMoney(main + value * (1 - MAIN_SHARE));
}

// ---------- Patrocinadores secundarios ----------
export type PartnerSlot = 'espalda' | 'pantalon' | 'pista' | 'tecnica' | 'pabellon';
export const SLOTS: Record<PartnerSlot, { label: string; the: string; share: number; years: [number, number]; text: string }> = {
  espalda: { label: 'Espalda de la camiseta', the: 'la espalda de la camiseta', share: 0.075, years: [1, 3], text: 'Se ve en todas las retransmisiones.' },
  pantalon: { label: 'Pantalón', the: 'el pantalón', share: 0.045, years: [1, 2], text: 'Un espacio pequeño y fácil de vender.' },
  pista: { label: 'Pista y marcadores', the: 'la pista y los marcadores', share: 0.055, years: [1, 3], text: 'Vale más cuanta más gente va al pabellón.' },
  tecnica: { label: 'Ropa técnica', the: 'la ropa técnica', share: 0.04, years: [2, 4], text: 'Viste al equipo y a la cantera.' },
  pabellon: { label: 'Nombre del pabellón', the: 'el nombre del pabellón', share: 0.085, years: [3, 5], text: 'El que más paga y el más largo. A una parte de la afición no le hará gracia.' },
};
export interface PartnerDeal { slot: PartnerSlot; name: string; amount: number; years: number; yearsLeft: number; signed: string; original?: string }
export interface PartnerOffer { id: string; slot: PartnerSlot; name: string; amount: number; years: number; date: string; expires: string; pushed?: boolean; renewal?: boolean }

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Lo que vale hoy cada espacio */
export function slotValue(w: World, c: ClubRecord, slot: PartnerSlot): number {
  const euro = euroComp(w, c.id);
  const fill = c.gate?.season === w.season && c.gate.games > 2 ? c.gate.total / c.gate.games / Math.max(1, c.arenaCapacity) : 0.75;
  return roundMoney(sponsorValue(c) * SLOTS[slot].share
    * (0.85 + (c.fanMood ?? 0.5) * 0.3)
    * (euro === 'EL' ? 1.15 : euro ? 1.06 : 1)
    * (slot === 'pista' ? 0.7 + fill * 0.4 : 1)
    * (1 + ((c.facilities?.commercial ?? 2) - 2) * 0.06));
}

function pickBrand(w: World, c: ClubRecord, slot: PartnerSlot): string {
  const rng = makeRng(w);
  const taken = new Set([...(c.partners ?? []).map(d => d.name), ...(w.partnerOffers ?? []).map(o => o.name), ...(w.sponsorOffers ?? []).map(o => o.name), c.sponsor?.name]);
  return rng.pick((slot === 'tecnica' ? KIT : BRANDS).filter(b => !taken.has(b)));
}

/** Al llegar a un club, ya tiene algunos acuerdos en marcha */
export function initialPartners(w: World, c: ClubRecord): void {
  const rng = makeRng(w);
  c.partners = [];
  for (const slot of ['espalda', 'pista', 'tecnica'] as PartnerSlot[]) {
    if (slot !== 'tecnica' && rng.chance(0.25)) continue;
    const left = rng.int(1, 2);
    c.partners.push({ slot, name: pickBrand(w, c, slot), amount: roundMoney(slotValue(w, c, slot) * rng.range(0.84, 1)), years: left + 1, yearsLeft: left, signed: w.date });
  }
}

export function offerPartner(w: World, slot: PartnerSlot, renewal?: PartnerDeal): PartnerOffer {
  const c = w.clubs[w.userClubId!], rng = makeRng(w), s = SLOTS[slot];
  const o: PartnerOffer = {
    id: nextId(w, 'pt'), slot, name: renewal?.name ?? pickBrand(w, c, slot), amount: roundMoney(slotValue(w, c, slot) * rng.range(0.84, 1.1)),
    years: rng.int(s.years[0], s.years[1]), date: w.date, expires: addDays(w.date, 14), ...(renewal ? { renewal: true } : {}),
  };
  (w.partnerOffers ??= []).push(o);
  const diff = renewal ? o.amount - renewal.amount : 0;
  addNews(w, 'board', renewal ? `${o.name} quiere seguir` : `Oferta de patrocinio: ${s.label.toLowerCase()}`,
    `${o.name} ofrece ${fmtMoney(o.amount)} al año durante ${o.years} ${o.years === 1 ? 'temporada' : 'temporadas'} por ${s.the}${renewal ? ` (${diff >= 0 ? '+' : '−'}${fmtMoney(Math.abs(diff))} respecto al contrato que termina)` : ''}. ${s.text} El departamento calcula que ese espacio vale unos ${fmtMoney(slotValue(w, c, slot))}.`,
    { from: 'Departamento comercial', important: false, links: [{ label: 'Ver los patrocinios', to: 'finanzas?ver=patrocinio' }], decision: {
      type: 'partner', payload: { offerId: o.id }, expires: o.expires, options: [
        { key: 'firmar', label: 'Firmar', hint: `${fmtMoney(o.amount)} al año.` },
        { key: 'subir', label: 'Pedir un 12 % más', hint: 'Pueden aceptar, mantener su oferta o marcharse.' },
        { key: 'rechazar', label: 'Rechazar', hint: 'Llegarán otras.' },
      ] } });
  return o;
}

/** Cada día: caducan las ofertas y llegan otras para los espacios libres */
export function partnersDaily(w: World): void {
  const c = w.userClubId ? w.clubs[w.userClubId] : null;
  if (!c || w.phase === 'chooseClub') return;
  w.partnerOffers = (w.partnerOffers ?? []).filter(o => o.expires >= w.date);
  const rng = makeRng(w);
  const m = Number(w.date.slice(5, 7));
  const p = (m >= 7 && m <= 10 ? 0.02 : 0.007) * (1 + ((c.facilities?.commercial ?? 2) - 2) * 0.12);
  for (const slot of Object.keys(SLOTS) as PartnerSlot[]) {
    if ((c.partners ?? []).some(d => d.slot === slot) || w.partnerOffers.some(o => o.slot === slot)) continue;
    if (rng.chance(slot === 'pabellon' ? p * 0.6 : p)) offerPartner(w, slot);
  }
}

export function answerPartner(w: World, offerId: string, action: string): { ok: boolean; message: string; closed?: boolean } {
  const c = w.clubs[w.userClubId!];
  const o = (w.partnerOffers ?? []).find(x => x.id === offerId);
  if (!o) return { ok: false, message: 'Esa oferta ya no está en pie.' };
  const drop = () => { w.partnerOffers = w.partnerOffers!.filter(x => x !== o); };
  const settle = (key: string) => { for (const n of w.news) if (n.decision?.type === 'partner' && n.decision.payload?.offerId === o.id && !n.decision.resolved) n.decision.resolved = key; };
  if (action === 'rechazar') { drop(); settle('rechazar'); return { ok: true, message: `Has rechazado la oferta de ${o.name}.`, closed: true }; }
  if (action === 'subir') {
    if (o.pushed) return { ok: false, message: `${o.name} ya ha dicho su última palabra.` };
    o.pushed = true;
    const fair = o.amount / Math.max(1, slotValue(w, c, o.slot));
    const yes = clamp(0.62 - (fair - 0.95) * 2 + ((c.fanMood ?? 0.5) - 0.5) * 0.4 + (o.renewal ? 0.08 : 0), 0.12, 0.85);
    const r = makeRng(w).next();
    if (r < yes) { o.amount = roundMoney(o.amount * 1.12); return { ok: true, message: `${o.name} acepta: ${fmtMoney(o.amount)} al año. Falta tu firma.` }; }
    if (r < yes + (1 - yes) * 0.65) return { ok: true, message: `${o.name} mantiene su oferta: ${fmtMoney(o.amount)} al año. Es lo que hay.` };
    drop(); settle('expired');
    return { ok: true, message: `${o.name} se levanta de la mesa: ya no hay oferta.`, closed: true };
  }
  if ((c.partners ?? []).some(d => d.slot === o.slot)) { drop(); return { ok: false, message: 'Ese espacio ya está ocupado.' }; }
  const deal: PartnerDeal = { slot: o.slot, name: o.name, amount: o.amount, years: o.years, yearsLeft: o.years, signed: w.date };
  if (o.slot === 'pabellon') {
    deal.original = c.arenaName ?? '';
    c.arenaName = `${o.name} Arena`;
    c.fanMood = clamp((c.fanMood ?? 0.5) - 0.04, 0.05, 0.95);
  }
  (c.partners ??= []).push(deal);
  drop(); settle('firmar');
  addNews(w, 'board', `Acuerdo con ${o.name}`, `${SLOTS[o.slot].label}: ${fmtMoney(o.amount)} al año durante ${o.years} ${o.years === 1 ? 'temporada' : 'temporadas'}.${o.slot === 'pabellon' ? ` El pabellón pasa a llamarse ${c.arenaName}.` : ''}`, { from: 'Departamento comercial', important: false });
  return { ok: true, message: `Firmado con ${o.name}: ${fmtMoney(o.amount)} al año.`, closed: true };
}

/** Verano: un año menos en los acuerdos; los que terminan suelen querer seguir */
export function partnersSummer(w: World): void {
  const c = w.userClubId ? w.clubs[w.userClubId] : null;
  if (!c?.partners) return;
  w.partnerOffers = [];
  const rng = makeRng(w);
  for (const d of [...c.partners]) {
    if (--d.yearsLeft > 0) continue;
    c.partners = c.partners.filter(x => x !== d);
    if (d.slot === 'pabellon' && d.original !== undefined) c.arenaName = d.original || undefined;
    if (rng.chance(0.72)) offerPartner(w, d.slot, d);
    else addNews(w, 'board', `Termina el acuerdo con ${d.name}`, `${SLOTS[d.slot].label} queda libre. Llegarán nuevas ofertas.`, { from: 'Departamento comercial', important: false, links: [{ label: 'Ver los patrocinios', to: 'finanzas?ver=patrocinio' }] });
  }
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
