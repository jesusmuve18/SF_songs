/**
 * Pasos del tutorial del editor (los reproduce tutorial-cantoral.mjs). Cada uno explica una función y la enseña en
 * la propia pantalla: { title, text, tips?, extra?, look?, setup?(t), play(t) }.
 *   look      lo que se ilumina durante todo el paso; isTour: solo explica, no hay nada que probar
 *   setup     prepara el cantoral de prácticas, que empieza cada paso recién abierto por la primera canción
 *   play      la demostración. Los destinos son selectores, o funciones si dependen de lo que haya en la página
 */
const kbd = (...names) => names.map((name) => `<kbd>${name}</kbd>`).join(' + ');

// ---------------------------------------------------------------------------
// Destinos del editor
// ---------------------------------------------------------------------------
const menu = (n) => `#menubar .mb-menu:nth-child(${n}) .mb-title`;
const [FILE, EDIT, , GO] = [1, 2, 3, 4].map(menu);
const PAGES = '#wy-spread';
const LINES = '.wy-lc, .wy-lt';
/** Página por la que empiezan las canciones: la primera de las dos que tenga letra. */
const songPage = () => [...document.querySelectorAll('#page-left, #page-right')].find((page) => page.querySelector(LINES));
/** Línea de letra número n (desde 0) de esa página. */
const verse = (n) => () => songPage()?.querySelectorAll(LINES)[n];
const inPage = (sel) => () => document.querySelector(`${PAGES} ${sel}`);
const block = (n, sel = '') => `#composer .cb-block:nth-child(${n}) ${sel}`.trim();
const row = (n, sel = '') => block(1, `.cb-row:nth-child(${n}) ${sel}`.trim());
const checkRow = (ref) => () => document.querySelector(`#composer [data-ref="${ref}"]`)?.closest('label');
const indexCard = (n, sel) => `#composer [data-index]:nth-child(${n}) ${sel}`;
const radio = (value) => () => document.querySelector(`#composer [name="cb-cover"][value="${value}"]`)?.closest('label');

// ---------------------------------------------------------------------------
// Preparativos
// ---------------------------------------------------------------------------
const lineOf = (target) => Number(target().dataset.line);
const unselect = (t) => t.editor.select(-1);

function insertAt(t, n, type) {
    t.editor.select(lineOf(verse(n)));
    t.editor.insert(type);
    unselect(t);
}

function imageAt(t, n) {
    t.editor.insertImage(lineOf(verse(n)));
}

async function openSongs(t, options) {
    await t.editor.openComposer(options);
    await t.until('#composer .cb-tabs');
}

/** Abre el primer apartado, para ver sus canciones. */
async function openFirstBlock(t) {
    await openSongs(t);
    if (!document.querySelector(block(1, '.cb-rows'))) document.querySelector(block(1, '[data-act="fold"]')).click();
}

const isComposerClosed = () => document.querySelector('#composer-modal').classList.contains('hidden');
const blockOrder = () => [...document.querySelectorAll('#composer .cb-block .cb-name')].map((node) => node.value).join('|');
const songOrder = () => [...document.querySelectorAll('#composer .cb-row')].map((node) => node.dataset.slug).join('|');

const SHORTCUTS = [
    ['Insertar', [[['B'], 'línea en blanco'], [['C'], 'salto de columna'], [['P'], 'salto de página'], [['I'], 'imagen'], [['T'], 'texto'], [['N'], 'página'], [['D'], 'debajo'], [['E'], 'encima']]],
    ['Lo seleccionado', [[['↑'], 'subir'], [['↓'], 'bajar'], [['Ctrl', 'clic'], 'elegir varios'], [['Ctrl', 'C'], 'copiar'], [['Ctrl', 'X'], 'cortar'], [['Ctrl', 'V'], 'pegar'], [['Supr'], 'quitar'], [['Esc'], 'soltar'], [['Ctrl', 'Z'], 'deshacer'], [['Ctrl', 'Y'], 'rehacer']]],
    ['Ver y guardar', [[['←'], 'página anterior'], [['→'], 'página siguiente'], [['A'], 'canciones y apartados'], [['Ctrl', 'K'], 'buscar canción'], [['Ctrl', '+'], 'acercar'], [['Ctrl', '−'], 'alejar'], [['Ctrl', '0'], 'ajustar'], [['F'], 'ajustar al alto'], [['W'], 'ajustar al ancho'], [['M'], 'marcas'], [['Ctrl', 'S'], 'guardar']]],
];

