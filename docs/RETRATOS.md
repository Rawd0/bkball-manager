# Encargo: retratos de los jugadores

Este documento es el encargo para el agente de imágenes. Léelo junto con [AGENTS.md](../AGENTS.md)
(reglas y flujo de Git) y [docs/API.md](API.md). La parte de la lógica **ya está hecha**: el juego ya sabe buscar,
descargar, asignar y servir retratos; falta poner las imágenes, las fuentes y mostrarlas en más pantallas.

## Qué se pide

Dos cosas independientes. Haz una rama y un pull request para cada una.

1. **Fotos reales** de los jugadores reales de la base de datos (Liga Endesa, Primera y Segunda FEB, las ligas de Italia, Alemania,
   Francia, Grecia y Turquía y los demás clubes europeos), como
   **lista de URLs**, no como imágenes en el repositorio.
2. **Un banco de retratos generados** por ti, de personas que no existen, para los jugadores que no tienen foto
   real: la base ficticia, los jugadores que se generan al randomizar plantillas o rellenar mercados y, sobre todo,
   los canteranos que irán saliendo cada temporada. Hay un banco genérico y otro por equipo con su camiseta.

Además, si te da tiempo (tercer PR, en `web/`): mostrar los retratos en más sitios de la interfaz.

## 1. Fotos reales

**Las fotos no se suben al repositorio.** El repositorio es público y las fotos oficiales tienen derechos de autor
y de imagen. El juego es de uso privado: cada servidor las descarga para sí mismo.

- Lista de jugadores: [docs/retratos/jugadores.csv](retratos/jugadores.csv) (2.512 jugadores: `key;name;club_id;club;competicion;posicion;edad;pais`).
  Se regenera con `npx tsx scripts/retratos-lista.ts` si cambia la base de datos.
- Tu entrega: rellenar [src/data/photos/sources.csv](../src/data/photos/sources.csv), separado por `;`, con cabecera
  `key;name;club;url;source`:
  - `key`: la de `jugadores.csv`, tal cual (no la inventes: es el nombre en minúsculas, sin tildes y con guiones).
  - `name`, `club`: para que se pueda revisar a mano.
  - `url`: enlace **https** directo a la imagen (no a la página), JPG, PNG o WebP, de menos de 2 MB. Mejor de frente,
    de cabeza y hombros, de la temporada 2026-27.
  - `source`: de dónde sale (`acb.com`, `euroleaguebasketball.net`, `championsleague.basketball`…).
- Fuentes preferidas: las fichas oficiales de cada competición (acb.com para la Liga Endesa,
  euroleaguebasketball.net para Euroliga y Eurocup, championsleague.basketball para la BCL, baloncestoenvivo.feb.es para la
  Primera y la Segunda FEB; esos 541 jugadores son nuevos en la 0.30 y los de los filiales, con competición `Liga U`,
  en la 0.31; aún no tienen foto). Los 545 de las ligas de fuera que no juegan en Europa son nuevos en la 0.32 (competición `Serie A`,
  `Basketball Bundesliga`, `Betclic Élite`, `Greek Basketball League` y `Basketbol Süper Ligi`): sus fichas oficiales están en legabasket.it,
  easycredit-bbl.de, lnb.fr, esake.gr y bsl.org.tr. Si un jugador no tiene
  foto clara, **no lo pongas**: el juego usará un retrato del banco. **No busques fotos de menores de 18 años**: por eso no
  salen en la lista; se quedan con el retrato generado de su club.
- Comprueba cada URL (que responde 200 y es una imagen). Si una fuente bloquea descargas automáticas, no la uses.
- Cómo funciona en el juego (ya hecho):
  - Al arrancar, el servidor descarga en segundo plano las que falten a `DATA_DIR/portraits/real/<key>.<ext>`
    (de 4 en 4, con 15 s de límite, y nunca vuelve a bajar las que ya tiene).
  - `POST /api/portraits/fetch` las descarga a mano; `GET /api/portraits/status` dice cuántas hay.
  - Solo se usan con la base de datos real, y mandan sobre el banco generado.
  - Las de cuerpo entero o medio cuerpo se acercan a la cara según su `source` (`ZOOM` en `src/server/portraits.ts`): la dirección lleva `#z=2` y
    `PlayerAvatar` la aplica. Una fuente nueva con otro encuadre necesita su valor.

## 2. Banco de retratos generados

Imágenes **generadas por ti**, de personas que **no existen**. Nunca uses como referencia la foto de un jugador real
ni hagas parecidos reconocibles. Estas sí van al repositorio, en `assets/portraits/generated/`.

### Estructura

```
assets/portraits/generated/
  manifest.json
  generic/0001.webp …           banco genérico (camiseta de entrenamiento neutra)
  clubs/<club_id>/0001.webp …   banco de cada club (con su camiseta), para su cantera
```

`manifest.json`:

```json
{
  "version": 2,
  "items": [
    { "file": "generic/0001.webp", "club": null, "age": "adulto", "build": "interior", "years": [27, 34], "skin": "clara", "hair": "rubio" },
    { "file": "clubs/uni/0001.webp", "club": "uni", "age": "joven", "build": "exterior", "years": [15, 24], "skin": "media", "hair": "afro" }
  ]
}
```

