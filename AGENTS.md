# Guía para agentes de IA que trabajan en BKBALL MANAGER

Este archivo lo leen los asistentes de código (Codex, Claude Code, Gemini, Copilot y similares).
Resume qué es el proyecto, cómo arrancarlo y qué reglas seguir. Si eres un agente encargado de la
**parte gráfica**, tu terreno es la carpeta `web/`.

## Qué es

Juego de gestión de baloncesto europeo (tipo Football Manager) para uso privado, autoalojado en Umbrel.
El idioma de la interfaz y de todo el texto visible es el **español**.

```
src/engine   Motor de partido (simulación posesión a posesión)      → dueño: lógica
src/game     Mundo de juego: liga, mercado, dinámicas, prensa        → dueño: lógica
src/data     Bases de datos (reales 2026-27, ficticia, anónima)      → dueño: lógica
src/server   API REST (Fastify) + partidas guardadas (SQLite)        → dueño: lógica
web/         Interfaz React + Vite                                   → dueño: interfaz (gráficos)
docs/        Documentación: API, guía visual, arquitectura
```

## Arrancar en local

Requiere Node.js 22.5 o superior.

```bash
npm install && (cd web && npm install)
npm run demo             # partida de ejemplo (en ./data) parada en un partido en directo, con un lesionado y un plan individual
npm run dev              # API en http://localhost:8080
npm run dev:web          # interfaz con recarga en caliente en http://localhost:5173 (redirige /api al 8080)
```

Comprobaciones antes de abrir un pull request:

```bash
npm run typecheck && npm test          # lógica
cd web && npm run build                # interfaz (incluye comprobación de tipos)
```

## Reglas para la lógica

- **Plantillas:** cualquier cambio de equipo, filial o cesión en `src/game` pasa por `setTeam`, `setYouth`, `setAbroad` y `setLoan` (`rosters.ts`), o llama
  después a `rosterChanged()`. Con `BKBALL_CHECK=1` se comprueba el índice en cada lectura.
- **Amistosos:** `w.fixtures` también tiene partidos con `comp: 'amistoso'` (`src/game/preseason.ts`). No son oficiales: quien cuente partidos, minutos, rachas o dinero tiene que dejarlos fuera (`isFriendly`).
- **Entrenadores rivales:** `w.coaches` (`src/game/coaches.ts`); el plan de cada partido sale de `src/game/rival.ts`. Si un club cambia de manos (tu club, ascensos, mudanza), `syncCoaches` lo deja en orden.
- **Proyecto de los clubes:** `src/game/project.ts` ordena los candidatos de la máquina (necesidad, proyecto y estilo). El dinero y los cupos se comprueban antes, en `market.ts` y `marketlife.ts`. El planificador (`src/game/planner.ts`) nunca toca la partida: solo `w.planner`.
- **Agentes e historias:** lo que haces con un jugador se apunta con `remember` (`src/game/agents.ts`); las historias (`src/game/stories.ts`) nacen en `logMove`, en las negociaciones y tras los partidos. Ninguna de las dos usa `makeRng`: su azar sale de `hash01`, para no cambiar los partidos. Los agentes son inventados: no pongas nombres reales.
- **Proyección:** `potential` es el techo real y nunca sale de la API ni de un texto: usa `outlookOf`/`outlookText` (`src/game/projection.ts`). `reviewProjections` lo cambia en enero y al cerrar la temporada, y conserva la suma por edades.
- **Puestos:** la comodidad sale de `positionFit`/`positionFitAll` (`src/game/positions.ts`), que ya suma lo aprendido. El puesto natural solo cambia con `switchPosition` (`src/game/conversion.ts`), que mueve también el potencial porque la media se calcula por puesto.
- **Países:** cada partida se juega en uno (`w.country`; sin valor, España). Todo lo que cambia de un país a otro está en `src/game/countries.ts` (nombre del cupo,
  copa, supercopa, júnior, medios) y en `LEAGUES` (formato, fechas, cupos, dinero, sueldos, estilo). No escribas «Liga Endesa», «Copa del Rey», «jugador de
  formación» ni «España» en un texto o una condición: usa `countryOfGame(w)`, `mainLeague(w)`, `inSpain(w)` e `isLocal(w, p)`. En España hay dos divisiones; en los
  demás, una, y los clubes de la segunda son solo un nombre (`bare`). Los clubes que existen salen de `worldClubs()`.
- **Cambio de país:** el país de una partida puede cambiar en verano (`relocate.ts`): los clubes de aquí pasan a `w.foreign.clubs` y los de allí, a `w.clubs`.
  No guardes nada que dé por hecho que un club está siempre en `w.clubs`: `clubInfo` sirve para los dos. Lo que se archiva por temporada (campeones, títulos,
  ediciones) lleva su liga o su país. Un club de fuera con `top` es de una de las grandes ligas y se puede dirigir; su tamaño es `size` (`foreignPrestige`).
- **Ligas:** en España conviven dos divisiones en `w.clubs` (`club.league`; sin valor, la Liga Endesa). No trates `w.clubs` como una sola liga: usa
  `leagueClubs`, `leagueIdOf`, `userLeague`, `stageOf` y las normas de `LEAGUES` (`src/game/leagues.ts`). Los niveles fijos se escriben en la escala de la
  Liga Endesa y se convierten con `levelIn`; los sueldos de mercado, con `marketSalary(p, w)` (con la partida, a precios de su liga). Los clubes de Segunda FEB son clubes de fuera (`x-es-…`) que suben y bajan en `divisions.ts`.
