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