export const CHAPTERS = [
    {
        title: 'Empezar',
        steps: [
            {
                title: 'La ventana del editor',
                isTour: true,
                text: 'Ves el cantoral como un libro abierto, igual que quedará impreso. Alrededor están los menús y las herramientas.',
                tips: ['Mientras dure el tutorial verás un cantoral de prácticas. Si tenías uno abierto, vuelve al salir tal como lo dejaste.', 'Deja el ratón sobre cualquier botón para leer qué hace.'],
                async play(t) {
                    await t.point(PAGES, 'Las dos páginas del libro: se edita directamente sobre ellas.');
                    await t.point('#menubar', 'Los menús, con todas las opciones.');
                    await t.point('.mb-doc', 'El nombre del cantoral.');
                    await t.point('.mb-actions', 'Este tutorial, guardar y hacer el PDF.');
                    await t.point('.wy-toolbar-left', 'Lo que se puede insertar en la página.');
                    await t.point('.wy-toolbar-right', 'Canciones, deshacer, blanco y negro, marcas y buscador.');
                    await t.point('.wy-page-indicator', 'La página en la que estás.');
                    await t.point('.wy-zoom', 'El zoom.');
                },
            },
            {
                title: 'Crear un cantoral nuevo',
                text: '«Nuevo» abre una ventana para elegir las canciones, la portada y las opciones. Puedes empezar con todas las canciones y quitar lo que no quieras, o añadir secciones y canciones una a una.',
                tips: ['También está en la pantalla de inicio.', 'Todo lo que elijas se puede cambiar después. El capítulo «La ventana “Canciones y portada”» explica cada opción.'],
                async play(t) {
                    await t.click(FILE, 'Abre el menú Archivo');
                    await t.click('#btn-new', 'Pulsa «Nuevo»');
                    await t.click('#composer [data-act="all"]', 'Empieza con todas las canciones');
                    await t.point('#composer [data-ref="blocks"]', 'Ya lleva sus canciones, repartidas en apartados.');
                    await t.click('#composer [data-tab="cover"]', 'Mira la portada y los textos');
                    await t.point('#btn-apply-composer', '«Crear cantoral» lo abre en el editor.');
                },
            },
            {
                title: 'Abrir un cantoral',
                text: 'Los cantorales se guardan en archivos .cgsf, que llevan dentro todo: letras, maquetación, imágenes y portada. Puedes tenerlos donde quieras y pasárselos a otra persona.',
                tips: ['La pantalla de inicio tiene una lista con los últimos que has abierto o guardado (en Chrome y Edge).', 'También abre archivos .tex y los antiguos .cantoral.', 'Con un archivo de otra persona pide confirmación antes de abrirlo.'],
                async play(t) {
                    await t.click(FILE, 'Abre el menú Archivo');
                    await t.point('#btn-open-file', '«Abrir» te deja elegir el archivo .cgsf en tu ordenador.');
                    t.editor.closeWindows();
                    await t.point('#file-name', 'Su nombre aparece aquí arriba.');
                },
            },
        ],
    },
    {
        title: 'Moverte por el libro',
        steps: [
            {
                title: 'Pasar páginas',
                text: 'Usa las flechas de los lados o las del teclado. También puedes escribir el número de página en la barra de abajo.',
                tips: [`${kbd('←')} ${kbd('→')} páginas anteriores y siguientes.`],
                look: [PAGES],
                async play(t) {
                    await t.click('#btn-next-spread', 'Pasa a las páginas siguientes');
                    await t.key('→', 'También con la flecha del teclado');
                    await t.key('←', 'Vuelve atrás');
                    await t.type('#input-page-jump', '1', 'Ve a la página 1 escribiendo su número');
                },
            },
            {
                title: 'Buscar una canción',
                text: 'Escribe parte del título o su número y elige la canción: el editor va directo a su página. El menú «Ir a» lleva también a la portada, los índices, los apartados y los acordes.',
                tips: [`${kbd('Ctrl', 'K')} abre el buscador.`],
                look: [PAGES],
                async play(t) {
                    const { title } = t.editor.state.songs.at(-2);
                    await t.click('#btn-jump-song', 'Pulsa la lupa');
                    await t.type('#jump-search', title.slice(0, 9).trim(), 'Escribe parte del título');
                    await t.click('#jump-results li', 'Elige la canción');
                    await t.point(inPage('.wy-item.selected'), 'Aquí está.');
                    await t.click(GO, 'El menú «Ir a» lleva a las demás partes');
                    await t.click('#wy-quick-jumps [data-jump="index"]', 'Ve al índice');
                },
            },
            {
                title: 'Acercar y alejar',
                text: 'El zoom cambia solo lo que ves en la pantalla, no el libro. El botón del porcentaje ajusta las páginas a la ventana.',
                tips: [`${kbd('Ctrl', 'rueda del ratón')} acerca hacia donde apuntas.`, `${kbd('Ctrl', '+')}, ${kbd('Ctrl', '−')} y ${kbd('Ctrl', '0')} para acercar, alejar y ajustar.`, `${kbd('F')} ajusta al alto de la página · ${kbd('W')} ajusta al ancho.`],
                look: ['#wy-spread-viewport'],
                async play(t) {
                    await t.click('#btn-zoom-in', 'Acerca un poco');
                    await t.slide('#zoom-range', 190, 'Mueve el deslizador');
                    await t.click('#btn-zoom-fit', 'Ajusta las páginas a la ventana');
                },
            },
        ],
    },
    {
        title: 'Maquetar',
        steps: [
            {
                title: 'Seleccionar una línea',
                text: 'Casi todo empieza aquí: pulsa una línea y queda marcada en azul. La raya naranja indica dónde se insertará lo que añadas.',
                tips: [`${kbd('Esc')} quita la selección.`],
                look: [songPage],
                async play(t) {
                    await t.click(verse(2), 'Pulsa una línea');
                    await t.point('#wy-selection-hint', 'Aquí se lee qué has seleccionado.');
                    await t.click(verse(5), 'Prueba con otra');
                    await t.key('Esc', 'Quita la selección');
                },
            },
            {
                title: 'Insertar debajo o encima',
                text: 'Este interruptor decide si lo que insertes va debajo o encima de la línea seleccionada. La raya naranja cambia de lado para que lo veas antes.',
                tips: [`${kbd('D')} debajo · ${kbd('E')} encima.`],
                look: [songPage],
                async play(t) {
                    await t.click(verse(3), 'Selecciona una línea');
                    await t.click('#btn-pos-before', 'Pulsa «Encima»');
                    await t.point(verse(3), 'La raya naranja ha pasado arriba.');
                    await t.click('#btn-pos-after', 'Vuelve a «Debajo»');
                },
            },
            {
                title: 'Línea en blanco',
                text: 'Añade espacio donde lo necesites. Al insertarla se abre un panel para ajustar su alto en milímetros.',
                tips: [`${kbd('B')} inserta una línea en blanco.`, 'Las marcas de color solo se ven en el editor: en el PDF queda el hueco.'],
                look: [songPage],
                async play(t) {
                    await t.click(verse(3), 'Selecciona una línea');
                    await t.click('#btn-ins-blank', 'Pulsa «Línea en blanco»');
                    await t.slide('#blank-height-range', 16, 'Ajusta su alto');
                },
            },
            {
                title: 'Bloque de texto',
                text: 'Escribe lo que quieras entre las líneas de una canción o entre dos canciones: una lectura, un aviso, una oración. El texto, su aspecto y su alto se cambian en el panel de la derecha.',
                tips: [`${kbd('T')} inserta un bloque de texto.`, 'El alto crece solo mientras escribes. Si lo haces mayor, queda espacio debajo.'],
                look: [songPage],
                async play(t) {
                    await t.click(verse(3), 'Selecciona una línea');
                    await t.click('#btn-ins-text', 'Pulsa «Texto»');
                    await t.type('#text-content', 'Se repite dos veces, la segunda más despacio.', 'Escribe el texto');
                    await t.click('#text-style [data-align="center"]', 'Céntralo');
                    await t.click('#text-colors [data-color="1E4D8C"]', 'Dale otro color');
                    await t.slide('#text-size-range', 11, 'Cambia el tamaño de la letra');
                    await t.slide('#text-height-range', 24, 'Ajusta el alto del bloque');
                    await t.click('#text-margins summary', 'Y, si quieres, sepáralo de los bordes');
                    await t.type('#text-margins [data-side="ml"]', '8', 'Aquí, 8 mm por la izquierda');
                },
            },
            {
                title: 'Resaltar parte de un texto',
                text: 'Selecciona unas palabras dentro del cuadro y la negrita, la cursiva, el tamaño y el color se aplican solo a ellas. Sin nada seleccionado, cambian todo el texto.',
                tips: ['Encima de los botones pone qué se va a cambiar. La alineación es siempre la de todo el texto.'],
                look: [songPage, '#text-panel'],
                async play(t) {
                    await t.click(verse(3), 'Selecciona una línea');
                    await t.click('#btn-ins-text', 'Pulsa «Texto»');
                    await t.type('#text-content', 'Todos en pie', 'Escribe el texto');
                    await t.point('#text-content', 'Selecciona unas palabras');
                    t.editor.selectText(9, 12);
                    await t.click('#text-style [data-style="bold"]', 'Ponlas en negrita');
                    await t.click('#text-colors [data-color="C0392B"]', 'Y en rojo');
                    await t.point(inPage('.wy-run'), 'Solo ha cambiado lo que has elegido.');
                },
            },
            {
                title: 'Nombrar canciones por su número',
                text: 'Dentro de un texto puedes poner el título y el número de una canción del cantoral, por ejemplo para una lista de cantos recomendados. Si luego cambias las canciones, el número se corrige solo.',
                tips: [`${kbd('@')} mientras escribes también abre el buscador.`, 'En el panel es una ficha azul con su título: púlsala para cambiar la canción o lo que se lee delante del número.'],
                look: [songPage],
                async play(t) {
                    await t.click(verse(3), 'Selecciona una línea');
                    await t.click('#btn-ins-text', 'Pulsa «Texto»');
                    await t.click('#btn-text-ref', 'Pulsa la nota');
                    await t.click('#jump-results li:nth-child(3)', 'Elige una');
                    await t.point(inPage('.wy-ref'), 'Ahí está, con su número.');
                },
            },
            {
                title: 'Enlaces a páginas y correos',
                text: 'Un texto también puede llevar enlaces a una página de internet o a un correo: en el PDF se abren al pulsarlos.',
                tips: ['Si antes eliges unas palabras, el enlace se pone en ellas.', 'En el panel es una ficha amarilla: púlsala para cambiar el enlace o quitarlo.'],
                look: [songPage],
                async play(t) {
                    await t.click(verse(3), 'Selecciona una línea');
                    await t.click('#btn-ins-text', 'Pulsa «Texto»');
                    await t.click('#btn-text-link', 'Pulsa «Enlace»');
                    await t.type('#link-address', 'www.ejemplo.es', 'Escribe la dirección, o un correo');
                    await t.type('#link-label', 'Nuestra página', 'Y lo que quieres que se lea');
                    await t.click('#btn-apply-link', 'Acepta');
                    await t.point(inPage('.wy-link'), 'Ahí está. En el PDF se puede pulsar.');
                },
            },
            {
                title: 'Agrandar los paneles',
                text: 'Los paneles de la derecha se ensanchan arrastrando su borde izquierdo. El de un texto se estira también por abajo, para escribir con más sitio.',
                tips: ['Se queda así para la próxima vez. Doble clic en el borde: el tamaño de siempre.'],
                look: ['#text-panel'],
                async play(t) {
                    const watch = () => t.find('#text-panel').offsetWidth + t.find('#text-content').offsetHeight;
                    await t.click(verse(3), 'Selecciona una línea');
                    await t.click('#btn-ins-text', 'Pulsa «Texto»');
                    await t.drag('#text-panel .wy-panel-edge.is-left', [-120, 0], 'Arrastra el borde izquierdo', { watch });
                    await t.drag('#text-panel .wy-panel-edge.is-bottom', [0, 60], 'Y el de abajo', { watch });
                },
            },
            {
                title: 'Salto de columna',
                text: 'Lo que viene después pasa al principio de la columna siguiente. Sirve para no partir una estrofa o para empezar una canción arriba.',
                tips: [`${kbd('C')} inserta un salto de columna.`],
                look: [songPage],
                async play(t) {
                    await t.click(verse(5), 'Selecciona la última línea que quieres en esta columna');
                    await t.click('#btn-ins-colbreak', 'Pulsa «Salto de columna»');
                    await t.point(inPage('.wy-marker'), 'Lo que seguía ha pasado a la otra columna.');
                },
            },
            {
                title: 'Salto de página',
                text: 'Lo que viene después empieza en una página nueva.',
                tips: [`${kbd('P')} inserta un salto de página.`],
                look: [PAGES],
                async play(t) {
                    await t.click(verse(5), 'Selecciona la última línea que quieres en esta página');
                    await t.click('#btn-ins-pagebreak', 'Pulsa «Salto de página»');
                    await t.point(inPage('.wy-marker'), 'Lo que seguía ha pasado a la página siguiente.');
                },
            },
            {
                title: 'Añadir una página',
                text: 'Pon una página en blanco en cualquier sitio: tras la portada, entre dos canciones, en medio de una o al final. Dentro valen textos, imágenes, líneas en blanco y saltos.',
                tips: [`${kbd('N')} abre la lista de sitios.`, 'Con la página seleccionada, lo que insertes va al final de ella. En su panel eliges si va a una o a dos columnas, y puedes quitarle la cabecera y el número, o quitarla entera.', `Para cambiarla de sitio, usa las flechas de su panel o ${kbd('↑')} ${kbd('↓')}, o escribe el número de página al que llevarla. Va con todo lo que tenga.`],
                look: [PAGES],
                async play(t) {
                    await t.click('#btn-ins-page', 'Pulsa «Página»');
                    await t.click('#page-menu button:nth-child(2)', 'Elige dónde va');
                    await t.click('#btn-ins-text', 'Ya está seleccionada: inserta un texto');
                    await t.type('#text-content', 'Cantos para la vigilia', 'Escríbelo');
                    await t.click('.wy-free-label', 'Pulsa en la página para volver a seleccionarla');
                    await t.click('#page-columns [data-columns="1"]', 'A una columna, todo ocupa el ancho de la página');
                    await t.click('#chk-page-header', 'Sin cabecera ni número');
                    await t.click('#btn-page-later', 'Llévala una página más adelante');
                },
            },
            {
                title: 'Mover lo que has insertado',
                text: 'Arrastra cualquier marca o imagen a otro sitio, también a la otra página. Una raya naranja enseña dónde caerá.',
                tips: [`${kbd('↑')} ${kbd('↓')} mueven el elemento seleccionado; también tiene dos flechas al lado.`, 'Si la llevas sobre una flecha de pasar página, el libro avanza mientras arrastras.'],
                look: [songPage],
                setup: (t) => insertAt(t, 2, 'blank'),
                async play(t) {
                    await t.drag(inPage('.wy-marker'), verse(7), 'Arrastra la marca más abajo', { at: 0.8 });
                    await t.click(inPage('.wy-marker'), 'Selecciónala');
                    await t.key('↑', 'Súbela con el teclado');
                },
            },
            {
                title: 'Copiar y pegar',
                text: 'Pulsa con Ctrl los elementos que quieras juntar, cópialos y pégalos en otro sitio con el mismo formato. Así puedes hacer un título con su texto y repetirlo.',
                tips: [`${kbd('Ctrl', 'clic')} añade o quita un elemento · ${kbd('Ctrl', 'C')} copia · ${kbd('Ctrl', 'X')} corta · ${kbd('Ctrl', 'V')} pega.`, 'También se copia una página añadida entera, si la seleccionas.'],
                look: [songPage],
                setup(t) {
                    insertAt(t, 2, 'text');
                    insertAt(t, 3, 'blank');
                },
                async play(t) {
                    await t.click(inPage('.wy-text'), 'Selecciona el primero');
                    await t.click(inPage('.wy-m-blank'), 'Y el otro, con Ctrl pulsado', 1, true);
                    await t.click('#btn-copy-multi', 'Cópialos');
                    await t.click(verse(7), 'Ve a donde los quieras');
                    await t.click(EDIT, 'Abre «Edición»');
                    await t.click('#btn-paste', 'Y pégalos');
                },
            },
            {
                title: 'Quitar lo que has insertado',
                text: 'Pulsa la × de la marca, o selecciónala y pulsa Supr. También sirve el botón de la papelera, que aparece al seleccionarla.',
                tips: [`${kbd('Supr')} quita el elemento seleccionado.`],
                look: [songPage],
                setup(t) {
                    insertAt(t, 2, 'blank');
                    insertAt(t, 5, 'blank');
                },
                async play(t) {
                    await t.click(inPage('.wy-marker .wy-m-del'), 'Pulsa la × de la marca');
                    await t.click(inPage('.wy-marker'), 'Selecciona la otra');
                    await t.click('#btn-del-marker', 'Quítala con la papelera');
                },
            },
            {
                title: 'Quitar huecos de una canción',
                text: 'También puedes quitar la separación entre dos estrofas o el espacio del final de una canción, por ejemplo para que quepa en la página. Queda una raya roja con un botón para recuperarla.',
                look: [songPage],
                async play(t) {
                    await t.click(inPage('.wy-estrofa'), 'Pulsa el hueco entre dos estrofas');
                    await t.key('Supr', 'Quítalo con Supr');
                    await t.click(inPage('.wy-removed button'), 'Pulsa el botón de la raya para recuperarlo');
                },
            },
            {
                title: 'Deshacer y rehacer',
                text: 'Cualquier cambio se puede deshacer, también los de canciones, portada o letras.',
                tips: [`${kbd('Ctrl', 'Z')} deshace · ${kbd('Ctrl', 'Y')} rehace.`],
                look: [songPage],
                setup: (t) => insertAt(t, 3, 'blank'),
                async play(t) {
                    await t.click('#btn-undo', 'Deshaz: la línea en blanco desaparece');
                    await t.click('#btn-redo', 'Rehaz: vuelve a su sitio');
                    await t.key('Ctrl', 'Z', 'También con el teclado');
                },
            },
            {
                title: 'Ocultar las marcas',
                text: 'El botón del ojo esconde las marcas de edición para ver la página como en el papel. Siguen ahí: vuelve a pulsarlo y reaparecen.',
                tips: [`${kbd('M')} muestra u oculta las marcas.`],
                look: [songPage],
                setup(t) {
                    insertAt(t, 2, 'blank');
                    insertAt(t, 6, 'colbreak');
                },
                async play(t) {
                    await t.click('#btn-markers', 'Esconde las marcas');
                    await t.click('#btn-markers', 'Vuelve a mostrarlas');
                    await t.key('M', 'También con la tecla M');
                },
            },
        ],
    },
    {
        title: 'Imágenes',
        steps: [
            {
                title: 'Enlazar tu carpeta de imágenes',
                text: 'La primera vez, elige la carpeta donde guardas los dibujos. El editor la recuerda, aunque el navegador puede volver a pedirte permiso.',
                tips: ['Cuando insertas una imagen, se copia dentro del cantoral: puedes mover o borrar la original.'],
                async play(t) {
                    await t.click(FILE, 'Abre el menú Archivo');
                    await t.click('#btn-link-images', 'Pulsa «Enlazar carpeta de imágenes» y elige la tuya');
                    await t.point('#btn-ins-image', 'Sus imágenes ya se pueden insertar con este botón.');
                },
            },
            {
                title: 'Insertar una imagen',
                text: 'Selecciona una línea, pulsa «Imagen» y elige una. Puedes buscar por nombre, entrar en subcarpetas y ver cada imagen en grande antes de insertarla.',
                tips: [`${kbd('I')} abre las imágenes · ${kbd('Intro')} o doble clic inserta la elegida.`],
                look: [songPage],
                setup: (t) => t.editor.linkFolder(),
                async play(t) {
                    await t.click(verse(3), 'Selecciona una línea');
                    await t.click('#btn-ins-image', 'Pulsa «Imagen»');
                    await t.click('#image-folders .wy-image-card', 'Entra en una subcarpeta');
                    await t.click('#image-grid .wy-image-card:nth-child(2)', 'Elige una imagen para verla en grande');
                    await t.click('#btn-insert-image', 'Pulsa «Insertar»');
                    await t.point(inPage('.wy-image'), 'Ya está en la página.');
                },
            },
            {
                title: 'Imágenes que ya has puesto',
                text: 'Las imágenes que ya están en el cantoral salen en gris, para no repetirlas sin querer. Si eliges una, un aviso te dice en qué página está y te deja insertarla otra vez.',
                tips: ['Las reconoce aunque hayas cambiado el nombre del archivo.', 'Si la quitas de la página, deja de salir en gris.'],
                look: [songPage],
                setup(t) {
                    t.editor.linkFolder();
                    imageAt(t, 3);
                },
                async play(t) {
                    await t.click(verse(1), 'Selecciona una línea');
                    await t.click('#btn-ins-image', 'Pulsa «Imagen»');
                    await t.click('#image-folders .wy-image-card', 'Entra en una subcarpeta');
                    await t.click('#image-grid .wy-image-card.is-used', 'Esta ya está puesta: elígela para verla');
                    await t.click('#btn-insert-image', 'Intenta insertarla');
                    await t.point('#repeat-text', 'El aviso dice dónde está.');
                    await t.click('#btn-cancel-repeat', 'Pulsa «Cancelar» para no repetirla');
                },
            },
            {
                title: 'Cambiar su tamaño',
                text: 'Al seleccionar una imagen se abre su panel. El zoom la agranda sin deformarla; con el candado abierto puedes cambiar el ancho y el alto por separado.',
                tips: ['Las medidas son milímetros reales en el papel.'],
                look: [songPage],
                setup: (t) => imageAt(t, 3),
                async play(t) {
                    await t.click(inPage('.wy-image'), 'Selecciona la imagen');
                    await t.slide('#img-zoom-range', 45, 'Cambia su tamaño con el zoom');
                    await t.click('#img-lock', 'Abre el candado');
                    await t.slide('#img-width-range', 50, 'Ahora el ancho va por su cuenta');
                },
            },
            {
                title: 'Alinear una imagen',
                text: 'Una imagen más estrecha que su columna sale en el centro. En su panel puedes llevarla a la izquierda, a la derecha o al punto exacto que quieras.',
                tips: ['Si ocupa todo el ancho no hay sitio para moverla: hazla antes más pequeña.', 'También vale para las imágenes a dos columnas.'],
                look: [songPage],
                setup: (t) => imageAt(t, 3),
                async play(t) {
                    await t.click(inPage('.wy-image'), 'Selecciona la imagen');
                    await t.slide('#img-zoom-range', 45, 'Hazla más pequeña, para que haya hueco');
                    await t.click('#img-align [data-x="0"]', 'Llévala a la izquierda');
                    await t.click('#img-align [data-x="1"]', 'O a la derecha');
                    await t.click('#img-align button:last-child', 'Pulsa el último botón para elegir la distancia');
                    await t.slide('#img-left-range', 10, 'Y elige a cuántos milímetros del borde');
                },
            },
            {
                title: 'Imagen delante o detrás del texto',
                text: 'Una imagen divide el texto: lo que sigue baja para dejarle sitio. También puede ir por delante o por detrás, sin moverlo. Así cabe en el hueco que queda a la derecha de los versos.',
                tips: [
                    'Ponla debajo de la línea en la que quieras que empiece, y llévala a la derecha para que no tape la letra.',
                    'Si se sale por abajo de la página, el editor te avisa.',
                ],
                look: [songPage],
                setup: (t) => imageAt(t, 3),
                async play(t) {
                    await t.click(inPage('.wy-image'), 'Selecciona la imagen');
                    await t.slide('#img-zoom-range', 35, 'Hazla más pequeña');
                    await t.click('#img-layer [data-layer="front"]', 'Ponla delante del texto');
                    await t.click('#img-align [data-x="1"]', 'Y a la derecha, donde hay hueco');
                    await t.point(songPage, 'La letra ya no se mueve de su sitio.');
                },
            },
            {
                title: 'Recortar una imagen',
                text: 'Pulsa el icono de recortar y arrastra los bordes para quedarte con una parte; arrastra el centro para mover el encuadre. La imagen original no se toca: la flecha de al lado la devuelve entera.',
                tips: ['Doble clic en la imagen también abre el recorte.', `${kbd('Intro')} aplica · ${kbd('Esc')} cancela.`],
                look: [songPage],
                setup: (t) => imageAt(t, 3),
                async play(t) {
                    const watch = () => JSON.stringify(t.editor.state.crop);
                    const height = () => inPage('.wy-image')().getBoundingClientRect().height;
                    await t.click(inPage('.wy-image'), 'Selecciona la imagen');
                    await t.click('#btn-crop', 'Pulsa para recortar');
                    await t.drag(inPage('.wy-crop [data-pos="s"]'), [0, -height() * 0.3], 'Sube el borde de abajo', { watch });
                    await t.drag(inPage('.wy-crop [data-pos="e"]'), [-height() * 0.2, 0], 'Mete el borde derecho', { watch });
                    await t.click('#btn-crop-ok', 'Aplica el recorte');
                    await t.point('#btn-uncrop', 'Con esta flecha vuelve entera.');
                },
            },
            {
                title: 'Imagen a dos columnas',
                text: 'La imagen puede ocupar todo el ancho de la página. Si pisa la letra de al lado, el editor te avisa para que la reduzcas o apartes ese texto con un salto.',
                look: [songPage],
                setup: (t) => imageAt(t, 3),
                async play(t) {
                    await t.click(inPage('.wy-image'), 'Selecciona la imagen');
                    await t.click('#btn-wide', 'Extiéndela sobre las dos columnas');
                    await t.slide('#img-zoom-range', 85, 'Agrándala');
                    if (!document.querySelector('#img-overlap').classList.contains('hidden')) await t.point('#img-overlap', 'Aquí avisa de que pisa la letra de al lado.');
                },
            },
        ],
    },
    {
        title: 'La ventana «Canciones y portada»',
        steps: [
            {
                title: 'Cómo abrirla',
                text: 'Es la misma ventana que sale al crear un cantoral, y puedes volver a ella siempre que quieras. Con el cantoral abierto hay varias maneras de llegar.',
                tips: [
                    'Botón «Canciones», arriba a la derecha.',
                    `Tecla ${kbd('A')}, de apartados.`,
                    'Menú Edición → «Canciones y apartados…».',
                    'Menú Edición → «Portada y opciones…», que la abre ya en la portada.',
                    'Nada cambia en el libro hasta que pulsas «Aplicar», y después se puede deshacer.',
                ],
                async play(t) {
                    await t.click('#btn-songs', 'Pulsa «Canciones»');
                    await t.point('#composer .cb-tabs', 'Tiene cuatro pestañas.');
                    await t.point('#composer [data-tab="songs"]', '«Canciones»: qué lleva el libro y en qué orden.');
                    await t.click('#composer [data-tab="cover"]', '«Portada y textos»: las dos primeras páginas');
                    await t.click('#composer [data-tab="indexes"]', '«Índices»: los que quieras, con las canciones y el orden que elijas');
                    await t.click('#composer [data-tab="options"]', '«Opciones»: color de los acordes, versiones y comentarios');
                    await t.point('#btn-apply-composer', '«Aplicar» lleva los cambios de todas las pestañas al libro.');
                    await t.click('#btn-cancel-composer', '«Cancelar» la cierra sin cambiar nada');
                    await t.click(EDIT, 'También está en el menú Edición');
                    await t.point('#menubar [data-proxy="btn-songs"]', 'Esta entrada la abre en «Canciones».');
                    await t.click('#btn-cover', 'Y esta, en «Portada y textos»');
                },
            },
            {
                title: 'Canciones: añadir y quitar',
                text: 'A la izquierda están todas las canciones disponibles, agrupadas por secciones; a la derecha, las que lleva el libro. El + añade una canción. Las que ya están llevan una marca: púlsalas otra vez para quitarlas.',
                tips: [
                    'El buscador mira en el título y en el autor, sin importar las tildes.',
                    'Al final de la lista están los salmos, por tiempos litúrgicos. Se buscan también por su número o su día: «salmo 22», «domingo 5»…',
                    '«Añadir a» decide a qué apartado va lo que añadas: a uno de los que hay o a uno nuevo.',
                    'Lo que ya habías maquetado en las demás canciones se conserva.',
                ],
                setup: openSongs,
                async play(t) {
                    await t.point('#composer [data-ref="library"]', 'Todas las canciones, por secciones.');
                    await t.point('#composer [data-ref="blocks"]', 'Las que lleva el libro.');
                    await t.choose('#composer [data-ref="target"]', 'b1', 'Elige el primer apartado: ahí irán las que añadas');
                    await t.click('#composer [data-act="fold-section"]', 'Abre una sección');
                    await t.click('#composer .cb-pick:not(.is-in)', 'Añade una canción');
                    await t.type('#composer [data-ref="search"]', 'paz', 'O búscala por título o autor');
                    await t.click('#composer .cb-pick:not(.is-in)', 'Añádela también');
                    await t.click('#composer .cb-pick.is-in', 'Vuelve a pulsar una que ya esté para quitarla');
                    await t.point('#composer-count', 'Aquí ves cuántas canciones llevas.');
                },
            },
            {
                title: 'Canciones: secciones enteras',
                text: '«Entera» añade de golpe todas las canciones de una sección. Además, el cantoral queda unido a ella: cuando actualices las letras, te preguntará si quieres añadir sus canciones nuevas.',
                tips: [
                    'En las opciones del apartado, la etiqueta con el nombre de la sección indica que está unido a ella. Con su × conservas las canciones, pero ya no pregunta por las nuevas.',
                    'Puedes añadir una sección entera y quitar después las que no quieras: no volverá a proponértelas.',
                ],
                setup: openSongs,
                async play(t) {
                    await t.click('#composer .cb-section:last-child [data-act="add-section"]', 'Pulsa «Entera» en una sección');
                    await t.point('#composer .cb-block:last-child', 'Sus canciones forman un apartado nuevo.');
                    await t.click('#composer .cb-block:last-child [data-act="options"]', 'Abre sus opciones');
                    await t.point('#composer .cb-block:last-child .cb-chip', 'La etiqueta dice que preguntará por las nuevas.');
                    await t.click('#composer .cb-section:last-child [data-act="remove-section"]', 'Púlsalo otra vez para quitarla entera');
                },
            },
            {
                title: 'Canciones: los apartados',
                text: 'El libro se divide en apartados, y cada uno empieza en página nueva. Si tiene título, sale en la página y en el índice; si lo dejas vacío, las canciones empiezan sin más.',
                tips: [
                    'Arrástralos por los puntos, o usa sus flechas, para cambiarlos de orden. La papelera quita el apartado con sus canciones.',
                    'En «Opciones», «Unir con el de arriba» mezcla sus canciones, por ejemplo General y Oración, en un solo orden alfabético. «Separar por secciones» lo deshace.',
                    'Un disco es un apartado más. Al añadir su sección ya viene con su portada, el orden de sus pistas y sus números, y todo se puede cambiar en «Opciones».',
                ],
                setup: openSongs,
                async play(t) {
                    await t.type(block(1, '.cb-name'), 'Celebraciones', 'Escribe el título de un apartado');
                    await t.click(block(1, '[data-act="fold"]'), 'Despliégalo para ver sus canciones');
                    await t.click(block(1, '[data-act="fold"]'), 'Y vuelve a plegarlo');
                    await t.drag(block(2, '.cb-grip'), block(1), 'Arrástralo por sus puntos para cambiarlo de sitio', { at: 0.15, isNative: true, watch: blockOrder });
                    await t.click(block(2, '[data-act="up"]'), 'También con las flechas');
                    await t.click(block(2, '[data-act="options"]'), 'Abre las opciones del segundo');
                    await t.click(block(2, '[data-act="merge"]'), 'Únelo con el de arriba');
                    await t.click(block(1, '[data-act="split"]'), 'Y vuelve a separarlos');
                },
            },
            {
                title: 'Canciones: el aspecto de cada apartado',
                text: 'Cada apartado puede tener su color. Con él salen la raya de su título (o el fondo de su cabecera) y, si las activas, las pestañas alfabéticas del canto de la página y, al pie, una línea o un cuadro en la esquina.',
                tips: [
                    'Las pestañas solo se pueden poner en los apartados en orden alfabético.',
                    'Con «Numeración continua», el apartado no empieza en el 1: sigue con la del apartado anterior.',
                    'La línea del pie va de lado a lado, y el cuadro, en la esquina de fuera. Los dos llegan al borde de la hoja, y puedes cambiar sus medidas.',
                    'En blanco y negro, cada color sale en su gris.',
                ],
                setup: openSongs,
                async play(t) {
                    await t.point(block(1, '.cb-block-color'), 'Aquí eliges el color del apartado.');
                    await t.click(block(1, '[data-act="options"]'), 'Lo demás está en sus opciones');
                    await t.click(block(1, 'label:has([data-act="band"][value="corner"])'), 'Al pie, ponle un cuadro en la esquina');
                    await t.type(block(1, '[data-band="w"]'), '14', 'Cambia su ancho, en milímetros');
                    await t.click(block(2, '[data-act="options"]'), 'Abre las del segundo');
                    await t.click(() => document.querySelector(block(2, '[data-act="continued"]')).closest('label'), 'Haz que el segundo siga la numeración del primero');
                    await t.click('#btn-apply-composer', 'Pulsa «Aplicar»');
                    await t.until(isComposerClosed);
                    await t.point(inPage('.wy-thumb'), 'Esta es una pestaña alfabética.');
                    await t.point(inPage('.wy-band'), 'Y este, el cuadro del pie.');
                },
            },
            {
                title: 'Canciones: la cabecera de un apartado',
                text: 'El título de un apartado puede ir con una línea debajo o con una cabecera ilustrada, con o sin imagen: la portada de un disco o una tuya. Sirve para cualquiera: una celebración, un tiempo litúrgico…',
                tips: [
                    'El texto pequeño va encima del título. Si lo dejas vacío, no sale.',
                    'Las imágenes se recortan en cuadrado. Con «Sin imagen», la cabecera es la misma sin ella.',
                    'La cabecera lleva el color del apartado. En blanco y negro sale en grises o solo con sus líneas.',
                ],
                setup: openSongs,
                async play(t) {
                    await t.click(block(1, '[data-act="options"]'), 'Abre las opciones del apartado');
                    await t.click(block(1, '[data-act="heads"]'), 'Pulsa la cabecera para ver las que hay');
                    await t.click(block(1, '[data-act="head"][data-id="notas"]'), 'Elige la ola con notas');
                    await t.point(block(1, '[data-act="banner-image"]'), 'Aquí se elige la imagen, o ninguna.');
                    await t.type(block(1, '.cb-banner-text'), 'Grupo San Francisco', 'Escribe el texto pequeño');
                    await t.type(block(1, '.cb-name'), 'Celebraciones', 'Y el título');
                    await t.click('#btn-apply-composer', 'Pulsa «Aplicar»');
                    await t.until(isComposerClosed);
                    await t.point(inPage('.wy-album-banner'), 'Así queda la cabecera.');
                },
            },
            {
                title: 'Canciones: el orden',
                text: 'Cada apartado tiene su orden: alfabético, el de su sección (las pistas de un disco, el año litúrgico en los salmos) o a mano. Al arrastrar una canción dentro de su apartado, el orden pasa a ser «A mano». La numeración se rehace sola.',
                tips: [
                    'Cada apartado se numera desde el 1. Para distinguirlos, en los índices llevan delante sus iniciales, menos General: «Or. 1» es la primera de Oración. En «Opciones», «Abreviatura», puedes poner otras.',
                    'También puedes arrastrar una canción a otro apartado.',
                    `Con una canción seleccionada, ${kbd('Alt', '↑')} y ${kbd('Alt', '↓')} la mueven y ${kbd('Supr')} la quita.`,
                ],
                setup: openFirstBlock,
                async play(t) {
                    await t.click(block(1, '[data-act="options"]'), 'Abre las opciones del apartado');
                    await t.point(block(1, '[data-act="sort"]'), 'Aquí se elige el orden del apartado.');
                    await t.drag(row(4), row(1), 'Arrastra una canción al principio', { at: 0.2, isNative: true, watch: songOrder });
                    await t.point(block(1, '[data-act="sort"]'), 'El orden ha pasado a «A mano».');
                    await t.key('Alt', '↓', 'O muévela con el teclado', { on: row(1) });
                    await t.click(row(2, '[data-act="remove-song"]'), 'La × quita una canción');
                    await t.choose(block(1, '[data-act="sort"]'), 'alpha', 'Vuelve al orden alfabético');
                },
            },
            {
                title: 'Canciones: versión corta o larga',
                text: 'Algunas canciones tienen dos versiones: la larga, entera, y la corta, que ocupa menos. Aquí eliges cuál lleva cada una. Las que tienen una sola no muestran el botón.',
                tips: [
                    'Para cambiarlas todas a la vez, ve a «Opciones».',
                    'Al cambiar de versión se conservan tus saltos e imágenes, pero conviene repasar esa canción.',
                ],
                look: [PAGES],
                setup: openFirstBlock,
                async play(t) {
                    const button = '#composer .cb-version';
                    await t.point(button, 'Esta canción tiene dos versiones, y ahora lleva la corta.');
                    await t.click(button, 'Pulsa para poner la larga');
                    await t.point(button, 'En naranja, las que llevan la larga.');
                    await t.click('#btn-apply-composer', 'Pulsa «Aplicar»');
                    await t.until(isComposerClosed);
                    await t.point(PAGES, 'La canción ya sale entera.');
                },
            },
            {
                title: 'Canciones: solo la letra',
                text: 'Puedes quitar los acordes y dejar solo la letra: en una canción, en un apartado o en todo el libro. La letra ocupa mucho menos.',
                tips: [
                    'Para quitarlos de todo el libro, ve a «Opciones», «Contenido».',
                    'Manda lo más concreto: lo elegido en una canción va antes que lo de su apartado, y lo del apartado, antes que lo del libro.',
                    'Sin acordes tampoco salen la cejilla, las introducciones ni los finales.',
                ],
                look: [PAGES],
                setup: openFirstBlock,
                async play(t) {
                    await t.click(row(1, '[data-act="chords"]'), 'Pulsa la nota para quitar los acordes de una canción');
                    await t.point(row(1, '[data-act="chords"]'), 'En naranja, las que llevan solo la letra.');
                    await t.click(block(2, '[data-act="options"]'), 'Para un apartado entero, abre sus opciones');
                    await t.click(block(2, 'label:has([data-act="block-chords"][value="no"])'), 'Elige «Solo la letra»');
                    await t.click('#btn-apply-composer', 'Pulsa «Aplicar»');
                    await t.until(isComposerClosed);
                    await t.point(PAGES, 'Esas canciones salen sin acordes.');
                },
            },
            {
                title: 'Canciones: tamaño de letra y columnas',
                text: 'Puedes agrandar la letra y poner una sola columna, que deja sitio para ella. Se elige para todo el libro, para un apartado o para una canción, y manda siempre lo más concreto.',
                tips: [
                    'Lo habitual son 8,7 puntos en dos columnas. Con una caben los versos enteros hasta los 18 puntos.',
                    'Con la letra crecen también los acordes, los títulos y los espacios.',
                    'Una canción con otras columnas empieza siempre en página nueva.',
                    'Después de cambiarlo, repasa los saltos y las imágenes que hubieras puesto.',
                ],
                look: [PAGES],
                setup: (t) => openSongs(t, { tab: 'options' }),
                async play(t) {
                    await t.type('#composer [data-ref="songSize"]', '11', 'Escribe el tamaño para todo el libro');
                    await t.click('#composer label:has([name="cb-cols"][value="1"])', 'Y elige una sola columna');
                    await t.click('#composer [data-tab="songs"]', 'Para que un apartado sea distinto, ve a «Canciones»');
                    await t.click(block(2, '[data-act="options"]'), 'Abre sus opciones');
                    await t.click(block(2, 'label:has([data-act="block-cols"][value="2"])'), 'Este seguirá en dos columnas');
                    await t.click('#btn-apply-composer', 'Pulsa «Aplicar»');
                    await t.until(isComposerClosed);
                    await t.point(PAGES, 'La letra ya sale más grande.');
                },
            },
            {
                title: 'Versos seguidos en una línea',
                text: 'Con una sola columna sobra sitio a la derecha. Puedes juntar los versos de una canción de dos en dos, y después unir o separar los que quieras, uno a uno.',
                tips: [
                    'Un estribillo nunca se junta con una estrofa.',
                    'La raya azul señala dónde se unen. No sale en el papel, y con M se ocultan todas las marcas.',
                    'De dos en dos solo se juntan los que caben y son de la misma estrofa. Los que unas tú se juntan siempre, aunque haya un hueco entre ellos o la línea se parta.',
                    'Teclas: J une el verso con el de encima y S lo separa.',
                ],
                look: [songPage, '#song-panel'],
                async play(t) {
                    const chosen = () => t.editor.state.lines[t.editor.state.selectedLineIdx]?.startsWith('\\cancion{');
                    if (document.querySelector('#song-fields').classList.contains('hidden')) document.querySelector('#btn-fold-song').click();
                    await t.click(() => songPage()?.parentElement.querySelector('.wy-cancion-title'), 'Pulsa el título de una canción');
                    await t.until('#song-cols-field');
                    await t.click('#song-cols-field [data-cols="1"]', 'Ponla en una columna');
                    await t.until(chosen);
                    await t.type('#song-size', '10', 'Con la letra algo más grande');
                    await t.until(chosen);
                    await t.click('#song-join-field [data-join="yes"]', 'Y junta sus versos de dos en dos');
                    await t.until(chosen);
                    await t.point('.wy-joint.is-marked', 'Cada línea lleva ahora dos versos. La raya señala la unión.');
                    await t.click(() => document.querySelector('.wy-joint.is-marked').closest('.wy-item'), 'Pulsa una línea');
                    await t.click('#btn-split-verse', 'Sepárala, si la prefieres en dos');
                    await t.click('#btn-join-verse', 'O vuelve a unirla con la de encima');
                },
            },
            {
                title: 'El panel de una canción',
                text: 'Al seleccionar cualquier línea de una canción sale a la derecha un panel con sus ajustes. Solo cambian esa canción en este cantoral.',
                tips: [
                    '«Tono» sube o baja los acordes; «Cejilla» cambia el traste escrito junto al título.',
                    'Si apagas «Acordes» queda solo la letra. Deja el cursor sobre un icono para ver qué hace.',
                    'Para que empiece en otra página, selecciona su título, elige «Encima» e inserta un salto de página.',
                    'También puedes quitar de golpe sus saltos y espacios, buscarla en la lista o quitarla del cantoral.',
                    'Si te estorba, pulsa su título para plegarlo.',
                ],
                look: [songPage, '#song-panel'],
                async play(t) {
                    const chosen = () => t.editor.state.lines[t.editor.state.selectedLineIdx]?.startsWith('\\cancion{');
                    if (document.querySelector('#song-fields').classList.contains('hidden')) document.querySelector('#btn-fold-song').click();
                    await t.click(() => songPage()?.parentElement.querySelectorAll('.wy-cancion-title')[1], 'Pulsa el título de una canción, o cualquier línea suya');
                    await t.until('#song-version-field');
                    await t.click('#song-version-field [data-version="full"]', 'Cambia entre la versión corta y la larga, si tiene las dos');
                    await t.until(chosen);
                    await t.click('#song-tone-field [data-tone="1"]', 'Sube el tono un semitono');
                    await t.until(chosen);
                    await t.point('#song-first-chord', 'Aquí ves en qué acorde empieza ahora.');
                    await t.click('#btn-reset-song', 'Y vuelve a la versión y al tono habituales');
                },
            },
            {
                title: 'Portada y textos: la portada',
                text: 'Elige uno de los diseños del grupo, que llevan el logo y el título que escribas. Con «Portada propia» pones el tuyo, que ocupa la página entera; entonces el título no se imprime, porque ya irá en tu dibujo.',
                tips: [
                    'Llega aquí con Edición → «Portada y opciones…».',
                    'Para una portada propia, lo mejor es un PDF A5 vertical (148 × 210 mm). También vale una imagen PNG o JPG.',
                    'Si no tiene la forma de un A5, se ve entera con márgenes blancos.',
                ],
                web: {
                    tips: [
                        'Llega aquí con Edición → «Portada y opciones…».',
                        'La portada propia es una imagen PNG o JPG con la forma de un A5 vertical (148 × 210 mm). Para que salga nítida, de unos 1750 × 2480 píxeles.',
                        'Si no tiene la forma de un A5, se ve entera con márgenes blancos.',
                    ],
                },
                setup: (t) => openSongs(t, { tab: 'cover' }),
                async play(t) {
                    await t.type('#cb-titulo', 'Pascua', 'Escribe el título');
                    await t.click(radio('vuelo'), 'Elige un diseño');
                    await t.point('#composer .cb-page', 'Aquí ves cómo queda.');
                    await t.click(radio('own'), 'O «Portada propia», para usar el tuyo');
                    await t.point('#composer [data-ref="drop"]', 'Elige el archivo o arrástralo hasta aquí.');
                    await t.click(radio('vuelo'), 'Vuelve a la del grupo');
                    await t.click('#btn-apply-composer', 'Pulsa «Aplicar»');
                    await t.until(isComposerClosed);
                    await t.point(PAGES, 'El libro ya tiene su portada nueva.');
                },
            },
            {
                title: 'Portada y textos: edición y presentación',
                text: 'Estos dos textos van en la página 2, detrás de la portada. El de presentación sale en el centro y la edición, abajo, encima de los datos del grupo.',
                tips: [
                    '«Edición» sirve para distinguir un cantoral de otro: el año, una convivencia, una celebración… Si la dejas vacía, no sale.',
                    'Si dejas vacía la presentación, sale «¡Señor, hazme instrumento de tu Paz!».',
                    'En la presentación puedes escribir varias líneas: se respetan los saltos.',
                ],
                setup: (t) => openSongs(t, { tab: 'cover' }),
                async play(t) {
                    await t.type('#cb-edicion', 'Pascua joven 2027', 'Escribe la edición');
                    await t.type('#cb-presentacion', 'Cantad al Señor un cántico nuevo', 'Y el texto de presentación');
                    await t.point('#composer .cb-page:last-child', 'Así queda la página 2.');
                },
            },
            {
                title: 'Opciones: el color de los acordes',
                text: 'Cambia el color de todos los acordes del libro. Hay cuatro colores preparados, y con el primer recuadro puedes elegir cualquier otro.',
                tips: [
                    'Llega aquí con Edición → «Portada y opciones…» y la pestaña «Opciones».',
                    'Elige uno oscuro: los claros se leen mal en papel.',
                    'Para imprimir sin color usa mejor el botón «Blanco y negro» de la barra, que adapta también los adornos y las portadas.',
                ],
                setup: (t) => openSongs(t, { tab: 'cover' }),
                async play(t) {
                    await t.click('#composer [data-tab="options"]', 'Ve a «Opciones»');
                    await t.point('#composer [data-ref="color"]', 'Aquí puedes elegir cualquier color.');
                    await t.click('#composer .color-swatch:nth-child(3)', 'O uno de los preparados');
                    await t.click('#btn-apply-composer', 'Pulsa «Aplicar»');
                    await t.until(isComposerClosed);
                    await t.point(inPage('.wy-lc'), 'Los acordes han cambiado de color.');
                },
            },
            {
                title: 'Opciones: la versión de las canciones',
                text: 'Decide qué versión llevan las canciones que tienen dos. «La habitual» es casi siempre la corta, para que el libro ocupe menos; «La larga» las pone enteras.',
                tips: [
                    'Las que hayas elegido a mano en «Canciones» no cambian. Aquí ves cuántas son, y puedes hacer que sigan a las demás.',
                    'Con la larga el cantoral tiene más páginas.',
                ],
                setup: (t) => openSongs(t, { tab: 'options' }),
                async play(t) {
                    await t.point('#composer [data-ref="versionHelp"]', 'Aquí pone cuántas canciones tienen las dos.');
                    await t.click('#composer .field label:has([name="cb-version"][value="full"])', 'Elige «La larga»');
                    await t.click('#btn-apply-composer', 'Pulsa «Aplicar»');
                    await t.until(isComposerClosed);
                    await t.point(PAGES, 'Todas salen enteras.');
                },
            },
            {
                title: 'Índices',
                text: 'Cada ficha es un índice, con el número y la página de cada canción. Decides qué canciones lleva y en qué orden.',
                tips: [
                    '«Alfabético»: por el título, con sus iniciales. «Por la primera frase»: para encontrar una canción de la que no recuerdas el título. «Al calor de la palabra» sale en la C: «Cerca del hogar...».',
                    '«De aparición»: tal como van en el libro. Si hay varios apartados, van uno detrás de otro, cada uno con su rótulo.',
                    'El título en gris se pone solo. Escribe encima si quieres otro.',
                    'Los números de página se ponen al día solos.',
                ],
                setup: (t) => openSongs(t, { tab: 'indexes' }),
                async play(t) {
                    await t.point(indexCard(1, '.cb-index-fields'), 'Este lleva todo el libro, en orden alfabético.');
                    await t.click('#composer [data-ref="addIndex"]', 'Añade otro');
                    await t.choose(indexCard(2, 'select'), 'first', 'Elige su orden: por la primera frase');
                    await t.click(indexCard(2, '[data-act="up"]'), 'Con las flechas cambias cuál va antes');
                    await t.click('#btn-apply-composer', 'Pulsa «Aplicar»');
                    await t.until(isComposerClosed);
                    await t.click(GO, 'Abre el menú «Ir a»');
                    await t.click('#wy-quick-jumps [data-jump="firstLines"]', 'Ve al índice nuevo');
                    await t.point(PAGES, 'Tiene el mismo formato que el otro.');
                },
            },
            {
                title: 'Índices de algunos apartados',
                text: 'Un índice puede llevar solo unos apartados: por ejemplo, Oración, o los discos juntos en una cara. Pulsa sus nombres para ponerlos o quitarlos.',
                tips: ['Si los marcas todos, es lo mismo que «Todo el libro».', 'Salen siempre en el orden que tienen en el libro.', 'Aparecen también en el menú «Ir a».'],
                setup: (t) => openSongs(t, { tab: 'indexes' }),
                async play(t) {
                    await t.click('#composer [data-ref="addIndex"]', 'Añade un índice');
                    await t.click(indexCard(2, '[data-act="scope"]:nth-child(3)'), 'Pulsa un apartado: llevará solo sus canciones');
                    await t.choose(indexCard(2, 'select'), 'order', 'Decide en qué orden van');
                    await t.click('#btn-apply-composer', 'Pulsa «Aplicar»');
                    await t.until(isComposerClosed);
                    await t.click(GO, 'Abre el menú «Ir a»');
                    await t.click('#wy-quick-jumps .jump-block', 'Ve al índice nuevo');
                    await t.point(PAGES, 'Solo lleva las canciones de ese apartado.');
                },
            },
            {
                title: 'Opciones: los comentarios',
                text: 'Los comentarios son las notas que llevan algunas canciones, en letra pequeña y cursiva. Aquí decides si se imprimen.',
                tips: ['En un cantoral ya creado, se añaden o se quitan cuando actualizas las letras (Edición → «Actualizar letras…»).'],
                setup: (t) => openSongs(t, { tab: 'options' }),
                async play(t) {
                    await t.click(checkRow('comments'), 'Desmárcalos si no los quieres');
                },
            },
        ],
    },
    {
        title: 'Acordes y letras',
        steps: [
            {
                title: 'Hojas de acordes',
                text: 'Añade al final del libro los diagramas de los acordes. Marca las variaciones que quieras para las 12 notas, o acordes sueltos.',
                tips: ['Al crear un cantoral también puedes pedirlas en «Opciones».', 'Para quitarlas, vuelve a abrir esta ventana.', 'Su cabecera también está al final de la lista de «Canciones y portada»: título, color, dibujo y pie de página, como en un apartado.', 'Los diagramas salen de tu gestor de acordes.', 'Con una nota elegida valen los botones y las teclas de insertar: línea en blanco, salto de columna y salto de página. Sus marcas se eligen, se mueven y se quitan como las de las canciones.'],
                look: [PAGES],
                async play(t) {
                    await t.click(EDIT, 'Abre el menú Edición');
                    await t.click('#btn-chord-sheets', 'Pulsa «Hojas de acordes»');
                    await t.click('#chords-picker [data-ref="variations"] .tag-chip-btn:not(.selected)', 'Marca otra variación');
                    await t.point('#chords-picker [data-ref="summary"]', 'Aquí ves cuántas páginas ocuparán.');
                    await t.click('#btn-apply-chords', 'Pulsa «Aplicar»');
                    await t.point(PAGES, 'Las hojas quedan al final del libro.');
                    await t.click('.wy-sheet-zone[data-key="Re"]', 'Pulsa una nota');
                    await t.click('#sheets-size-field [data-size="1"]', 'Haz los diagramas más grandes');
                    await t.click('#btn-ins-pagebreak', 'Inserta un salto de página, como entre las canciones');
                    await t.click('#btn-close-sheets-panel', 'Cierra el panel.');
                    await t.click(EDIT, 'Para cambiar su cabecera, vuelve al menú');
                    await t.click('#btn-chord-sheets', 'Abre otra vez la ventana');
                    await t.click('#btn-chords-head', 'Pulsa «Cabecera…»');
                    await t.until('#composer .cb-sheets');
                    await t.click('#composer .cb-sheets [data-act="heads"]', 'Pulsa la cabecera para ver las que hay');
                    await t.click('#composer .cb-sheets [data-act="head"][data-id="notas"]', 'Elige una');
                    await t.click('#btn-apply-composer', 'Pulsa «Aplicar»');
                    await t.until(isComposerClosed);
                },
            },
            {
                title: 'Actualizar letras',
                text: 'Si corriges una canción en el panel, tráela al cantoral sin perder la maquetación. Antes de aplicar nada ves qué cambia, y te pregunta por las canciones nuevas de las secciones enteras.',
                tips: ['Si dejas una canción nueva sin marcar, no volverá a preguntarte por ella.', 'También te avisa de las que ya no están en tu ordenador.'],
                web: {
                    text: 'Si se corrige una canción en la web, tráela a tu cantoral sin perder la maquetación. Antes de aplicar nada ves qué cambia, y te pregunta por las canciones nuevas de las secciones enteras.',
                    tips: ['Si dejas una canción nueva sin marcar, no volverá a preguntarte por ella.', 'También te avisa de las que ya no están en la web.'],
                },
                async play(t) {
                    await t.click(EDIT, 'Abre el menú Edición');
                    await t.click('#btn-refresh-lyrics', 'Pulsa «Actualizar letras»');
                    await t.point('#lyrics-body .cb-lyrics-group:last-child', 'Las que cambian conservan tus saltos e imágenes.');
                    await t.click('#lyrics-body [name="add"]', 'Desmarca la nueva si no la quieres');
                    await t.click('#btn-apply-lyrics', 'Pulsa «Actualizar»');
                },
            },
        ],
    },
    {
        title: 'Guardar e imprimir',
        steps: [
            {
                title: 'Blanco y negro',
                text: 'Pasa el cantoral a un diseño pensado para imprimir sin color. No es solo quitar el color: cambian los adornos, las cabeceras y las portadas. No mueve ninguna línea de sitio.',
                tips: ['Se guarda con el cantoral. Vuelve a pulsar el botón para recuperar el color.'],
                look: [PAGES],
                setup: (t) => t.editor.goToPage(t.editor.state.sectionPages.banner || 1),
                async play(t) {
                    await t.click('#btn-bn', 'Pasa a blanco y negro');
                    await t.until(() => t.editor.state.isBn && !t.editor.state.isSaving);
                    await t.point(PAGES, 'Así saldrá en el papel.');
                    await t.click('#btn-bn', 'Vuelve al color');
                    await t.until(() => !t.editor.state.isBn && !t.editor.state.isSaving);
                },
            },
            {
                title: 'Poner nombre y guardar',
                text: 'Cambia el nombre del cantoral en la barra de arriba. Mientras haya cambios pendientes verás «Sin guardar»; si intentas salir, el navegador te avisa.',
                tips: ['«Guardar como…», en el menú Archivo, crea una copia con otro nombre: útil para partir del cantoral del año pasado.'],
                setup: (t) => insertAt(t, 3, 'blank'),
                async play(t) {
                    await t.type('#file-name', 'Cantoral de Pascua', 'Escribe un nombre');
                    await t.point('#dirty-pill', 'Hay cambios pendientes.');
                    await t.click('#btn-save-tex', 'Guárdalo');
                    await t.key('Ctrl', 'S', 'También con el teclado');
                },
            },
            {
                title: 'Compilar el PDF',
                text: 'Genera el PDF listo para imprimir y lo descarga. Un cantoral completo tarda en torno a un minuto. Si ya tiene archivo, también lo guarda.',
                tips: ['Si algo falla, el menú Archivo muestra el registro de compilación.'],
                async play(t) {
                    await t.click('#btn-save-compile', 'Pulsa «Compilar PDF»');
                    await t.until('#btn-open-pdf');
                    await t.point('#btn-open-pdf', 'Este icono abre el último PDF en otra pestaña.');
                },
                web: {
                    title: 'Imprimir o guardar el PDF',
                    text: 'Prepara todas las páginas y abre la ventana de impresión del navegador. Desde ahí puedes imprimir el cantoral o guardarlo como PDF.',
                    tips: ['Lo que ves en el editor es lo que sale en el papel, sin las marcas.', 'Guarda también el .cgsf: el PDF no se puede volver a editar.'],
                    async play(t) {
                        await t.click('#btn-save-compile', 'Pulsa «PDF»');
                        await t.until('#print-modal:not(.hidden)');
                        await t.point('#print-modal ol', 'Así se guarda como PDF.');
                        await t.click('#btn-print', 'Pulsa «Continuar»');
                    },
                },
            },
            {
                title: 'Todos los atajos',
                isTour: true,
                text: 'Con el teclado se maqueta mucho más rápido. Las letras funcionan cuando no estás escribiendo en un campo.',
                extra: SHORTCUTS.map(([title, list]) => `<section><h4>${title}</h4><dl>${list.map(([names, what]) => `<div><dt>${kbd(...names)}</dt><dd>${what}</dd></div>`).join('')}</dl></section>`).join(''),
                async play(t) {
                    await t.point('.wy-toolbar-left', 'Los botones de insertar llevan escrita su tecla.');
                    await t.point('#btn-tutorial', 'Vuelve a este tutorial cuando quieras.');
                },
            },
        ],
    },
];

// En la página pública algunos pasos son distintos
if (document.documentElement.hasAttribute('data-web')) {
    for (const step of CHAPTERS.flatMap((chapter) => chapter.steps)) Object.assign(step, step.web);
}
