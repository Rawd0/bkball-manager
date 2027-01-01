// Buzón: mensajes del club con decisiones (ofertas, descansos, quejas por minutos, contratos que acaban)
// y los avisos diarios del cuerpo técnico. Las decisiones se responden desde el buzón.
import { answerConversion } from './conversion.js';
import { agentsDaily, remember } from './agents.js';
import { answerLoan, answerLoanAsk, answerLoanBuy, loanIn } from './loans.js';
import { startNegotiation } from './negotiation.js';
import { answerStory, storiesDaily, storyBroken, storyKept, storyQuote } from './stories.js';
import { answerStrike } from './pressure.js';
import { releasePlayer } from './market.js';
import { linkPlayer } from './filial.js';
import { promote } from './youth.js';
import { counterBid, setTransferListed } from './transfers.js';
import { answerWantOut, resolveRaid } from './marketlife.js';
import { naturalizationDaily } from './naturalization.js';
import { overall } from '../engine/engine.js';
import type { NewsItem, World } from './model.js';
import { answerBid } from './market.js';
import { addDays } from './dates.js';
import { minutesSince } from './roles.js';
import { shapeOf } from './fitness.js';
import { autoPreseason, preState } from './preseason.js';
import { addNews, roster } from './world.js';
import { contractsDaily } from './contracts.js';
import { moodEvent } from './mood.js';
import { answerPress, peopleDaily, resolveIncident } from './people.js';
import { acceptNational, boardReview, careerOf } from './career.js';
import { clubNameOf } from './jobs.js';
import { answerBonus, answerCrisis, financeDaily } from './finance.js';
import { answerPartner, partnersDaily } from './sponsors.js';
import { setPrices } from './economy.js';

const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

