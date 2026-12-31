// Pretemporada: fechas, plan de trabajo, amistosos, torneos y cómo va cogiendo forma la plantilla.
import { clubInfo } from '../game/competitions.js';
import { addDays } from '../game/dates.js';
import { loadLabel, shapeLabel, shapeOf } from '../game/fitness.js';
import type { World } from '../game/model.js';
import { firstOfficial, freeFriendlyDays, friendlyRivals, isFriendly, MAX_FRIENDLIES, maxWeeks, MIN_WEEKS, opening, PRE_FOCUS, preState, teamShape, tournamentProblem } from '../game/preseason.js';
import { fmtMoney, roster } from '../game/world.js';
import { portraitUrl } from '../game/portraits.js';
import { fixtureView, POS } from './views.js';

export function preseasonView(w: World) {
  const c = w.userClubId ? w.clubs[w.userClubId] : null, p = w.preseason;
  if (!c?.pre || !p || p.season !== w.season) return { active: false as const, first: c ? firstOfficial(w, c.id) : null };
  const first = c.pre.first, over = w.date >= first, begun = w.date >= p.start;
  const mine = w.fixtures.filter(f => isFriendly(f) && (f.homeId === c.id || f.awayId === c.id)).sort((a, b) => a.date.localeCompare(b.date));
  const starts: string[] = [];
  if (!begun) for (let d = addDays(w.date, 1); d <= addDays(first, -MIN_WEEKS * 7); d = addDays(d, 1)) starts.push(d);
  const team = roster(w, c.id);
  return {
    active: true as const, over, begun, ready: !!p.ready, today: w.date, first, opening: opening(w.season),
    state: preState(c, w.season, w.date),
    plan: { start: p.start, end: c.pre.end, weeks: p.weeks, focus: p.focus, intensity: p.intensity },
    starts, weeksMax: maxWeeks(p.start, first),
    focuses: Object.entries(PRE_FOCUS).map(([key, v]) => ({ key, label: v.label, text: v.text })),
    from: p.from, now: { shape: teamShape(w, c.id), fam: Math.round(c.familiarity) }, money: p.money, moneyText: fmtMoney(p.money),
    /** Cómo llegan los demás clubes de la liga */
    league: Math.round(Object.values(w.clubs).filter(x => x.id !== c.id && x.league === c.league).reduce((s, x, _i, l) => s + teamShape(w, x.id) / l.length, 0)),
    games: mine.map(f => ({ ...fixtureView(w, f), tournament: f.group === 'torneo', removable: !over && !f.result && f.group !== 'torneo' && w.prematch?.fixtureId !== f.id && w.live?.fixtureId !== f.id })),
    max: MAX_FRIENDLIES,
    days: over ? [] : freeFriendlyDays(w),
    rivals: over ? [] : friendlyRivals(w),
    tournament: p.tournament ? { name: p.tournament.name, date: p.tournament.date, removable: w.date < p.tournament.date, winner: p.tournament.winner ? clubInfo(w, p.tournament.winner).name : null } : null,
    offers: over || p.tournament ? [] : p.offers.map(t => ({
      id: t.id, name: t.name, date: t.date, own: !!t.own, feeText: fmtMoney(t.fee), prizeText: t.prize ? fmtMoney(t.prize) : null, problem: tournamentProblem(w, t),
      teams: t.teams.map(id => { const i = clubInfo(w, id); return { id, name: i.name, short: i.short, color: i.color, foreign: i.foreign }; }),
    })),
    report: p.report ?? null,
    players: team.map(q => ({ id: q.id, name: q.name, pos: POS[q.position], portrait: portraitUrl(w, q), shape: Math.round(shapeOf(q)), label: shapeLabel(shapeOf(q)), load: loadLabel(q), fatigue: Math.round(q.fatigue ?? 0), injury: q.injury ? q.injury.daysLeft : null }))
      .sort((a, b) => a.shape - b.shape),
  };
}
