// Servidor de BKBALL MANAGER: API REST + interfaz web estática.
import { startConversion, stopConversion, switchPosition } from '../game/conversion.js';
import { linkPlayer, setFilialRole, setWithFilial } from '../game/filial.js';
import { ligaUView, youthView } from './filialView.js';
import { withRosters } from '../game/rosters.js';
import { decidePress, deleteDatabase, duplicateDatabase, importDatabase, pressProposals, readDatabase, saveDatabase, validateDatabase, type PressDecision } from './dbEditor.js';
import type { DatabaseFile } from '../data/schema.js';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyReply } from 'fastify';
import { randomUUID } from 'node:crypto';
import { chownSync, existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FinalDefense, FinalKind, OrderKind, PlayerInstructions, Tactic, TimeoutPlan } from '../engine/types.js';
import { TIMEOUT_INFO } from '../engine/playbook.js';
import { advance, advanceDay, chooseClub, confirmPrematch, finishLive, renewContract } from '../game/game.js';
import { decide } from '../game/inbox.js';
import { liveAction, liveStep, liveTalk, liveView } from '../game/live.js';
import { resignNational, setNationalSquad } from '../game/career.js';
import { applyForJob, setListen } from '../game/jobs.js';
import { careerView, clubsForChoice } from './careerView.js';
import { otherLeaguesView } from './otherLeaguesView.js';
import { signSponsor } from '../game/sponsors.js';
import { counterBid, setTransferListed } from '../game/transfers.js';
import { askLoan, offerLoan, recallLoan, type LoanTerms } from '../game/loans.js';
import { breakFuture, markInterest } from '../game/futures.js';
import { dropCourtship, goPublic, pushAgent } from '../game/pressure.js';
import { approachView } from './marketView.js';
import { statsView } from './statsView.js';
import { setCaptain, setMentor, talkTo, teamActivity, teamMeeting, type Activity, type MeetingTone, type Topic } from '../game/people.js';
import { startNaturalization, type NatRoute } from '../game/naturalization.js';
import { preMatchTalk, type HalfTone, type PreTone } from '../game/talks.js';
import { acceptCounter, cancelNegotiation, negotiationView, sendOffer, startNegotiation, type Terms } from '../game/negotiation.js';
import { setShortlist } from '../game/contracts.js';
import { setSquadRole } from '../game/roles.js';
import type { ContractRole } from '../game/model.js';
import { activeLineup, createLineup, deleteLineup, hasQuotas, lineup, type LineupUse, onlyEurope, renameLineup, resolveLineup, saveLineup, setActiveLineup, setLineupUse } from '../game/lineups.js';
import { pickPending } from './lineupView.js';
import { activeSystem, createSystem, deleteSystem, editSystem, engineTactic, renameSystem, sanitizeTactic, setActiveSystem, setGamePlan, systemsOf, type PlanRule } from '../game/systems.js';
import { createPlay, deletePlay, editPlay, playForEngine, playKnown, withPlays } from '../game/board.js';
import { boardView } from './boardView.js';
import { addFriendly, autoPreseason, joinTournament, leaveTournament, type PreFocus, type PrePlan, removeFriendly, setPrePlan } from '../game/preseason.js';
import { copyPlan, dropPlan, pickPlan, setMove } from '../game/planner.js';
import { agentsView, storiesView } from './storiesView.js';
import { plannerView } from './plannerView.js';
import { preseasonView } from './preseasonView.js';
import { cleanWeek, deleteTemplate, saveTemplate, templateById, weekOf, type DayPlan } from '../game/training.js';
import { setPrices } from '../game/economy.js';
import { askBoard, repayLoan, runCampaign, shiftBudget, takeLoan, type AskKind, type CampaignKey } from '../game/finance.js';
import { answerPartner } from '../game/sponsors.js';
import { financesView } from './financeView.js';
import { FOCUS_LABEL, INTENSITY_LABEL, LOAD_LABEL, hireStaff, releaseStaff, requestFacility, trainingOf } from '../game/club.js';
import { demote, loanOut, loanTargets, promote, releaseYouth } from '../game/youth.js';
import { completeSquad, answerBid, makeTransferOffer } from '../game/market.js';
import { assignScout, cancelAssignment, criteriaLabel, hireScout, normalizeCriteria, queuedAssignments, releaseScout, searchPool, type SearchCriteria } from '../game/scouting.js';
import { makeOffer, releasePlayer } from '../game/market.js';
import { MATCHDAY_SQUAD, type FilialRole, type World } from '../game/model.js';
import { countryOfGame, reserveLeague } from '../game/countries.js';
import { defOf, hasLeague, LEAGUES, type LeagueId, userLeague } from '../game/leagues.js';
import { available, createWorld, licenseOf, matchTeam } from '../game/world.js';
import { DEFAULT_DATABASE, listDatabases, loadDatabase } from '../data/registry.js';
import { search } from './search.js';
import { Storage } from './storage.js';
import { fetchPortraits, fetchStatus, loadPortraitIndex, portraitDirs, readSources } from './portraits.js';
import { canChangePortrait, portraitIndex, portraitOptions, setPortrait } from '../game/portraits.js';
import {
  clubPageView, clubSummary, fixturesView, teamStatus, freeAgentsView, gameView, leadersView, leagueView, playerDetail, playerRow, stateView,
  competitionView, competitionsView,
  scoutingView,
  squadNeeds,
  type LicenseFilter, type ListWhere,
  lockerView, marketLiveView, offersView, rolesView, transferListView,
  facilitiesView, staffView,
  abroadCountries, cleanInstructions, cleanOne, inboxView, prematchView, tacticView, trainingView, validateSquad, weekView, awardsView, febView } from './views.js';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const VERSION = process.env.APP_VERSION && process.env.APP_VERSION !== 'dev'
  ? process.env.APP_VERSION
  : (existsSync(join(root, 'VERSION')) ? readFileSync(join(root, 'VERSION'), 'utf8').trim() : 'dev');
const DATA_DIR = process.env.DATA_DIR ?? join(root, 'data');
const PORT = Number(process.env.PORT ?? 8080);

// En Umbrel el contenedor arranca como root: deja la carpeta de datos a nombre del
// usuario 1000 (Docker puede haberla creado como root) y sigue sin privilegios.
function dropPrivileges(dataDir: string) {
  if (typeof process.getuid !== 'function' || process.getuid() !== 0) return;
  const uid = Number(process.env.PUID ?? 1000);
  const gid = Number(process.env.PGID ?? 1000);
  const fix = (p: string) => {
    try { chownSync(p, uid, gid); } catch { /* sigue con el resto */ }
    try {
      for (const e of readdirSync(p, { withFileTypes: true })) {
        const child = join(p, e.name);
        if (e.isDirectory()) fix(child); else { try { chownSync(child, uid, gid); } catch { /* */ } }
      }
    } catch { /* */ }
  };
  mkdirSync(dataDir, { recursive: true });
  fix(dataDir);
  process.setgid!(gid);
  process.setuid!(uid);
}