/** Avisos que genera el día: se llama una vez por día de juego */
export function inboxDaily(w: World): void {
  const user = w.userClubId;
  if (!user || w.phase === 'chooseClub') return;
  const mine = roster(w, user);

  // Caducan las decisiones vencidas (ofertas retiradas, etc.)
  for (const n of w.news) {
    const d = n.decision;
    if (!d || d.resolved) continue;
    if (d.type === 'bid' && !(w.offers ?? []).some(o => o.id === d.payload?.offerId)) d.resolved = 'expired';
    else if (d.expires && d.expires < w.date) d.resolved = 'expired';
  }

  // Fin de los descansos pactados
  for (const p of mine) {
    if (p.plan?.restUntil && p.plan.restUntil <= w.date) {
      const extra = p.plan.load === 'extra';
      delete p.plan.restUntil;
      delete p.plan.load;
      if (!p.plan.focus && !p.plan.load) delete p.plan;
      addNews(w, 'staff', `${p.name} vuelve al trabajo normal`, extra ? `Termina su trabajo físico extra. Forma física: ${Math.round(shapeOf(p))} %.` : `Termina su semana de descanso activo. Cansancio acumulado: ${Math.round(p.fatigue ?? 0)}.`, { from: 'Preparador físico', important: false });
    }
  }

  const recent = (date?: string, days = 21) => !!date && daysBetween(date, w.date) < days;

  // El preparador físico propone descanso a los agotados: un solo mensaje para todos
  const tired = mine.filter(p => (p.fatigue ?? 0) >= 42 && !p.injury && p.plan?.load !== 'descanso' && !recent(p.lastNotice));
  if (tired.length) {
    for (const p of tired) p.lastNotice = w.date;
    // Los que están cerca del límite se incluyen para no repetir el aviso a los dos días
    const near = mine.filter(p => !tired.includes(p) && (p.fatigue ?? 0) >= 36 && !p.injury && p.plan?.load !== 'descanso' && !recent(p.lastNotice));
    for (const p of near) p.lastNotice = w.date;
    const all = [...tired, ...near], names = all.map(p => p.name);
    const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} y ${names.at(-1)}`;
    addNews(w, 'staff', all.length === 1 ? `${list} está agotado` : `${all.length} jugadores necesitan descanso`,
      `${list} ${all.length === 1 ? 'arrastra' : 'arrastran'} mucho cansancio (${all.map(p => Math.round(p.fatigue ?? 0)).join(', ')} sobre 100). Con esta carga ${all.length === 1 ? 'rinde menos y se arriesga' : 'rinden menos y se arriesgan'} a lesionarse. Propongo una semana de descanso activo.`,
      { from: 'Preparador físico', decision: {
        type: 'restall', payload: { ids: all.map(p => p.id).join(',') }, expires: addDays(w.date, 5),
        options: [
          { key: 'rest', label: all.length === 1 ? 'Una semana de descanso activo' : 'Descanso activo para todos', hint: 'Recuperan mucho antes y progresan menos estos días.' },
          ...(all.length > 1 ? [{ key: 'worst', label: `Solo para ${[...all].sort((x, y) => (y.fatigue ?? 0) - (x.fatigue ?? 0))[0].name}`, hint: 'El más cargado.' }] : []),
          { key: 'keep', label: all.length === 1 ? 'Que siga entrenando normal' : 'Que sigan entrenando normal' },
        ],
      } });
  }

  // Los que se quedan cortos de forma por jugar poco o venir de una lesión: un aviso para todos, como mucho cada cuarenta días por jugador
  if (w.phase === 'regular' && !preState(w.clubs[user], w.season, w.date)) {
    const low = mine.filter(p => !p.injury && !p.callUp && shapeOf(p) < 63 && p.plan?.load !== 'extra' && (p.fatigue ?? 0) < 30 && !recent(p.fitNotice, 40));
    if (low.length) {
      for (const p of low) p.fitNotice = w.date;
      const names = low.map(p => `${p.name} (${Math.round(shapeOf(p))} %)`), one = low.length === 1;
      addNews(w, 'staff', one ? `${low[0].name} está corto de forma` : `${low.length} jugadores están cortos de forma`,
        `${one ? names[0] : `${names.slice(0, -1).join(', ')} y ${names.at(-1)}`} ${one ? 'necesita' : 'necesitan'} ritmo: con esta forma ${one ? 'se cansa' : 'se cansan'} antes y ${one ? 'se arriesga' : 'se arriesgan'} más a lesionarse. Se recupera jugando minutos poco a poco y con trabajo físico extra.`,
        { from: 'Preparador físico', important: false, links: [{ label: 'Ir a entrenamiento', to: 'entrenamiento' }], decision: {
          type: 'forma', payload: { ids: low.map(p => p.id).join(',') }, expires: addDays(w.date, 7),
          options: [
            { key: 'extra', label: 'Dos semanas de trabajo físico extra', hint: 'Recuperan antes la forma, con algo más de cansancio.' },
            { key: 'keep', label: 'Que sigan con la carga normal' },
          ],
        } });
    }
  }

  // Jugadores descontentos que piden minutos
  const ranked = [...mine].sort((a, b) => overall(b) - overall(a));
  for (const p of mine) {
    if (p.morale >= 35 || p.injury || recent(p.lastNotice, 30) || (w.promises ?? []).some(x => x.playerId === p.id)) continue;
    const rank = ranked.indexOf(p);
    const mpg = p.stats.gp ? p.stats.min / p.stats.gp : 0;
    if (rank > 9 || p.stats.gp < 4 || mpg > 22) continue;
    p.lastNotice = w.date;
    const want = Math.round(Math.min(26, mpg + 6));
    addNews(w, 'player', `${p.name} quiere hablar contigo`,
      `${p.name} no está contento: juega ${mpg.toFixed(1).replace('.', ',')} minutos por partido y cree que merece más. Pide unos ${want} minutos.`,
      { from: p.name, decision: {
        type: 'minutes', payload: { playerId: p.id, minutes: String(want) }, expires: addDays(w.date, 7),
        options: [
          { key: 'promise', label: `Prometerle ${want} minutos`, hint: 'Sube su moral; si no lo cumples en un mes, se enfadará más.' },
          { key: 'earn', label: 'Que se lo gane en los entrenamientos', hint: 'Baja algo su moral.' },
        ],
      } });
  }

  // Promesas vencidas: se mira la media de minutos desde la promesa
  for (const pr of [...(w.promises ?? [])]) {
    if (pr.kind === 'renovar') {
      const q = w.players[pr.playerId];
      const done = !q || q.teamId !== user || (q.contract?.years ?? 0) > 1 || (w.negotiations ?? []).some(n => n.playerId === pr.playerId && n.kind === 'renew' && n.started >= pr.date);
      if (!done && daysBetween(pr.date, w.date) < 45) continue;
      w.promises = (w.promises ?? []).filter(x => x !== pr);
      if (done || !q) continue;
      moodEvent(w, q, 'promesa-rota', 'No le has renovado', -10, addDays(w.date, 60));
      q.morale = Math.max(0, q.morale - 10); q.rapport = Math.max(0, q.rapport - 10);
      remember(w, q, 'rota', -6, `Le dijiste a ${q.name} que hablaríais de su renovación y no lo hiciste.`);
      storyBroken(w, q, 'Le aseguraste que hablaríais de su renovación y no lo hiciste.');
      addNews(w, 'player', `${q.name}: «Me dijiste que hablaríamos»`, 'Le aseguraste que querías renovarle y nadie se ha sentado con su agente. Está dolido.', { from: q.name, important: true, links: [{ label: `Negociar con ${q.name}`, to: 'jugador/' + q.id }] });
      continue;
    }
    const p = w.players[pr.playerId], left = !p || p.teamId !== user, open = daysBetween(pr.date, w.date);
    if (open < 30 && !left) continue;
    // Solo cuenta lo jugado desde la promesa. Si ha estado lesionado o el equipo no ha jugado, se espera a que haya tres partidos
    const since = left ? null : minutesSince(w, p, pr.date);
    if (since && since.games < 3 && open < 90) continue;
    w.promises = (w.promises ?? []).filter(x => x !== pr);
    if (!since || since.games < 3) continue;
    const mpg = since.mpg, said = `${mpg.toFixed(1).replace('.', ',')} minutos de media en los ${since.games} partidos desde entonces${since.injured ? ` (sin contar ${since.injured} que se perdió lesionado)` : ''}`;
    if (mpg >= pr.minutes - 3) {
      p.morale = Math.min(100, p.morale + 5);
      moodEvent(w, p, 'promesa', 'Cumpliste tu palabra', 5, addDays(w.date, 40));
      remember(w, p, 'cumplida', 5, `Cumpliste los minutos que le prometiste a ${p.name}.`);
      storyKept(w, p);
      addNews(w, 'player', `${p.name} está satisfecho`, `Has cumplido lo que le prometiste: ${said}.`, { from: p.name, important: false });
    } else {
      p.morale = Math.max(0, p.morale - 15);
      moodEvent(w, p, 'promesa-rota', 'No cumpliste los minutos prometidos', -11, addDays(w.date, 60));
      remember(w, p, 'rota', -8, `Le prometiste ${pr.minutes} minutos a ${p.name} y no los tuvo.`);
      storyBroken(w, p, `Le prometiste ${pr.minutes} minutos y tuvo ${mpg.toFixed(1).replace('.', ',')}.`);
      addNews(w, 'player', `${p.name} se siente engañado`, `Le prometiste ${pr.minutes} minutos y ha tenido ${said}. Su moral cae y el vestuario lo nota.`, { from: p.name, important: true });
    }
  }

  contractsDaily(w);
  storiesDaily(w);
  agentsDaily(w);
  peopleDaily(w);
  partnersDaily(w);
  financeDaily(w);
  naturalizationDaily(w);
  boardReview(w);
  if (!w.userClubId) return;

  // 1 de febrero: contratos que terminan en junio
  if (w.date === `${w.season + 1}-02-01`) {
    const ending = mine.filter(p => p.contract?.years === 1);
    if (ending.length) {
      addNews(w, 'transfer', 'Contratos que terminan en junio',
        `Acaban contrato: ${ending.map(p => p.name).join(', ')}. Si quieres seguir con alguno, renuévalo desde su ficha antes del verano.`,
        { decision: {
          type: 'contracts', options: [
            ...ending.slice(0, 4).map(p => ({ key: 'p:' + p.id, label: `Negociar con ${p.name}`, link: `jugador/${p.id}?ver=contrato` })),
            { key: 'ok', label: 'Entendido' },
          ],
        } });
    }
  }
}

/** Responde a una decisión del buzón */
export function decide(w: World, newsId: string, option: string): { ok: boolean; message: string; link?: string } {
  const n: NewsItem | undefined = w.news.find(x => x.id === newsId);
  const d = n?.decision;
  if (!n || !d) return { ok: false, message: 'Ese mensaje no tiene ninguna decisión pendiente.' };
  const opt = d.options.find(o => o.key === option);
  if (!opt) return { ok: false, message: 'Opción no válida.' };
  n.read = true;
  if (opt.link) {
    if (d.type === 'contracts') return { ok: true, message: '', link: opt.link };
    return { ok: true, message: '', link: opt.link };
  }
  if (d.resolved) return { ok: false, message: d.resolved === 'expired' ? 'Llegas tarde: ya ha caducado.' : 'Ya lo decidiste.' };
  const p = d.payload?.playerId ? w.players[d.payload.playerId] : undefined;
  let message = 'Hecho.';
  switch (d.type) {
    case 'bid': {
      if (option === 'counter') {
        const r = counterBid(w, d.payload!.offerId);
        if (r.closed) d.resolved = 'expired';
        return { ok: true, message: r.message };
      }
      const r = answerBid(w, d.payload!.offerId, option === 'accept');
      if (!r.ok) return r;
      message = r.message;
      break;
    }
    case 'discipline':
      message = resolveIncident(w, d.payload!.incidentId, option);
      break;
    case 'press':
      message = answerPress(w, d.payload!.topic, option, p);
      if (d.payload!.storyId) storyQuote(w, d.payload!.storyId, opt.label);
      break;
    case 'restall': {
      const ids = d.payload!.ids.split(','), list = ids.map(id => w.players[id]).filter(q => q && q.teamId === w.userClubId);
      const pick = option === 'rest' ? list : option === 'worst' ? [...list].sort((x, y) => (y.fatigue ?? 0) - (x.fatigue ?? 0)).slice(0, 1) : [];
      for (const q of pick) q.plan = { ...q.plan, load: 'descanso', restUntil: addDays(w.date, 7) };
      message = pick.length ? `Descanso activo hasta el ${addDays(w.date, 7).slice(8, 10)}/${addDays(w.date, 7).slice(5, 7)}: ${pick.map(q => q.name).join(', ')}.` : 'Siguen con la carga normal.';
      break;
    }
    case 'pretemporada':
      message = option === 'auto' ? autoPreseason(w) : 'Decide las fechas, la carga y los amistosos en Pretemporada.';
      break;
    case 'forma': {
      const l = (d.payload!.ids ?? '').split(',').map(id => w.players[id]).filter(q => q && q.teamId === w.userClubId && !q.injury);
      if (option === 'extra') for (const q of l) q.plan = { ...q.plan, load: 'extra', restUntil: addDays(w.date, 14) };
      message = option === 'extra' ? `Trabajo físico extra hasta el ${addDays(w.date, 14).slice(8, 10)}/${addDays(w.date, 14).slice(5, 7)}: ${l.map(q => q.name).join(', ')}.` : 'Siguen con la carga normal.';
      break;
    }
    case 'rest':
      if (p && option === 'rest') {
        p.plan = { ...p.plan, load: 'descanso', restUntil: addDays(w.date, 7) };
        message = `${p.name} hará descanso activo hasta el ${addDays(w.date, 7).slice(8, 10)}/${addDays(w.date, 7).slice(5, 7)}.`;
      } else message = 'Sigue con la carga normal.';
      break;
    case 'minutes':
      if (p && option === 'promise') {
        p.morale = Math.min(100, p.morale + 10);
        (w.promises ??= []).push({ playerId: p.id, date: w.date, minutes: Number(d.payload!.minutes) });
        message = `${p.name} se va contento. Tienes un mes para darle esos minutos: cuentan todos los partidos oficiales desde hoy en los que esté sano.`;
      } else if (p) {
        p.morale = Math.max(0, p.morale - 5);
        message = `${p.name} acepta, pero no le ha gustado.`;
      }
      break;
    case 'option':
      if (p?.contract && p.teamId === w.userClubId) {
        p.contract.optionExercised = option === 'exercise';
        message = option === 'exercise' ? `${p.name} seguirá una temporada más.` : `${p.name} se marchará al terminar el contrato.`;
      } else return { ok: false, message: 'Ese jugador ya no está en el club.' };
      break;
    case 'job': {
      const to = d.payload!.clubId;
      if (w.phase !== 'offseason') return { ok: false, message: 'Esa oferta ya no está en pie.' };
      if (option === 'accept') {
        // Solo una: aceptar otra anula la anterior
        for (const x of w.news) if (x.decision?.type === 'job' && x !== n && !x.decision.resolved) x.decision.resolved = 'reject';
        careerOf(w).moveTo = to;
        message = `Has firmado con ${clubNameOf(w, to)}: empiezas allí la temporada que viene.`;
      } else message = 'Has rechazado la oferta.';
      break;
    }
    case 'clause': {
      const raid = (w.raids ?? []).find(r => r.newsId === n.id);
      if (!raid) return { ok: false, message: 'Ya no hay nada que decidir.' };
      const r = resolveRaid(w, raid, option as 'raise' | 'talk' | 'let');
      if (!r.ok) return r;
      message = r.message;
      break;
    }
    case 'leave':
      if (!p || p.teamId !== w.userClubId) return { ok: false, message: 'Ese jugador ya no está en el club.' };
      message = answerWantOut(w, p, option, d.payload);
      break;
    case 'strike':
      if (!p || p.teamId !== w.userClubId) return { ok: false, message: 'Ese jugador ya no está en el club.' };
      message = answerStrike(w, p, option);
      break;
    case 'loan': {
      if (!p?.loan) return { ok: false, message: 'Esa cesión ya ha terminado.' };
      const r = answerLoan(w, p, option);
      if (!r.ok) return r;
      message = r.message;
      break;
    }
    case 'loanask': {
      const r = answerLoanAsk(w, d.payload!, option);
      if (!r.ok) return r;
      message = r.message;
      break;
    }
    case 'loanbuy': {
      if (!p) return { ok: false, message: 'Ese jugador ya no está.' };
      const r = answerLoanBuy(w, p, option);
      if (!r.ok) return r;
      message = r.message;
      break;
    }
    case 'temp':
      if (!p?.contract || p.teamId !== w.userClubId) return { ok: false, message: 'Ese jugador ya no está en el club.' };
      if (option === 'extend') { delete p.contract.until; delete p.contract.forId; message = `${p.name} sigue hasta final de temporada.`; }
      else message = `${p.name} quedará libre cuando acabe su contrato.`;
      break;
    case 'listing': {
      const pid = d.payload!.playerId;
      if (option === 'release') {
        const r = releasePlayer(w, w.userClubId!, pid);
        if (!r.ok) return r;
        message = r.message;
      } else if (option === 'unlist') message = setTransferListed(w, pid, false);
      else message = 'Sigue en la lista de transferibles.';
      break;
    }
    case 'partner': {
      const r = answerPartner(w, d.payload!.offerId, option);
      if (!r.ok || !r.closed) return r;
      message = r.message;
      // Si se levantan de la mesa al pedir más, ya no queda nada que firmar
      d.resolved = option === 'subir' ? 'expired' : option;
      return { ok: true, message };
    }
    case 'crisis':
      message = answerCrisis(w, option, Number(d.payload!.need));
      break;
    case 'primas':
      message = answerBonus(w, option, d.payload!);
      break;
    case 'abonos': {
      const price = Number(d.payload![option]);
      setPrices(w, w.clubs[w.userClubId!], undefined, price);
      message = `Los abonos costarán ${price} €. La campaña se cierra el 1 de septiembre.`;
      break;
    }
    case 'filial': {
      if (!p || p.teamId !== w.userClubId || !p.youth) return { ok: false, message: 'Ese jugador ya no está en el filial.' };
      try { message = option === 'link' ? linkPlayer(w, p.id, true) : option === 'promote' ? promote(w, p.id) : `${p.name} sigue en el filial.`; }
      catch (e) { return { ok: false, message: (e as Error).message }; }
      break;
    }
    case 'puesto':
      if (!p || p.teamId !== w.userClubId) return { ok: false, message: 'Ese jugador ya no está en tu club.' };
      message = answerConversion(w, p.id, option, Number(d.payload!.to));
      break;
    case 'historia':
      message = answerStory(w, d.payload!.storyId, option);
      break;
    case 'agente': {
      if (!p) return { ok: false, message: 'Ese jugador ya no está disponible.' };
      if (option !== 'si') { message = 'Se lo dices y queda para otra vez.'; break; }
      const loan = d.payload!.kind === 'cesion', r = loan ? loanIn(w, p.id) : startNegotiation(w, p.id);
      if (!r.ok || (loan && !('agreed' in r && r.agreed))) return { ok: false, message: r.message };
      d.resolved = option;
      return { ok: true, message: r.message, ...(loan ? {} : { link: `jugador/${p.id}?ver=contrato` }) };
    }
    case 'national':
      message = option === 'accept' ? acceptNational(w, d.payload!.country) : 'Has rechazado la oferta de la federación.';
      break;
    default:
      message = 'Anotado.';
  }
  d.resolved = option;
  return { ok: true, message };
}
