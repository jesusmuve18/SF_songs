'use strict';

// Actualizar letras y nombre del archivo

let answerLyrics = null; // resuelve la ventana abierta

/**
 * Enseña lo que cambiaría y pregunta por las canciones nuevas y por las que ya no están.
 * Devuelve { add, drop } con lo elegido, o null si se cancela.
 */
function askLyrics({ changed, fresh, missing }) {
    const group = (title, help, rows) => {
        const box = document.createElement('section');
        box.className = 'cb-lyrics-group';
        box.innerHTML = '<h4></h4><p></p><div></div>';
        box.querySelector('h4').textContent = title;
        box.querySelector('p').textContent = help;
        box.querySelector('div').append(...rows);
        return box;
    };
    const check = (name, song, detail) => {
        const row = document.createElement('label');
        row.className = 'check-row';
        row.innerHTML = '<input type="checkbox" checked><span></span><small></small>';
        row.firstChild.name = name;
        row.firstChild.value = song.slug;
        row.children[1].textContent = song.title;
        row.children[2].textContent = detail;
        return row;
    };
    const plain = (title) => Object.assign(document.createElement('div'), { className: 'cb-lyrics-row', textContent: title });
    const groups = [];
    if (fresh.length) groups.push(group(`Nuevas (${fresh.length})`, 'Marca las que quieras añadir. Por las demás no se volverá a preguntar; podrás añadirlas desde «Canciones».', fresh.map((s) => check('add', s, s.section))));
    if (missing.length) groups.push(group(`Ya no están en ${isWeb ? 'la web' : 'este ordenador'} (${missing.length})`, 'Se han borrado, o han cambiado de título o autor. Las que desmarques se quedan como están.', missing.map((s) => check('drop', s, s.hasLayout ? 'quitar, con sus ajustes' : 'quitar'))));
    if (changed.length) groups.push(group(`Cambian (${changed.length})`, 'Conservan tus saltos, espacios e imágenes.', changed.map(plain)));
    if (!groups.length) groups.push(group('Diseño', 'Las letras ya están al día, pero han cambiado los diagramas de acordes o algún detalle del diseño.', []));
    el.lyricsBody.replaceChildren(...groups);
    el.lyricsModal.classList.remove('hidden');
    el.btnApplyLyrics.focus();
    return new Promise((done) => {
        answerLyrics = (accepted) => {
            answerLyrics = null;
            el.lyricsModal.classList.add('hidden');
            const chosen = (name) => Array.from(el.lyricsBody.querySelectorAll(`[name="${name}"]:checked`), (box) => box.value);
            done(accepted ? { add: chosen('add'), drop: chosen('drop') } : null);
        };
    });
}

async function refreshLyricsKeepingLayout() {
    if (state.isSaving || !state.docId) return;
    if (practice) {
        const [first, second, third] = state.songs;
        const decisions = await askLyrics({
            changed: [first.title, second.title],
            fresh: [{ slug: 'nueva', title: 'Canción nueva de ejemplo', section: 'General' }],
            missing: [{ slug: 'borrada', title: third.title, hasLayout: true }],
        });
        if (decisions) showToast('Letras actualizadas · 3 ajustes conservados. Falta guardar.', 'ok');
        return;
    }
    setSaving(true);
    try {
        const content = upgradeLegacyLayoutTex(state.lines.join('\n'));
        let data = await editorApi('refresh-lyrics', { id: state.docId, content });
        const hasQuestions = data.fresh.length + data.missing.length > 0;
        // El estilo en blanco y negro no llega del servidor: no cuenta como cambio
        if (!hasQuestions && data.changed.length === 0 && (data.isSame || state.isBn)) {
            const lines = await prepareContent(data.content);
            if (data.isSame || structure.withoutTags(lines.join('\n')) === structure.withoutTags(content)) {
                showToast('Las letras ya estaban al día.', 'ok');
                return;
            }
        }
        const decisions = await askLyrics(data);
        if (!decisions) return;
        if (hasQuestions) data = await editorApi('refresh-lyrics', { id: state.docId, content, decisions });

        adoptLines(await prepareContent(data.content));
        const kept = data.message.match(/(\d+) ajustes de maquetación/);
        showToast(`Letras actualizadas${kept ? ` · ${kept[1]} ajustes conservados` : ''}. Falta guardar.`, 'ok');
    } catch (err) {
        showToast(err.message, 'error');
    } finally {
        setSaving(false);
    }
}

el.btnApplyLyrics.addEventListener('click', () => answerLyrics?.(true));
el.btnCancelLyrics.addEventListener('click', () => answerLyrics?.(false));
el.btnCloseLyrics.addEventListener('click', () => answerLyrics?.(false));
