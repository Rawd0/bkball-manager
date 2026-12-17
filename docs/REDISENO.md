# Encargo: rediseño de la interfaz de BKBALL MANAGER

Este documento es el punto de partida para el agente de interfaz. Léelo junto con [AGENTS.md](../AGENTS.md)
(reglas y flujo de Git), [docs/API.md](API.md) (el contrato de datos) y [docs/UI.md](UI.md) (la guía visual actual).

## Qué se pide

Rediseñar la interfaz (`web/`) para que se sienta como un juego de gestión deportiva completo, al nivel de
Football Manager pero con identidad propia de baloncesto europeo. Hoy funciona, pero parece una herramienta
de administración: paneles blancos iguales, mucho texto gris y poca jerarquía. El objetivo es que el usuario
entienda de un vistazo cómo está su equipo y qué tiene que decidir hoy, y que el partido en directo emocione.

**No se cambia la lógica del juego.** Todo lo que se ve ya llega por la API; si falta un dato, pídelo en el PR.

## Quién lo usa

Un único usuario (el propietario), en su servidor Umbrel de casa. Juega sobre todo en el ordenador (1366–1920 px),
a veces en el móvil (390 px). Sesiones largas: avanza días, revisa, decide. Sabe de baloncesto: no hay que
explicarle qué es un rebote ofensivo, pero sí qué efecto tiene cada decisión del juego.

## Prioridades (por orden)

0. **El ciclo de juego** (versión 0.9): Continuar avanza día a día con un calendario semanal animado (`Advance.tsx`,
   panel `AdvancePanel` y componente `Week`), se detiene con mensajes importantes, lleva a la **previa del partido**
   (`Prematch.tsx`, `#/previa`: rival, convocatoria, ataque, defensa e instrucciones, y «Confirmar y jugar») y de ahí al
   directo. El **Buzón** (`Home.tsx` + `Inbox.tsx`, `#/buzon`) sustituye a Inicio y Prensa: mensajes con remitente,
   importantes y con decisiones (botones de opción). Estas tres piezas tienen que sentirse como un solo flujo.
1. **Partido en directo** (`Live.tsx`, ruta `#/directo`). Es la pantalla estrella: marcador, pista 2D (`LiveCourt.tsx`,
   con el modo **Inmersivo**: sube el balón, se monta la jugada y se resuelve, con narración),
   estadísticas (comparativa de equipos y cuadro por jugador de ambos equipos), jugada a jugada, cambios,
   tiempos muertos, táctica en vivo, avisos del asistente y velocidades. En móvil hoy es una columna muy larga:
   propón pestañas o una disposición que deje marcador y controles siempre a mano.
2. **Inicio** (`Home.tsx`): debe responder «¿qué tengo que hacer hoy?». Próximo partido con rival y forma,
   avisos importantes (lesiones, ofertas, contratos, junta) por encima de las noticias rutinarias.
3. **Plantilla, jugador, táctica y entrenamiento**: tablas densas pero legibles; la ficha del jugador como un
   perfil con identidad (sin fotos reales: avatar neutro generado). La táctica podría tener una pizarra.
4. **Resto de pantallas**: calendario, clasificación, Copa y Europa, mercado, ojeo, cantera, cuerpo técnico,
   instalaciones, finanzas, prensa, partidas guardadas, elegir club, acta de partido y club rival.

## Inventario de pantallas

Capturas actuales (escritorio y móvil, con una partida de ejemplo) en [docs/capturas/](capturas/):
`escritorio-<pantalla>.jpg` y `movil-<pantalla>.jpg`.

