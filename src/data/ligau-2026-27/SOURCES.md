# Fuentes de los filiales de la Liga U 2026-27

Datos recogidos el 25 de diciembre de 2026 para uso privado.

- Plantillas (`rosters.csv`, 234 jugadores de los 14 equipos): fichas oficiales de la FEB, `https://baloncestoenvivo.feb.es/Equipo.aspx?i=<equipo>`
  (Real Madrid 1009917, Barça Atlètic 1009145, Burgos Grupo de Santiago 1009590, Casademont Zaragoza 1008629, Fundación CB Canarias 1009916,
  Valencia Basket 1009833, Bàsquet Girona 1009059, Kids&Us Manresa 1010500, Joventut Badalona 1009175, Amara Lleida 1009143, Euskaltax Bilbao
  Basket 1009080, UCAM Murcia Juver 1009930, Unicaja Alhaurín de la Torre 1009135 y Obradoiro C.A.B. 1009924). Traen nacionalidad, fecha de
  nacimiento y si el jugador es de formación.
- **Solo están los que cumplen 16 años o más en 2026.** Los nacidos en 2011 o después se han dejado fuera a propósito. Los clubes que se quedan
  cortos completan el equipo con juveniles inventados.
- Partidos, minutos, puntos y valoración de cada jugador: rankings de la Liga U en `baloncestoenvivo.feb.es` (fase g=74).
- Puestos, alturas, resultados de la primera fase (`results.csv`, 84 partidos) y máximos anotadores: `https://scoutbasketball.com/competition/spain-liga-u22`,
  solo lo que se ve sin registrarse. A los que les faltaba el puesto o la altura se les ha estimado por sus estadísticas.
- `first`: nombre del jugador en la plantilla del primer equipo cuando ya está en ella (27 casos). Esos siguen en el primer equipo y bajan a jugar.
- Formato y fechas: realmadrid.com (1 de septiembre de 2026), basquetgirona.com (21 de julio de 2026) y las normas de la Liga U en acb.com. Dos grupos
  de siete a doble vuelta del 25 de septiembre al 19 de diciembre; cruces A5–B3 y A6–B2 el 23 de diciembre (el primero del B sube y el último
  del A baja); segunda fase del 4 de enero al 17 de abril, desde cero; cruces A5–B2 y B1–A6, y final a seis del 13 al 16 de mayo.

## Valores de juego (estimaciones propias)

- `strength` sale de la diferencia de puntos de cada equipo en la primera fase, corregida por la de sus rivales. `offset` ajusta el nivel de los
  jugadores del equipo para que, simulando la fase muchas veces con los del primer equipo que bajan, la clasificación se parezca a la real.
- El nivel de cada jugador sale de su edad, sus minutos y su valoración dentro de su equipo; el techo, de lo joven que es para lo que juega.
  A los menores de edad solo se les ponen rasgos de carácter buenos.
- Los clubes que no tienen equipo en la Liga U real (Andorra, Baskonia, Breogán y Coruña, y los de Primera FEB) solo entran si los
  entrena el usuario, con un filial inventado.
