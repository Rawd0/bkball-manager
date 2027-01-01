# API de BKBALL MANAGER

API REST en JSON servida por `src/server/main.ts`. Todas las rutas de una partida cuelgan de `/api/saves/:id`.
Los errores responden con código 4xx y `{ "error": "mensaje en español" }`, listo para mostrar al usuario.
Los tipos de TypeScript equivalentes están en `web/src/api.ts`; si cambias la API, actualiza los dos.

Escalas que conviene conocer:
- Atributos y media de jugadores: **1–20** (el motor usa 1–100 internamente; la API ya convierte).
- Moral, estado físico, relación con el entrenador, dominio del sistema, química y vestuario: **0–100**.
- Forma: **−10 a +10**, con `formLabel` en texto (`En racha`, `Al alza`, `Estable`, `A la baja`, `Mal momento`).
- Dinero: euros (número entero). Fechas: `AAAA-MM-DD`.

## Generales

| Método y ruta | Devuelve |
| --- | --- |
| `GET /healthz` | `{ ok: true }` |
| `GET /api/version` | `{ version }` |
| `GET /api/databases` | Lista de bases de datos: `{ id, name, description, real, country ('esp'\|'ita'\|'ger'\|'fra'\|'gre'\|'tur'), leagues [{ id, name, clubs }] (las que se juegan), clubs, players, source }` |
| `GET /api/databases/:dbId` | Base completa (`DatabaseFile`) más `editable` (solo las personalizadas), `errors` (lo que impide jugarla) y `rules { country, nationality, license, quota, divisions [{ id, name, note, level, arena }] }` (en qué divisiones puede estar un club de esa base y qué hace falta en cada una) |
| `POST /api/databases` | Copia editable: `{ from, name? }` → `{ id }` |
| `PUT /api/databases/:dbId` | Guarda una base personalizada (el `DatabaseFile` entero). Se guarda aunque tenga problemas → `{ ok, errors }`. Las incluidas dan 400 |
| `DELETE /api/databases/:dbId` | Borra una base personalizada (las partidas creadas con ella no cambian) |
| `GET /api/databases/:dbId/press` | Ajustes de prensa aplicables: `{ key, playerId, name, realName, clubId, attr, delta, before, after, summary, sources[], status }` (escala 1–20) |
| `POST /api/databases/:dbId/press` | `{ key, decision: 'aceptada' \| 'rechazada' \| 'pendiente' }`: aplica o deshace el ajuste en una base personalizada → lista actualizada |
| `GET /api/databases/:dbId/export` | Descarga el JSON (`<id>.bkball-db.json`) |
| `POST /api/databases/import` | Importa un `DatabaseFile` con un identificador nuevo → `{ id, errors }` |
| `GET /api/saves` | Lista de partidas, la última jugada primero: `[{ id, name, managerName, clubName, season, date, updatedAt, meta { clubShort, clubColor, phase, database, reputation, seasons } \| null }]` |
| `POST /api/saves` | Crea partida. Cuerpo `{ managerName, database?, seed? }`. Devuelve `{ id }` |
| `DELETE /api/saves/:id` | Borra la partida |

## Partida