- **Filial:** los del filial son `p.youth` y no salen en `roster()`. Para saber con quién se puede contar en un partido o en una pantalla de equipo, usa
  `available()` (la plantilla y los vinculados del usuario). La Liga U vive en `w.ligaU` (`filial.ts`), con sus partidos aparte de `w.fixtures`; las actas del
  filial del usuario están en `w.games` con `filial: true`: tenlo en cuenta si recorres las actas.
- **Motor:** si un cambio hace que el mismo partido (misma semilla) salga distinto, sube `ENGINE_VERSION` en `src/engine/params.ts`. Después,
  `npm run calibrate -- 3` tiene que dar las 15 medias dentro de tolerancia, y también con `--liga=feb`, `ita`, `ger`, `fra`, `gre` y `tur`.
- **Calendario:** un partido aplazado o una eliminatoria nueva se coloca con `freeDay()` (`calendar.ts`), que mira los compromisos europeos de los dos.
- **Europa:** quién juega cada competición se decide en junio y vive en `w.europe` (`euroleague.ts`: `closeEurope` reparte las plazas y avisa, `settleEurope` cubre
  en agosto las vacantes). Desde 2027-28 la Euroliga tiene 24 equipos en dos conferencias; la que ya estaba en marcha con 20 acaba con su formato, así que mira
  `comp.conferences` y no el año. Para comparar un club de `w.clubs` con uno de fuera usa `clubLevel`: `squadStrength` va en otra escala.
- **Partidas guardadas:** un campo nuevo es opcional o se rellena en `migrate.ts` subiendo `SCHEMA`.
- **Pizarra:** `src/engine/board.ts` lo usan el motor, el servidor y la interfaz (`web/src/pages/board/`). Solo puede importar tipos: nada de Node ni del
  resto del motor. Si cambia cómo se lee una jugada, cambia en los tres sitios a la vez.
- **Sueldos de cedidos y fichajes futuros:** lo que paga un club por un jugador es `salaryShare(p, clubId)`, no `contract.salary`: en una cesión se reparte. Quien tiene
  un acuerdo para la próxima temporada (`futureOf`) no se puede vender, renovar ni ceder: todo lo que mueva jugadores tiene que saltárselo.
- **Partidas largas:** si tocas la evolución de los jugadores, la cantera, el mercado o los presupuestos, `test/long-save.test.ts` juega cinco temporadas y
  comprueba que la liga siga pareciéndose a la de salida.

## Encargo actual de interfaz

El rediseño que pedía [docs/REDISENO.md](docs/REDISENO.md) está hecho (v0.28; sus capturas son de la versión 0.10). Para lo que
venga, la referencia es [docs/UI.md](docs/UI.md).

**Retratos de los jugadores:** lee [docs/RETRATOS.md](docs/RETRATOS.md) (fotos reales como lista de URLs en
`src/data/photos/sources.csv` y banco de retratos generados en `assets/portraits/generated/`).

## Reglas para el agente de interfaz (parte gráfica)

1. **Trabaja solo en `web/`.** No cambies `src/` salvo que la tarea lo pida expresamente. Si necesitas un dato
   que la API no da, abre una issue o deja una nota en el pull request describiendo el campo que falta.
2. **La API es el contrato.** Está documentada en [docs/API.md](docs/API.md) y tipada en `web/src/api.ts`.
   No leas archivos de partida ni la base de datos directamente.
3. **Guía visual:** sigue [docs/UI.md](docs/UI.md) (colores, tipografía, componentes, tono de los textos).
   Si propones un cambio de estilo global, documéntalo también en ese archivo.
4. **Sin recursos externos en tiempo de ejecución.** La app corre en un servidor doméstico que puede no tener
   internet: nada de CDN, fuentes de Google ni imágenes remotas. Todo se instala con npm o va en `web/public/`.
5. **Imágenes y logotipos:** no uses escudos, logotipos ni fotos oficiales de clubes, ligas o jugadores
   (la única excepción son las fotos de jugadores del encargo de retratos: solo como URLs, nunca en el repositorio).
   Los escudos se dibujan con el color del club y sus siglas. Gráficos propios, iconos SVG con licencia libre
   o generados por ti.
6. **Accesible y adaptable:** foco visible con teclado, contraste suficiente, funciona en móvil (390 px de ancho)
   y respeta `prefers-reduced-motion`.
7. **Sin dependencias pesadas** sin justificarlo en el pull request (el tamaño del bundle importa en Umbrel).
8. **No toques** `VERSION`, `RELEASE_NOTES.md`, `bkball-manager/` (ficha de Umbrel) ni `.github/workflows/`:
   las versiones las publica el propietario.

## Flujo de trabajo con Git

- Una rama por tarea: `ui/<tema-corto>` (por ejemplo `ui/vista-partido-2d`).
- Pull request contra `main` con capturas de antes y después (escritorio y móvil).
- La acción **CI** debe pasar (tipos, tests y compilación de la interfaz).
- Commits en español, en imperativo y descriptivos: `Añade gráfico de rachas en la clasificación`.

## Ideas abiertas para la parte gráfica

- Tema oscuro.
- Equipaciones de cada club en la pista y en las fichas (inventadas, con sus colores).
