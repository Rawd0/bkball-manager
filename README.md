# BKBALL MANAGER

Juego de gestión de baloncesto europeo al estilo de Football Manager. Diriges un club de España, Italia, Alemania, Francia,
Grecia o Turquía como entrenador y director deportivo a la vez. Se juega en el navegador y se aloja en tu propio servidor (Umbrel).

## Qué incluye

- **Buscador global** en la barra superior (teclas `/` o `Ctrl+K`): jugadores, clubes, competiciones, partidos, mensajes, secciones y conceptos.
- **Interfaz** clara para ordenador y móvil: escudos inventados con los colores de cada club, calendario por meses, evolución de la clasificación jornada a jornada,
  partidos y media de cada jugador en gráficos, y barra inferior en el móvil.
- **Liga Endesa 2026-27 real**: 18 clubes y sus plantillas, con atributos y estilo de juego calculados a partir de las estadísticas
  de las últimas cinco temporadas en acb.com (ver `src/data/acb-2026-27/SOURCES.md`). También se puede jugar con una liga ficticia o con una copia
  de la real con todos los nombres regenerados.
- Liga regular a doble vuelta (34 jornadas) y playoffs de los 8 primeros: cuartos al mejor de 3, semifinales y final al mejor de 5.
  Descienden los 2 últimos.
- **Primera FEB 2026-27 real y jugable**: 18 clubes con sus plantillas, calendario, cupos y plazos de verdad. Sube el primero; del 2.º al 9.º juegan los
  playoffs de ascenso (cuartos al mejor de 5 y Final Four) y bajan 3 a la Segunda FEB, con sus 28 clubes reales. Todos los partidos de las dos divisiones se
  juegan con el mismo motor, y la Copa España FEB cruza a los de Primera y Segunda. Puedes empezar abajo y subir, o bajar y seguir.
- **Italia, Alemania, Francia, Grecia y Turquía, también jugables**: al crear la partida eliges país. 80 clubes con sus plantillas y estadísticas de 2026-27, y
  cada liga con lo suyo: calendario, playoffs, play-in (Alemania y Francia), descensos, cupo de nacionales, copa (en Alemania, por eliminatorias) y
  supercopa. Los de la segunda división de cada país ascienden en verano. La cantera, el campeonato júnior, la prensa y los sueldos son los de allí, y la Liga
  Endesa entera pasa a estar al otro lado, en Europa y en el mercado (ver `src/data/ligas-2026-27/SOURCES.md`).
- **Copa del Rey** (los 8 primeros de la primera vuelta, en febrero) y **competiciones europeas** entre semana: Euroliga,
  Eurocup y Basketball Champions League, con los participantes y grupos reales de 2026-27 y sus formatos (play-in, playoffs,
  Final Four). Los clubes extranjeros llevan nombre y plantilla reales de 2026-27. Las plazas de la Eurocup y la BCL en las
  temporadas siguientes salen de cómo acaba cada liga.
- **Euroliga de 24 equipos** desde 2027-28, con el formato aprobado: dos conferencias, 34 jornadas y play-in del 7.º al 12.º. La juegan 18 clubes con
  franquicia, tres con licencia de tres años, los dos finalistas de la Eurocup y un invitado, y en junio ya sabes qué te toca. Los clubes y las vías de
  entrada aún no son oficiales: se han seguido las previsiones de la prensa (ver `src/data/europe-2026-27/SOURCES.md`).
- **Doble calendario**: el cansancio acumulado limita el estado físico de quien juega mucho y seguido; rotación automática opcional.
- **Cupos** de cada liga: en España, mínimo de 4 jugadores de formación por convocatoria y máximo de 2 extracomunitarios (en la Liga Endesa, por convocatoria; en Primera FEB, por plantilla); en las demás, un mínimo de nacionales.
- **Listas de quinteto y convocatoria**: las que quieras, con nombre, y en qué partidos entra cada una (liga, rivales modestos, copas, Europa).
- **Mercado de tus jugadores**: transferibles con interés realista (si nadie los quiere, solo queda rescindir) y ofertas por
  tus talentos aunque no estén en venta; comparador de jugadores propios y ajenos; salarios calibrados con datos publicados.
- **Vida del club**: patrocinador principal con tres fórmulas (fijo, primas o largo), nacionalización de extracomunitarios
  (por residencia o carta de naturaleza) y Campeonato de España Júnior (U18) en mayo.