| Método y ruta | Devuelve |
| --- | --- |
| `GET /state` | Estado general (ver abajo) |
| `GET /clubs` | Clubes para elegir, de las ligas que se juegan: `ClubSummary + strength`. Si te han despedido o tu club ha bajado a una división que no se juega, solo los que te llaman, y en verano también de otros países (`foreign: true`, con `league.country`): elegir uno de esos muda la partida a su país |
| `POST /club` | Elige club `{ clubId }` (solo en fase `chooseClub`) |
| `POST /continue` | Cuerpo `{ mode?: 'day' \| 'event' }`. Con `day` (lo que usa la interfaz) avanza **un día**: `{ phase, message, date, userGameId?, live?, stop?, alerts?, state }`. `stop`: `'preview'` (hay que confirmar la previa), `'live'` (partido en directo), `'game'` (se jugó tu partido), `'news'` (mensajes importantes en `alerts [{ id, title, from }]`), `'phase'` (cambio de fase). Sin `mode` avanza hasta el siguiente día con partidos, sin previa (compatibilidad) |
| `GET /week` | Dos semanas desde el lunes de la actual: `{ date, days [{ date, today, past, events [{ kind: 'match'\|'league'\|'fiba'\|'month'\|'training', label, comp?, fixtureId?, home? }] }] }` |
| `GET /prematch` | Previa del próximo partido (o `null`): `{ fixture, confirmed, live, rival { id, name, short, color, foreign, standing, likelyStarters }, me { standing }, rivals [{ id, name, pos, position, rating (Shown), pts, reb, ast, knowledge, injury }], report: string[], scouting, talk, h2h [] }`. `scouting`: `{ depth (0–100), depthLabel, assistant (1–20), tactic { plays [{ label, pct }], defense, pnr, pace, defFocus } \| null, keyPlayers [{ id, name, pos, role, played, pts, reb, ast, stopperId, stopper }], form ('V'/'D'), advice: string[], injuries: string[] }` (más detalle cuanto más se conoce al rival y mejor es el asistente). `talk`: `{ context: 'favoritos'\|'igualado'\|'inferiores', gap, tones [{ key, label, text }], done { tone, reactions [{ playerId, name, value, label }] } \| null }` |
| `POST /prematch/talk` | Charla antes del partido `{ tone: 'motivar'\|'exigir'\|'tranquilizar'\|'confianza'\|'respeto'\|'ninguna' }`, una por partido. Cada convocado reacciona (de −3 a +4 puntos en todos sus atributos ese día y algo de moral) según el contexto, su carácter, edad y moral. Devuelve la previa |
| `POST /prematch/confirm` | Confirma la previa; el siguiente `POST /continue` con `mode: 'day'` juega el partido |
| `GET /inbox` | Buzón (club + prensa): `{ items [{ id, date, source: 'club'\|'prensa', kind, from, title, body, important, read, decision, clubShort, clubColor, mine, links [{ label, to }] }], unread, pending }`. `links`: rutas de la interfaz (p. ej. `jugador/r12`, `ojeo?informe=rp1`, `mercado?tab=offers`, `partido/g1`), las del mensaje y las deducidas de los nombres que cita. `decision`: `{ type, options [{ key, label, hint?, link? }], resolved?, expires? }` |
| `POST /inbox/:nid/decide` | `{ option }` → `{ message, link?, inbox, state }`. Las opciones con `link` solo navegan (por ejemplo `jugador/r12`) |
| `POST /inbox/:nid/read` | Marca un mensaje como leído |
| `GET /news` | Mensajes del club (formato interno; la interfaz usa `/inbox`) |
| `POST /news/read` | Marca todo como leído |
| `POST /news/:nid/read` | Marca como leído un mensaje concreto (al abrirlo en el buzón). Devuelve `{ ok, unread }` |
| `GET /search?q=&only=` | Buscador global: `{ q, fuzzy (true si solo hay resultados parecidos), groups [{ key: 'jugadores'\|'clubes'\|'competiciones'\|'partidos'\|'personal'\|'mensajes'\|'premios'\|'secciones'\|'conceptos', label, total, items [{ title, sub, to?, badge?, portrait?, tag? }] }] }`. `to`: ruta de la interfaz; sin ella es una definición. `only` devuelve un solo grupo con más resultados. Entiende filtros en la frase: puesto, «libres», «sub 23», licencia, «lesionados» y «jornada 10» |
| `GET /clubs/:cid` | Ficha de cualquier club, también extranjero: datos, competiciones, últimos y próximos partidos, palmarés y plantilla. `bare: true`: club de una segunda división que no se juega, del que solo hay nombre y tamaño (`local`: es del país de la partida). Los de las otras grandes ligas traen `league` y `lastSeason { place, teams, league }`; `opening: true` si busca entrenador este verano. `nextEurope { season, comp }`: con la temporada acabada, qué competición europea le toca en la siguiente |
| `GET /player-search?q=` | Buscador de jugadores (mínimo 2 letras, sin tildes): `[{ id, name, pos, team, own }]`, hasta 15 |
| `POST /squad/complete` | La dirección deportiva completa la plantilla hasta 12 con agentes libres por una temporada (o sube canteranos si no se puede inscribir a nadie más) → `{ message, signed [{ id, name }], state }`. Pensado para cuando `state.missing > 0` |
| `POST /players/:pid/listed` | Pone o quita de la lista de transferibles a un jugador propio `{ on }`. La ficha trae `market { listed, since, level: 'ninguno'\|'bajo'\|'medio'\|'alto', clubs, releaseCost }` y las filas de jugador, `listed`. Las ofertas llegan al buzón (decisión `bid`); si en dos meses nadie se interesa, llega una decisión `listing` (`release`, `keep`, `unlist`) |
| `GET /press?mine=1` | Prensa: `{ id, date, headline, body, tag, clubShort, clubColor, playerId? }[]` (`tag`: jugador, equipo, liga, vestuario) |
| `GET /squad?club=xxx` | `{ club: ClubSummary, status: TeamStatus, starters: string[], players: PlayerRow[] }` |
| `GET /players/:pid` | `PlayerDetail`. Además de lo básico: `history` (con `club`), `comps` (esta temporada por competición), `moves`, `injuries [{ type, severity, from, to, back, cause, expected, days, missed }]`, `contractEnd`, `clause` (la que se aplica) y `clauseAgreed` (si se pactó) |
| `GET /tactic` | `TacticView`: `{ tactic (copia del sistema de inicio: `id`, `name`, `pace`, `shotBias`, `offRebFocus`, `defPressure`, `plays` con las nueve jugadas, `defense` individual\|zona23\|zona32\|zona131, `pnrCoverage` drop\|hedge\|switch\|blitz, `fullCourt` 0–1, `clock` normal\|agotar\|rapido, `fouls` normal\|evitar\|tactica, `defFocus` equilibrada\|cerrar_zona\|negar_triple, `rotation` corta\|normal\|larga, `goTo` id o null), systems [{ id, name, tactic, familiarity (media del equipo 0–100) }] (máx. `maxSystems` = 5), activeSystem (id del de inicio), gamePlan [{ when: 'perdiendo'\|'ganando'\|'final_igualado', margin, fromPeriod 1–4, systemId }] (máx. `maxPlanRules` = 3), playerFam { [id]: { newcomer, sys { [systemId]: 0–100 } } }, instructions { [id]: { shots -1\|0\|1, zone auto\|dentro\|triple, creator, crash, defense conservadora\|normal\|agresiva, mark (id rival) } }, options { plays, defense, pnrCoverage, clock, fouls, defFocus, rotation, planWhen } (textos), starters (por puesto), familiarity, autoRest, squad (ids o null = automática), matchSquad, matchStarters, rules { size: 12, min: 8, maxNonEu, minHomegrown } }` |
| `PUT /tactic` | Cuerpo `{ tactic?, systemId? (sistema que se edita; por defecto el de inicio), activeSystem? (nuevo sistema de inicio), gamePlan?: PlanRule[], starters?, autoRest?, squad?: string[] \| null, instructions? }`. Editar un sistema resta dominio de ESE sistema según lo que cambie (`familiarityLoss`). Devuelve `TacticView` + `familiarityLoss` |
| `POST /tactic/systems` | `{ name, from? }` crea un sistema copiando otro (los jugadores lo dominan igual que el original) → `TacticView` + `created` |
| `PUT /tactic/systems/:sid` | `{ name }` lo renombra → `TacticView` |
| `DELETE /tactic/systems/:sid` | Lo borra (debe quedar uno; se quitan sus reglas del plan) → `TacticView` |
| `TacticView.lineups` | Listas de quinteto y convocatoria: `{ max (8), active (la que se ve; `starters` y `squad` son los suyos), quotas (si tiene que cumplir los cupos), spare (la que juega los partidos sin lista asignada), lists [{ id, name, uses, auto }], gone [{ name, by }] (titulares que ya no están y quién entra), uses [{ key: liga\|modestos\|copa\|europa, label, list }], modest (rivales modestos ahora), next { list, why: elegida\|asignada\|resto, use, rival, date, comp, now } \| null }`. `PUT /tactic` admite `lineup` (lista a la que van `starters` y `squad`; por defecto, la elegida) |
| `POST /tactic/lineups` | `{ name, from? (id de otra, `mejores` o `rotacion`), use? }` crea una lista y la elige → `TacticView` + `created` |
| `PUT /tactic/lineups/:lid` | `{ name? , active?: true, next?: true (la pone en el próximo partido) }`. Con la previa abierta, elegir una lista la pone en ese partido → `TacticView` |
| `DELETE /tactic/lineups/:lid` | La borra (debe quedar una) → `TacticView` |
| `PUT /tactic/lineup-use` | `{ use, list: id \| null }` asigna una lista a un tipo de partido → `TacticView` |
| `GET /board?system=&five=` | Pizarra: `{ max (jugadas del cuaderno, 10), plays: SavedPlay[], rest { n, pts } \| null (el resto del ataque esta temporada), people [{ id, name, position, dorsal, portrait, injury, three, mid, finishing, post, passing, handling, strength }] (atributos 1–20), five (titulares por puesto), book { [jugada del libro]: { finish: % por puesto, shots { rim, post, mid, three } (%) } \| null }, rival { id, name, short, color, date, five [{ id, name, dorsal, position }], defense, favourite } \| null }`. `system`: sistema que se mira (por defecto el de inicio); `five`: cinco ids separados por comas para calcular el libro con otro quinteto. `defense` y `favourite` son `null` si se sabe poco del rival |
| `POST /board` | `{ from?, system? }` crea una jugada: vacía, copiada de un clásico o de una del libro (`from`: id de la plantilla en `src/engine/board.ts`) o de otra tuya, y la añade a ese sistema con peso 8 → vista + `created` |
| `PUT /board/:pid` | `{ play: { name, start, ball, steps } }` guarda el dibujo → `{ id, name, known }`. Cambiarlo baja el dominio según lo que se parezca al que se entrenó |
| `DELETE /board/:pid` | Borra la jugada y sus pesos en todos los sistemas → vista |
| `GET /standings?league=` (`acb`, `feb`, `ita`, `ger`, `fra`, `gre`, `tur`) | Una liga de la partida (por defecto, la de tu club): `{ id, name, the, short, tier, season, stage: 'regular'\|'playoffs'\|'done', mine, table: StandingRow[] (con zone: 'ascenso'\|'playoff'\|'playin'\|'playout'\|'descenso'\|null), series: Series[], userClubId, champion, playoffWinner (quien sube por los playoffs), rules { playoffs [primer puesto, último], playIn (del puesto siguiente al 10.º se juegan las dos últimas plazas), playout (el penúltimo se juega el descenso), best { PI, QF, SF, F } (al mejor de cuántos), up, down, above, below (nombres de las divisiones vecinas) }, champions, moves [{ season, up [{ clubId, name, how, arrives }], down [{ clubId, name, arrives }] }], evolution { rounds: number[], clubs [{ id, name, short, color, places: number[] (puesto tras cada jornada) }] } }` |
| `GET /leagues/others` | Las ligas de los demás países: `{ here, europeSeason (en verano, la temporada a la que se refiere `comp`; si no, null), leagues [{ id, country, countryName, name, the, playoffs, season (de la clasificación que se enseña; null si no hay ninguna), rounds `{ played, total }` (la de esta temporada, en juego; null si no ha empezado), series [{ stage, bestOf, high, low, wins, games, winner }], champion, zones `{ playIn, down }`, clubs [{ record `{ gp, w, l, pf, pa, diff, last5 }` o null, id, name, short, color, city, place, prestige, strength (1–20), comp: 'EL'\|'EC'\|'BCL'\|null }] (por puesto o, sin clasificación, por prestigio), champions [{ season, clubId, name }] }] }` |
| `GET /fixtures?club=xxx` o `?all=1`, opcional `&comp=liga\|super\|copa\|cfeb\|EL\|EC\|BCL` y, con `all`, `&league=` | `FixtureView[]` (todas las competiciones del club, o la liga entera) |
| `GET /competitions` | `{ season, comps: CompSummary[] (con mine), titles: { season, comp, compName, clubId, name }[], next }`. `next`: con la temporada acabada, quién juega en Europa la siguiente `{ season, mine: 'EL'\|'EC'\|'BCL'\|null, EL: EuroEntry, EC y BCL [{ country, clubs: EuroClub[] }] }`; si no, `null` |
| `GET /competitions/:cid` | `CompDetail`: fase actual, `groups` con su clasificación, `pastGroups`, `rounds` (eliminatorias con sus series; `note`: qué se juega en ese partido del play-in; `seeds`: puesto de cada uno en la fase regular de la Euroliga), `fixtures` y `userClubId`. En la Euroliga de 24 equipos, `conferences [{ name, clubIds }]` y, durante la temporada, `entry: EuroEntry { until (última temporada de las licencias), playIn, groups [{ way: 'franquicia'\|'licencia'\|'eurocup'\|'invitacion', clubs: EuroClub { id, name, short, color, country }[] }] }` |
| `GET /games/:gid` | Partido: marcador por cuartos, estadísticas de cada jugador (con su `portrait`), `extra` por equipo (puntos en la zona (la interfaz los cuenta sobre `shots` cuando los hay, para que cuadren con la carta), contraataque, segundas opciones, tras pérdida, banquillo, mayor ventaja y mejor parcial), `attendance`, `leadChanges`, `ties`, `injuries` y, en los partidos del usuario, `events` (jugada a jugada), `flow` (`[segundo, diferencia local, % de victoria local, inercia]`) y `shots` (`{ s: 0 local \| 1 visitante, p: id, x, y (metros desde el centro, −7,5 a 7,5, y desde la línea de fondo del aro que se ataca), m: anotado, v: 2 \| 3, q: periodo }`). `drawn { [id]: jugada }` trae el dibujo de las jugadas de la pizarra que salieron (el evento la cita en `d.own`) y `ownPlays [{ id, name, n, clean, pts }]`, lo que dieron |
| `GET /career` | Mi carrera: `{ manager, reputation (1–100), label, reach (prestigio máximo de los clubes que te llamarían), club { id, name, short, color, prestige, confidence, objective, place (0 sin partidos), expected, since } \| null, moveTo { id, name, foreign, country } \| null, offers [{ newsId, title, type: 'job'\|'national', clubId, country, bench: Bench \| null }], openings (solo en verano y si no has firmado: clubes que buscan entrenador, los que ya te quieren primero y después por prestigio) [Bench (con `europe`: competición europea que va a jugar, y `europeKnown`: si ya se han repartido las plazas) + { expected (puesto que se esperaba de él), chance (texto), possible, asked: 'si'\|'no'\|null, offered }], asksLeft (0–3), countries [{ id, name, league, here, on }] (de dónde escuchas ofertas), national { country, since, rank, teams, squad, pool (40 mejores) [{ id, name, pos, age, club, rating, injury, chosen, inSquad }], log [{ date, event, opp, us, them }], titles [{ season, event, result }] } \| null, nationalTeams [{ country, need }], stints [{ clubId, clubName, short, color, country, from, to?, reason? }], history [{ season, clubName, league, leagueName, country, tier, place, won, lost, playoff, titles, objective, met, repDelta }], titles, awards }`. `Bench { id, name, short, color, city, league { id, name, the, short, tier, country }, foreign, prestige, place (el curso pasado, o null), teams, salaryBudget, strength (1–20), objective }`. Las ofertas se aceptan o rechazan con `POST /inbox/:nid/decide` (`accept`/`reject`); si el club es de otro país, al empezar la temporada la partida se muda allí |
| `POST /career/apply` | `{ clubId }` te ofreces a un club de `openings` (hasta 3 cada verano) → `{ ok, message, career }`. Contesta en el momento; si dice que sí, deja la oferta en el buzón |
| `PUT /career/countries` | `{ countries: ('esp'\|'ita'\|'ger'\|'fra'\|'gre'\|'tur')[] }` de qué países escuchas ofertas (el de la partida, siempre) → la vista de la carrera |
| `PUT /career/national` | Convocatoria de la selección `{ squad: id[] }` (hasta 12; se completa con los mejores disponibles) |
| `POST /career/national/resign` | Dejar la selección |
| `GET /feb` | Solo en partidas anteriores a la 0.30 hasta que acaba la temporada (después, `null`): la Primera FEB con resultados rápidos `{ season, rounds, table [{ short, name, color, gp, w, l, pf, pa, diff }], champion, finalFour { semis [{ a, b, x, y }], final } \| null, promoted: string[], past [{ season, champion, promoted }] }` |
| `POST /sponsor` | Firma una oferta de patrocinio principal `{ index }` (0–2 de `sponsor.offers` en `GET /finances`, que trae `sponsor { deal, offers [{ name, kind: 'fijo'\|'primas'\|'largo', fixed, years, yearsLeft, bonus { playoffs, final, title, cup } }], value, kinds }`) |
| `GET /players/:pid/portraits` | Retratos generados que se le pueden poner: `{ current, picked, items [{ file, url, look, years, fits, mate }] }`, primero los que más le pegan. `mate`: compañero que ya lo lleva. Vacío si tiene foto real (`portraitChange` en la ficha dice si se puede) |
| `POST /players/:pid/portrait` | `{ file }` se lo pone y el reparto automático deja de tocarlo; `{ file: null }` lo devuelve al automático. Con foto real, error |
| `POST /players/:pid/naturalize` | Trámite de nacionalidad de un extracomunitario propio `{ route: 'residencia'\|'carta' }`. La ficha (`GET /players/:id`) trae `naturalized` y `naturalization { years, failed, process, routes { residencia, carta } con label, days, cost, chance, ok, why }` |
| `GET /awards` | Premios de la liga por temporada (la última primero): `{ seasons [{ season, label, awards [{ key: 'mvp'\|'quinteto'\|'joven'\|'sexto'\|'defensor'\|'entrenador'\|'final', label, playerId, name, detail, club { id, short, color }, mine }] }] }`. Se entregan al acabar la liga regular; el MVP de la final, al terminar la final. La ficha de jugador (`GET /players/:id`) trae `awards [{ season, label, detail }]` |
| `GET /leaders?league=` | Líderes por partido de una liga (por defecto, la tuya): `{ pts, reb, ast, pir }`, cada uno `{ id, name, team, value }[]` |
| `GET /free-agents` | `PlayerRow + asking` (lo que pide a tu club) |
| `GET /negotiation/:pid` | Negociación con el agente de un jugador: `{ negotiation { id, kind: 'free'\|'transfer'\|'renew', fee?, started, expires, patience 0–100, rounds [{ date, by: 'club'\|'agent', terms, note }], status: 'open'\|'agreed'\|'broken'\|'expired'\|'cancelled' } \| null, expectedRole, preferredYears, blockedUntil, roles [{ key, label, minutes, text }], odds { playoffs, title } (%), budgets { salary, payroll, transfer }, minClause, blocker, temporary (admite contrato por meses), seller (disposición del club), swaps [{ id, name }], swapName }`. Con un rival en la puja, `negotiation.rival { clubId, name, salary, until }`. `terms` = `{ salary, years, role: 'estrella'\|'titular'\|'rotacion'\|'proyecto'\|'suplente', option: 'none'\|'club'\|'player', signingBonus, bonusPlayoffs, bonusTitle, clause, months? (contrato temporal de 1 a 3 meses, solo agentes libres con la liga en marcha) }` |
| `POST /negotiation` | `{ playerId, fee?, plazos? 1–3, swapId? (jugador tuyo a cambio), next? (para la próxima temporada: sin traspaso si acaba contrato y ya es enero, o con `fee`) }` abre la negociación (agente libre, renovación en el último año o, con `fee`, traspaso: antes se valida el precio con su club) → `{ ok, message, view }` |
| `POST /negotiation/:nid/offer` | `{ terms }` → el agente acepta (`agreed: true`, firma), contraoferta o rompe si se le acaba la paciencia (30 días sin hablar) → `{ ok, message, agreed?, view }` |
| `POST /negotiation/:nid/accept` | Acepta la última propuesta del agente → `{ ok, message, agreed, view }` |
| `POST /negotiation/:nid/cancel` | Deja la negociación |
| `GET /market/live` | Actualidad del mercado: `{ window { domestic, until, daysLeft, closed, why (qué se cierra), allCloses (en la Primera FEB, todas las inscripciones), league }, inscriptions { used, max: 20 }, rumours [{ date, headline, body, outlet, trust 1–3, club, player }], moves [{ date, kind: 'fichaje'\|'traspaso'\|'clausula'\|'cesion'\|'temporal'\|'baja'\|'renovacion', playerId, name, pos, age, from, to, fee, years, until, leagues: string[] }], negotiations [], offers [], payables [{ concept, amount, due }] }` También `desk { courtships, futures, leaving, poaches, interest, loansOut, loansIn, relations, next }`: lo que tienes a medias en el mercado |
| `GET /stats` | `?comp=` liga (`acb`, `feb`…), `EL`, `EC`, `BCL`, `copa`, `super`, `cfeb`, `U` o una liga de otro país (`ita`, `ger`…; `kind: 'fuera'`, con `country`), y `&phase=todo\|regular\|playoffs` (solo ligas): `{ comps [{ id, name, short, kind }], comp, name, kind, phase, playoffs, rows [{ id, name, pos, age, license, team, left, own, knowledge, shortlisted, scoutJob, gp, gs, min, pts, reb, ast, stl, blk, tov, pir, fg2m…fta, dg (partidos con detalle), oreb, dreb, pf, fd, pm }], missing, from, partial }`. Todo son totales; la interfaz calcula medias |
| `GET /market/player/:pid` | Todo lo que se puede hacer con un jugador. Siempre: `{ own, roles [{ key, label, minutes }], nextSeason, nextWages, nextPlayers, salaryBudget, transferBudget, salary, signed \| null (acuerdo para la próxima temporada), loan \| null { out, text, recall (motivo por el que no se puede recuperar) , club } }`. De otro club: `club, relation { value −100–0, label }, pull { value 0–100, label, factors [{ key, label, value, text }], known }, closed (por qué no lo venden), clause, courtship \| null { stage: 'anunciado'\|'halagado'\|'presiona'\|'rebelde'\|'vendible', label, next, heat, refusals, price, push (por qué no te puedes reunir ahora con su agente), log }, courtIssue, future { kind: 'libre'\|'traspaso'\|null, why, from, interest, ask }, ask { ok, why, terms, value }`. De los tuyos: `lend { issue, targets [{ id, name, league, role, roleLabel, minutes, maxShare, maxFee, canBuy, opening }], refused }` |
| `POST /market/court` | `{ playerId, action: 'public'\|'push'\|'drop' }`: hacer público el interés, reunirse con su agente o retirarlo |
| `POST /market/interest` | `{ playerId, on }`: decirle que te interesa para la próxima temporada |
| `POST /market/future/:fid/break` | Rompe un acuerdo para la próxima temporada (cuesta un cuarto de su sueldo anual) |
| `POST /market/loan` | `{ playerId, clubId? (si es tuyo, a quién lo cedes), terms? { share 0–100 (sueldo que paga quien lo recibe), fee, role, buy: 'no'\|'opcion'\|'obligacion', price, recall } }` → `{ ok, message, agreed?, counter? (lo que piden) }`. Sin `terms`, lo que pide el otro club |
| `POST /market/loan/recall` | `{ playerId }`: recupera a un cedido tuyo |
| `POST /offers/:oid/counter` | Pide un 20 % más por un jugador tuyo (una vez por oferta) → `{ message, closed }` |
| `POST /shortlist` | `{ playerId, on }` añade o quita de la lista de seguimiento (máx. 50). La lista se lee con `GET /transfer-list?where=seguimiento` (filas con `free`, `years`, `negotiating`) |
| `GET /roles` | Roles y minutos de la plantilla: `{ roles [{ key, label, minutes, text }], squadMinutes (lo que suman los roles de los convocados; un partido tiene 200), players [PlayerRow + role, roleLabel, target, source: 'entrenador'\|'contrato'\|'calidad', promised, promisedLabel, expected, recent (minutos de los últimos 5), recentAvg, seasonAvg, status: 'debajo'\|'cumple'\|'encima'\|'sin datos', traits [{ key, label, text, good }], called }] }` |
| `POST /roles` | `{ playerId, role \| null }` fija el rol de un jugador (null = el prometido o el que le corresponde). Bajarle del prometido le baja la moral → `{ ok, message, view }` |
| `POST /offer` | `{ playerId, salary, years }` → `{ ok, message }` |
| `POST /renew` | `{ playerId, salary, years }` → `{ ok, message }` (solo en el último año de contrato) |
| `POST /release` | `{ playerId }` → `{ ok, message }` |
| `GET /finances` | `{ club, board { salaryBudget, payroll, transferBudget, balance, confidence }, blocked, crisis, health { grade 'A'–'E', label, score, ratio, debt, notes [{ good, text }] }, months [{ ym, income, expense, end, items }], forecast { points [{ ym, income, expense, end }], end, low }, soon [{ date, text, amount, home? { opp, kind, price, people, capacity } }], season [{ key, label, real, forecast }], labels, totals, closed [{ season, place, income, expense, balance, payroll, attendance }], commitments [{ season, amount, players, optional, options }], staffCost, contracts [{ id, name, salary, share, years, option, fair… }], payables, fans { fanBase, seasonTickets, capacity, mood, avgAttendance }, prices { reference, kinds [{ key: 'normal'\|'grande'\|'europa'\|'playoff', label, price, reference, custom, curve { points [{ price, people, revenue }], games, left, sample } }], seasonTicket { price, reference, locked, estimate, curve } }, campaigns [{ key, label, text, cost, why, active }], sponsor, partners [{ slot, label, text, value, deal, offer }], ownerSupport, bank { limit, rate, debt, why, months, sample, loans }, ask { label, chance, reasons, wait, amounts, canCash }, shift { left, toTransfers, toWages }, bonus, league [{ id, name, own, support, payroll, ratio, seasonTickets, attendance, capacity, ticket, balance }], entries [{ date, concept, amount }] }` |
| `PUT /prices` | `{ ticketPrice?, seasonTicketPrice?, grande?, europa?, playoff? }` (`null` en los tres últimos vuelve al precio habitual; el abono, solo antes de la campaña del 1 de septiembre) → como `GET /finances` |
| `POST /finances/loan` | `{ amount, months: 12\|24\|36 }` → `{ message, view }`. `POST /finances/loan/:id/repay` lo cancela con un 1 % de comisión |
| `POST /finances/ask` | `{ kind: 'salarios'\|'fichajes'\|'caja' }`: petición a la junta (cada 75 días) → `{ message, view }` |
| `POST /finances/shift` | `{ to: 'fichajes'\|'salarios', amount }`: mueve dinero entre la masa salarial y los fichajes → `{ message, view }` |
| `POST /finances/campaign` | `{ key: 'familias'\|'redes'\|'colegios'\|'medioabono' }` → `{ message, view }` |
| `POST /partners/:id` | `{ action: 'firmar'\|'subir'\|'rechazar' }`: oferta de un patrocinador secundario → `{ message, view }`. También se responde desde el buzón (decisión `partner`) |
| `GET /transfer-list?pos=&where=liga\|<id de una liga>\|feb2\|europa\|todos\|seguimiento&country=&maxAge=&license=JFL\|COM\|EXT\|sin-ext` | Jugadores con contrato fichables: de tu liga (`liga`), de una liga concreta (las de `state.leagues` y `state.abroadLeagues`), de Segunda FEB (`feb2`, solo en España) o de cualquier club de fuera (`europa`, filtrable por `country`; los 400 mejores que cumplen los filtros). `PlayerRow + transfer { clause, value, onLoan, abroad }` |
| `GET /abroad-countries` | Países con clubes y jugadores fichables: `[{ country, clubs, players }]` |
| `POST /transfer` | `{ playerId, fee, salary, years }` → `{ ok, message }` (traspaso o cláusula + sueldo) |
| `GET /offers` | Ofertas recibidas por jugadores propios: `{ id, fee, expires, player, club }[]` |
| `POST /offers/answer` | `{ offerId, accept }` → `{ ok, message }` |

