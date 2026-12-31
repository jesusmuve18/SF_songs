/**
 * Pasos del tutorial de la web (los reproduce javascript/tutorial.js): { title, text, tips?, page, data?, ready, play(t) }.
 *   page    la página en la que ocurre, recién abierta; data: sus datos de prácticas (localStorage)
 *   ready   lo que tiene que verse para empezar
 *   isTour  solo señala cosas, no hay nada que probar
 *   play    la demostración. Los destinos son selectores, o funciones que reciben el documento de la página
 */
const song = (id, titulo) => ({ titulo, autor: 'Grupo San Francisco', href: `./cancion.html?id=${id}` });
const SONGS = [
    song('misericordiosos-como-dios_grupo-san-francisco', 'Misericordiosos como Dios'),
    song('en-ti-brillamos-senor_grupo-san-francisco', 'En ti brillamos, Señor'),
    song('ubuntu_grupo-san-francisco', 'Ubuntu'),
];
const SESSION = { sesiones: [['Misa del domingo', ...SONGS]] };
const SONG_PAGE = { page: SONGS[0].href, ready: '#song-body b[data-chord-key]' };
const TOOLS = '#song-tools-btn';

const withText = (sel, text) => (doc) => [...doc.querySelectorAll(sel)].find((node) => node.textContent.trim() === text);
const card = (title) => (doc) => [...doc.querySelectorAll('.config-card')].find((node) => node.querySelector('h2')?.textContent === title);