- **Modo carrera**: reputación del entrenador, la junta revisa cada mes la marcha del equipo (aviso y destitución a mitad
  de temporada), ofertas de otros clubes en verano, solo te contratan los clubes que te llaman, selecciones nacionales
  (convocatoria, ventanas FIBA y Mundial, Juegos o EuroBasket en verano) e historial de tu carrera.
- **Carrera por Europa**: en verano también te llaman de las otras cinco grandes ligas, y puedes ofrecerte tú a los clubes que buscan entrenador.
  Si firmas fuera, la partida se muda contigo: cambian la liga, la copa y el cupo, los clubes que dejas siguen en Europa y en el mercado, y puedes volver.
- **Charlas, informe del rival y premios**: charla antes del partido y en el descanso (cada jugador reacciona según su carácter),
  informe del rival con su sistema, jugadores clave y recomendaciones del asistente, y premios de la temporada (MVP, quinteto
  ideal, mejor joven, sexto hombre, defensor, entrenador del año y MVP de la final).
- Motor de partido posesión a posesión, calibrado con las medias reales de la Liga Endesa y de la Primera FEB 2026-27, por equipos y por puestos, con factor cancha según el público,
  inercia, estadísticas completas, jugada a jugada, carta de tiro y evolución de la probabilidad de victoria.
- **Partidos en directo**: los partidos de tu equipo se juegan en directo, con pista 2D y jugada a jugada a la velocidad
  que elijas. Puedes parar para hacer cambios, pedir tiempos muertos (2 en la primera parte, 3 en la segunda, 1 por prórroga)
  o cambiar la táctica, y el asistente avisa de cansancio, faltas y parciales del rival. Los tiempos muertos tienen intención (dibujar una
  jugada, ajustar la defensa, cortar la inercia o dar aire), hay voces desde la banda, instrucciones por jugador y el partido se detiene en
  las posesiones decisivas para que elijas. El entrenador rival también reacciona. Siempre se puede simular el resto.
- **Dinámicas que afectan al rendimiento**: estado físico entre partidos, forma (rachas), moral, relación con el
  entrenador, química entre jugadores (minutos juntos), ambiente del vestuario y dominio de cada sistema por cada jugador
  (los fichajes llegan sin conocerlos).
- **Roles y personalidad**: cada jugador tiene un rol con sus minutos (que el asistente respeta en la rotación) y hasta dos
  rasgos de personalidad (líder, clutch, ambicioso, conflictivo, profesional…) que influyen en la moral, el vestuario y el juego.
- **Vestuario**: cada jugador tiene un estado de ánimo con sus causas a la vista (minutos, papel, sueldo, resultados, relación contigo…),
  charlas a solas, reuniones de equipo, capitán, mentores para los jóvenes, disciplina y ruedas de prensa. Todo deja huella unos días.
- **Prensa**: noticias sobre el equipo, los jugadores y la liga, en su propia sección.
- **Táctica**: hasta 5 sistemas de juego con nombre (ritmo, tiro, rebote, 9 jugadas, defensa base, bloqueo directo, presión,
  reloj, faltas, qué cerrar, rotación y a quién buscar), cambio rápido en el directo y plan de partido que cambia de sistema
  solo según el marcador.
- **Pizarra**: dibuja hasta 10 jugadas propias (cinco jugadores, hasta seis pasos, botes, cortes, bloqueos y pases) o parte de las clásicas (bloqueo español,
  Floppy, Hammer…). El motor las lee y las juega: quién termina, desde dónde y con cuánta ventaja. El equipo las aprende entrenando, el rival se acostumbra
  si abusas de una, y puedes pedirlas en los tiempos muertos y en la última posesión. También enseña cómo defendéis al próximo rival y sus emparejamientos.
- **Economía y directiva**: la junta fija la masa salarial y el presupuesto de fichajes con la previsión de ingresos
  (abonos, taquilla según precios y ánimo de la afición, patrocinio, televisión, merchandising, premios y aportación de la
  entidad) y los revisa en verano y en enero. Cuentas mes a mes con previsión de caja, salud económica, sueldos comprometidos,
  precios por tipo de partido con su curva de demanda, campañas, patrocinadores secundarios que se negocian, préstamos,
  peticiones a la junta, primas de equipo y consecuencias si la caja baja de cero. Abonados y asistencia, calibrados con los
  datos reales de la liga.
