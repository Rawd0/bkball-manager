# BKBALL MANAGER — Fase 0: prototipo del motor de partido

Motor de simulación de baloncesto posesión a posesión, en TypeScript puro y sin dependencias de interfaz.
Con la misma semilla, el mismo partido.

## Requisitos

Node.js 20 o superior.

```bash
npm install
npm run sim              # simula un partido con play-by-play y estadísticas
npm run sim -- 42        # mismo partido siempre (semilla 42)
npm run sim -- 42 --sin-pbp
npm run calibrate        # 2.000 partidos de una liga ficticia frente a las medias de la ACB
npm run calibrate -- 5000 7
npm test                 # tests de determinismo y de cuadre de estadísticas
npm run typecheck
```

## Estructura

| Archivo | Qué hace |
| --- | --- |
| `src/engine/types.ts` | Jugadores, atributos (escala interna 1–100), tácticas, estadísticas |
| `src/engine/params.ts` | Todos los parámetros de ajuste del motor (los "mandos" de la calibración) |
| `src/engine/engine.ts` | El motor: jugada, ejecutor, pérdida, faltas, tiro, tapón, rebote, cansancio, rotaciones |
| `src/engine/generator.ts` | Generador procedural de jugadores, equipos y una liga ficticia de 18 equipos |
| `src/engine/rng.ts` | Aleatorio con semilla |
| `src/cli/simulate.ts` | Partido en consola |
| `src/cli/calibrate.ts` | Calibración frente a medias reales |
| `src/cli/targets.ts` | Medias reales por equipo y partido (ACB) |
| `test/engine.test.ts` | Tests |

## Cómo se resuelve una posesión

1. Duración según el ritmo de los dos equipos (o transición tras robo o rebote defensivo).
2. Posible pérdida (manejo e IQ del que lleva el balón frente a robos y presión del rival).
3. Posible falta sin tiro (tiros libres si el equipo está en bonus, a partir de la 5ª falta del cuarto).
4. Elección del sistema según las frecuencias de la táctica y del tipo de tiro (bandeja, poste, media distancia, triple).
5. Elección del ejecutor según el rol de su posición en ese sistema y su atributo de tiro.
6. Falta en el tiro (con posible 2+1), tapón, acierto según atributo de ataque frente a defensa y cansancio.
7. Asistencia o rebote (ofensivo o defensivo según los atributos de los diez en pista).

## Estado de la calibración

Las 15 medias quedan dentro de tolerancia frente a los valores de referencia de la ACB
(puntos, posesiones, tiros, rebotes, asistencias, pérdidas, robos, tapones y faltas).
Eficiencia ofensiva simulada: unos 111 puntos por 100 posesiones. Velocidad: alrededor de 1 ms por partido.

Ojo: los valores de referencia de `targets.ts` aún no están verificados con las tablas oficiales de 2025-26.

## Pendiente para la fase 1

- Verificar las medias con acb.com y euroleaguebasketball.net y añadir la Euroliga como segundo objetivo.
- Minutos objetivo por jugador en la táctica: ahora los titulares juegan unos 32–34 minutos.
- Factor cancha y ajuste de la diferencia final (mediana de 13 puntos, algo alta).
- Tiempos muertos, faltas intencionadas y gestión de finales apretados.
- Defensa en zona y emparejamientos elegidos por el entrenador.
