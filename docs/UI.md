# Guía visual de BKBALL MANAGER

La interfaz recuerda al marcador de un pabellón FIBA: una barra superior oscura con cifras ámbar y el botón
**Continuar**, y debajo pantallas de gestión sobrias, con tablas densas. El color de acento es el del club que
dirige el jugador (como una equipación), no un color fijo de la marca.

## Colores (variables CSS en `web/src/styles.css`)

| Variable | Valor | Uso |
| --- | --- | --- |
| `--bg` | `#eef0f2` | Fondo general |
| `--paper` | `#ffffff` | Paneles |
| `--ink` / `--ink-2` | `#1c2633` / `#5a6675` | Texto principal / secundario |
| `--line` | `#d9dee4` | Bordes |
| `--board` / `--board-2` | `#17202b` / `#222e3c` | Marcador superior, botones principales |
| `--amber` | `#ffb547` | Cifras del marcador, Continuar, atributos 16+ |
| `--win` / `--loss` | `#2f7d4f` / `#b4413a` | Victorias, valores buenos / derrotas, alertas |
| `--club` / `--club-ink` | color del club / texto legible encima | Acento: escudo, titulares, pestaña activa |

Usa `clubVars(color)` de `web/src/api.ts` para fijar `--club` y `--club-ink` en un contenedor.

## Tipografía

- **Barlow Condensed** (500–700): títulos, cifras grandes, marcadores, atributos. Recuerda a los dorsales.
- **Barlow** (400–600): texto y tablas.
- Las fuentes van incluidas con `@fontsource` (sin internet). Números con `font-variant-numeric: tabular-nums` en tablas.

## Componentes existentes (`web/src/pages/shared.tsx`)

`PlayerTable` (tabla ordenable de jugadores), `Attr` (atributo 1–20 coloreado: gris < 9, tinta 9–12, verde 13–15, ámbar 16+),
`Condition` (barra de estado físico), `Trend` (flecha de forma), `Morale`, `Gauge` y `TeamStatusPanel` (estado colectivo),
`Knowledge` (barra de conocimiento), `InjuryBadge` (etiqueta de lesionado; `Condition` la usa sola si recibe `injury`),
`Loading`, `useLoad` (carga datos de la API y recarga al cambiar la fecha de juego). En `BoxScore.tsx`: `BoxTable`
(cuadro de un equipo, con punto verde para los que están en pista en directo) y `TeamCompare` (comparativa por filas con barra
a dos colores).

## Pantallas

Partido en directo (`Live.tsx`: marcador, pista 2D animada con modo inmersivo (`LiveCourt.tsx`), jugada a jugada, quinteto y banquillo con cambios, tiempos muertos, táctica, velocidades y avisos del asistente), Buzón (mensajes del club con remitente y decisiones, prensa, semana, próximo partido, estado del equipo, Copa y Europa, junta), Previa del partido, avance de días (panel con calendario semanal), Copa y Europa (grupos, eliminatorias y palmarés), Plantilla, Jugador (con posiciones), Táctica (quinteto, convocatoria, estilo),
Entrenamiento (plan del equipo y planes individuales),
Calendario, Clasificación (tabla, playoffs, líderes), Partido (marcador, estadísticas, jugada a jugada), Mercado,
Finanzas, Club rival, Partidas guardadas y Elegir club. La navegación usa rutas con `#/` (por ejemplo `#/jugador/r12`).

## Reglas

- Texto en español, frases cortas, en el idioma del baloncesto (valoración, rebote ofensivo, pick and roll).
- Botones con el verbo de lo que hacen: «Enviar oferta», «Guardar táctica», «Dar de baja».
- Errores: explican qué pasó y qué hacer, sin disculpas.
- Sin etiquetas en mayúsculas, sin separadores «·» decorativos, sin animaciones de entrada en cada bloque.
- Una sola cosa llamativa por pantalla; el resto, tranquilo.
- Escudos: círculo con el color del club y sus siglas (`Crest` en `shared.tsx`). Nada de logotipos oficiales.
- Competiciones: cada una tiene su color de etiqueta (`.chip.c-EL`, `.c-EC`, `.c-BCL`, `.c-copa`; la liga usa el color del club).
- Atributos de jugadores ajenos: `Attr` ya pinta horquillas (borde discontinuo) y desconocidos («?»). No muestres nunca
  la moral ni la relación con el entrenador de jugadores que no son del usuario.
- Clubes extranjeros: se muestran con nombre y escudo genérico, sin enlace (`ClubLink`).
- Móvil: la barra superior se reduce a fecha + Continuar y el menú se abre con ☰.