| Ruta | Archivo | Qué resuelve | Datos (API) |
| --- | --- | --- | --- |
| `#/directo` | `Live.tsx`, `Live.css`, `Replay.tsx` (pista), `BoxScore.tsx` | Jugar el partido decidiendo | `GET /live`, `POST /live/step`, `/live/action`, `/live/finish` |
| `#/buzon` | `Home.tsx`, `Inbox.tsx`, `Advance.tsx` (`WeekStrip`) | Buzón con decisiones, semana, próximo partido, estado | `GET /state`, `/inbox`, `/week`, `POST /inbox/:nid/decide` |
| `#/previa` | `Prematch.tsx` (usa los editores de `TacticPage.tsx`) | Preparar y confirmar el partido | `GET /prematch`, `GET/PUT /tactic`, `POST /prematch/confirm` |
| (panel) | `Advance.tsx` (`AdvancePanel`) | Avance de días con parada | `POST /continue { mode: 'day' }`, `GET /week` |
| `#/plantilla` | `Squad.tsx` + `PlayerTable` | Plantilla y cupos | `GET /squad` |
| `#/jugador/:id` | `PlayerPage.tsx` | Ficha: atributos, posiciones, contrato, ofertas | `GET /players/:pid` |
| `#/tactica` | `TacticPage.tsx` (`LineupEditor`, `SquadPanel`, `AttackEditor`, `DefenseEditor`, `InstructionsEditor`) | Quinteto por puestos, convocatoria, ataque (9 sistemas), defensa (base, bloqueo directo, presión) e instrucciones individuales | `GET/PUT /tactic` |
| `#/entrenamiento` | `Training.tsx` | Plan del equipo y planes individuales | `GET/PUT /training` |
| `#/calendario` | `Calendar.tsx` | Partidos de todas las competiciones | `GET /fixtures` |
| `#/clasificacion` | `Standings.tsx` | Tabla, playoffs, líderes | `GET /standings`, `/leaders` |
| `#/competiciones` | `Competitions.tsx` | Supercopa, Copa, Euroliga, Eurocup, BCL | `GET /competitions`, `/competitions/:cid` |
| `#/mercado` | `Market.tsx` (pestaña «Ligas europeas» con filtro por país) | Agentes libres, traspasos, ofertas | `GET /free-agents`, `/transfer-list`, `/offers` |
| `#/ojeo` | `Scouting.tsx` | Ojeadores y conocimiento | `GET /scouting` |
| `#/cantera` | `Youth.tsx` | Juveniles, filial y cesiones | `GET /youth` |
| `#/cuerpo-tecnico` | `Staff.tsx` | Técnicos (segundo, físico, médico, cantera) | `GET /staff` |
| `#/instalaciones` | `Facilities.tsx` | Obras y pabellón | `GET /facilities` |
| `#/finanzas` | `Finances.tsx` | Presupuestos, ingresos y gastos | `GET /finances` |
| `#/partido/:id` | `GamePage.tsx` | Acta: marcador, comparativa, cuadros, repetición | `GET /games/:gid` |
| `#/club/:id` | `ClubView.tsx` | Club rival | `GET /clubs/:cid` |
| (sin partida) | `App.tsx` | Partidas guardadas, nueva partida, elegir club | `GET /saves`, `/databases`, `/clubs` |

Las rutas de la API cuelgan de `/api/saves/:id` salvo `/api/saves` y `/api/databases`. El enrutado de la interfaz está en `App.tsx`.

## Componentes compartidos

En `web/src/pages/shared.tsx`: `PlayerTable`, `Attr` (1–20, horquillas y «?»), `Condition` (estado físico con
cansancio, o `InjuryBadge` si está lesionado), `Trend`, `Morale`, `Gauge`, `TeamStatusPanel`, `Knowledge`, `Crest`,
`ClubLink`, `Loading`, `useLoad`. En `BoxScore.tsx`: `BoxTable` y `TeamCompare` (los usan el directo y el acta).
Rediséñalos aquí antes que en cada pantalla.

## Reglas que no cambian

- Texto en español; mantener el vocabulario del juego (valoración, formación/JFL, extracomunitario, convocatoria).
- Sin recursos externos en tiempo de ejecución (nada de CDN ni fuentes remotas): Umbrel puede ir sin internet.
- Sin logotipos, escudos ni fotos oficiales. Escudos generados con color y siglas; avatares neutros.
- Accesible: foco visible, contraste AA, `prefers-reduced-motion`, funciona con teclado y a 390 px.
- Información oculta: atributos de jugadores ajenos con horquillas o «?» según el ojeo; nunca mostrar moral ni
  relación con el entrenador de jugadores ajenos.
- Bundle ligero; cualquier dependencia nueva, justificada en el PR.

## Libertad creativa

Puedes cambiar la paleta, la tipografía (con `@fontsource`), la disposición, la navegación (por ejemplo, agrupar
el menú en Equipo / Competición / Club) y añadir gráficos. Si cambias el estilo global, actualiza `docs/UI.md`.
Tema oscuro opcional, bienvenido.

## Cómo trabajar

```bash
npm install && (cd web && npm install)
npm run demo        # partida «Demo» con jornadas jugadas, un lesionado, un plan individual y un partido en directo a medias
npm run dev         # API en :8080
npm run dev:web     # interfaz en :5173
```

Para regenerar las capturas: `npm run build && npm start` y `python3 scripts/capturas.py` (requiere Playwright).

Entrega en varios PR pequeños, por orden de prioridad (primero componentes compartidos y directo), en ramas
`ui/<tema>`, con capturas de antes y después en escritorio y móvil. La acción CI debe pasar.

## Criterios de aceptación

- Ninguna función se pierde: cada botón y dato de las capturas actuales sigue accesible.
- `cd web && npm run build` sin errores de tipos; `npm test` verde.
- Se ve bien a 1366 px, 1920 px y 390 px.
- El directo se puede jugar entero en móvil sin hacer scroll para llegar a Pausa / Tiempo muerto / cambios.