## Partido en directo

`POST /continue` se detiene antes del siguiente partido del equipo del jugador y responde `live: true`; el estado
(`GET /state`) lleva `live: true` mientras haya un directo a medias. Los demás partidos de ese día se juegan al terminarlo.

| Método y ruta | Devuelve |
| --- | --- |
| `GET /live` | `LiveView` (ver abajo) |
| `POST /live/step` | Cuerpo `{ mode: número de posesiones (1–40) \| 'period' \| 'end' }`. Devuelve `LiveView` |
| `POST /live/action` | `{ type: 'sub', outId, inId }`, `{ type: 'swap', aId, bId }`, `{ type: 'timeout', plan?: 'jugada'\|'defensa'\|'calma'\|'descanso', shooterId?, playId? }`, `{ type: 'order', kind: 'defensa'\|'correr'\|'calma'\|'aro'\|'triple'\|'animo' }` (voz desde la banda: dura unas posesiones y luego hay que esperar), `{ type: 'final', kind: 'ultimo'\|'rapido'\|'triple'\|'dentro', shooterId?, playId? }` y `{ type: 'stand', kind: 'falta'\|'triple'\|'aro' }` (posesión decisiva en ataque y en defensa), `{ type: 'instructions', playerId, ins }` (instrucciones de un jugador para este partido), `{ type: 'tactic', tactic, keepPlan? }` (retoca el sistema en juego; sin `keepPlan` pasa a ser el de partida y apaga el plan), `{ type: 'system', systemId }` (cambio rápido a otro sistema del club; apaga el plan), `{ type: 'plan', on }` (plan de partido automático), `{ type: 'auto', on }` o `{ type: 'talk', tone: 'elogiar'\|'exigir'\|'calmar'\|'ninguna' }` (charla del descanso: solo con `period 3, clock 0` y una vez; ajusta a los jugadores para la segunda parte según el marcador). Devuelve `LiveView` |
| `POST /live/finish` | Simula lo que quede, guarda el partido y juega el resto del día: `{ phase, message, gameId, state }` |
| `PUT /settings` | `{ liveMode: 'all' \| 'off' }` para jugar en directo o simular los partidos del jugador |