export const CHAPTERS = [
    {
        title: 'Encontrar canciones',
        steps: [
            {
                title: 'Bienvenida',
                text: 'Esta visita enseña la web de verdad, pero con datos de prácticas: no cambia tus sesiones ni tus ajustes.',
                tips: ['En los pasos siguientes, «Pruébalo tú» espera a que hagas cada cosa.'],
                page: './index.html', ready: '.dove-card', isTour: true,
                async play(t) {
                    await t.point('.dove-card-wide', 'En el Índice están todas las canciones.');
                    await t.point('.dove-card-left', 'En Salmos, el de cada domingo y fiesta.');
                    await t.point('.dove-card-right', 'En Sesiones preparas las canciones de cada misa.');
                    await t.point('.icon-btn[href="./acordes.html"]', 'Y aquí, cómo se pone cada acorde.');
                    await t.point('#bloque-recientes', 'Aquí salen las últimas que has abierto.');
                },
            },
            {
                title: 'Buscar una canción',
                text: 'Escribe parte del título, el autor o un trozo de la letra. No hace falta poner las tildes.',
                tips: ['En el ordenador puedes escribir directamente, sin pulsar en el buscador.'],
                page: './indice.html', ready: '#indice li',
                async play(t) {
                    await t.type('#buscador', 'misericordiosos', 'Escribe lo que recuerdes.');
                    await t.click('#indice li', 'Pulsa la canción para abrirla.');
                    await t.until('#song-body b[data-chord-key]');
                    await t.point('#song-heading', 'Ya la tienes, con sus acordes.');
                },
            },
            {
                title: 'Secciones y etiquetas',
                text: 'Las secciones separan los discos y los grupos. Las etiquetas sirven para encontrar cantos de un momento de la misa.',
                tips: ['Si marcas varias etiquetas, salen las canciones que las tienen todas.'],
                page: './indice.html', ready: '#indice li',
                async play(t) {
                    await t.click((doc) => doc.querySelectorAll('#indice .not-selected')[1], 'Elige una sección.');
                    await t.click((doc) => doc.querySelector('#indice .not-selected'), 'Con «Todas» vuelven a salir todas.');
                    await t.click('.adv-icon-btn', 'Abre las etiquetas.');
                    await t.click(withText('.tag-pill', 'Gloria'), 'Marca una.');
                    await t.click('#adv-tags-modal .adv-btn-apply', 'Y aplícala.');
                    await t.point('#indice li', 'Solo quedan las que la tienen.');
                },
            },
        ],
    },
    {
        title: 'La canción',
        steps: [
            {
                title: 'Cambiar el tono',
                text: 'Pulsa el tono y elige otro: todos los acordes cambian a la vez. La canción original no se toca.',
                ...SONG_PAGE,
                async play(t) {
                    await t.click('#original-tone', 'Pulsa el tono.');
                    await t.click(withText('.ajuste-tonos button', 'Re'), 'Elige el que te venga bien.');
                    await t.point('#traspose-row', 'Aquí ves cuánto la has cambiado.');
                },
            },
            {
                title: 'Cejilla y ajustes',
                text: 'En los ajustes están el tono, la cejilla y la velocidad. Al poner la cejilla, los acordes cambian para que suene igual.',
                tips: ['«Restablecer» deja la canción como venía.', 'En el móvil, los ajustes se abren también con dos toques de dos dedos.', 'Con el teclado: 1 y 2 para la cejilla, 3 y 4 para el tono.'],
                ...SONG_PAGE,
                async play(t) {
                    await t.click(TOOLS, 'Abre los ajustes.');
                    await t.click('[data-ajuste="cejilla"]', 'Pulsa la cejilla.');
                    await t.click('.ajuste-mastil [data-fret="2"]', 'Toca el traste donde la pones.');
                    await t.click('#inc-capo', 'O sube de uno en uno.');
                    await t.click('[data-ajuste="mas"]', 'En los tres puntos está «Restablecer».');
                    await t.click('#reestablecer', 'Con esto vuelve a estar como al principio.');
                },
            },
            {
                title: 'Ver cómo se pone un acorde',
                text: 'Toca cualquier acorde de la letra y sale su dibujo. Toca fuera para cerrarlo.',
                ...SONG_PAGE,
                async play(t) {
                    await t.click('#song-body b[data-chord-key]', 'Toca un acorde.');
                    await t.point('#chord-popover', 'Los puntos son los dedos.');
                },
            },
            {
                title: 'Versión reducida',
                text: 'Algunas canciones tienen una versión corta, sin repetir estrofas ni acordes. Se cambia en los ajustes.',
                ...SONG_PAGE,
                async play(t) {
                    await t.click(TOOLS, 'Abre los ajustes.');
                    await t.click('#version-toggle', 'Pulsa para pasar de una a otra.');
                    await t.click('#version-toggle', 'Y vuelve a la normal.');
                },
            },
            {
                title: 'Que la letra avance sola',
                text: 'Con las dos manos en la guitarra no puedes mover la página: que baje sola. La pantalla no se apaga mientras avanza.',
                tips: ['Puedes moverla con el dedo: sigue desde donde la dejes.', 'Se recuerda la velocidad de cada canción.', 'En el móvil: dos toques en la letra para empezar; deja dos dedos quietos y muévelos a los lados para la velocidad.', 'Con el teclado: espacio, + y −.'],
                ...SONG_PAGE,
                async play(t) {
                    await t.click('#pauseButton-frame', 'Pulsa y empieza a bajar.');
                    await t.wait(2500);
                    await t.click('#pauseButton-frame', 'Pulsa otra vez para pararla.');
                    await t.click(TOOLS, 'La velocidad está en los ajustes.');
                    await t.click('[data-ajuste="velocidad"]', 'Púlsala.');
                    await t.click('#inc-velocidad', 'Súbela o bájala a tu gusto.');
                },
            },
        ],
    },
    {
        title: 'Sesiones',
        steps: [
            {
                title: 'Crear una sesión',
                text: 'Una sesión es la lista de canciones de una misa, un ensayo o una vigilia, en el orden en que se van a tocar.',
                page: './sesiones.html', ready: '#nueva-sesion',
                async play(t) {
                    await t.click('#nueva-sesion', 'Pulsa + para crear una.');
                    await t.type('.adv-modal input', 'Misa del domingo', 'Ponle un nombre.');
                    await t.click('.adv-modal .adv-btn-apply', 'Y créala.');
                    await t.click('#lista-canciones-add li', 'Toca las canciones que quieras ponerle.');
                    await t.click('#cerrar-add', 'Y pulsa «Hecho».');
                    await t.point('#lista-canciones', 'Ya está.');
                },
            },
            {
                title: 'Añadir canciones',
                text: 'Desde cualquier canción, en los ajustes. Se guarda tal como la tengas puesta, con su tono y su cejilla.',
                tips: ['También desde la sesión: pulsa + y toca las canciones o los salmos que quieras.'],
                ...SONG_PAGE, data: SESSION,
                async play(t) {
                    await t.click(TOOLS, 'Abre los ajustes.');
                    await t.click('[data-ajuste="mas"]', 'Pulsa los tres puntos.');
                    await t.click('[data-action="add-session"]', 'Elige «Añadir a sesión».');
                    await t.click('.add-session-row', 'Y la sesión en la que va.');
                    await t.point('#sf-song-toast', 'Añadida.');
                },
            },
            {
                title: 'Ordenar la sesión',
                text: 'Con el lápiz puedes cambiar el orden, el título y la imagen, y quitar canciones.',
                tips: ['Con el dedo, arrástrala por los puntitos o por el número.'],
                page: './sesiones.html#sesion=0', data: SESSION, ready: '#lista-canciones',
                async play(t) {
                    await t.click('#editar-sesion', 'Pulsa el lápiz.');
                    const first = '.cancion-editable:nth-child(1)';
                    const order = () => t.find('#lista-canciones-edit')?.textContent;
                    await t.drag(`${first} .drag-handle`, '.cancion-editable:nth-child(3)', 'Arrástrala hasta su sitio.', { at: 0.9, watch: order });
                    await t.click('#guardar-sesion', 'Pulsa la marca para terminar.');
                },
            },
            {
                title: 'Tocar la sesión',
                text: 'Se pasa de una canción a otra sin salir. El tono, la cejilla y la versión que pongas en cada una se recuerdan para la próxima vez.',
                tips: ['En el móvil, desliza el dedo como si pasaras una hoja.', 'En el ordenador, con las flechas del teclado o un pedal.'],
                page: './sesiones.html#sesion=0', data: SESSION, ready: '.empezar-sesion',
                async play(t) {
                    await t.click('.empezar-sesion', 'Pulsa el play para empezar.');
                    await t.until('.sesion-flecha');
                    await t.click('.sesion-flecha:last-of-type', 'Pasa a la siguiente.');
                    await t.click('button.sesion-hoja', 'O pulsa el título para ver la lista.');
                    await t.click('.sesion-opcion:last-child', 'Y salta a la que quieras.');
                },
            },
            {
                title: 'Compartir la sesión',
                text: 'Manda un enlace con la lista: a quien lo abra se le guarda igual, con los mismos tonos y cejillas. Si después cambias algo, vuelve a mandarlo.',
                page: './sesiones.html#sesion=0', data: SESSION, ready: '.sesion-more-btn', isTour: true,
                async play(t) {
                    await t.click('.sesion-more-btn', 'Pulsa los tres puntos.');
                    await t.point('#compartir-sesion', 'Desde aquí mandas el enlace.');
                },
            },
        ],
    },
    {
        title: 'Lo demás',
        steps: [
            {
                title: 'Diccionario de acordes',
                text: 'Busca cualquier acorde para ver cómo se pone. Si hay varias posiciones, están todas.',
                page: './acordes.html', ready: '.acorde-card',
                async play(t) {
                    await t.type('#buscador-acordes', 'Lam7', 'Escribe el acorde.');
                    await t.click('.acorde-card', 'Púlsalo para verlo en grande.');
                    await t.click('#acorde-modal-close', 'Y ciérralo.');
                },
            },
            {
                title: 'A tu gusto',
                text: 'En Configuración eliges el tema claro u oscuro, cómo se escriben los acordes (Do o C) y su color.',
                page: './config.html', ready: '#cifrado-switch',
                async play(t) {
                    await t.click('[data-theme-choice="dark"]', 'Elige el tema.');
                    await t.click('#cifrado-switch', 'Cambia de Do a C.');
                    await t.click('.color-swatch[data-color="#2563eb"]', 'Elige el color de los acordes.');
                    await t.point('#vista-previa', 'Aquí ves cómo queda.');
                },
            },
            {
                title: 'Sin internet y copia de seguridad',
                text: 'Después de la primera visita funciona sin cobertura. Tus sesiones solo están en este dispositivo: guarda una copia de vez en cuando.',
                tips: ['Todo lo demás, como la mesa de sonido, está explicado en «Acerca de».'],
                page: './config.html', ready: '#cifrado-switch', isTour: true,
                async play(t) {
                    await t.point(card('Sin conexión'), 'Aquí ves si ya está todo guardado, y puedes instalarla.');
                    await t.point(card('Copia de seguridad'), 'Guarda tus sesiones en un archivo, o recupéralas.');
                    await t.point(card('Cantorales'), 'Y aquí puedes hacer tu propio cantoral para imprimir.');
                },
            },
        ],
    },
];
