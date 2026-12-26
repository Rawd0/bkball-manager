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

## Euroliga desde 2027-28 (`EL_2027` en `src/data/europe.ts`)

Consultado el 26 de diciembre de 2026.

**Oficial** (junta de la ECA del 14 de diciembre de 2026): 24 equipos en dos conferencias; ida y vuelta con los rivales de la propia y un partido con cada
uno de la otra (34 jornadas); play-in de seis, del 7.º al 12.º, por las dos últimas plazas de los playoffs; empieza el 23 de septiembre de 2027 y la Final Four es el
19 y el 21 de mayo de 2028. La Eurocup empieza el 28 de septiembre y acaba el 28 de abril. Los clubes se deciden a principios de 2027.

- https://www.eurohoops.net/en/euroleague/2049732/euroleague-confirms-24-team-format-for-2027-28-eyes-january-return-to-israel/
- https://www.gigantes.com/euroliga/junta-directiva-aprueba-formato-competicion-para-la-temporada-2027-28/
- https://www.talkbasket.net/234063-euroleague-approves-24-team-expansion-for-2027-28-season
- https://basketnews.com/news-261241-euroleague-confirms-new-format-for-2027-28-makes-major-decision-on-israel.html

**Según la prensa, sin confirmar:** la clasificación única, el cuadro del play-in (7.º-8.º; 9.º-12.º y 10.º-11.º), el reparto geográfico de las conferencias, las plazas para los
dos finalistas de la Eurocup y las invitaciones, y los clubes: los doce accionistas (Efes, Barça, Baskonia, Bayern, Fenerbahçe, ASVEL, Maccabi, Milano, Olympiacos, Panathinaikos,
Real Madrid y Žalgiris), las franquicias nuevas (Valencia, Paris y Dubai como favoritas; Hapoel Tel Aviv, PAOK y Maxima Roma, sin acuerdo cerrado) y las licencias de varios
años (Partizan, Estrella Roja y Virtus). Cuando la ECA los apruebe, basta con cambiar las listas de `EL_2027`.

- https://www.eurohoops.net/en/euroleague/2043071/euroleague-outlines-new-24-team-format-for-2027-28/
- https://basketnews.com/news-260526-euroleague-2027-28-teams-conferences-new-format-explained.html
- https://www.talkbasket.net/231065-euroleague-plans-24-team-two-conference-format-for-2027-28
- https://www.talkbasket.net/234192-euroleague-franchise-status-three-frontrunners
- https://www.eurohoops.net/en/euroleague/2001586/euroleague-expanding-to-24-teams-with-21-franchises/
- https://www.gasteizhoy.com/nuevo-formato-euroliga-2027-2028-baskonia/

**Decisiones del juego**, donde no hay nada publicado: las licencias duran tres temporadas y las siguientes son para los tres mejores clasificados sin franquicia; un invitado
repite si acaba entre los doce primeros y es el mejor de los que no tienen plaza fija; el pabellón de menos de 10.000 asientos necesita una exención, más fácil cuanto
más grande es el club; y las conferencias se cortan de oeste a este sin separar a dos clubes de la misma ciudad.