**LiveView**: `fixtureId, comp, compName, label, neutral, date, userSide (0 local, 1 visitante), period, clock (segundos),
done, between (entre periodos), home, away, tactic, autoSubs, run { side, pts } | null, advice: string[], halftime { available, done { tone, reactions } | null, tones }, events`
(los 60 últimos, del más reciente al más antiguo). Cada lado: `id, name, short, color, foreign, pts, quarters,
teamFouls, timeoutsLeft, players[]` con `id, name, pos, position, onCourt, energy (0–100), fouls, starter, min, pts,
reb, ast, pir, rating (1–20), dorsal, hurt (lesionado en el partido), line { fg2m, fg2a, fg3m, fg3a, ftm, fta, oreb, dreb, stl, blk, tov, pf, plusMinus, started, seconds }`
(la línea completa alimenta el cuadro de estadísticas del directo).

Además: `momentum` (−100 visitante a 100 local), `ball` (lado que tiene la próxima posesión), `winProb` (% del local), `crowd { edge, attendance,
capacity, arena }`, `orders { active { kind, left } | null, wait, list [{ key, label, text }] }`, `timeoutPlans [{ key, label, text }]`,
`instructions { [id]: ... }`, `rivalBench: string[]` (ajustes del entrenador rival), `moment { attack, clock, diff } | null` (posesión decisiva: el
partido se para y se elige), `flow` y `shots` (como en `GET /games/:gid`), `allEvents` (total de acciones), `ownPlays [{ id, name, known, finisher (0–4) }]`
(jugadas de tu pizarra, para pedirlas con `playId`) y `drawn { [id]: jugada }` (el dibujo de las que ya se han usado). Cada lado trae `extra`, `scheme`
(defensa que juega) y `fullCourt`.