- **Mercado vivo**: los demás clubes fichan, renuevan y cubren lesiones durante toda la temporada, con rumores en la prensa (con su
  fiabilidad), rivales que se meten en tus negociaciones, cláusulas que pagan otros y jugadores que piden salir. Reglas reales de la ACB:
  20 inscripciones por temporada y cambios entre clubes de la liga hasta el 28 de febrero. Contratos temporales, cesiones, traspasos a
  plazos o con un jugador a cambio.
- **Mercado**: negociación con el agente (sueldo, años, rol prometido, opción «2+1», prima, bonus y cláusula), traspasos
  entre clubes con cláusulas de rescisión, ofertas de otros clubes por tus jugadores, renovaciones, bajas y lista de seguimiento. La junta deja para fichajes la mitad de cada venta.
- **Evolución mensual**: los jugadores crecen hacia su potencial mientras son jóvenes (más si juegan), se estabilizan
  hacia los 26-29 años y luego declinan, primero en lo físico; lo mental madura más tarde. Las partidas largas mantienen la edad, el nivel y el reparto de
  victorias de la liga real.
- **Ojeo**: de los jugadores ajenos solo ves lo que sabes (horquillas de valores o atributos desconocidos). Se aprende
  jugando contra ellos y con ojeadores (hasta 4, con distinto criterio y sueldo) que hacen informes de jugadores o de
  plantillas enteras; si están todos ocupados, los encargos esperan en cola. No afecta al rendimiento real.
- **Cuerpo técnico y entrenamiento**: segundo entrenador, preparador físico y director de cantera con calidad y sueldo;
  plan semanal de entrenamiento día a día (sesión e intensidad) con plantillas propias.
- **Cambio de puesto** con objetivos que se pueden comprobar.
- **Proyecciones que se revisan** según lo que hace cada joven.
- **Agentes con memoria e historias** que vuelven cuando hay motivo.
- **Planificador a tres temporadas** y clubes rivales que fichan según su proyecto, sus huecos y su entrenador.
- **Informe del partido y entrenadores rivales**: dónde se decidió cada partido y qué probar; cada rival juega según su entrenador.
- **Forma física y pretemporada**: el ritmo se gana entrenando y jugando y se pierde parado; se eligen las fechas, la carga,
  los amistosos y un torneo antes de empezar.
- **Instalaciones**: ciudad deportiva, cantera, zona comercial y ampliación del pabellón, con obras que aprueba la junta.
- **Filial en la Liga U**: los segundos equipos de la Liga Endesa juegan la temporada entera (dos fases y final a seis) con sus jugadores reales. Los
  minutos los hacen crecer; hasta cuatro pueden entrenar con el primer equipo e ir convocados sin dejar el filial, y los jóvenes de arriba bajan a coger ritmo.
- **Ojeo de ligas y estadísticas**: ojeadores que ven una liga o competición entera y proponen nombres con sus motivos (`scouting.ts`), y tablas con
  todos los jugadores de cada liga y competición (`lines.ts`, `statsView.ts`).
- **Presión para fichar** (`pressure.ts`): si un club no vende, puedes hacer público tu interés. El jugador compara prestigio, minutos,
  Europa, sueldo y cómo está; puede cerrar la puerta, dejarse querer, pedir salir o plantarse, y su club acaba cediendo o no. Enfría tu
  relación con ese club. Los demás te lo pueden hacer a ti.
- **Fichajes para la próxima temporada** (`futures.ts`): desde enero, sin traspaso con quien acaba contrato; con el resto, traspaso pactado
  para el verano. Los otros clubes también firman a los tuyos que acaban contrato.
- **Cesiones con condiciones** (`loans.ts`): reparto del sueldo, minutos prometidos, pago, opción u obligación de compra y derecho a
  recuperarlo, con seguimiento cada mes y clubes que te piden jugadores.
- **Cantera y cesiones**: juveniles cada verano, Campeonato de España Júnior, subir jugadores al primer equipo y ceder jóvenes.
- Fin de temporada: retiradas, contratos, ascensos y descensos.
- Partidas guardadas en el servidor (SQLite en `/data`).

## Bases de datos y editor

