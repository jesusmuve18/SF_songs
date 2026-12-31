# SF_songs

Las canciones y los salmos del Grupo San Francisco (Granada), con sus acordes: https://jesusmuve18.github.io/SF_songs/

Este repositorio contiene tres cosas:

- **La web**: índice con buscador, canciones y salmos con cambio de tono, cejilla y notación, sesiones para tocar una celebración entera, diccionario de acordes y uso sin conexión.
- **El panel de administración**: se abre en el ordenador y sirve para escribir canciones, salmos y acordes, ponerles categorías y publicarlos.
- **El editor de cantorales**: prepara el cancionero para imprimir. Está en el panel y también en la [web](https://jesusmuve18.github.io/SF_songs/cantorales.html).

Está hecho con HTML, CSS y JavaScript, sin dependencias que instalar.

## Empezar

Hace falta [Node.js](https://nodejs.org) 22 o posterior.

```bash
git clone https://github.com/jesusmuve18/SF_songs.git
cd SF_songs
node admin/server.js
```

El panel queda en http://localhost:3456. `./admin/start.sh` hace lo mismo, pero antes descarga los últimos cambios y abre el navegador.

Para ver solo la web basta con `python3 -m http.server`. Abrir los archivos `.html` directamente no funciona.

LuaLaTeX es opcional: con él, el editor de cantorales del panel mide las líneas con exactitud y crea el PDF.

## Añadir o cambiar canciones

- **Desde el panel**, en los editores de canciones y de salmos. El botón de publicar comprueba que todo funciona y lo sube a GitHub; publica todos los cambios que haya en la carpeta.
- **Desde el móvil**, en Configuración → administración, con un token de GitHub. Cada cambio se publica al guardarlo.
- **Los salmos de [Salmosapp](https://github.com/maclecay/Salmosapp)**, con «Traer de maclecay» en el editor de salmos: enseña lo que ha cambiado allí desde la última vez y lo guarda.

Si se cambia el título o el autor de una canción, cambia también su dirección, pero los enlaces, las sesiones y los cantorales que ya la tuvieran la siguen encontrando.

### Cómo se escribe la letra

Los acordes van en la línea de encima de la letra, cada uno sobre su sílaba, en notación latina o americana. Las líneas tienen como máximo 39 caracteres.

```
[Estribillo]
Do          Sol
Esto es la letra,
lam              Fa
la letra de una canción.
[FinEstribillo]
```

| Marca | Para qué sirve |
| --- | --- |
| `[Estribillo]` … `[FinEstribillo]` | Estribillo, en negrita |
| `[Puente]` … `[FinPuente]` | Puente, en cursiva |
| `[Fijo]` … `[FinFijo]` | Trozo que se queda a la vista; puede contener los otros bloques |
| `[Comentario]` … `[FinComentario]` | Notas que no se cantan |
| `[Acordes]`, `[NoAcordes]` | La línea siguiente es, o no es, de acordes, cuando no se reconoce bien |
| `[CambioTono{+2}]` | Desde ahí la canción sube (o baja, con `-`) esos semitonos |

La canción `data/songs/test/prueba-marcas.json` las usa todas. No sale en el índice, pero se abre en `cancion.html?id=prueba-marcas`.

## Cómo está organizado

| Carpeta | Contenido |
| --- | --- |
| `data/songs/`, `data/salmos/` | Una canción o un salmo por archivo. Es lo que se edita |
| `data/salmos-origen.json` | Cómo estaban los salmos de Salmosapp la última vez que se trajeron: no se toca a mano |
| `data/sections.json`, `data/chords.json` | Secciones del índice y diagramas de los acordes |
| `data/*-db.json`, `data/db.json`, `data/cantoral-medidas.json` | Se generan a partir de lo anterior: no se tocan a mano |
| `javascript/`, `styles/` | La web. En `javascript/modules/` está lo que comparten la web, el panel y los programas |
| `admin/` | El panel y el editor de cantorales (`admin/editor/`) |
| `generador_cantoral/` | Plantillas, tipos de letra y portadas del cantoral |
| `scripts/` | Programas que generan y comprueban |

## Programas

```bash
node scripts/comprobar.mjs        # comprueba que todo funciona (con Chrome, unos 20 segundos)
node scripts/build-db.js          # rehace las bases de datos de canciones
node scripts/build-salmos-db.js   # rehace la de salmos
node scripts/actualizar-salmos.js # qué ha cambiado en Salmosapp (con --aplicar, lo guarda)
node scripts/bump-cache.js        # antes de publicar a mano: renueva las páginas y lo que se guarda sin conexión
node scripts/measure-cantoral.mjs # mide las líneas nuevas con LuaLaTeX
```

Al publicar desde el panel se ejecuta lo necesario. Si se suben canciones de otra forma, GitHub rehace las bases de datos.

## Licencias

- **Código**: [MIT](LICENSE).
- **Canciones del Grupo San Francisco**: [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/deed.es). Se pueden compartir y adaptar citando al grupo, sin uso comercial y con la misma licencia.
- **Canciones y salmos de otros autores**: sus derechos son de sus autores y no se cubren con ninguna de estas licencias.

Más detalles, y cómo pedir que se retire una canción, en [LICENCIA-CANCIONES.md](LICENCIA-CANCIONES.md).

## Para cambiar el código

Los detalles para quien vaya a cambiar el código están en [CLAUDE.md](CLAUDE.md).