export function buildServer(dataDir = DATA_DIR) {
  const storage = new Storage(dataDir);
  const app = Fastify({ logger: { level: process.env.LOG_LEVEL ?? 'warn' } });

  const fail = (reply: FastifyReply, code: number, message: string) => reply.code(code).send({ error: message });

  /** Carga la partida, ejecuta la acción y la guarda si cambia algo */
  function withWorld<T>(id: string, reply: FastifyReply, fn: (w: World) => T, mutate = false): T | FastifyReply {
    const w = storage.load(id);
    if (!w) return fail(reply, 404, 'Partida no encontrada.');
    try {
      const out = withRosters(w, () => fn(w));
      if (mutate) storage.save(w);
      return out;
    } catch (e) {
      return fail(reply, 400, e instanceof Error ? e.message : String(e));
    }
  }
  const userClub = (w: World) => {
    if (!w.userClubId) throw new Error('Todavía no has elegido club.');
    return w.userClubId;
  };

  app.get('/healthz', async () => ({ ok: true }));
  app.get('/api/version', async () => ({ version: VERSION }));

  // ---------- Partidas ----------
  app.get('/api/saves', async () => storage.list());

  app.get('/api/databases', async () => listDatabases(dataDir));
  // ---------- Editor de bases de datos ----------
  const dbTry = <T,>(reply: FastifyReply, fn: () => T) => { try { return fn(); } catch (e) { return fail(reply, 400, e instanceof Error ? e.message : String(e)); } };
  app.get<{ Params: { dbId: string } }>('/api/databases/:dbId', async (req, reply) => dbTry(reply, () => readDatabase(dataDir, req.params.dbId)));
  app.post<{ Body: { from?: string; name?: string } }>('/api/databases', async (req, reply) =>
    dbTry(reply, () => { const db = duplicateDatabase(dataDir, String(req.body?.from ?? DEFAULT_DATABASE), req.body?.name); return { id: db.id }; }));
  app.put<{ Params: { dbId: string }; Body: DatabaseFile }>('/api/databases/:dbId', { bodyLimit: 20 * 1024 * 1024 }, async (req, reply) =>
    dbTry(reply, () => saveDatabase(dataDir, req.params.dbId, req.body)));
  app.delete<{ Params: { dbId: string } }>('/api/databases/:dbId', async (req, reply) => dbTry(reply, () => { deleteDatabase(dataDir, req.params.dbId); return { ok: true }; }));
  app.post<{ Body: unknown }>('/api/databases/import', { bodyLimit: 20 * 1024 * 1024 }, async (req, reply) =>
    dbTry(reply, () => { const r = importDatabase(dataDir, req.body); return { id: r.db.id, errors: r.errors }; }));
  app.get<{ Params: { dbId: string } }>('/api/databases/:dbId/press', async (req, reply) => dbTry(reply, () => pressProposals(dataDir, req.params.dbId)));
  app.post<{ Params: { dbId: string }; Body: { key: string; decision: PressDecision } }>('/api/databases/:dbId/press', async (req, reply) =>
    dbTry(reply, () => decidePress(dataDir, req.params.dbId, String(req.body?.key), req.body?.decision)));
  app.get<{ Params: { dbId: string } }>('/api/databases/:dbId/export', async (req, reply) =>
    dbTry(reply, () => {
      const db = loadDatabase(req.params.dbId, dataDir);
      reply.header('content-disposition', `attachment; filename="${db.id}.bkball-db.json"`);
      return db;
    }));

  app.post<{ Body: { managerName?: string; seed?: number; database?: string } }>('/api/saves', async (req, reply) => {
    const name = (req.body?.managerName ?? '').trim().slice(0, 40) || 'Mánager';
    const seed = Number(req.body?.seed) || Math.floor(Math.random() * 2 ** 31);
    try {
      const db = loadDatabase(req.body?.database || DEFAULT_DATABASE, dataDir);
      const problems = validateDatabase(db);
      if (problems.length) return fail(reply, 400, `La base «${db.name}» tiene problemas y no se puede jugar todavía: ${problems.slice(0, 3).join(' ')}`);
      const w = createWorld(seed, name, randomUUID(), db);
      storage.save(w);
      return { id: w.id };
    } catch (e) {
      return fail(reply, 400, e instanceof Error ? e.message : String(e));
    }
  });

  app.delete<{ Params: { id: string } }>('/api/saves/:id', async req => {
    storage.delete(req.params.id);
    return { ok: true };
  });

  app.get<{ Params: { id: string } }>('/api/saves/:id/state', async (req, reply) =>
    withWorld(req.params.id, reply, w => stateView(w)));

  app.get<{ Params: { id: string } }>('/api/saves/:id/clubs', async (req, reply) =>
    withWorld(req.params.id, reply, w => clubsForChoice(w)));

  app.post<{ Params: { id: string }; Body: { clubId: string } }>('/api/saves/:id/club', async (req, reply) =>
    withWorld(req.params.id, reply, w => { chooseClub(w, req.body.clubId); return stateView(w); }, true));

  app.post<{ Params: { id: string }; Body: { mode?: 'day' | 'event' } }>('/api/saves/:id/continue', async (req, reply) =>
    withWorld(req.params.id, reply, w => {
      const opts = { live: w.liveMode !== 'off' };
      const r = req.body?.mode === 'day' ? advanceDay(w, opts) : advance(w, opts);
      return { ...r, date: w.date, state: stateView(w) };
    }, true));

  app.get<{ Params: { id: string } }>('/api/saves/:id/week', async (req, reply) =>
    withWorld(req.params.id, reply, w => weekView(w)));

  // ---------- Previa del partido ----------
  app.get<{ Params: { id: string } }>('/api/saves/:id/prematch', async (req, reply) =>
    withWorld(req.params.id, reply, w => { userClub(w); return prematchView(w); }));
  app.post<{ Params: { id: string }; Body: { tone?: string } }>('/api/saves/:id/prematch/talk', async (req, reply) =>
    withWorld(req.params.id, reply, w => {
      const user = userClub(w);
      const view = prematchView(w);
      if (!view) throw new Error('No hay ningún partido tuyo pendiente.');
      const ids = matchTeam(w, user, hasQuotas(view.fixture.comp)).players.map(p => p.id);
      preMatchTalk(w, view.fixture.id, view.fixture.date, String(req.body?.tone ?? '') as PreTone, ids, view.talk.gap);
      return prematchView(w);
    }, true));
  app.post<{ Params: { id: string } }>('/api/saves/:id/prematch/confirm', async (req, reply) =>
    withWorld(req.params.id, reply, w => { userClub(w); confirmPrematch(w); return { ok: true }; }, true));

  // ---------- Buzón ----------
  app.get<{ Params: { id: string } }>('/api/saves/:id/inbox', async (req, reply) =>
    withWorld(req.params.id, reply, w => inboxView(w)));
  app.post<{ Params: { id: string; nid: string }; Body: { option: string } }>('/api/saves/:id/inbox/:nid/decide', async (req, reply) =>
    withWorld(req.params.id, reply, w => {
      const r = decide(w, req.params.nid, String(req.body?.option ?? ''));
      if (!r.ok) throw new Error(r.message);
      return { ...r, inbox: inboxView(w), state: stateView(w) };
    }, true));
  app.post<{ Params: { id: string; nid: string } }>('/api/saves/:id/inbox/:nid/read', async (req, reply) =>
    withWorld(req.params.id, reply, w => { const n = w.news.find(x => x.id === req.params.nid); if (n) n.read = true; return { ok: true }; }, true));

  // ---------- Partido en directo ----------
  app.get<{ Params: { id: string } }>('/api/saves/:id/live', async (req, reply) =>
    withWorld(req.params.id, reply, w => liveView(w)));

  app.post<{ Params: { id: string }; Body: { mode?: number | 'period' | 'end' } }>('/api/saves/:id/live/step', async (req, reply) =>
    withWorld(req.params.id, reply, w => {
      const mode = req.body?.mode;
      const m = liveStep(w, mode === 'period' || mode === 'end' ? mode : Math.max(1, Math.min(40, Number(mode) || 1)));
      return liveView(w, m);
    }, true));

  app.post<{ Params: { id: string }; Body: { type: 'sub' | 'swap' | 'timeout' | 'order' | 'final' | 'stand' | 'instructions' | 'tactic' | 'auto' | 'system' | 'plan' | 'talk'; tone?: string; kind?: string; plan?: string; shooterId?: string; playId?: string; playerId?: string; ins?: PlayerInstructions; outId?: string; inId?: string; aId?: string; bId?: string; tactic?: Tactic; systemId?: string; on?: boolean; keepPlan?: boolean } }>('/api/saves/:id/live/action', async (req, reply) =>
    withWorld(req.params.id, reply, w => {
      const b = req.body ?? ({} as never);
      let m;
      if (b.type === 'sub') m = liveAction(w, { type: 'sub', outId: String(b.outId), inId: String(b.inId) });
      else if (b.type === 'swap') m = liveAction(w, { type: 'swap', aId: String(b.aId), bId: String(b.bId) });
      else if (b.type === 'timeout') {
        if (b.plan && !(b.plan in TIMEOUT_INFO)) throw new Error('Ese tiempo muerto no existe.');
        m = liveAction(w, { type: 'timeout', ...(b.plan ? { plan: b.plan as TimeoutPlan } : {}), ...(b.shooterId ? { shooterId: String(b.shooterId) } : {}), ...(b.playId ? { play: playForEngine(w, String(b.playId)) } : {}) });
      } else if (b.type === 'order') m = liveAction(w, { type: 'order', kind: String(b.kind) as OrderKind });
      else if (b.type === 'final') {
        if (!['ultimo', 'rapido', 'triple', 'dentro'].includes(String(b.kind))) throw new Error('Esa jugada no existe.');
        m = liveAction(w, { type: 'final', kind: b.kind as FinalKind, ...(b.shooterId ? { shooterId: String(b.shooterId) } : {}), ...(b.playId ? { play: playForEngine(w, String(b.playId)) } : {}) });
      } else if (b.type === 'stand') {
        if (!['falta', 'triple', 'aro'].includes(String(b.kind))) throw new Error('Esa defensa no existe.');
        m = liveAction(w, { type: 'stand', kind: b.kind as FinalDefense });
      } else if (b.type === 'instructions') {
        const id = String(b.playerId ?? '');
        const team = w.live!.userSide === 0 ? w.live!.home : w.live!.away;
        const rival = w.live!.userSide === 0 ? w.live!.away : w.live!.home;
        if (!team.players.some(p => p.id === id)) throw new Error('Ese jugador no está convocado.');
        m = liveAction(w, { type: 'ins', playerId: id, ins: cleanOne(b.ins ?? {}, id2 => rival.players.some(p => p.id === id2)) });
      }
      else if (b.type === 'auto') m = liveAction(w, { type: 'auto', on: !!b.on });
      else if (b.type === 'tactic' && b.tactic) {
        // Ajustes del sistema en juego durante el partido (no cuestan dominio: es el mismo sistema)
        const cur = liveView(w).tactic;
        const ids = new Set((w.live!.userSide === 0 ? w.live!.home : w.live!.away).players.map(p => p.id));
        m = liveAction(w, { type: 'tactic', tactic: sanitizeTactic(b.tactic, cur, ids), keepPlan: !!b.keepPlan });
      } else if (b.type === 'system' && b.systemId) {
        // Cambio rápido a otro de los sistemas del club
        const club = w.clubs[userClub(w)];
        const s = systemsOf(club).find(x => x.id === b.systemId);
        if (!s) throw new Error('Ese sistema no existe.');
        m = liveAction(w, { type: 'tactic', tactic: withPlays(w, club.id, engineTactic(s)) });
      } else if (b.type === 'plan') {
        m = liveAction(w, { type: 'plan', on: !!b.on });
      } else if (b.type === 'talk') {
        m = liveTalk(w, String(b.tone ?? '') as HalfTone);
      } else throw new Error('Decisión no válida.');
      return liveView(w, m);
    }, true));

  app.post<{ Params: { id: string } }>('/api/saves/:id/live/finish', async (req, reply) =>
    withWorld(req.params.id, reply, w => {
      const fixtureId = w.live?.fixtureId;
      const r = finishLive(w);
      const f = w.fixtures.find(x => x.id === fixtureId);
      return { ...r, gameId: f?.result?.gameId ?? null, state: stateView(w) };
    }, true));

  app.put<{ Params: { id: string }; Body: { liveMode?: 'all' | 'off' } }>('/api/saves/:id/settings', async (req, reply) =>
    withWorld(req.params.id, reply, w => {
      if (req.body?.liveMode === 'all' || req.body?.liveMode === 'off') w.liveMode = req.body.liveMode;
      return { liveMode: w.liveMode ?? 'all' };
    }, true));

  // ---------- Ojeo ----------
  app.get<{ Params: { id: string } }>('/api/saves/:id/scouting', async (req, reply) =>
    withWorld(req.params.id, reply, w => { userClub(w); return scoutingView(w); }));

  app.post<{ Params: { id: string }; Body: { kind: 'player' | 'club' | 'search' | 'league'; repeat?: boolean; targetId?: string; scoutId?: string; criteria?: Partial<SearchCriteria> } }>('/api/saves/:id/scouting/assign', async (req, reply) =>
    withWorld(req.params.id, reply, w => {
      userClub(w);
      const kind = req.body?.kind === 'club' || req.body?.kind === 'search' || req.body?.kind === 'league' ? req.body.kind : 'player';
      const a = assignScout(w, req.body?.scoutId, kind, String(req.body?.targetId ?? ''), req.body?.criteria as SearchCriteria, !!req.body?.repeat);
      const s = w.scouts!.find(x => x.id === a.scoutId);
      if (!s) {
        const pos = queuedAssignments(w).findIndex(x => x.id === a.id) + 1;
        return { ok: true, queued: true, message: `Todos tus ojeadores están ocupados: el informe queda en cola (puesto ${pos}). Empezará en cuanto uno termine.`, view: scoutingView(w) };
      }
      return { ok: true, message: `${s.name} se pone con el informe. Tardará unos ${a.days} días.`, view: scoutingView(w) };
    }, true));

  // Cuántos jugadores encajan en un perfil (antes de mandar al ojeador)
  app.post<{ Params: { id: string }; Body: Partial<SearchCriteria> }>('/api/saves/:id/scouting/preview', async (req, reply) =>
    withWorld(req.params.id, reply, w => { userClub(w); const c = normalizeCriteria(req.body); return { count: searchPool(w, c).length, label: criteriaLabel(w, c) }; }));
  app.get<{ Params: { id: string } }>('/api/saves/:id/market/needs', async (req, reply) =>
    withWorld(req.params.id, reply, w => squadNeeds(w)));

  app.post<{ Params: { id: string }; Body: { assignmentId: string } }>('/api/saves/:id/scouting/cancel', async (req, reply) =>
    withWorld(req.params.id, reply, w => { cancelAssignment(w, String(req.body?.assignmentId)); return scoutingView(w); }, true));

  app.post<{ Params: { id: string }; Body: { scoutId: string } }>('/api/saves/:id/scouting/hire', async (req, reply) =>
    withWorld(req.params.id, reply, w => { userClub(w); hireScout(w, String(req.body?.scoutId)); return scoutingView(w); }, true));

  app.post<{ Params: { id: string }; Body: { scoutId: string } }>('/api/saves/:id/scouting/release', async (req, reply) =>
    withWorld(req.params.id, reply, w => { userClub(w); releaseScout(w, String(req.body?.scoutId)); return scoutingView(w); }, true));

  // ---------- Noticias ----------
  app.get<{ Params: { id: string } }>('/api/saves/:id/news', async (req, reply) =>
    withWorld(req.params.id, reply, w => w.news.slice(0, 80)));

  app.get<{ Params: { id: string }; Querystring: { mine?: string } }>('/api/saves/:id/press', async (req, reply) =>
    withWorld(req.params.id, reply, w => w.press
      .filter(p => !req.query.mine || p.clubId === w.userClubId)
      .map(p => ({ ...p, clubShort: p.clubId ? w.clubs[p.clubId]?.short ?? null : null, clubColor: p.clubId ? w.clubs[p.clubId]?.color ?? null : null }))));

  app.post<{ Params: { id: string } }>('/api/saves/:id/news/read', async (req, reply) =>
    withWorld(req.params.id, reply, w => { w.news.forEach(n => { n.read = true; }); return { ok: true }; }, true));
  // Un mensaje concreto se marca como leído al abrirlo
  app.post<{ Params: { id: string; nid: string } }>('/api/saves/:id/news/:nid/read', async (req, reply) =>
    withWorld(req.params.id, reply, w => {
      const n = w.news.find(x => x.id === req.params.nid);
      if (n) n.read = true;
      return { ok: true, unread: w.news.filter(x => !x.read).length };
    }, true));

  // ---------- Plantilla y jugadores ----------
  app.get<{ Params: { id: string }; Querystring: { club?: string } }>('/api/saves/:id/squad', async (req, reply) =>
    withWorld(req.params.id, reply, w => {
      const clubId = req.query.club ?? userClub(w);
      const club = w.clubs[clubId];
      if (!club) throw new Error('Club no encontrado.');
      return {
        club: clubSummary(w, club),
        status: teamStatus(w, clubId),
        starters: club.starters,
        players: available(w, clubId).map(p => playerRow(w, p)).sort((a, b) => a.position - b.position || b.ratingRaw - a.ratingRaw),
      };
    }));

  // Buscador global de la barra superior
  app.get<{ Params: { id: string }; Querystring: { q?: string; only?: string } }>('/api/saves/:id/search', async (req, reply) =>
    withWorld(req.params.id, reply, w => search(w, String(req.query.q ?? ''), req.query.only)));
  app.get<{ Params: { id: string; cid: string } }>('/api/saves/:id/clubs/:cid', async (req, reply) =>
    withWorld(req.params.id, reply, w => { const c = clubPageView(w, req.params.cid); if (!c) throw new Error('Club no encontrado.'); return c; }));

  // Buscador de jugadores (para el comparador): de la liga, de Europa y libres
  app.get<{ Params: { id: string }; Querystring: { q?: string } }>('/api/saves/:id/player-search', async (req, reply) =>
    withWorld(req.params.id, reply, w => {
      const norm = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      const q = norm(String(req.query.q ?? '').trim());
      if (q.length < 2) return [];
      return Object.values(w.players).filter(p => !p.youth && norm(p.name).includes(q)).slice(0, 15)
        .map(p => ({ id: p.id, name: p.name, pos: playerRow(w, p).pos, team: playerRow(w, p).teamShort ?? 'Libre', own: p.teamId === w.userClubId }));
    }));
  app.get<{ Params: { id: string; pid: string } }>('/api/saves/:id/players/:pid', async (req, reply) =>
    withWorld(req.params.id, reply, w => {
      const p = w.players[req.params.pid];
      if (!p) throw new Error('Jugador no encontrado.');
      return playerDetail(w, p);
    }));

  // ---------- Táctica ----------
  app.get<{ Params: { id: string } }>('/api/saves/:id/tactic', async (req, reply) =>
    withWorld(req.params.id, reply, w => {
      return tacticView(w);
    }));

  app.put<{ Params: { id: string }; Body: { tactic?: Tactic; systemId?: string; activeSystem?: string; gamePlan?: PlanRule[]; starters?: string[]; autoRest?: boolean; squad?: string[] | null; lineup?: string; instructions?: Record<string, PlayerInstructions> } }>('/api/saves/:id/tactic', async (req, reply) =>
    withWorld(req.params.id, reply, w => {
      const club = w.clubs[userClub(w)];
      let familiarityLoss = 0, starters: string[] | undefined;
      if (req.body.activeSystem) setActiveSystem(w, club, String(req.body.activeSystem));
      const t = req.body.tactic;
      if (t) {
        // Se edita el sistema indicado (por defecto, el activo)
        const sys = systemsOf(club).find(x => x.id === (req.body.systemId ?? activeSystem(club).id));
        if (!sys) throw new Error('Ese sistema no existe.');
        const next = sanitizeTactic(t, sys.tactic, new Set(available(w, club.id).map(p => p.id)));
        familiarityLoss = editSystem(w, club, sys.id, next);
      }
      if (Array.isArray(req.body.gamePlan)) setGamePlan(club, req.body.gamePlan);
      if (req.body.starters) {
        const ids = [...new Set(req.body.starters)];
        const own = new Set(available(w, club.id).map(p => p.id));
        if (ids.length !== 5 || !ids.every(id => own.has(id))) throw new Error('El quinteto debe tener 5 jugadores de tu plantilla.');
        const max = defOf(club).maxNonEu, list = req.body.lineup ? String(req.body.lineup) : activeLineup(club).id;
        if (ids.join() !== club.starters.join() && !onlyEurope(club, list) && ids.filter(id => licenseOf(w.players[id]) === 'EXT').length > max) throw new Error(`En liga y copa solo pueden jugar ${max} extracomunitarios: el quinteto no puede llevar más.`);
        starters = ids;
      }
      if (typeof req.body.autoRest === 'boolean') club.autoRest = req.body.autoRest;
      if (req.body.instructions) club.instructions = cleanInstructions(w, club.id, req.body.instructions);
      if (starters || req.body.squad !== undefined) {
        // Se guarda en la lista que se está viendo (`lineup`; por defecto, la elegida). La convocatoria solo se comprueba si ha cambiado: lo que ya había no impide guardar lo demás
        const own = new Set(available(w, club.id).map(p => p.id));
        const list = req.body.lineup ? lineup(club, String(req.body.lineup)) : activeLineup(club), now = resolveLineup(w, club, list);
        const before = now.squad?.filter(id => own.has(id)) ?? null;
        let squad = req.body.squad === undefined ? before : Array.isArray(req.body.squad) ? req.body.squad : null;
        if (squad && [...squad].sort().join() !== before?.slice().sort().join()) squad = validateSquad(w, club.id, squad, !onlyEurope(club, list.id));
        const five = starters ?? now.starters;
        // Si hay convocatoria manual, los titulares tienen que estar en ella
        if (squad) {
          const missing = five.filter(id => !squad!.includes(id));
          if (missing.length && squad.length + missing.length > MATCHDAY_SQUAD) throw new Error('Los cinco titulares tienen que estar convocados: quita a algún suplente de la convocatoria.');
          squad = [...squad, ...missing];
        }
        saveLineup(w, club, five, squad, list);
      }
      return { ...tacticView(w), familiarityLoss };
    }, true));

  app.post<{ Params: { id: string }; Body: { name?: string; from?: string } }>('/api/saves/:id/tactic/systems', async (req, reply) =>
    withWorld(req.params.id, reply, w => {
      const club = w.clubs[userClub(w)];
      const s = createSystem(w, club, String(req.body?.name ?? ''), req.body?.from);
      return { ...tacticView(w), created: s.id };
    }, true));

  app.put<{ Params: { id: string; sid: string }; Body: { name?: string } }>('/api/saves/:id/tactic/systems/:sid', async (req, reply) =>
    withWorld(req.params.id, reply, w => { renameSystem(w.clubs[userClub(w)], req.params.sid, String(req.body?.name ?? '')); return tacticView(w); }, true));

  app.delete<{ Params: { id: string; sid: string } }>('/api/saves/:id/tactic/systems/:sid', async (req, reply) =>
    withWorld(req.params.id, reply, w => { deleteSystem(w, w.clubs[userClub(w)], req.params.sid); return tacticView(w); }, true));

  // ---------- Listas de quinteto y convocatoria ----------
  app.post<{ Params: { id: string }; Body: { name?: string; from?: string; use?: string } }>('/api/saves/:id/tactic/lineups', async (req, reply) =>
    withWorld(req.params.id, reply, w => {
      const club = w.clubs[userClub(w)];
      const l = createLineup(w, club, String(req.body?.name ?? ''), req.body?.from ? String(req.body.from) : undefined, req.body?.use ? String(req.body.use) as LineupUse : undefined);
      pickPending(w, l.id);
      return { ...tacticView(w), created: l.id };
    }, true));
  /** Cambia el nombre, la elige (y con `next`, la pone en el próximo partido) o la asigna a un tipo de partido */
  app.put<{ Params: { id: string; lid: string }; Body: { name?: string; active?: boolean; next?: boolean } }>('/api/saves/:id/tactic/lineups/:lid', async (req, reply) =>
    withWorld(req.params.id, reply, w => {
      const club = w.clubs[userClub(w)], id = req.params.lid;
      if (req.body?.name !== undefined) renameLineup(club, id, String(req.body.name));
      if (req.body?.active || req.body?.next) { setActiveLineup(w, club, id); pickPending(w, id, !!req.body.next); }
      return tacticView(w);
    }, true));
  app.delete<{ Params: { id: string; lid: string } }>('/api/saves/:id/tactic/lineups/:lid', async (req, reply) =>
    withWorld(req.params.id, reply, w => { deleteLineup(w, w.clubs[userClub(w)], req.params.lid); return tacticView(w); }, true));
  app.put<{ Params: { id: string }; Body: { use?: string; list?: string | null } }>('/api/saves/:id/tactic/lineup-use', async (req, reply) =>
    withWorld(req.params.id, reply, w => { setLineupUse(w.clubs[userClub(w)], String(req.body?.use ?? '') as LineupUse, req.body?.list ? String(req.body.list) : null); return tacticView(w); }, true));

  // ---------- Pizarra ----------
  app.get<{ Params: { id: string }; Querystring: { system?: string; five?: string } }>('/api/saves/:id/board', async (req, reply) =>
    withWorld(req.params.id, reply, w => { userClub(w); return boardView(w, req.query.system, req.query.five?.split(',')); }));
  app.post<{ Params: { id: string }; Body: { from?: string; system?: string } }>('/api/saves/:id/board', async (req, reply) =>
    withWorld(req.params.id, reply, w => {
      userClub(w);
      const p = createPlay(w, req.body?.from ? String(req.body.from) : undefined, req.body?.system);
      return { ...boardView(w, req.body?.system), created: p.id };
    }, true));
  app.put<{ Params: { id: string; pid: string }; Body: { play?: unknown } }>('/api/saves/:id/board/:pid', async (req, reply) =>
    withWorld(req.params.id, reply, w => { userClub(w); const p = editPlay(w, req.params.pid, req.body?.play); return { id: p.id, name: p.name, known: Math.round(playKnown(p)) }; }, true));
  app.delete<{ Params: { id: string; pid: string } }>('/api/saves/:id/board/:pid', async (req, reply) =>
    withWorld(req.params.id, reply, w => { userClub(w); deletePlay(w, req.params.pid); return boardView(w); }, true));

  // ---------- Competición ----------
  /** Liga pedida (por defecto, la del club del usuario) */
  const leagueParam = (w: World, raw?: string): LeagueId => {
    if (!raw) return userLeague(w);
    if (!(raw in LEAGUES) || !hasLeague(w, raw as LeagueId)) throw new Error('Esa liga no se juega en esta partida.');
    return raw as LeagueId;
  };
  app.get<{ Params: { id: string } }>('/api/saves/:id/leagues/others', async (req, reply) =>
    withWorld(req.params.id, reply, w => otherLeaguesView(w)));
  app.get<{ Params: { id: string }; Querystring: { league?: string } }>('/api/saves/:id/standings', async (req, reply) =>
    withWorld(req.params.id, reply, w => leagueView(w, leagueParam(w, req.query.league))));

  app.get<{ Params: { id: string }; Querystring: { club?: string; all?: string; comp?: string; league?: string } }>('/api/saves/:id/fixtures', async (req, reply) =>
    withWorld(req.params.id, reply, w => fixturesView(w, req.query.all ? undefined : req.query.club ?? w.userClubId ?? undefined, req.query.comp, req.query.all ? leagueParam(w, req.query.league) : undefined)));

  // ---------- Mi carrera ----------
  app.get<{ Params: { id: string } }>('/api/saves/:id/career', async (req, reply) =>
    withWorld(req.params.id, reply, w => careerView(w)));
  app.put<{ Params: { id: string }; Body: { squad?: string[] } }>('/api/saves/:id/career/national', async (req, reply) =>
    withWorld(req.params.id, reply, w => { setNationalSquad(w, (req.body?.squad ?? []).map(String)); return careerView(w); }, true));
  app.post<{ Params: { id: string } }>('/api/saves/:id/career/national/resign', async (req, reply) =>
    withWorld(req.params.id, reply, w => { resignNational(w); return careerView(w); }, true));
  // Ofrecerse a un club que busca entrenador, y de qué países se escuchan ofertas
  app.post<{ Params: { id: string }; Body: { clubId?: string } }>('/api/saves/:id/career/apply', async (req, reply) =>
    withWorld(req.params.id, reply, w => ({ ...applyForJob(w, String(req.body?.clubId ?? '')), career: careerView(w) }), true));
  app.put<{ Params: { id: string }; Body: { countries?: string[] } }>('/api/saves/:id/career/countries', async (req, reply) =>
    withWorld(req.params.id, reply, w => { setListen(w, req.body?.countries); return careerView(w); }, true));
  app.post<{ Params: { id: string }; Body: { index?: number } }>('/api/saves/:id/sponsor', async (req, reply) =>
    withWorld(req.params.id, reply, w => { userClub(w); return signSponsor(w, Number(req.body?.index)); }, true));
  app.get<{ Params: { id: string } }>('/api/saves/:id/feb', async (req, reply) =>
    withWorld(req.params.id, reply, w => febView(w)));
  app.get<{ Params: { id: string } }>('/api/saves/:id/awards', async (req, reply) =>
    withWorld(req.params.id, reply, w => awardsView(w)));
  app.get<{ Params: { id: string } }>('/api/saves/:id/competitions', async (req, reply) =>
    withWorld(req.params.id, reply, w => competitionsView(w)));

  app.get<{ Params: { id: string; cid: string } }>('/api/saves/:id/competitions/:cid', async (req, reply) =>
    withWorld(req.params.id, reply, w => {
      const c = competitionView(w, req.params.cid);
      if (!c) throw new Error(`Esa competición no se juega esta temporada${countryOfGame(w).cup.kind === 'mitad' ? ` (${countryOfGame(w).cup.the} aparece al terminar la primera vuelta)` : ''}.`);
      return c;
    }));

  app.get<{ Params: { id: string; gid: string } }>('/api/saves/:id/games/:gid', async (req, reply) =>
    withWorld(req.params.id, reply, w => {
      const g = gameView(w, req.params.gid);
      if (!g) throw new Error('Partido no disponible.');
      return g;
    }));

  // Estadísticas de todos los jugadores de una liga o competición
  app.get<{ Params: { id: string }; Querystring: { comp?: string; phase?: string } }>('/api/saves/:id/stats', async (req, reply) =>
    withWorld(req.params.id, reply, w => statsView(w, req.query.comp, req.query.phase)));
  app.get<{ Params: { id: string }; Querystring: { league?: string } }>('/api/saves/:id/leaders', async (req, reply) =>
    withWorld(req.params.id, reply, w => leadersView(w, leagueParam(w, req.query.league))));

  // ---------- Mercado ----------
  app.get<{ Params: { id: string } }>('/api/saves/:id/free-agents', async (req, reply) =>
    withWorld(req.params.id, reply, w => freeAgentsView(w)));

  app.post<{ Params: { id: string }; Body: { playerId: string; salary: number; years: number } }>('/api/saves/:id/offer', async (req, reply) =>
    withWorld(req.params.id, reply, w => makeOffer(w, userClub(w), req.body.playerId, Number(req.body.salary), Number(req.body.years)), true));

  app.post<{ Params: { id: string; pid: string }; Body: { on?: boolean } }>('/api/saves/:id/players/:pid/listed', async (req, reply) =>
    withWorld(req.params.id, reply, w => ({ ok: true, message: setTransferListed(w, req.params.pid, !!req.body?.on) }), true));
  /** La dirección deportiva completa la plantilla cuando no llega al mínimo para seguir */
  app.post<{ Params: { id: string } }>('/api/saves/:id/squad/complete', async (req, reply) =>
    withWorld(req.params.id, reply, w => ({ ...completeSquad(w), state: stateView(w) }), true));
  app.post<{ Params: { id: string }; Body: { playerId: string } }>('/api/saves/:id/release', async (req, reply) =>
    withWorld(req.params.id, reply, w => releasePlayer(w, userClub(w), req.body.playerId), true));

  app.post<{ Params: { id: string }; Body: { playerId: string; salary: number; years: number } }>('/api/saves/:id/renew', async (req, reply) =>
    withWorld(req.params.id, reply, w => { userClub(w); return renewContract(w, req.body.playerId, Number(req.body.salary), Number(req.body.years)); }, true));

  // ---------- Finanzas ----------
  app.get<{ Params: { id: string } }>('/api/saves/:id/finances', async (req, reply) =>
    withWorld(req.params.id, reply, w => financesView(w, userClub(w))));

  type PriceBody = { ticketPrice?: number; seasonTicketPrice?: number; grande?: number | null; europa?: number | null; playoff?: number | null };
  app.put<{ Params: { id: string }; Body: PriceBody }>('/api/saves/:id/prices', async (req, reply) =>
    withWorld(req.params.id, reply, w => {
      const c = w.clubs[userClub(w)], b = req.body ?? {};
      const n = (v?: number | null) => (v == null ? undefined : Number(v));
      const others: { grande?: number | null; europa?: number | null; playoff?: number | null } = {};
      for (const k of ['grande', 'europa', 'playoff'] as const) if (k in b) others[k] = b[k] == null ? null : Number(b[k]);
      setPrices(w, c, n(b.ticketPrice), n(b.seasonTicketPrice), others);
      return financesView(w, c.id);
    }, true));
  // Acciones de finanzas: todas devuelven { message, view }
  const finance = (w: World, message: string) => ({ message, view: financesView(w, w.userClubId!) });
  app.post<{ Params: { id: string }; Body: { amount?: number; months?: number } }>('/api/saves/:id/finances/loan', async (req, reply) =>
    withWorld(req.params.id, reply, w => { userClub(w); return finance(w, takeLoan(w, Number(req.body?.amount), Number(req.body?.months))); }, true));
  app.post<{ Params: { id: string; lid: string } }>('/api/saves/:id/finances/loan/:lid/repay', async (req, reply) =>
    withWorld(req.params.id, reply, w => { userClub(w); return finance(w, repayLoan(w, req.params.lid)); }, true));
  app.post<{ Params: { id: string }; Body: { kind?: string } }>('/api/saves/:id/finances/ask', async (req, reply) =>
    withWorld(req.params.id, reply, w => {
      userClub(w);
      if (!['salarios', 'fichajes', 'caja'].includes(String(req.body?.kind))) throw new Error('Petición desconocida.');
      return finance(w, askBoard(w, req.body!.kind as AskKind));
    }, true));
  app.post<{ Params: { id: string }; Body: { to?: string; amount?: number } }>('/api/saves/:id/finances/shift', async (req, reply) =>
    withWorld(req.params.id, reply, w => { userClub(w); return finance(w, shiftBudget(w, req.body?.to === 'fichajes' ? 'fichajes' : 'salarios', Number(req.body?.amount))); }, true));
  app.post<{ Params: { id: string }; Body: { key?: string } }>('/api/saves/:id/finances/campaign', async (req, reply) =>
    withWorld(req.params.id, reply, w => { userClub(w); return finance(w, runCampaign(w, String(req.body?.key) as CampaignKey)); }, true));
  app.post<{ Params: { id: string; oid: string }; Body: { action?: string } }>('/api/saves/:id/partners/:oid', async (req, reply) =>
    withWorld(req.params.id, reply, w => {
      userClub(w);
      const r = answerPartner(w, req.params.oid, String(req.body?.action));
      if (!r.ok) throw new Error(r.message);
      return finance(w, r.message);
    }, true));

  // ---------- Club: cuerpo técnico, entrenamiento, instalaciones y cantera ----------
  app.get<{ Params: { id: string } }>('/api/saves/:id/staff', async (req, reply) =>
    withWorld(req.params.id, reply, w => { userClub(w); return staffView(w); }));
  app.post<{ Params: { id: string }; Body: { staffId: string } }>('/api/saves/:id/staff/hire', async (req, reply) =>
    withWorld(req.params.id, reply, w => { userClub(w); hireStaff(w, String(req.body?.staffId)); return staffView(w); }, true));
  app.post<{ Params: { id: string }; Body: { staffId: string } }>('/api/saves/:id/staff/release', async (req, reply) =>
    withWorld(req.params.id, reply, w => { userClub(w); releaseStaff(w, String(req.body?.staffId)); return staffView(w); }, true));
  // ---------- Aprender otro puesto ----------
  app.post<{ Params: { id: string }; Body: { playerId?: string; do?: 'empezar' | 'dejar' | 'cambiar'; to?: number } }>('/api/saves/:id/conversion', async (req, reply) =>
    withWorld(req.params.id, reply, w => {
      userClub(w);
      const b = req.body ?? {}, id = String(b.playerId ?? '');
      if (b.do === 'empezar') return { message: startConversion(w, id, Number(b.to)) };
      if (b.do === 'dejar') return { message: stopConversion(w, id) };
      if (b.do === 'cambiar') return { message: switchPosition(w, id, Number(b.to)) };
      throw new Error('Esa acción no existe.');
    }, true));
  // ---------- Historias y agentes ----------
  app.get<{ Params: { id: string } }>('/api/saves/:id/stories', async (req, reply) => withWorld(req.params.id, reply, w => { userClub(w); return storiesView(w); }));
  app.get<{ Params: { id: string } }>('/api/saves/:id/agents', async (req, reply) => withWorld(req.params.id, reply, w => { userClub(w); return agentsView(w); }));
  // ---------- Planificador ----------
  app.get<{ Params: { id: string } }>('/api/saves/:id/planner', async (req, reply) => withWorld(req.params.id, reply, w => { userClub(w); return plannerView(w); }));
  app.post<{ Params: { id: string }; Body: { plan?: 0 | 1; copy?: boolean; drop?: boolean; playerId?: string; move?: Record<string, unknown> | null } }>('/api/saves/:id/planner', async (req, reply) =>
    withWorld(req.params.id, reply, w => {
      userClub(w);
      const b = req.body ?? {};
      let message = '';
      if (b.plan !== undefined) pickPlan(w, b.plan);
      if (b.copy) message = copyPlan(w); else if (b.drop) message = dropPlan(w); else if (b.playerId) message = setMove(w, String(b.playerId), b.move ?? null);
      return { message, planner: plannerView(w) };
    }, true));

  // ---------- Pretemporada ----------
  type S = { Params: { id: string } };
  app.get<S>('/api/saves/:id/preseason', async (req, reply) => withWorld(req.params.id, reply, w => { userClub(w); return preseasonView(w); }));
  const pre = (fn: (w: World, b: Record<string, unknown>) => string) => async (req: { params: unknown; body?: unknown }, reply: FastifyReply) =>
    withWorld((req.params as { id: string }).id, reply, w => { userClub(w); const message = fn(w, { ...(req.params as object), ...((req.body as object) ?? {}) }); return { message, preseason: preseasonView(w), state: stateView(w) }; }, true);
  app.put<S>('/api/saves/:id/preseason', pre((w, b) => setPrePlan(w, { ...(typeof b.start === 'string' ? { start: b.start } : {}), ...(b.weeks !== undefined ? { weeks: Number(b.weeks) } : {}), ...(b.focus ? { focus: b.focus as PreFocus } : {}), ...(b.intensity ? { intensity: b.intensity as PrePlan['intensity'] } : {}) })));
  app.post<S>('/api/saves/:id/preseason/auto', pre(w => autoPreseason(w)));
  app.post<S>('/api/saves/:id/preseason/friendly', pre((w, b) => addFriendly(w, String(b.rivalId ?? ''), String(b.date ?? ''), !!b.home)));
  app.delete<S>('/api/saves/:id/preseason/friendly/:fid', pre((w, b) => removeFriendly(w, String(b.fid))));
  app.post<S>('/api/saves/:id/preseason/tournament', pre((w, b) => joinTournament(w, String(b.tournamentId ?? ''))));
  app.delete<S>('/api/saves/:id/preseason/tournament', pre(w => leaveTournament(w)));

  app.get<{ Params: { id: string } }>('/api/saves/:id/training', async (req, reply) =>
    withWorld(req.params.id, reply, w => { userClub(w); return trainingView(w); }));
  app.put<{ Params: { id: string }; Body: { focus?: string; intensity?: string; week?: DayPlan[]; applyTemplate?: string; saveTemplate?: string; deleteTemplate?: string; player?: { id: string; focus?: string | null; load?: string } } }>('/api/saves/:id/training', async (req, reply) =>
    withWorld(req.params.id, reply, w => {
      const c = w.clubs[userClub(w)];
      if (req.body?.week) c.week = cleanWeek(req.body.week);
      if (req.body?.applyTemplate) {
        const tpl = templateById(c, req.body.applyTemplate);
        if (!tpl) throw new Error('Esa plantilla no existe.');
        c.week = cleanWeek(tpl.days);
      }
      if (req.body?.saveTemplate) saveTemplate(c, req.body.saveTemplate, weekOf(c));
      if (req.body?.deleteTemplate) deleteTemplate(c, req.body.deleteTemplate);
      const t = { ...trainingOf(c) };
      if (req.body?.focus && req.body.focus in FOCUS_LABEL) t.focus = req.body.focus as typeof t.focus;
      if (req.body?.intensity && req.body.intensity in INTENSITY_LABEL) t.intensity = req.body.intensity as typeof t.intensity;
      c.training = t;
      const pp = req.body?.player;
      if (pp) {
        const p = w.players[pp.id];
        if (!p || p.teamId !== c.id || p.youth) throw new Error('Ese jugador no es de tu primer equipo.');
        const plan = { ...p.plan };
        if (pp.focus === null || pp.focus === '') delete plan.focus;
        else if (pp.focus && pp.focus in FOCUS_LABEL) plan.focus = pp.focus as NonNullable<typeof plan.focus>;
        if (pp.load && pp.load in LOAD_LABEL) plan.load = pp.load as NonNullable<typeof plan.load>;
        if (plan.load === 'normal') delete plan.load;
        if (plan.focus || plan.load) p.plan = plan; else delete p.plan;
      }
      return trainingView(w);
    }, true));

  app.get<{ Params: { id: string } }>('/api/saves/:id/facilities', async (req, reply) =>
    withWorld(req.params.id, reply, w => { userClub(w); return facilitiesView(w); }));
  app.post<{ Params: { id: string }; Body: { kind: 'training' | 'youth' | 'commercial' | 'arena' } }>('/api/saves/:id/facilities/request', async (req, reply) =>
    withWorld(req.params.id, reply, w => {
      const msg = requestFacility(w, w.clubs[userClub(w)], req.body?.kind);
      return { message: msg, view: facilitiesView(w) };
    }, true));

  app.get<{ Params: { id: string } }>('/api/saves/:id/youth', async (req, reply) =>
    withWorld(req.params.id, reply, w => { userClub(w); return youthView(w); }));
  app.get<{ Params: { id: string } }>('/api/saves/:id/youth/league', async (req, reply) =>
    withWorld(req.params.id, reply, w => { const v = ligaUView(w); if (!v) throw new Error(`Esta temporada no hay ${reserveLeague(w)} en la partida: empieza el próximo verano.`); return v; }));
  app.get<{ Params: { id: string; pid: string } }>('/api/saves/:id/youth/loan-targets/:pid', async (req, reply) =>
    withWorld(req.params.id, reply, w => { const p = w.players[req.params.pid]; if (!p) throw new Error('Jugador no encontrado.'); return loanTargets(w, p); }));
  app.post<{ Params: { id: string }; Body: { action: 'promote' | 'demote' | 'release' | 'loan' | 'link' | 'unlink' | 'with' | 'without' | 'role'; playerId: string; clubId?: string; role?: FilialRole } }>('/api/saves/:id/youth/action', async (req, reply) =>
    withWorld(req.params.id, reply, w => {
      userClub(w);
      const b = req.body ?? ({} as never);
      const id = String(b.playerId);
      const message = b.action === 'promote' ? promote(w, id) : b.action === 'demote' ? demote(w, id)
        : b.action === 'release' ? releaseYouth(w, id) : b.action === 'loan' ? loanOut(w, id, String(b.clubId))
        : b.action === 'link' || b.action === 'unlink' ? linkPlayer(w, id, b.action === 'link') : b.action === 'with' || b.action === 'without' ? setWithFilial(w, id, b.action === 'with')
        : b.action === 'role' ? setFilialRole(w, id, b.role as FilialRole) : (() => { throw new Error('Acción no válida.'); })();
      return { message, view: youthView(w) };
    }, true));

  // ---------- Traspasos ----------
  // ---------- Negociación de contratos y lista de seguimiento ----------
  app.get<{ Params: { id: string; pid: string } }>('/api/saves/:id/negotiation/:pid', async (req, reply) =>
    withWorld(req.params.id, reply, w => { userClub(w); return negotiationView(w, req.params.pid); }));

  app.post<{ Params: { id: string }; Body: { playerId: string; fee?: number; plazos?: number; swapId?: string; next?: boolean } }>('/api/saves/:id/negotiation', async (req, reply) =>
    withWorld(req.params.id, reply, w => {
      userClub(w);
      const r = startNegotiation(w, String(req.body?.playerId), req.body?.fee, { plazos: Number(req.body?.plazos) || 1, swapId: req.body?.swapId || undefined, next: !!req.body?.next });
      return { ok: r.ok, message: r.message, view: negotiationView(w, String(req.body?.playerId)) };
    }, true));

  app.post<{ Params: { id: string; nid: string }; Body: { terms?: Partial<Terms> } }>('/api/saves/:id/negotiation/:nid/offer', async (req, reply) =>
    withWorld(req.params.id, reply, w => {
      userClub(w);
      const r = sendOffer(w, req.params.nid, req.body?.terms ?? {});
      const n = (w.negotiations ?? []).find(x => x.id === req.params.nid);
      return { ...r, view: n ? negotiationView(w, n.playerId) : null };
    }, true));

  app.post<{ Params: { id: string; nid: string } }>('/api/saves/:id/negotiation/:nid/accept', async (req, reply) =>
    withWorld(req.params.id, reply, w => {
      userClub(w);
      const r = acceptCounter(w, req.params.nid);
      const n = (w.negotiations ?? []).find(x => x.id === req.params.nid);
      return { ...r, view: n ? negotiationView(w, n.playerId) : null };
    }, true));

  app.post<{ Params: { id: string; nid: string } }>('/api/saves/:id/negotiation/:nid/cancel', async (req, reply) =>
    withWorld(req.params.id, reply, w => {
      const r = cancelNegotiation(w, req.params.nid);
      const n = (w.negotiations ?? []).find(x => x.id === req.params.nid);
      return { ...r, view: n ? negotiationView(w, n.playerId) : null };
    }, true));

  // ---------- Vestuario ----------
  app.get<{ Params: { id: string } }>('/api/saves/:id/locker', async (req, reply) =>
    withWorld(req.params.id, reply, w => { userClub(w); return lockerView(w); }));
  app.post<{ Params: { id: string }; Body: { action?: string; playerId?: string; topic?: string; tone?: string; key?: string; mentorId?: string | null } }>('/api/saves/:id/locker', async (req, reply) =>
    withWorld(req.params.id, reply, w => {
      userClub(w);
      const b = req.body ?? {};
      let r: { message: string; reactions?: unknown };
      if (b.action === 'talk') r = talkTo(w, String(b.playerId), b.topic as Topic);
      else if (b.action === 'meeting') r = teamMeeting(w, b.tone as MeetingTone);
      else if (b.action === 'activity') r = { message: teamActivity(w, b.key as Activity) };
      else if (b.action === 'captain') r = { message: setCaptain(w, String(b.playerId)) };
      else if (b.action === 'mentor') r = { message: setMentor(w, String(b.playerId), b.mentorId || null) };
      else throw new Error('Acción no válida.');
      return { ...r, view: lockerView(w) };
    }, true));

  // Actualidad del mercado y cesiones de jugadores de otros clubes
  app.get<{ Params: { id: string } }>('/api/saves/:id/market/live', async (req, reply) =>
    withWorld(req.params.id, reply, w => { userClub(w); return marketLiveView(w); }));
  app.post<{ Params: { id: string }; Body: { playerId: string; clubId?: string; terms?: Partial<LoanTerms> } }>('/api/saves/:id/market/loan', async (req, reply) =>
    withWorld(req.params.id, reply, w => {
      userClub(w);
      const b = req.body ?? ({} as never), id = String(b.playerId), p = w.players[id];
      if (!p) throw new Error('Jugador no encontrado.');
      return p.teamId === w.userClubId ? offerLoan(w, id, String(b.clubId), b.terms) : askLoan(w, id, b.terms);
    }, true));
  app.post<{ Params: { id: string }; Body: { playerId: string } }>('/api/saves/:id/market/loan/recall', async (req, reply) =>
    withWorld(req.params.id, reply, w => { userClub(w); return recallLoan(w, String(req.body?.playerId)); }, true));
  // Lo que rodea a un fichaje: interés público, próxima temporada y cesiones
  app.get<{ Params: { id: string; pid: string } }>('/api/saves/:id/market/player/:pid', async (req, reply) =>
    withWorld(req.params.id, reply, w => { userClub(w); const p = w.players[req.params.pid]; if (!p) throw new Error('Jugador no encontrado.'); return approachView(w, p); }));
  app.post<{ Params: { id: string }; Body: { playerId: string; action: 'public' | 'push' | 'drop' } }>('/api/saves/:id/market/court', async (req, reply) =>
    withWorld(req.params.id, reply, w => {
      userClub(w);
      const id = String(req.body?.playerId), a = req.body?.action;
      if (a === 'public') return goPublic(w, id);
      if (a === 'push') return pushAgent(w, id);
      if (a === 'drop') return dropCourtship(w, id);
      throw new Error('Acción no válida.');
    }, true));
  app.post<{ Params: { id: string }; Body: { playerId: string; on: boolean } }>('/api/saves/:id/market/interest', async (req, reply) =>
    withWorld(req.params.id, reply, w => { userClub(w); return markInterest(w, String(req.body?.playerId), !!req.body?.on); }, true));
  app.post<{ Params: { id: string; fid: string } }>('/api/saves/:id/market/future/:fid/break', async (req, reply) =>
    withWorld(req.params.id, reply, w => { userClub(w); return breakFuture(w, req.params.fid); }, true));
  app.post<{ Params: { id: string; oid: string } }>('/api/saves/:id/offers/:oid/counter', async (req, reply) =>
    withWorld(req.params.id, reply, w => { userClub(w); return counterBid(w, req.params.oid); }, true));

  app.get<{ Params: { id: string } }>('/api/saves/:id/roles', async (req, reply) =>
    withWorld(req.params.id, reply, w => { userClub(w); return rolesView(w); }));

  app.post<{ Params: { id: string }; Body: { playerId: string; role: ContractRole | null } }>('/api/saves/:id/roles', async (req, reply) =>
    withWorld(req.params.id, reply, w => {
      userClub(w);
      const r = setSquadRole(w, String(req.body?.playerId), req.body?.role ?? null);
      return { ...r, view: rolesView(w) };
    }, true));

  /** Retratos generados entre los que se puede elegir. Los jugadores con foto real no entran aquí */
  const portraitPlayer = (w: World, pid: string) => { const p = w.players[pid]; if (!p) throw new Error('Jugador no encontrado.'); return p; };
  app.get<{ Params: { id: string; pid: string } }>('/api/saves/:id/players/:pid/portraits', async (req, reply) =>
    withWorld(req.params.id, reply, w => {
      const p = portraitPlayer(w, req.params.pid);
      return { current: p.portrait ?? null, picked: !!p.portraitPicked, items: canChangePortrait(w, p) ? portraitOptions(w, p) : [] };
    }));
  app.post<{ Params: { id: string; pid: string }; Body: { file?: string | null } }>('/api/saves/:id/players/:pid/portrait', async (req, reply) =>
    withWorld(req.params.id, reply, w => ({ message: setPortrait(w, portraitPlayer(w, req.params.pid), req.body?.file == null ? null : String(req.body.file)) }), true));
  app.post<{ Params: { id: string; pid: string }; Body: { route?: string } }>('/api/saves/:id/players/:pid/naturalize', async (req, reply) =>
    withWorld(req.params.id, reply, w => ({ message: startNaturalization(w, req.params.pid, String(req.body?.route ?? '') as NatRoute) }), true));
  app.post<{ Params: { id: string }; Body: { playerId: string; on: boolean } }>('/api/saves/:id/shortlist', async (req, reply) =>
    withWorld(req.params.id, reply, w => {
      setShortlist(w, String(req.body?.playerId), !!req.body?.on);
      return { ok: true, shortlist: w.shortlist ?? [], message: req.body?.on ? 'Añadido a tu lista de seguimiento.' : 'Quitado de tu lista de seguimiento.' };
    }, true));

  app.get<{ Params: { id: string }; Querystring: { pos?: string; where?: ListWhere; country?: string; maxAge?: string; license?: LicenseFilter } }>('/api/saves/:id/transfer-list', async (req, reply) =>
    withWorld(req.params.id, reply, w => transferListView(w, req.query.pos ? Number(req.query.pos) : undefined, req.query.where ?? 'liga', req.query.country || undefined,
      { maxAge: req.query.maxAge ? Number(req.query.maxAge) : undefined, license: req.query.license })));
  app.get<{ Params: { id: string } }>('/api/saves/:id/abroad-countries', async (req, reply) =>
    withWorld(req.params.id, reply, w => abroadCountries(w)));

  app.post<{ Params: { id: string }; Body: { playerId: string; fee: number; salary: number; years: number } }>('/api/saves/:id/transfer', async (req, reply) =>
    withWorld(req.params.id, reply, w => makeTransferOffer(w, userClub(w), String(req.body.playerId), Number(req.body.fee), Number(req.body.salary), Number(req.body.years)), true));

  app.get<{ Params: { id: string } }>('/api/saves/:id/offers', async (req, reply) =>
    withWorld(req.params.id, reply, w => offersView(w)));

  app.post<{ Params: { id: string }; Body: { offerId: string; accept: boolean } }>('/api/saves/:id/offers/answer', async (req, reply) =>
    withWorld(req.params.id, reply, w => { userClub(w); return answerBid(w, String(req.body.offerId), !!req.body.accept); }, true));

  // ---------- Retratos ----------
  const pdirs = portraitDirs(dataDir, root);
  loadPortraitIndex(pdirs);
  if (existsSync(pdirs.generated)) {
    app.register(fastifyStatic, { root: pdirs.generated, prefix: '/portraits/generated/', decorateReply: false, maxAge: '7d' });
  }
  app.get<{ Params: { file: string } }>('/portraits/real/:file', async (req, reply) => {
    const f = String(req.params.file);
    if (!/^[a-z0-9-]+\.(webp|jpg|jpeg|png)$/.test(f) || !existsSync(join(pdirs.real, f))) return fail(reply, 404, 'Retrato no encontrado.');
    const ext = f.split('.').pop()!;
    reply.header('cache-control', 'public, max-age=604800');
    return reply.type(ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg').send(readFileSync(join(pdirs.real, f)));
  });
  app.get('/api/portraits/status', async () => ({
    real: portraitIndex.real.size, sources: readSources(pdirs.sources).length,
    bank: portraitIndex.bank?.items.length ?? 0, fetching: fetchStatus.running, last: fetchStatus.last,
  }));
  app.post('/api/portraits/fetch', async () => {
    const r = await fetchPortraits(pdirs, m => app.log.warn(m));
    return { ...r, message: `Fotos descargadas: ${r.downloaded}. Fallidas: ${r.failed}. Ya estaban: ${r.skipped}.` };
  });
  app.post('/api/portraits/reload', async () => { loadPortraitIndex(pdirs); return { real: portraitIndex.real.size, bank: portraitIndex.bank?.items.length ?? 0 }; });

  // ---------- Interfaz web ----------
  const web = join(root, 'web', 'dist');
  if (existsSync(web)) {
    app.register(fastifyStatic, { root: web, prefix: '/' });
    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith('/api/')) return fail(reply, 404, 'Ruta no encontrada.');
      return reply.sendFile('index.html');
    });
  }
  return app;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  dropPrivileges(DATA_DIR);
  const app = buildServer();
  app.listen({ host: '0.0.0.0', port: PORT }).then(() => {
    // Descarga en segundo plano las fotos reales que falten (si hay fuentes)
    const pd = portraitDirs(DATA_DIR, root);
    // Al arrancar: solo un resumen en el registro (los fallos uno a uno, a nivel debug)
    if (readSources(pd.sources).length) void fetchPortraits(pd, m => app.log.debug(m)).then(r => app.log.info(`Retratos: ${JSON.stringify(r)}`));
    console.log(`BKBALL MANAGER ${VERSION} escuchando en el puerto ${PORT} (datos en ${DATA_DIR})`);
  });
}