Las bases de datos siguen el formato de `src/data/schema.ts` (`DatabaseFile`). El **editor** (botón «Abrir el editor»
en la pantalla de inicio) hace copias editables de las bases incluidas, que no se modifican, y permite cambiar el nombre,
la temporada, los clubes (nombre, abreviatura, ciudad, color, nivel, aforo), los jugadores (club, puesto, edad, altura,
origen, país, cupo, si es del filial, atributos y potencial en la escala 1–20) y en qué división juega cada club. Hay una base por país. Guarda solo, al momento.
Las bases se exportan e importan en JSON (`.bkball-db.json`) y se guardan en `DATA_DIR/databases/`; también vale copiar
ahí un archivo a mano. Solo se puede jugar con una base que cumpla las reglas (entre 10 y 24 clubes por división, número par, al menos
10 jugadores en cada primer equipo, valores en rango; la Primera FEB es opcional); el editor lista lo que falta. Cada partida copia la base al crearse, así que
editarla después no cambia las partidas existentes. En la pestaña «Revisión de prensa» se aceptan o rechazan, uno a uno, los ajustes de atributos
basados en prensa (`src/data/acb-2026-27/press.ts`: como mucho ±2, al menos tres medios distintos, solo atributos poco visibles). `anonymizeDatabase()` (en `src/data/fictional.ts`) regenera todos
los nombres conservando atributos y plantillas.

## Trabajar con otra IA en la parte gráfica

Lee [AGENTS.md](AGENTS.md). La API está documentada en [docs/API.md](docs/API.md) y la guía visual en [docs/UI.md](docs/UI.md).
`npm run demo` crea una partida de ejemplo con jornadas jugadas para desarrollar la interfaz con datos.

## Instalar en Umbrel

1. En Umbrel, abre la App Store, pulsa los tres puntos y elige **Community App Stores**.
2. Añade la dirección de este repositorio: `https://github.com/Rawd0/bkball-manager`.
3. Instala **BKBALL MANAGER** desde la tienda **BKBALL**. Se abre en el puerto 8742.

Umbrel necesita que el repositorio y la imagen `ghcr.io/rawd0/bkball-manager` sean públicos para poder descargarlos.

## Publicar una versión

1. Cambia el número en `VERSION` y escribe las novedades en `RELEASE_NOTES.md`.
2. Sube los cambios a `main`. La acción **Publicar versión** pasa los tests, construye la imagen (amd64 y arm64),
   la publica en ghcr.io, crea el Release y actualiza la ficha de Umbrel (`bkball-manager/`).
3. En Umbrel aparecerá la actualización.

## Desarrollo

Requiere Node.js 22.5 o superior.

```bash
npm install && (cd web && npm install)
npm run dev              # servidor en http://localhost:8080 (datos en ./data)
npm run dev:web          # interfaz con recarga en caliente en http://localhost:5173
npm test                 # tests del motor, la temporada y la API
npm run build && npm start
npm run sim -- 42        # un partido en consola con la semilla 42
npm run calibrate        # partidos simulados frente a las medias de la ACB (con --liga=feb, ita, ger, fra, gre o tur, las de otra liga)
npm run demo             # partida de ejemplo con 12 jornadas jugadas
```

## Estructura

| Carpeta | Contenido |
| --- | --- |
| `src/engine` | Motor de partido (posesiones, tiro, rebote, cansancio, rotaciones, banquillos), jugadas (`playbook.ts`), pizarra (`board.ts`, compartido con la interfaz), perfiles de jugador (`shape.ts`) y parámetros de calibración |
| `src/game` | Mundo de juego: ligas y sus normas (`leagues.ts`), lo propio de cada país (`countries.ts`), ascensos y descensos (`divisions.ts`), las ligas de los demás países, partido a partido (`abroadLeagues.ts`, `otherLeagues.ts`), los banquillos (`jobs.ts`) y el cambio de país (`relocate.ts`), el filial y la Liga U (`filial.ts`), calendario, playoffs, mercado, finanzas, dinámicas (`dynamics.ts`), prensa (`press.ts`) y fin de temporada |
| `src/data` | Bases de datos: Liga Endesa, Primera FEB, Segunda FEB, filiales de la Liga U, ligas de Italia, Alemania, Francia, Grecia y Turquía y clubes europeos de 2026-27 (cada carpeta con sus fuentes en `SOURCES.md`), ficticia, anónima y registro de bases personalizadas |
| `docs` | API, guía visual |
| `src/server` | API REST (Fastify) y partidas guardadas (SQLite) |
| `src/cli` | Simulador y calibración por consola |
| `web` | Interfaz (React + Vite) |
| `bkball-manager` | Ficha de la app para la tienda de Umbrel |
| `test` | Tests |

## Pendiente (próximas versiones)

- Segundas divisiones de Italia, Alemania, Francia, Grecia y Turquía jugables, como la Primera FEB.
- Tema oscuro y equipaciones de cada club.