El directo no guarda el estado del motor: guarda semilla, equipos y decisiones, y se reconstruye en cada petición
(es determinista). Un mismo partido sin decisiones da el mismo resultado que simularlo de golpe.

## Club: cuerpo técnico, entrenamiento, instalaciones y cantera

| Método y ruta | Devuelve |
| --- | --- |
| `GET /staff` | `{ staff [{ role ('assistant'|'fitness'|'doctor'|'youth'), roleName, member }], pool [], training { focus, intensity }, focusOptions, intensityOptions }` |
| `POST /staff/hire`, `POST /staff/release` | `{ staffId }` → vista del cuerpo técnico |
| `GET /preseason` | Pretemporada (`src/server/preseasonView.ts`). `{ active: false, first }` o `{ active: true, over, begun, ready, today, first (primer partido oficial), opening, state, plan { start, end, weeks, focus, intensity }, starts [días posibles], weeksMax, focuses, from/now { shape, fam }, league (forma media de los demás), money, games [FixtureView + tournament, removable], max, days [días libres para un amistoso], rivals [{ id, name, country, diff, level, home: euros \| null (no viaja), away }], tournament, offers, report, players }` |
| `PUT /preseason` | `{ start?, weeks?, focus?: 'equilibrada'\|'fisica'\|'tactica'\|'rodaje', intensity? }` → `{ message, preseason, state }`, como todas las de abajo. El día de inicio solo se cambia antes de empezar |
| `POST /preseason/auto` | La prepara el ayudante |
| `POST /preseason/friendly` · `DELETE /preseason/friendly/:fid` | `{ rivalId, date, home }` pone un amistoso; el otro lo anula |
| `POST /preseason/tournament` · `DELETE /preseason/tournament` | `{ tournamentId }` acepta (u organiza) un torneo; el otro lo deja |
| `GET /training` | `TrainingView`: `{ week [7 días desde el lunes: { date, past, today, plan { session, intensity }, match { rival, home, comp } \| null, actual { session, intensity, auto } \| null }], templates [{ id, name, days[7], builtin }], maxTemplates, sessions [{ key: 'auto'\|'descanso'\|'recuperacion'\|'partido'\|'tactica'\|'tiro'\|'defensa'\|'fisico'\|'creacion'\|'equilibrado', label, text }], intensities, prep { date, level 0–100 } \| null, systems [{ id, name, active, familiarity }], team { focus, intensity } (los usan los días automáticos), focusOptions, intensityOptions, loadOptions, factors, players [PlayerRow + potential, seasonChange, plan, fam, famLabel, newcomer, gains, losses] }` |
| `PUT /training` | `{ week?: [7 × { session, intensity }], applyTemplate?: id, saveTemplate?: nombre (guarda el plan actual; sobrescribe si existe), deleteTemplate?: id, focus?, intensity?, player?: { id, focus?: string \| null, load? } }`. Devuelve `TrainingView` |
| `GET /facilities` | `{ levels { training, youth, commercial }, arena { capacity, name, max }, projects [], options [{ kind, name, level, target, cost, months, available, reason }], balance, confidence }` |
| `POST /facilities/request` | `{ kind: 'training'\|'youth'\|'commercial'\|'arena' }` → `{ message, view }` |
| `GET /youth` | `{ max, loanMaxAge, u22 (edad máxima del filial), linked, linkedMax (los que entrenan con el primer equipo), room (fichas libres arriba), team \| null, youth [], young [], loans [], director, facility, junior { date, played, team [{ id, name, pos, age, youth }], editions [{ season, champion, runnerUp, mvp, user { result, games } }] } }`. Los jugadores son `PlayerRow` + `potential` (texto), `change` (media ganada esta temporada), `u { gp, min, pts, reb, ast, stl, blk, pir, fg2, fg3, ft } \| null` (con el filial) y `role` (`'protagonista'\|'rotacion'\|'poco'`). Los de `youth` añaden `linked`, `lastYear` y `debut`; los de `young` (del primer equipo), `eligible` y `withFilial`. `team`: `{ name, stage, stageLabel, group, place, teams, zone, record { w, l }, last, next, champion, games [] }` |
| `GET /youth/league` | La liga de filiales (`state.country.reserve`): `{ season, stage (1–8), stageLabel, mine, phases [{ id (1 o 3), label, groups [{ name: 'A'\|'B', rows [{ clubId, name, short, color, place, gp, w, l, pf, pa, diff, last5, zone: 'final'\|'sube'\|'cruce'\|'baja'\|null }] }] }], knockouts [{ stage, label, games [] }], games [{ id, date, stage, group, round, label, neutral, home, away, result { home, away, ot } \| null, gameId, mine }], leaders { pts, reb, ast, pir }, champion, past [] }`. Con `gameId`, el acta está en `GET /games/:gameId` (`filial: true`, `comp: 'ligau'`) |
| `GET /youth/loan-targets/:pid` | `{ id, name, league, accepts, why?, role, roleLabel, minutes, maxShare, maxFee, canBuy }[]` |
| `POST /youth/action` | `{ action: 'promote'\|'demote'\|'release'\|'loan'\|'link'\|'unlink'\|'with'\|'without'\|'role', playerId, clubId?, role? }` → `{ message, view }`. `link`: entrena con el primer equipo y se le puede convocar sin dejar el filial; `with`: un joven del primer equipo juega también con el filial |

