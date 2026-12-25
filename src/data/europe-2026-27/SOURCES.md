# Fuentes de las plantillas europeas 2026-27

Datos recogidos el 18 de diciembre de 2026 para uso privado. Los atributos NO vienen de ninguna fuente: se calculan con
`src/data/europeReal.ts`, igual que en la Liga Endesa (posición, altura, edad, nivel del club y estadísticas de la temporada).

- `euroleague.csv`: plantillas de la Euroliga 2026-27 (API pública de la Euroleague, `api-live.euroleague.net`, temporada E2026,
  personas por club). Columnas: código del club, nombre («APELLIDO, NOMBRE»), posición (Guard/Forward/Center), país, altura,
  fecha de nacimiento, dorsal y fecha de salida si ya dejó el club (esos se descartan).
- `eurocup.csv`: lo mismo para la Eurocup 2026-27 (temporada U2026).
- `euroleague-stats.csv` y `eurocup-stats.csv`: medias por partido de la temporada en curso (misma API, estadísticas tradicionales).
  Faltan unos pocos jugadores que no se pudieron leer; sin estadísticas, sus atributos salen solo de posición, altura, edad y club.
- `bcl.csv`: plantillas de la Basketball Champions League 2026-27 (páginas de equipo de scoutbasketball.com). Columnas: club,
  nombre, posición (PG/SG/G/SF/F/PF/C), altura y año de nacimiento. Esta fuente **no da la nacionalidad**: se aproxima
  (estadounidense si el nombre de pila es típicamente estadounidense; si no, del país del club), así que puede haber errores. Los clubes de Italia,
  Alemania, Francia, Grecia y Turquía ya no la usan: su plantilla sale de su liga (`../ligas-2026-27/`), con nacionalidad y estadísticas.

Notas:
- Los clubes españoles se excluyen (ya están en la Liga Endesa). Un jugador que figura en dos competiciones se queda en la de
  más nivel (Euroliga > Eurocup > BCL).
- Las posiciones genéricas se concretan por altura (Guard: base hasta 1,91 m; Forward: alero hasta 2,02 m).
- De plantillas muy largas se toman como máximo 15 jugadores (los que más minutos juegan). Si un club tiene menos de 13,
  se completa con jugadores generados.
- AS Monaco no está en las competiciones de 2026-27: su plantilla sigue siendo generada.
- Solo la base de datos real usa estas plantillas; la ficticia sigue generando a los jugadores de los clubes extranjeros.