- `file`: ruta relativa a `assets/portraits/generated/`.
- `club`: `null` en el banco genérico; el `club_id` de [docs/retratos/equipos.csv](retratos/equipos.csv) en los de club.
- `years`, `skin` y `hair`: **obligatorios**; el juego reparte las caras por ellos.
  - `years`: entre qué años resulta creíble esa cara. Los tramos habituales: `[15, 20]`, `[18, 24]`, `[22, 29]`, `[27, 34]` y `[32, 45]`.
  - `skin`: `clara`, `media` u `oscura`.
  - `hair`: `rubio`, `pelirrojo`, `castaño`, `negro` o `afro` (rizado, afro o trenzas). Las combinaciones válidas son las siete de
    `src/game/looks.ts`: con piel clara, las cuatro primeras; con piel media, `negro` o `afro`; con piel oscura, `afro`.
- `age`: `joven` (aspecto de 18 a 22 años), `adulto` (23 a 31) o `veterano` (32 o más).
- `build`: `exterior` (bases y escoltas: más bajos y ágiles), `alero` o `interior` (ala-pívots y pívots: más altos y
  corpulentos). El juego elige por edad y físico, así que hace falta de todo.

### Cuántos

**Lo que falta ahora mismo, por aspecto, edad y club, está en [retratos/faltan.md](retratos/faltan.md).** Empieza por ahí.

- Banco genérico: **400 como mínimo**. Edades: 35 % jóvenes, 45 % adultos, 20 % veteranos. Físico: 40 % exteriores,
  25 % aleros, 35 % interiores.
- Banco por club: los **18 clubes de la Liga Endesa** (`competicion = Liga Endesa` en `equipos.csv`), **16 por club**,
  casi todos `joven` (son los canteranos que suben). Los de las demás ligas, después: ya se puede dirigir a cualquiera
  (los juveniles inventados llevan nombre de su país).
- Variedad realista del baloncesto europeo: españoles y del resto de Europa (Balcanes, Bálticos, Francia, Italia,
  Grecia, Turquía…), africanos, afroamericanos y latinoamericanos. Distintos peinados, barbas, rasgos y complexiones.
  Nada de caricaturas ni estereotipos. Sin duplicados ni casi duplicados.

### Estilo (igual en todas)

- 512 × 512 px, WebP con calidad ~80, **40 KB como máximo** cada una (el repositorio y la imagen de Docker importan:
  todo el banco debería quedarse por debajo de 30 MB).
- Fotorrealista, de cabeza y hombros, de frente o en tres cuartos, mirada a cámara, expresión neutra o media sonrisa.
- Encuadre constante: los ojos a un 40 % de la altura, la parte de arriba de los hombros a un 85 %.
- Fondo de estudio gris liso (#d9dee3), luz suave y uniforme. Sin texto, marcas de agua, logotipos ni objetos.
- Banco genérico: camiseta de entrenamiento lisa en gris, negro o blanco, **sin logotipos**.
- Banco de club: camiseta de juego con el **color del club** (columna `color` de `equipos.csv`) y blanco o un tono
  oscuro como segundo color. **Sin escudo, patrocinadores, nombres ni marcas** (son marcas registradas); como mucho
  un dorsal.

### Cómo lo usa el juego (ya hecho)

- Cada jugador sin foto real recibe un retrato y se lo queda aunque cambie de club. A los canteranos les toca uno del banco de su club; al
  resto, del genérico. Se elige por el país de origen (cada país tiene su mezcla de aspectos en `src/game/looks.ts`; el nombre no cuenta), la
  edad y el físico, sin repetir en el mismo equipo y empezando por las caras menos usadas.
- En la ficha, «Cambiar retrato» deja elegir otro del banco (nunca una foto real, y solo a quien no la tiene). El elegido a mano ya no cambia
  solo.
- Cuando la edad se aleja más de cuatro años de lo que aparenta la cara, pasa a otra mayor del mismo aspecto.
- Se sirven en `/portraits/generated/<file>`; la API devuelve `portrait` (URL o `null`) en cada fila de jugador.
- Sin `manifest.json` el juego sigue como ahora (silueta).
- `test/portrait-bank.test.ts` comprueba el banco (que existen todos los archivos del manifiesto, que los clubes
  existen, que hay de todas las edades y el tamaño). Tiene que pasar.

## 3. Mostrar los retratos (opcional, en `web/`)

La ficha del jugador ya muestra el retrato si lo hay. Faltaría:

- Avatar pequeño redondo (24–32 px) en las tablas de jugadores (`PlayerTable` en `web/src/pages/shared.tsx`):
  Plantilla, Mercado, Roles y minutos, Cantera.
- En el directo, en «En pista» y en el banquillo; en la previa, en el quinteto.
- En el buzón, junto a los mensajes de un jugador.
- Una sección pequeña (por ejemplo en la pantalla de partidas) con el estado de `GET /api/portraits/status`
  y dos botones: «Descargar fotos» (`POST /api/portraits/fetch`) y «Recargar» (`POST /api/portraits/reload`).
- Si `portrait` es `null`, la silueta de siempre. Con `loading="lazy"` y un fondo mientras carga.

## Criterios de aceptación

- `src/data/photos/sources.csv` válido: solo claves de `jugadores.csv`, URLs https directas que responden con una
  imagen, y ninguna imagen real en el repositorio.
- `assets/portraits/generated/` con el manifiesto y las cantidades de arriba, con el estilo indicado, y sin parecidos
  con personas reales ni logotipos.
- `npm run typecheck && npm test` y `cd web && npm run build` pasan.
- En el PR, una hoja de contactos (una imagen con unos 40 retratos en cuadrícula) del banco genérico y de dos clubes.
