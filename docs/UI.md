# Guía visual de BKBALL MANAGER

La interfaz recuerda al marcador de un pabellón FIBA: una barra superior oscura con cifras ámbar y el botón
**Continuar**, y debajo pantallas de gestión sobrias, con tablas densas. El color de acento es el del club que
dirige el jugador (como una equipación), no un color fijo de la marca.

## Colores (variables CSS en `web/src/styles.css`)

| Variable | Valor | Uso |
| --- | --- | --- |
| `--bg` | `#eef0f2` | Fondo general |
| `--paper` | `#ffffff` | Paneles |
| `--ink` / `--ink-2` | `#1c2633` / `#5a6675` | Texto principal / secundario |
| `--line` | `#d9dee4` | Bordes |
| `--board` / `--board-2` | `#17202b` / `#222e3c` | Marcador superior, botones principales |
| `--amber` | `#ffb547` | Cifras del marcador, Continuar, atributos 16+ |
| `--win` / `--loss` | `#2a744a` / `#b4413a` | Victorias, valores buenos / derrotas, alertas |
| `--club` / `--club-ink` | color del club / texto legible encima | Acento: escudo, titulares, pestaña activa |

Usa `clubVars(color)` de `web/src/api.ts` para fijar `--club` y `--club-ink` en un contenedor.

## Tipografía

- **Barlow Condensed** (500–700): títulos, cifras grandes, marcadores, atributos. Recuerda a los dorsales.
- **Barlow** (400–600): texto y tablas.
- Las fuentes van incluidas con `@fontsource` (sin internet). Números con `font-variant-numeric: tabular-nums` en tablas.

## Componentes existentes (`web/src/pages/shared.tsx`)

`PlayerTable` (tabla ordenable de jugadores), `Attr` (atributo 1–20 coloreado: gris < 9, tinta 9–12, verde 13–15, ámbar 16+),
`Condition` (barra de estado físico), `Trend` (flecha de forma), `Morale`, `Gauge` y `TeamStatusPanel` (estado colectivo),
`Knowledge` (barra de conocimiento), `InjuryBadge` (etiqueta de lesionado; `Condition` la usa sola si recibe `injury`),
`Crest` (escudo, abajo), `Loading`, `useLoad` (carga datos de la API y recarga al cambiar la fecha de juego). En `BoxScore.tsx`: `BoxTable`
(cuadro de un equipo, con punto verde para los que están en pista en directo) y `TeamCompare` (comparativa por filas con barra
a dos colores).

En `Crest.tsx`: `<Crest club={{ short, color }} size="xs|sm|lg|xl" />`, un escudo inventado para cada club: la forma, el dibujo y el segundo color salen de sus
siglas, así que siempre es el mismo. Las siglas no se leen en el tamaño `xs` (solo color y forma). En `icons.tsx`: `<Icon name>`, los iconos de línea del menú, el
buzón y la barra inferior; para añadir uno, un trazo de 24 × 24 con `currentColor`. En `PlayerGames.tsx`: `PlayerGames` (partidos en barras y tabla) y `RatingTrack`
(media mes a mes).

En `MatchCharts.tsx`: `FlowChart` (diferencia y probabilidad de victoria), `ShotChart` (carta de tiro con acierto por zonas), `ExtraCompare` y
`MomentumBar` (inercia). En `Radar.tsx`: `Radar` (perfil en seis ejes, un jugador frente a la media de su puesto o dos jugadores). `Search.tsx` es
el buscador de la barra superior (teclas `/` y `Ctrl+K`).

La pista (`court/scene.ts`) se dibuja en un `canvas`: colocación según la jugada, defensa, balón, zona pintada con el color del local y banquillos.
`LiveCourt` la envuelve: `play(evento)` anima una acción y dice cuándo se conoce el resultado; el marcador y el texto esperan a ese momento.
Con `prefers-reduced-motion` las acciones aparecen ya resueltas.

La pizarra (`pages/board/`) dibuja las jugadas en un SVG con la notación de siempre: línea ondulada para el bote, continua con flecha para el corte, acabada en
barra para el bloqueo y de puntos naranja para el pase. `BoardCourt` es la pista (arrastrar, tocar y mover con el teclado: flechas para desplazar,
`Intro` para elegir a uno y otra vez `Intro` para darle el balón), `PlayThumb` la miniatura, `usePlayback` pone en marcha la jugada (paso a paso con movimiento reducido), `shapes.ts` los trazos y las
defensas, `model.ts` las operaciones de edición y `data.ts` el guardado automático. Cómo se lee una jugada (quién bloquea, corta o termina y cuánta ventaja
saca) no se calcula en la interfaz: sale de `src/engine/board.ts`, el mismo código que usa el motor. La pista del directo sigue ese dibujo.

## Pantallas

