# Fuentes de la base de datos ACB 2026-27

Datos recogidos el 17 de diciembre de 2026 para uso privado.

- Plantillas (nombre, posición, nacionalidad, altura, edad, dorsal): páginas de plantilla de cada club en acb.com
  (`https://acb.com/es/liga/equipos/<club>/plantilla`). Algunas eran copias de finales de octubre de 2026.
- Licencia de cada jugador (`license`: `JFL` de formación, `EUR` comunitario, `FIBA` FIBA Europa, `COT` Cotonou, `EXT` extracomunitario): las mismas páginas,
  consultadas el 31 de diciembre de 2026. Los JFL coinciden con la lista de cupos de Gigantes del Basket (13 de agosto de 2026). Los que ficharon después de la
  copia de la página se han mirado en su ficha de acb.com (Radicevic, Apic, Sangare); Adams, Dibba, Weidemann, Delgado, Bamba y los canteranos españoles, por su
  nacionalidad. Al partido van como mucho dos `EXT`; los `COT` y `FIBA` no ocupan esa plaza. `formed` es el país donde se formó, si no es el suyo.
- Estadísticas por partido de la temporada 2026-27 (`stats.csv`, solo para poner al día partidas antiguas): páginas de estadísticas de cada club en acb.com
  (`https://acb.com/es/liga/equipos/<club>/estadisticas`). Muchas son de 1 a 5 jornadas, por eso pesan poco en los atributos.
- Clasificación tras la jornada 12: `https://acb.com/es/liga/clasificacion`.
- Aforos, colores y nivel de cada club: valores aproximados para el juego.

## Estadísticas de cinco temporadas (v0.24, `history.csv`)

Totales por jugador y temporada de la Liga Endesa, de 2022-23 a 2026-27 (737 filas, 283 jugadores de las plantillas y los de clubes
europeos que pasaron por la liga). Recogidas el 24 de diciembre de 2026, tras la jornada 13, de las páginas de estadísticas de acb.com.
Columnas: partidos, minutos, puntos, triples, tiros de dos y libres (anotados y lanzados), rebotes, asistencias, robos, pérdidas,
tapones, mates, faltas cometidas y recibidas, y valoración. Las medias por equipo que usa `npm run calibrate` salen de la misma web
(`src/cli/targets.ts`).

## De las estadísticas a los atributos (v0.24, `src/data/attributes.ts`)

Los atributos NO vienen de ninguna fuente: se calculan. Cada uno sale de lo que el jugador hace en pista, por 40 minutos y con la
temporada actual pesando más (tiro de tres por su porcentaje y volumen, tapones por tapones, etc.). Con pocos minutos la cifra se
acerca a lo normal en su puesto. Lo que no se ve en las estadísticas (defensa, físico, IQ) sale del puesto, la altura, la edad y la
confianza del entrenador. El conjunto se ajusta al nivel del jugador. De ahí salen también sus tendencias: cuánto tira, cuántos triples
y cuántas faltas saca. La columna `strength` de `clubs.csv` es el nivel deportivo de cada club, ajustado simulando ligas hasta que la
clasificación media se parece a la real tras 13 jornadas; `level` sigue marcando el tamaño del club (prestigio y economía).

Las plantillas son las del 17 de diciembre: por ejemplo, Marcelinho Huertas ya no está en La Laguna Tenerife (se fue a Dubái en
noviembre de 2026, según Diario de Avisos) y aparece en Dubai Basketball.

## Competiciones europeas 2026-27 (`src/data/europe.ts`)

El formato de la Euroliga desde 2027-28 está en `../europe-2026-27/SOURCES.md`.

- Euroliga: 20 participantes según Flashscore («Todo lo que tienes que saber sobre la Euroliga 2026-2027») y calendario oficial
  (fase regular del 24 de septiembre al 16 de abril, play-in, cuartos al mejor de 5 y Final Four en Abu Dabi del 28 al 30 de mayo).