`PlayerRow` incluye `youth` (del filial), `linked` (del filial, pero entrena con el primer equipo) y `loan { from, fromShort } | null`. La plantilla (`/squad`), la táctica y
la convocatoria traen al primer equipo y a los vinculados. La ficha (`/players/:pid`) añade `filial { team, season, history [], role, linked, debut } | null` y en `log` los
partidos del filial llevan `comp: 'U'`. La ficha de club (`/clubs/:cid`) añade `filial { name, players [] } | null`. En `/week`, los partidos del filial son `kind: 'filial'`.

## Vestuario

| Método y ruta | Devuelve |
| --- | --- |
| `GET /locker` | `{ locker 0–100, label, average, last { won, played }, captain { id, name, named, portrait } \| null, players [{ id, name, pos, age, portrait, mood { value, target, trend: 'sube'\|'baja'\|'igual', factors [{ key, label, value, text }] }, rapport, influence, influenceLabel, role, minutes, recent, traits, talk { wait, topics [{ key, label, text, tip, good }] }, captain, wantsOut, benched, promise, loan }], meeting { wait, options }, activities { wait, options (con cost) }, mentors [{ id, name, traits, busy }], young [{ id, name, pos, age, youth, mentor }], incidents [{ id, date, playerId, name, text, severity, action, newsId }] }` |
| `POST /locker` | `{ action: 'talk', playerId, topic: 'elogiar'\|'apoyar'\|'exigir'\|'rol'\|'prometer'\|'renovar' }` (cada 10 días por jugador), `{ action: 'meeting', tone: 'unir'\|'exigir'\|'felicitar'\|'calmar' }` (cada 21 días), `{ action: 'activity', key: 'cena'\|'familias'\|'escapada' }` (cada 40 días), `{ action: 'captain', playerId }`, `{ action: 'mentor', playerId, mentorId \| null }` → `{ message, view }` |

La ficha de tus jugadores trae `mood` y `talk` con el mismo formato. Decisiones nuevas del buzón: `discipline` (incidentes), `press` (rueda de prensa),
`restall` (descanso para varios jugadores), `clause`, `leave` y `temp` (mercado), `abonos`, `partner`, `primas` y `crisis` (finanzas).

## Ojeo