Partido en directo (`Live.tsx`: marcador, pista 2D animada con modo inmersivo (`LiveCourt.tsx`), jugada a jugada, quinteto y banquillo con cambios, tiempos muertos, táctica, velocidades y avisos del asistente), Buzón (próximo partido con los dos equipos, tu puesto jornada a jornada, mensajes por días con decisiones, prensa, semana, estado del equipo, Copa y Europa, junta), Previa del partido, avance de días (panel con calendario semanal), Cantera (`Youth.tsx`: plantilla del filial, Liga U en `LigaU.tsx` y júnior y cedidos; la pestaña va en la dirección, `#/cantera?tab=liga`), Copa y Europa (grupos, eliminatorias, partidos de tu equipo (`ClubGames.tsx`) y palmarés; en la Euroliga de 24 equipos, la tabla única con filtro por conferencia y, al lado, cómo se juega y quién (`Europe.tsx`), y en verano, quién juega en Europa el curso siguiente), Plantilla (lista o por puestos), Vestuario, Jugador (con posiciones y partidos), Táctica (quinteto, convocatoria, pizarra, estilo; la pestaña va en la dirección: `#/tactica/pizarra?jugada=j3`),
Entrenamiento (plan del equipo y planes individuales),
Mercado, pestaña «Operaciones» (`MarketDeals`): negociaciones, ofertas, jugadores pedidos en público, próxima temporada, cesiones y clubes molestos, con listas `.deal-list.simple`. En la ficha de un jugador de otro club, `ApproachPanel` (`Approach.tsx`) ofrece tres vías (Ahora, Próxima temporada, Cedido) y debajo la presión con sus motivos; en la de los tuyos, `LendPanel` y `LoanStatus`. Al rechazar unas condiciones, la respuesta sale en `.ap-said` junto al formulario, no solo en el aviso.

Estadísticas (`Stats.tsx`): `StatsTable` sirve para la sección propia (`#/estadisticas/ID`) y para la pestaña de cada competición (`#/competiciones/ID/estadisticas`). Las acciones junto al nombre (seguir, ojear, comparar) son siempre `QuickActions` (`Quick.tsx`); la columna que va detrás de `.lead` es la que se queda fija.

Calendario (mes, lista o toda la liga), Clasificación (una pestaña por liga de la partida: tabla con sus zonas, evolución, playoffs, líderes; y «Resto de Europa», `OtherLeagues.tsx`, con las de los demás países, también jornada a jornada), Partido (marcador, mejores del partido, estadísticas, jugada a jugada), Mercado,
Finanzas, Club rival, Mi carrera (reputación, junta, ofertas, banquillos libres, países y selección; las piezas, en `pages/career/`), Partidas guardadas y Elegir club. La navegación usa rutas con `#/` (por ejemplo `#/jugador/r12`).

## Reglas

- Texto en español, frases cortas, en el idioma del baloncesto (valoración, rebote ofensivo, pick and roll).
- Botones con el verbo de lo que hacen: «Enviar oferta», «Ofrecerme», «Dar de baja». Lo que se ajusta (táctica, convocatorias, preferencias) se guarda solo: sin botón de guardar.
- Errores: explican qué pasó y qué hacer, sin disculpas.
- Sin etiquetas en mayúsculas, sin separadores «·» decorativos, sin animaciones de entrada en cada bloque.
- Una sola cosa llamativa por pantalla; el resto, tranquilo.
- Escudos: siempre `Crest`. Nada de logotipos oficiales ni parecidos a los reales.
- Cabeceras de partido (portada, previa y acta): los dos equipos con su escudo y un degradado con los dos colores (`--a` y `--b`) sobre `--board`.
- Contraste: 4,5:1 en textos y 3:1 en cifras grandes, también sobre las filas teñidas con el color del club.
- Competiciones: cada una tiene su color de etiqueta (`.chip.c-EL`, `.c-EC`, `.c-BCL`, `.c-copa`, `.c-cfeb`; la liga usa el color del club).
- Listas de quinteto y convocatoria (`LineupLists.tsx`, encima de `LineupEditor` y `SquadPanel` en Táctica): un desplegable elige la que se ve y se edita; debajo, siempre en una frase, qué lista juega el próximo partido y por qué. Las reglas están en `src/game/lineups.ts`: la lista manda y `club.starters`/`club.squad` son su copia.
- Previa, «Convocatoria y quinteto» (`MatchLineup.tsx`): un solo bloque con la lista, los cinco titulares, el banquillo y los avisos. `LineupLists` y los editores están cerrados y se abren con su botón. No añadir más bloques abiertos a ese paso.
- Palabras del estado de un jugador, siempre las mismas: «Frescura» (`condition`, lo descansado que está), «Cansancio» (`fatigue`), «Forma física» (`shape`, lo rodado que está) y «Racha» (`form`, cómo rinde). `Shape` para tablas y ficha, `ShapeTag` donde solo importa si está corto.
- Pretemporada (`Preseason.tsx`): un calendario por semanas con el día de cada cosa; los días con borde son botones para poner un amistoso.
- Informe del partido (`MatchReport.tsx`): titular, reparto de la diferencia, dos tramos y una propuesta. Lo demás va tras un botón. Los marcadores del informe se escriben siempre con tu equipo primero.
- Entrenador rival (`Coach.tsx`), en la previa y en la ficha del club.
- Planificador (`Planner.tsx`): una fila por jugador con tres casillas (una por temporada) y la decisión al final. Azul, contrato; verde, decisión del plan; ámbar, opción; gris, no está. Se guarda solo.
- Historias (`Stories.tsx`): una tarjeta por historia con sus hechos en orden y el último destacado. Agentes (`Agents.tsx`): pestaña de Mercado; el panel de negociación enseña al del jugador (`AgentNote`).
- Proyección (`Projection.tsx`): barra de 20 con la media actual llena y la horquilla del techo rayada; debajo, las revisiones con su motivo.
- Aprender otro puesto (`Conversion.tsx`): dentro de Posiciones en la ficha; los objetivos (`Goals`) se repiten en Entrenamiento (`Programs`).
- Filial: a sus jugadores se les reconoce por la etiqueta «Filial» (`p.youth`) en la convocatoria, los roles y el buscador. En sus partidos, el nombre del
  equipo es el del filial (llega en la API); el escudo y el color, los del club.
