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
