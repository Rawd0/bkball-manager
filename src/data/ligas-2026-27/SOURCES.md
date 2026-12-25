# Fuentes de las ligas de Italia, Alemania, Francia, Grecia y Turquía 2026-27

Datos recogidos entre el 24 y el 25 de diciembre de 2026 para uso privado.

- Los clubes que juegan la Euroliga o la Eurocup traen su plantilla y sus números de esas competiciones (`../europe-2026-27/`). Aquí están los
  demás clubes de cada liga, también los de la Basketball Champions League, de los que antes no había ni estadísticas ni nacionalidad.
- `rosters.csv` y `stats.csv`: páginas de cada liga en basketball-reference.com (`/international/<liga>/2027_totals.html` y las de cada club) y,
  para lo que faltaba (nacionalidad, altura, fecha de nacimiento), basketball.realgm.com y easycredit-bbl.de. Las estadísticas son totales de liga
  de las primeras 11 a 14 jornadas. En la liga francesa los tiros de dos intentados se han combinado de dos fuentes. Unas pocas edades y alturas
  no aparecían y se han estimado.
- `formed`: formado en el país donde juega (cuenta para el cupo de nacionales). Es la nacionalidad deportiva o, en Francia y Alemania, la licencia
  de la liga cuando la fuente la da.
- `clubs.csv`: nombres, ciudades y pabellones, de las páginas «2026–27» de Wikipedia de cada liga. Los pabellones de Miconos, Léucade y Ioánina son
  aproximados.
- `segunda.csv`: clubes de las segundas divisiones (Serie A2, ProA, Élite 2, A2 griega y TBL). Solo se usan el nombre, la ciudad y el tamaño: de ahí
  salen los que ascienden. Parte de las listas es de la temporada 2025-26 y la mayoría de los pabellones son aproximados.

## Formato de cada liga

| Liga | Temporada regular | Título | Descenso | Cupo en el juego |
| --- | --- | --- | --- | --- |
| Serie A (Italia) | 16 equipos, 26 de septiembre a 9 de mayo | 8 primeros, todo al mejor de cinco | bajan 2 | 6 italianos |
| Basketball Bundesliga (Alemania) | 18 equipos, 18 de septiembre a 15 de mayo | 6 primeros y play-in del 7.º al 10.º, todo al mejor de cinco | bajan 2 | 6 alemanes |
| Betclic Élite (Francia) | 16 equipos, 25 de septiembre a 9 de mayo | 6 primeros y play-in del 7.º al 10.º; cuartos al mejor de tres, el resto de cinco | baja el 16.º y el 15.º se juega la plaza con los de Élite 2 | 5 formados en Francia y 5 extracomunitarios |
| Liga griega | 14 equipos, 3 de octubre a 18 de abril | 8 primeros; cuartos y semifinales al mejor de tres, final de cinco | baja 1 | 6 griegos |
| Basketbol Süper Ligi (Turquía) | 16 equipos, 26 de septiembre a 9 de mayo | 8 primeros; cuartos al mejor de tres, el resto de cinco | bajan 2 | 5 turcos |

Fuentes: Wikipedia (páginas 2026–27 de cada liga y copa), lnb.fr, easycredit-bbl.de, ran.joyn.de, fcbayern.com, sky.it, oasport.it, sisal.it,
eurohoops.net, parapolitika.gr, beinsports.com.tr, aspor.com.tr, haberler.com, dicodusport.fr, sports.orange.fr, kohenavocats.com y agcm.it.

- AS Monaco no juega la liga francesa 2026-27 por motivos económicos.
- Copa de Italia (Final Eight), Leaders Cup, Copa de Grecia y Copa de Turquía: los ocho primeros de la primera vuelta, a partido único. En Grecia es
  una simplificación (la real tiene rondas previas).
- Copa de Alemania: 1.ª ronda el 12 y 13 de septiembre, octavos el 17 y 18 de octubre, cuartos el 12 y 13 de diciembre y Final Four el 20 y 21 de
  febrero en Múnich. La real empieza con 24 equipos, 6 de ProA; en el juego los cuatro peores de la Bundesliga juegan la primera ronda.
- Supercopas: Italia (19 y 20 de septiembre en Tortona: Tortona-Venezia y Milano-Virtus), Francia (19 y 20 de septiembre en Roland Garros: Roanne-ASVEL
  y Paris-Nanterre), Grecia (26 y 27 de septiembre en Peristeri; los cruces Olympiacos-AEK y Panathinaikos-PAOK son supuestos) y Turquía (Copa del
  Presidente, Fenerbahçe-Besiktas; en el juego, el sábado anterior a la liga). Alemania no tiene.
- Los cupos son una simplificación de los de cada liga: nacionales mínimos en la convocatoria de liga y copa y, en Francia, máximo de
  extracomunitarios. En las demás el límite de extranjeros ya lo pone el mínimo de nacionales.

## Valores de juego (estimaciones propias)

- `level` (tamaño del club: prestigio, afición y dinero) y `color`.
- `strength` (nivel deportivo, en la misma escala que la Liga Endesa): se ajusta simulando cada liga hasta que los márgenes medios de cada club se
  parecen a los reales a 25 de diciembre de 2026. Para reducir el ruido de un tercio de temporada se apunta al 75 % del margen real.
- Estilo de cada liga (acierto, ritmo, pérdidas, faltas…): ajustado para que las medias por partido salgan como las reales (`src/game/leagues.ts`).
- Los atributos de los jugadores se calculan como en la Liga Endesa (`src/data/attributes.ts`).
- Fuera de España la liga de filiales es una «Liga U22» con el formato de la Liga U; no copia a la de ningún país.
- Dinero de las competiciones, televisión, salarios mínimos y presupuestos.