- Ligas: nunca escribas «la Liga Endesa» a mano. El nombre, el artículo y las normas llegan en `club.league`, `state.leagues` y `GET /standings` (`rules`).
- Países: tampoco «Copa del Rey», «jugador de formación», «Liga U» ni «España». Llegan en `state.country`; `licenseName`, `licenseTag`, `quotaName` y `compShort`
  (`web/src/api.ts`) dan la etiqueta de cada cupo y competición. En una partida fuera de España, el cupo se etiqueta «NAC» y su origen, con las siglas del país.
- Al crear la partida se elige país con fichas de opción (`Lobby.tsx`): bandera dibujada (`Flag.tsx`), liga y número de clubes. Son botones de radio de verdad: se
  recorren con las flechas del teclado.
- Clasificación: cada zona tiene su color y su leyenda (playoffs, play-in, ascenso, descenso y la plaza que se juega el descenso).
- Atributos de jugadores ajenos: `Attr` ya pinta horquillas (borde discontinuo) y desconocidos («?»). No muestres nunca
  la moral ni la relación con el entrenador de jugadores que no son del usuario.
- Clubes extranjeros: se muestran con nombre y escudo genérico, y enlazan a su ficha como los de la liga (`ClubLink`).
- Móvil: la barra superior se reduce a fecha, lupa y Continuar, y abajo hay una barra fija con Buzón, Plantilla, Táctica, Calendario y Más (el menú completo). En la previa
  y en el directo se esconde. El buscador ocupa toda la pantalla. En las tablas, las columnas secundarias llevan la clase `opt` y se ocultan.
- Gráficos: un solo eje de valores, leyenda si hay dos series, texto en tinta (nunca del color de la serie) y el dato exacto al pasar por encima o con el teclado.

## Atrás y adelante

`web/src/history.ts` guarda las últimas 14 pantallas vistas. `App.tsx` las deja montadas y ocultas con `<Activity>`, así que al volver conservan su estado, y repone la altura de la página y de las tablas (`.scroll`). `previa` y `directo` no se guardan: se cargan de nuevo. Al añadir o tocar una pantalla:

- Cada dirección es una pantalla propia. Lee `location.hash` solo al empezar (`useState(() => …)`) y no escuches `hashchange`: una pantalla oculta no debe reaccionar a la dirección de otra.
- React repite los `useEffect` al volver a enseñar una pantalla. Si el efecto pone valores por defecto o mueve la página, usa `useChange` (en `shared.tsx`), que solo actúa si sus dependencias han cambiado.
- Puede haber dos pantallas con el mismo `id`: búscalo con `visibleById`, no con `getElementById`.
- Para apuntar una pestaña en la dirección sin crear un paso nuevo, usa `replaceHash`.
- Táctica es una sola pantalla para todas sus pestañas, porque guarda sola lo que cambias.

## Ficha del jugador

`PlayerPage.tsx` tiene una cabecera fija (datos básicos, media, estado y forma) y cinco pestañas: atributos, personal, contrato, historial y
lesiones (las dos últimas, en `PlayerCareer.tsx`). La pestaña va en la dirección con `replaceHash`: `#/jugador/ID?ver=contrato`. Los enlaces
para negociar llevan `?ver=contrato` y los partes médicos, `?ver=lesiones`. `?ceder=CLUB` abre el contrato con esa cesión.