| Método y ruta | Devuelve |
| --- | --- |
| `GET /scouting` | `{ max, scouts[] (con assignment o null), queue [{ id, kind, targetId, targetName }] (encargos esperando ojeador, en orden), pool[] (ojeadores libres), reports[], clubs[], abroad[] }` |
| `POST /scouting/assign` | `{ kind: 'player' \| 'club' \| 'search' \| 'league', targetId, scoutId?, criteria?, repeat? }` (`league`: liga o competición de `leagues[]` de `GET /scouting`; con `repeat` vuelve a empezar al terminar, y su informe trae además `note`; `search`: búsqueda por perfil con `criteria`; su informe en `reports[].results` trae `PlayerRow + verdict`) (sin scoutId: el mejor libre; si están todos ocupados, queda en cola y `queued: true`; nunca se quita un encargo en curso) → `{ ok, queued?, message, view }` |
| `POST /scouting/preview` | Perfil `{ pos (0–5), maxAge, maxSalary (0 = sin límite), where: <id de una liga> \| 'feb2' \| 'europa' \| 'libres' \| 'todo', license: 'todas' \| 'sin-ext' \| 'jfl' \| 'com' \| 'ext', style?: 'tirador' \| 'anotador' \| 'director' \| 'defensor' \| 'protector' \| 'reboteador' \| 'atleta', minHeight? }` → `{ count, label }` |
| `GET /market/needs` | Necesidades por puesto: `{ position, pos, count, first, second, leagueStarter, expiring, need: 'urgente' \| 'mejorable' \| 'profundidad' \| 'cubierto', note }` (medias 1–20) |
| `POST /scouting/cancel` | `{ assignmentId }` → vista de ojeo |
| `POST /scouting/hire` | `{ scoutId }` → vista de ojeo (máximo 4 ojeadores) |
| `POST /scouting/release` | `{ scoutId }` → vista de ojeo |

**Conocimiento**: cada jugador ajeno tiene un conocimiento de 0 a 100 (`knowledge`). Los propios siempre 100. Con 90 o más
los atributos son exactos; por debajo se muestran como horquilla `[mín, máx]` (más estrecha cuanto más se sabe) o como
`null` (desconocido) si el conocimiento es menor de 30 y el atributo no se intuye por las estadísticas. La media (`rating`)
sigue la misma regla. Nada de esto afecta al rendimiento real, que usa siempre los valores verdaderos.

## Objetos principales

**State** (`GET /state`)

```
id, managerName, season, date, phase ('chooseClub' | 'preseason' | 'regular' | 'playoffs' | 'offseason'),
club: ClubSummary | null, status: TeamStatus | null, database: { id, name, real },
nextFixture, lastFixture: FixtureView | null, unread, pending (decisiones del buzón sin responder),
live (partido en directo a medias), liveMode, prematch (hay una previa por confirmar hoy), champions: { season, clubId, name }[],
leagues: { id, name, the, short, tier, clubs (cuántos) }[] (las que se juegan en la partida), abroadLeagues: { id, name, the, country }[] (primeras divisiones de otros países con jugadores fichables),
country: CountryRef, leagueStage ('regular' | 'playoffs' | 'done' | null: cómo va la de tu club)
```

Cada partida se juega en un país: España, con la Liga Endesa y la Primera FEB, o Italia, Alemania, Francia, Grecia o Turquía, con su primera división. `phase` va con la
liga de tu club; la temporada termina cuando acaban todas y no queda ningún partido de Europa (con `leagueStage: 'done'` y `phase: 'playoffs'` tu liga ya ha terminado y se
espera a lo demás).

**CountryRef** (`state.country`): `id, name, license` (nombre del cupo de un jugador: «JFL», «Italiano»…), `formed` («Formado en Italia»), `quota` (en plural, para las normas),
`cup { name, the, short, kind: 'mitad' | 'pokal' }` (los ocho primeros de la primera vuelta, o eliminatorias desde el principio en Alemania), `superCup { name, the, short, played }`,
`junior` (el campeonato júnior), `reserve` («Liga U» o «Liga U22») y `pool { id, name } | null` (la división de abajo, si sus clubes tienen jugadores). Ninguno de estos nombres se
escribe a mano en la interfaz.

**ClubSummary**: `id, name, short, city, color, prestige, league { id, name, the (con artículo), short, tier, country, cut (último puesto con sitio en los playoffs) }, rosterMax (fichas), salaryBudget, payroll, balance, arenaCapacity, arenaName,
ticketPrice, fanBase, boardConfidence, objective, position, rosterSize`

**TeamStatus**: `familiarity` (dominio del sistema), `starterChemistry` (química del quinteto), `lockerRoom` (vestuario),
`condition` (estado físico medio), `fatigue` (cansancio acumulado medio). Todos 0–100. Además
`quotas: { homegrown, minHomegrown, nonEu, maxNonEu, nonEuByMatch }` (cupos de liga y Copa; con `nonEuByMatch`, el tope de extracomunitarios es por
convocatoria y en la plantilla no hay límite).

**PlayerRow**: `id, name, pos ('B'|'E'|'A'|'AP'|'P'), position (1–5), age, heightCm, nationality ('ESP'|'UE'|'EXT'), origin (la etiqueta que se enseña: en España, la licencia; fuera, las siglas del país para los suyos y `nationality` para los demás), homegrown (cuenta para el cupo),
rating (1–20, horquilla o null según el conocimiento), ratingRaw (para ordenar), knowledge, own, morale, condition, fatigue, fatigueLabel, license ('JFL' formado en el país de la partida | 'COM' comunitario | 'EXT' extracomunitario), form, formLabel, rapport, abroad (`{ clubId, name, country }` si juega en un club extranjero), posFit (solo tuyos: `{ [1-5]: { value, label } }`), injury (`{ type, severity: 'leve'|'moderada'|'grave', daysLeft }` o null), teamId, teamShort, league (id o null), salary, years,
gp, min, pts, reb, ast, pir` (promedios de la temporada) y `attrs` (20 atributos en 1–20).

**PlayerDetail** = PlayerRow + `positions ([{ position 1–5, name, value 0–100, label: 'Natural'|'Muy cómodo'|'Competente'|'Aceptable'|'Forzado', natural }] solo de los puestos en los que puede jugar; null si no se le conoce bien), positionLong, potential (texto, o "Sin informe de ojeo"), marketSalary (null sin informe), askingSalary,
profile { style, axes [{ key, label, value, avg (media de su puesto en la liga) }], tendencies [{ label, value, text }] } | null (cómo juega), seasonChange (evolución de la media esta temporada, escala 1–20, o null), scouting { kind, queued, daysLeft } | null, traits [{ key, label, text, good }] | null (de los tuyos o con conocimiento ≥ 50), squadRole { role, label, minutes, status, recent } | null (solo los tuyos), country, dorsal,
recentPir (últimas valoraciones), log [{ gameId, date, comp, home, opp { id, name, short, color }, won, score, starter, min, pts, reb, ast, stl, blk, tov, fg2, fg3, ft, pir }] (partidos de la temporada, del más antiguo al más reciente),
track [{ ym, v }] (media mes a mes, escala 1–20; vacía si no es tuyo ni lo conoces bien), history [{ season, teamShort («ACB»: temporada real anterior en la Liga Endesa), gp, min, pts, reb, ast, pir, fg2, fg3, ft }], shooting { fg2, fg3, ft }, groups` (atributos agrupados con su nombre en español).

