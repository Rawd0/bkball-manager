# BKBALL MANAGER

Juego de gestión de baloncesto europeo al estilo de Football Manager. Diriges un club de la liga española
como entrenador y director deportivo a la vez. Se juega en el navegador y se aloja en tu propio servidor (Umbrel).

## Qué incluye la versión 0.1 (fase 1)

- Liga española de 18 clubes ficticios a doble vuelta (34 jornadas) y playoffs de los 8 primeros:
  cuartos al mejor de 3, semifinales y final al mejor de 5. Descienden los 2 últimos y suben 2 de segunda.
- Motor de partido posesión a posesión, calibrado con medias de la ACB, con estadísticas completas y jugada a jugada.
- Plantilla y ficha de jugador con 20 atributos en escala 1–20, moral, contrato y proyección.
- Táctica: quinteto inicial, ritmo, selección de tiro, rebote ofensivo, presión defensiva y frecuencia de 6 sistemas de ataque.
- Mercado de agentes libres con ofertas que dependen del prestigio del club, renovaciones y bajas con indemnización.
- Finanzas por jornada: salarios, patrocinadores, televisión y taquilla. Presupuesto salarial fijado por la junta.
- Fin de temporada: desarrollo y declive de jugadores, retiradas, fin de contratos, cantera, nuevos objetivos y destitución.
- Partidas guardadas en el servidor (SQLite en `/data`).

## Instalar en Umbrel

1. En Umbrel, abre la App Store, pulsa los tres puntos y elige **Community App Stores**.
2. Añade la dirección de este repositorio: `https://github.com/Rawd0/bkball-manager`.
3. Instala **BKBALL MANAGER** desde la tienda **BKBALL**. Se abre en el puerto 8742.

Umbrel necesita que el repositorio y la imagen `ghcr.io/rawd0/bkball-manager` sean públicos para poder descargarlos.

## Publicar una versión

1. Cambia el número en `VERSION` y escribe las novedades en `RELEASE_NOTES.md`.
2. Sube los cambios a `main`. La acción **Publicar versión** pasa los tests, construye la imagen (amd64 y arm64),
   la publica en ghcr.io, crea el Release y actualiza la ficha de Umbrel (`bkball-manager/`).
3. En Umbrel aparecerá la actualización.

## Desarrollo

Requiere Node.js 22.5 o superior.

```bash
npm install && (cd web && npm install)
npm run dev              # servidor en http://localhost:8080 (datos en ./data)
npm run dev:web          # interfaz con recarga en caliente en http://localhost:5173
npm test                 # tests del motor, la temporada y la API
npm run build && npm start
npm run sim -- 42        # un partido en consola con la semilla 42
npm run calibrate        # 2.000 partidos frente a las medias de la ACB
```

## Estructura

| Carpeta | Contenido |
| --- | --- |
| `src/engine` | Motor de partido (posesiones, tiro, rebote, cansancio, rotaciones) y parámetros de calibración |
| `src/game` | Mundo de juego: clubes, jugadores, calendario, playoffs, mercado, finanzas y fin de temporada |
| `src/server` | API REST (Fastify) y partidas guardadas (SQLite) |
| `src/cli` | Simulador y calibración por consola |
| `web` | Interfaz (React + Vite) |
| `bkball-manager` | Ficha de la app para la tienda de Umbrel |
| `test` | Tests |

## Pendiente (próximas versiones)

- Competiciones europeas (Euroliga, Eurocup, BCL) y Copa del Rey.
- Cupos de formación y extracomunitarios en las convocatorias.
- Traspasos entre clubes y cláusulas de rescisión.
- Minutos objetivo por jugador, tiempos muertos y gestión de finales.
- Lesiones, entrenamientos, instalaciones, patrocinadores negociables, prestigio y afinidad completos.
- Verificar las medias de calibración con las tablas oficiales de 2025-26.
