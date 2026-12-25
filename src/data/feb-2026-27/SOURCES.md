# Fuentes de la base de datos FEB 2026-27

Datos recogidos el 25 de diciembre de 2026 para uso privado.

- Plantillas de Primera FEB (`rosters.csv`, 220 jugadores) y de Segunda FEB (`segunda.csv`, 321 jugadores de los 28 clubes): fichas
  oficiales de la FEB, `https://baloncestoenvivo.feb.es/Equipo.aspx?i=<equipo>`. Traen puesto, nacionalidad, altura, fecha de nacimiento,
  dorsal y si el jugador es de formación. Los nombres de Segunda se han abreviado al nombre y primer apellido. En una docena de fichas
  faltaban la altura o el puesto y se han estimado.
- Estadísticas de la temporada 2026-27 (`stats.csv`): totales tras 12 jornadas de las páginas de cada equipo en proballers.com. Las filas de
  jugadores que ya no están en la plantilla oficial no se usan.
- Clasificación tras la jornada 12 y calendario (fechas de las 34 jornadas): `https://baloncestoenvivo.feb.es/resultados.aspx?g=1&t=2026` y
  `calendario.aspx?g=1&t=2026`.
- Formato, cupos y plazos: Bases de Competición de Primera FEB 2026-27 (feb.es). 18 equipos, 34 jornadas; sube el primero; del 2.º al 9.º, cuartos
  al mejor de cinco (2-2-1) y Final Four en sede única por la otra plaza; bajan los tres últimos. Mínimo de 4 jugadores de formación con
  10 a 12 fichas (5 con 13 a 15), máximo de 2 extracomunitarios, 20 inscripciones por temporada y plazo hasta final de febrero.
- Copa España FEB 2026-27: 32 equipos (los 18 de Primera y 14 de Segunda) a partido único, en casa del de menor categoría; dieciseisavos el 20 y
  21 de octubre, octavos el 17 y 18 de noviembre, cuartos el 15 y 16 de diciembre y Final Four del 22 al 24 de enero.
- Pabellones y aforos: Wikipedia, «2026–27 Primera FEB». Los de Segunda FEB son aproximados.
- Presupuestos de los clubes (1,1 a 3,3 millones de euros): Solobasket, temporada 2025-26.

## Valores de juego (estimaciones propias)

- `level` (tamaño del club: prestigio, afición y dinero), `color` y `strength` (nivel deportivo, en la misma escala que la Liga Endesa).
  `strength` se ajusta simulando la liga hasta que la clasificación se parece a la real tras 12 jornadas.
- Los atributos se calculan igual que los de la Liga Endesa (`src/data/attributes.ts`) con el nivel de su club, más bajo: una estrella de Primera
  FEB vale lo que un jugador de rotación de la Liga Endesa.
- Los jugadores de países con acuerdo de asociación con la Unión Europea (África subsahariana y Caribe, «Cotonou») no ocupan plaza de
  extracomunitario.
- Premios de la Copa España FEB e ingresos de los clubes.