- Eurocup: grupos del sorteo de julio de 2026 (Eurohoops, «EuroCup draw sets the 2026-27 regular season groups»).
- Basketball Champions League: grupos del sorteo (Eurohoops y FIBA); ganadores de la fase previa: Salon Vilpas y RASTA Vechta.
- Copa del Rey 2027: Roig Arena de Valencia, del 18 al 21 de febrero.
- Cupos de la Liga Endesa: mínimo de 4 jugadores de formación en la convocatoria y máximo de 2 extracomunitarios.
  La base de datos no indica pasaportes: a partir del tercer extracomunitario de cada plantilla se supone pasaporte comunitario
  o Cotonou, y como «formación» solo cuentan los jugadores españoles (algunos formados en España con otra nacionalidad no figuran).
- Los clubes extranjeros llevan su nombre real y, desde la versión 0.11.0, su plantilla real 2026-27 (ver `../europe-2026-27/SOURCES.md`).
  Su nivel sigue siendo un valor de juego.

## Primera FEB 2026-27

Los 18 equipos inscritos según la FEB (julio de 2026), recogidos de la prensa: El Debate (Córdoba), 8 de junio de 2026, «Los 17 rivales del Coto Córdoba en la Primera FEB»; Menorca.info, 23 de julio de 2026. El nivel de cada club es una estimación propia (los descendidos de la ACB, Estudiantes y Palencia, arriba; los recién ascendidos, abajo).

## Salarios (v0.19)

Curva de sueldos y masas salariales calibradas con: Eurohoops, «The Top 10 EuroLeague salaries of 2026-27» (15/09/2026); Talkbasket, récords de contratos de la Euroliga (09/2025); Ara, presupuesto del Real Madrid 2026-27 (44,4 M€ brutos en jugadores y técnicos); encuestas de salarios de la ACB (josecolorado.com). Duraciones reales comprobadas: Pradilla (Real Madrid, 5 temporadas; Ara), Reuvers (Valencia, hasta 2027-28; acb.com), Kalinoski (Unicaja, hasta 2027; Flashscore), Omari Moore (Valencia, hasta 2027; Official Press). El resto de duraciones se estiman por edad.

## Economía de los clubes (v0.27)

- Abonados: 107.460 entre los 18 clubes en la temporada 2025-26, 5.970 de media (comunicado de la acb recogido por Lanza Digital y
  Teleprensa, octubre de 2025); Valencia Basket, más de 10.800 (Solobasket). En el juego: unos 106.600 al empezar.
- Asistencia: 2.268.020 espectadores en 2025-26, 6.936 por partido (Wikipedia, «2025–26 ACB season»). En el juego: unos 6.900.
  Euroliga: Baskonia, 9.485 de media; el pabellón del Real Madrid al 65 % y el Palau al 82 % (Gasteiz Hoy, temporada 2024-25).
- Reparto de los ingresos: taquilla y abonos 24-25 %, televisión 7-10 %, publicidad y comercialización alrededor del 40 %, según el
  informe del Consejo Superior de Deportes citado en un trabajo académico (core.ac.uk/download/521879781.pdf). El mismo trabajo recoge
  las pérdidas de los grandes que cubre su entidad: Real Madrid y Barcelona, más de 25 M€ al año; Valencia Basket, unos 13,5 M€.
- Los precios de las entradas, los patrocinadores secundarios (marcas inventadas) y los préstamos son valores de juego.

## Reglas del mercado (v0.25)

Normas Internas de la ACB 2023/24 (acb.com, transparencia), arts. 15 y 17: hasta 20 jugadores inscritos por temporada (los de la
cantera propia no cuentan), cambios de club dentro de la liga solo si la baja es anterior al 28 de febrero, y una última inscripción
antes de los playoffs. El acta de la Asamblea General del 25 de marzo de 2024 confirma el máximo de 20.