**FixtureView**: `id, date, round, phase ('regular'|'playoff'|'group'|'ko'), seriesId, comp ('liga'|'super'|'copa'|'cfeb'|'EL'|'EC'|'BCL'), league (id, solo en la liga), compName,
label ("Fase regular, grupo B, jornada 3"), neutral, home { id, name, short, color, foreign }, away, result { home, away, gameId, ot } | null`.
Los clubes de fuera (`foreign: true`, ids que empiezan por `x-`; los de Segunda FEB, por `x-es-`) también tienen ficha: `GET /clubs/:cid`.

**CompSummary**: `id, name, short, prestige, stage, champion { id, name, short, color } | null, eliminatedIn`

El estado (`GET /state`) incluye `comps: CompSummary[]` con las competiciones del club del jugador, `matchup { home, away: { place, w, l, last5 } | null, arena } | null`
(cómo llegan los dos equipos al próximo partido), `places: number[]` (tu puesto tras cada jornada) y `missing` (jugadores que faltan para llegar a los
10 con los que se puede seguir; con `missing > 0`, `POST /continue` responde 400). La ficha de partido
(`GET /games/:gid`) incluye `compName, label, neutral` y `club.foreign` en cada lado.

**Tactic**: `pace (0–1), shotBias (−1 a 1), offRebFocus (0–1), defPressure (0–1), plays { pickAndRoll, post, isolation, offScreen, cutsMotion, drive, … }` (pesos 0–100)
y `ownWeights { [id de la jugada de la pizarra]: 0–50 }`. El porcentaje de ataques de cada una es su peso entre la suma de todos.

**SavedPlay** (jugada de la pizarra): `id, name, start (cinco puntos [x, y], uno por puesto), ball (0–4, quién empieza con el balón), steps [{ to: (punto | null)[5],
pass? (0–4) }]` (hasta 6; `null`: se queda quieto; `pass`: a quién va el balón al acabar el paso), `known` (dominio del equipo, 0–100), `fresh` (sin entrenar: se
puede cambiar sin perder nada) y `use { n, clean, pts } | null` (esta temporada). Metros desde la línea de fondo del aro que se ataca, con `x` de −7,1 a 7,1.

**Evento de partido** (`events[]`): `period` (1–4, 5+ prórrogas), `clock` (segundos restantes del periodo), `teamId`, `text`, `score [local, visitante]`,
`m` (inercia) y `d` con lo que ha pasado, para dibujarlo: `{ k: 'shot'|'ft'|'reb'|'to'|'foul'|'sub'|'timeout'|'injury'|'swap'|'bench', p (jugador), a (asistente),
o (rival), play, shot, x, y, made, pts, dunk, blocked, and1, n, s (tiros libres: «101»), off }`.

## Retratos

| Ruta | Descripción |
|---|---|
| `GET /portraits/generated/<file>` | Imagen del banco generado (`assets/portraits/generated/`) |
| `GET /portraits/real/<key>.<ext>` | Foto real descargada en el servidor (`DATA_DIR/portraits/real/`) |
| `GET /api/portraits/status` | `{ real, sources, bank, fetching, last }` |
| `POST /api/portraits/fetch` | Descarga las fotos de `src/data/photos/sources.csv` que falten → `{ downloaded, failed, skipped, message }` |
| `POST /api/portraits/reload` | Relee las carpetas y el manifiesto |

Todas las filas de jugador (`PlayerRow`) llevan `portrait`: URL del retrato o `null` (silueta).

## Forma física (0.46)

`PlayerRow` lleva `shape` (0–100), `shapeLabel`, `loadLabel` (carga de la semana frente a la del mes) y `safeMinutes` (minutos que le convienen si está corto; `null` si no hay límite). `TeamStatus.shape` es la media de los doce mejores. `State.preseason` dice si hay pretemporada que preparar. Los amistosos son partidos con `comp: 'amistoso'`.

## Informe del partido y entrenadores (0.47)

- `GET /games/:id` lleva `report` (`null` en partidos anteriores a la 0.47 y en los que no son tuyos): `{ side (0 local, 1 visitante), headline, factors [{ key, label, pts, text }] (suman la diferencia), good/bad { from, to (minutos), us, them, score, why [], five [{ id, name }] } \| null, turn, fives, shots { us, them }, plays, tip { title, text, link } }`. Se calcula una vez, al acabar (`src/game/matchReport.ts`).
- `GET /prematch`: `rival.coach` y `rival.changes` (lo que cambia respecto al último partido contra ti). `GET /clubs/:id`: `coach`. Los dos son `{ name, tags [], vs { won, lost } \| null, time, past [], mood } \| null`.

## Planificador y proyectos (0.48)

- `GET /planner`: `{ active (0 o 1), plans [{ name, moves, targets, seasons [{ season, wages, players, locals, ext, level (1–20), age, at [5], best [5], warnings [] }] }], limit, rows [{ id, name, source ('plantilla'\|'cedido'\|'prestado'\|'filial'\|'acordado'\|'objetivo'), rating, action, years, option, ask, fee, cells [{ status, salary, level }], risks [] … }], shortlist, maxTargets }`.
- `POST /planner`: una de `{ plan: 0\|1 }`, `{ copy: true }`, `{ drop: true }` o `{ playerId, move }`. `move`: `{ do: 'renovar', years, salary? }`, `{ do: 'salir'\|'subir', from }`, `{ do: 'fichar', from, years, salary? }` o `null` para quitarla. `from`: 0 ahora, 1 la próxima, 2 la siguiente. Devuelve `{ message, planner }`.
- `GET /clubs/:id`: `project { label, text, needs [{ pos, why }] } \| null`.

## Agentes e historias (0.49)

- `GET /stories`: `{ open, closed }`, cada una con `{ id, kind ('cesion'\|'ex'\|'fallido'\|'rival'\|'promesa'\|'banquillo'), label, title, since, last, closed, next (qué la haría volver), player, club, beats [{ date, text }] }`.
- `GET /agents`: `[{ id, name, agency, style { label, text }, trust (0–100, 50 = neutral), label, effect, guarantee, clients, log [{ date, text, delta }] }]`.
- `GET /negotiation/:playerId`: `agent { id, name, agency, trust, label, effect, guarantee, memory }`.
- `GET /prematch`: `stories` (hasta dos frases). `GET /market/live`: cada rumor lleva `state { key ('abierto'\|'si'\|'no'\|'frio'), text }`.
- Decisiones nuevas del buzón: `agente` (te ofrecen a un cliente) e `historia` (el agente de un cedido pregunta por su regreso).

## Proyección (0.50)

- `GET /players/:id`: `outlook { lo, hi, label, now, closed, mine, changes [{ date, from, to, dir (-1, 0, 1), why }] } | null` (escala de 1 a 20; nulo si no se le conoce lo bastante). `potential` sigue siendo un texto, ahora con la horquilla: «Buen margen de mejora, techo de 13 a 16».

## Aprender otro puesto (0.51)

- `GET /players/:id`: `convert { program, options [{ to, name, fit, learned, blocked, rating, months, goals }], goalMinutes, slots [en marcha, máximo] } | null` (solo los de tu club). `program`: `{ to, name, since, done, minutes, goalMinutes, months, rating, fit, goals [{ key, label, from, now, goal, met }] }`.
- `POST /conversion`: `{ playerId, do: 'empezar'\|'dejar'\|'cambiar', to }`. Devuelve `{ message }`.
- `GET /training`: `programs` y `maxPrograms`. Decisión nueva del buzón: `puesto`.
- En las actas, cada jugador puede llevar `off { puesto: segundos }` con el tiempo jugado fuera de su puesto natural.
