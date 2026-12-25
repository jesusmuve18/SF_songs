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
const row = (n) => block(1, `.cb-row:nth-child(${n})`);
const checkRow = (ref) => () => document.querySelector(`#composer [data-ref="${ref}"]`)?.closest('label');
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

const blockOrder = () => [...document.querySelectorAll('#composer .cb-block .cb-name')].map((node) => node.value).join('|');
const songOrder = () => [...document.querySelectorAll('#composer .cb-row')].map((node) => node.dataset.slug).join('|');

const SHORTCUTS = [
    ['Insertar', [[['B'], 'línea en blanco'], [['C'], 'salto de columna'], [['P'], 'salto de página'], [['I'], 'imagen'], [['D'], 'debajo'], [['E'], 'encima']]],
    ['Lo seleccionado', [[['↑'], 'subir'], [['↓'], 'bajar'], [['Supr'], 'quitar'], [['Esc'], 'soltar'], [['Ctrl', 'Z'], 'deshacer'], [['Ctrl', 'Y'], 'rehacer']]],
    ['Ver y guardar', [[['←'], 'página anterior'], [['→'], 'página siguiente'], [['Ctrl', 'K'], 'buscar canción'], [['Ctrl', '+'], 'acercar'], [['Ctrl', '−'], 'alejar'], [['Ctrl', '0'], 'ajustar'], [['M'], 'marcas'], [['Ctrl', 'S'], 'guardar']]],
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
                text: '«Nuevo» abre una ventana para elegir las canciones, la portada y las opciones. Puedes partir del cantoral oficial y cambiar lo que quieras.',
                tips: ['También está en la pantalla de inicio.', 'Todo lo que elijas se puede cambiar después.'],
                async play(t) {
                    await t.click(FILE, 'Abre el menú Archivo');
                    await t.click('#btn-new', 'Pulsa «Nuevo»');
                    await t.click('#composer [data-act="official"]', 'Empieza con el cantoral oficial');
                    await t.point('#composer [data-ref="blocks"]', 'Ya lleva sus canciones, repartidas en apartados.');
                    await t.click('#composer [data-tab="cover"]', 'Mira la portada y los textos');
                    await t.point('#btn-apply-composer', '«Crear cantoral» lo abre en el editor.');
                },
            },
            {
                title: 'Abrir un cantoral',
                text: 'Los cantorales se guardan en archivos .cgsf, que llevan dentro todo: letras, maquetación, imágenes y portada. Puedes tenerlos donde quieras y pasárselos a otra persona.',
                tips: ['También abre archivos .tex y los antiguos .cantoral.', 'Con un archivo de otra persona pide confirmación antes de abrirlo.'],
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
                text: 'Escribe parte del título o su número y elige la canción: el editor va directo a su página. El menú «Ir a» lleva también a la portada, el índice, los discos y los acordes.',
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
                tips: [`${kbd('Ctrl', 'rueda del ratón')} acerca hacia donde apuntas.`, `${kbd('Ctrl', '+')}, ${kbd('Ctrl', '−')} y ${kbd('Ctrl', '0')} para acercar, alejar y ajustar.`],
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
                title: 'Recortar una imagen',
                text: 'Pulsa «Recortar» y arrastra los bordes para quedarte con una parte; arrastra el centro para mover el encuadre. La imagen original no se toca: «Quitar recorte» la devuelve entera.',
                tips: ['Doble clic en la imagen también abre el recorte.', `${kbd('Intro')} aplica · ${kbd('Esc')} cancela.`],
                look: [songPage],
                setup: (t) => imageAt(t, 3),
                async play(t) {
                    const watch = () => JSON.stringify(t.editor.state.crop);
                    const height = () => inPage('.wy-image')().getBoundingClientRect().height;
                    await t.click(inPage('.wy-image'), 'Selecciona la imagen');
                    await t.click('#btn-crop', 'Pulsa «Recortar»');
                    await t.drag(inPage('.wy-crop [data-pos="s"]'), [0, -height() * 0.3], 'Sube el borde de abajo', { watch });
                    await t.drag(inPage('.wy-crop [data-pos="e"]'), [-height() * 0.2, 0], 'Mete el borde derecho', { watch });
                    await t.click('#btn-crop-ok', 'Aplica el recorte');
                    await t.point('#btn-uncrop', 'Con «Quitar recorte» vuelve entera.');
                },
            },
            {
                title: 'Imagen a dos columnas',
                text: '«Dos columnas» deja que la imagen ocupe todo el ancho de la página. Si pisa la letra de al lado, el editor te avisa para que la reduzcas o apartes ese texto con un salto.',
                look: [songPage],
                setup: (t) => imageAt(t, 3),
                async play(t) {
                    await t.click(inPage('.wy-image'), 'Selecciona la imagen');
                    await t.click('#btn-wide', 'Pulsa «Dos columnas»');
                    await t.slide('#img-zoom-range', 85, 'Agrándala');
                    if (!document.querySelector('#img-overlap').classList.contains('hidden')) await t.point('#img-overlap', 'Aquí avisa de que pisa la letra de al lado.');
                },
            },
        ],
    },
    {
        title: 'Canciones y contenido',
        steps: [
            {
                title: 'Añadir y quitar canciones',
                text: 'El botón «Canciones» abre la lista del cantoral. A la izquierda están todas las que tienes; a la derecha, las que lleva el libro. Añade una sección entera o canciones sueltas.',
                tips: ['El buscador encuentra por título y por autor.', 'Lo que ya habías maquetado se conserva.'],
                async play(t) {
                    await t.click('#btn-songs', 'Pulsa «Canciones»');
                    await t.click('#composer [data-act="fold-section"]', 'Abre una sección');
                    await t.click('#composer .cb-pick:not(.is-in)', 'Añade una canción');
                    await t.type('#composer [data-ref="search"]', 'paz', 'O búscala por su título');
                    await t.click('#composer .cb-pick:not(.is-in)', 'Añádela también');
                    await t.click(() => document.querySelector('#composer .cb-pick.is-in'), 'Vuelve a pulsarla para quitarla');
                    await t.point('#btn-apply-composer', '«Aplicar» lleva los cambios al libro.');
                },
            },
            {
                title: 'Organizar los apartados',
                text: 'Cada apartado puede llevar título en el libro. Únelos para mezclar sus canciones, como General y Oración en el cantoral oficial, o sepáralos por secciones.',
                tips: ['Las flechas de cada apartado también lo cambian de sitio.', 'Para dejarlo sin título, borra su nombre.'],
                setup: openSongs,
                async play(t) {
                    await t.type(block(1, '.cb-name'), 'Celebraciones', 'Cambia el título de un apartado');
                    await t.drag(block(2, '.cb-grip'), block(1), 'Arrástralo por sus puntos para cambiarlo de sitio', { at: 0.15, isNative: true, watch: blockOrder });
                    await t.click(block(2, '[data-act="merge"]'), 'Únelo con el de arriba');
                    await t.click(block(1, '[data-act="split"]'), 'Y vuelve a separarlos');
                },
            },
            {
                title: 'Ordenar las canciones',
                text: 'Un apartado puede ir en orden alfabético, en el del disco o a mano. Al arrastrar una canción, el orden pasa a ser «A mano» y la numeración se rehace sola.',
                tips: ['También puedes llevar una canción a otro apartado.'],
                setup: openFirstBlock,
                async play(t) {
                    await t.drag(row(4), row(1), 'Arrastra una canción al principio', { at: 0.2, isNative: true, watch: songOrder });
                    await t.key('Alt', '↓', 'O muévela con el teclado', { on: row(1) });
                    await t.choose(block(1, 'select'), 'alpha', 'Vuelve al orden alfabético');
                },
            },
            {
                title: 'Portada y textos',
                text: 'Elige la portada del grupo con tu título, o una propia. Ahí mismo se cambian la edición y el texto de presentación, y ves cómo quedan.',
                tips: ['Para una portada propia, lo mejor es un PDF A5 vertical (148 × 210 mm). También vale PNG o JPG.'],
                web: { tips: ['La portada propia es una imagen PNG o JPG con la forma de un A5 vertical (148 × 210 mm).'] },
                async play(t) {
                    await t.click(EDIT, 'Abre el menú Edición');
                    await t.click('#btn-cover', 'Pulsa «Portada y opciones»');
                    await t.type('#cb-titulo', 'Pascua', 'Escribe el título');
                    await t.type('#cb-edicion', 'Edición 2027', 'Y la edición');
                    await t.click(radio('own'), 'También puedes usar una portada propia');
                    await t.point('#composer [data-ref="drop"]', 'Elige el archivo o arrástralo hasta aquí.');
                    await t.click(radio('group'), 'Vuelve a la del grupo');
                },
            },
            {
                title: 'Opciones del libro',
                text: 'Decide el color de los acordes, si hay índice, si se ven las pestañas con la letra en el canto de la página y si se imprimen los comentarios.',
                tips: ['Los comentarios se añaden o se quitan la próxima vez que actualices las letras.'],
                setup: (t) => openSongs(t, { tab: 'cover' }),
                async play(t) {
                    await t.click('#composer [data-tab="options"]', 'Ve a «Opciones»');
                    await t.click('#composer .color-swatch:nth-child(3)', 'Elige otro color para los acordes');
                    await t.click(checkRow('indice'), 'Quita el índice');
                    await t.point(checkRow('thumbs'), 'Las pestañas ayudan a encontrar la letra al hojear.');
                    await t.point(checkRow('comments'), 'Y los comentarios se pueden imprimir o no.');
                },
            },
            {
                title: 'Hojas de acordes',
                text: 'Añade al final del libro los diagramas de los acordes. Marca las variaciones que quieras para las 12 notas, o acordes sueltos.',
                tips: ['Para quitarlas, vuelve a abrir esta ventana.', 'Los diagramas salen de tu gestor de acordes.'],
                look: [PAGES],
                async play(t) {
                    await t.click(EDIT, 'Abre el menú Edición');
                    await t.click('#btn-chord-sheets', 'Pulsa «Hojas de acordes»');
                    await t.click('#chords-picker [data-ref="variations"] .tag-chip-btn:not(.selected)', 'Marca otra variación');
                    await t.point('#chords-picker [data-ref="summary"]', 'Aquí ves cuántas páginas ocuparán.');
                    await t.click('#btn-apply-chords', 'Pulsa «Aplicar»');
                    await t.point(PAGES, 'Las hojas quedan al final del libro.');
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
                text: 'Pasa el cantoral a un diseño pensado para imprimir sin color. No es solo quitar el color: cambian los adornos y las portadas de los discos. No mueve ninguna línea de sitio.',
                tips: ['Se guarda con el cantoral. Vuelve a pulsar el botón para recuperar el color.'],
                look: [PAGES],
                setup: (t) => t.editor.goToPage(t.editor.state.sectionPages.albums || 1),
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