## Ajustes de prensa (v0.21)

Propuestas en `press.ts`, con todas las fuentes enlazadas. Se revisan a mano en el editor; ninguna se aplica a las bases incluidas.
Consultadas en diciembre de 2026: realmadrid.com (premios al mejor defensor de la Liga Endesa 2023-24 a 2025-26),
euroleaguebasketball.net y eurohoops.net (mejor defensor de la Euroliga), unicajabaloncesto.com, valenciabasket.com,
lapatilla.com (EFE), esdiario.com, es.soccerway.com, menorca.info, diretta.it y ui1.es.

## Partidas largas (v0.29)

Referencias para que la liga siga pareciéndose a la real con el paso de las temporadas:

- Edad media de las 18 plantillas al empezar: 27,5 años (`rosters.csv`).
- Los últimos ganan entre 6 y 11 partidos: Coruña 7-27, Granada 9-25 y Bilbao 11-23 en 2024-25 (Wikipedia, «2024–25 ACB season»); Granada 6-28, Andorra y
  Gran Canaria 10-24 en 2025-26 (basketball-reference.com, «Spain Liga ACB»).
- En `history.csv`, los jugadores que siguen en la liga mantienen su valoración por 30 minutos hasta los 35 años o más: lo que baja son los minutos.

Diez temporadas simuladas sin intervenir:

| | Antes (0.28) | Ahora |
| --- | --- | --- |
| Edad media | de 27,9 a 24,4 | entre 27,2 y 28,6 |
| Victorias del último | de 8 a 2-4 | 7 de media (entre 4 y 10) |
| Nivel medio de los clubes extranjeros | de 69 a 63 | alrededor de 70 |
| Mejor valoración de la liga | hasta 29,5 | entre 18 y 21 casi siempre |

## Reparto por puestos (v0.28)

El simulador se compara con `history.csv` también por puestos. Cifras por 30 minutos, simuladas (cinco vueltas completas) y reales
(jugadores actuales de la liga, temporadas 2022-23 a 2026-27):

| Puesto | Puntos | Asistencias | Rebotes | Pérdidas | Valoración | % de dos |
| --- | --- | --- | --- | --- | --- | --- |
| Base | 13,9 / 13,0 | 5,9 / 4,9 | 2,7 / 3,2 | 2,2 / 2,3 | 15,7 / 14,1 | 52,6 / 51,0 |
| Escolta | 15,0 / 13,9 | 2,9 / 2,6 | 3,1 / 3,5 | 2,0 / 1,8 | 12,8 / 12,5 | 51,1 / 50,9 |
| Alero | 11,7 / 11,3 | 2,0 / 2,0 | 5,0 / 5,2 | 1,5 / 1,4 | 12,1 / 12,5 | 53,7 / 54,2 |
| Ala-pívot | 12,2 / 11,9 | 1,6 / 1,5 | 6,1 / 5,8 | 1,4 / 1,3 | 13,1 / 13,0 | 56,9 / 57,0 |
| Pívot | 14,2 / 14,0 | 1,5 / 1,6 | 8,0 / 7,9 | 1,9 / 1,9 | 17,2 / 18,7 | 60,8 / 62,0 |

Antes de este ajuste los bases anotaban 17,7 y los pívots 11,4: el papel de cada puesto en las jugadas contaba dos veces, porque el uso de cada
jugador ya sale de sus estadísticas. Jugador a jugador (108 con más de 400 minutos reales), la correlación entre sus puntos simulados y los
reales pasa de 0,78 a 0,90, y la de la valoración, de 0,65 a 0,81.

## Club de cada temporada

La columna `club` de `history.csv` (temporadas 2022-23 a 2025-26) sale de las tablas de jugadores de la liga en RealGM, cruzadas por nombre y
partidos jugados: coinciden 449 de 455 filas y las otras seis difieren en un partido. Es el identificador del club en el juego o, si no está,
su nombre.
