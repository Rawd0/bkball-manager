# Fuentes de la base de datos ACB 2026-27

Datos recogidos el 17 de diciembre de 2026 para uso privado.

- Plantillas (nombre, posición, nacionalidad, altura, edad, dorsal): páginas de plantilla de cada club en acb.com
  (`https://acb.com/es/liga/equipos/<club>/plantilla`). Algunas eran copias de finales de octubre de 2026.
- Estadísticas por partido de la temporada 2026-27: páginas de estadísticas de cada club en acb.com
  (`https://acb.com/es/liga/equipos/<club>/estadisticas`). Muchas son de 1 a 5 jornadas, por eso pesan poco en los atributos.
- Clasificación tras la jornada 12: `https://acb.com/es/liga/clasificacion`.
- Aforos, colores y nivel de cada club: valores aproximados para el juego.

Los atributos NO vienen de ninguna fuente: se calculan con `src/data/realDatabase.ts`
(base por posición, altura, edad y nivel del club + estadísticas con poco peso).

## Competiciones europeas 2026-27 (`src/data/europe.ts`)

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

## Ajustes de prensa (v0.21)

Propuestas en `press.ts`, con todas las fuentes enlazadas. Se revisan a mano en el editor; ninguna se aplica a las bases incluidas.
Consultadas en diciembre de 2026: realmadrid.com (premios al mejor defensor de la Liga Endesa 2023-24 a 2025-26),
euroleaguebasketball.net y eurohoops.net (mejor defensor de la Euroliga), unicajabaloncesto.com, valenciabasket.com,
lapatilla.com (EFE), esdiario.com, es.soccerway.com, menorca.info, diretta.it y ui1.es.
