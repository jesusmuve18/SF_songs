/**
 * Tutorial del editor de cantorales: una visita guiada sobre la propia pantalla. Cada paso ilumina los elementos
 * reales, un cursor los usa con un cantoral de prácticas, un bocadillo dice al lado qué se está haciendo y una ficha
 * explica la función. Con «Pruébalo tú» las acciones esperan a que las haga quien mira. Los pasos están en
 * tutorial-escenas.mjs; lo que el tutorial puede hacer con el editor, en practiceEditor (editor/practicas.js); y el
 * cursor y el bocadillo, en demostracion.mjs, que comparte con el tutorial de la web.
 */
import { createRun, finder, isVisible, NO_SIDE, overlap, placeBubble, STOPPED } from '../javascript/modules/demostracion.mjs';
import { CHAPTERS } from './tutorial-escenas.mjs';

const STEPS = CHAPTERS.flatMap((chapter) => chapter.steps);
const LIT_PAD = 6;   // aire alrededor de lo iluminado
const GAP = 18;      // separación entre la ficha y lo que señala
const EDGE = 12;     // separación entre la ficha y el borde de la ventana

// Lo que se abre durante una demostración también se ilumina
// (el panel de la canción sale con cualquier línea: solo se ilumina en su paso)
const OPEN_PARTS = '.mb-drop:not(.hidden), .wy-img-panel:not(.hidden, .wy-song-panel), #toast:not(.hidden)';
const OPEN_WINDOW = '.modal-backdrop:not(.hidden) > .modal';

// Dentro de una ventana, la ficha procura no tapar esto
const CONTROLS = 'button, input, select, textarea, label, .song-item, .cb-page, .wy-image-stage';

const TEMPLATE = `
    <svg class="tu-dim" aria-hidden="true"><mask id="tu-mask"><rect width="100%" height="100%" fill="#fff"/><g></g></mask><rect width="100%" height="100%" mask="url(#tu-mask)"/></svg>
    <div class="tu-ring hidden"></div>
    <div class="tu-keys hidden"></div>
    <div class="tu-cursor"></div>
    <div class="tu-bubble hidden"><span class="tu-caption" role="status"></span></div>
    <section class="tu-card" role="dialog" aria-labelledby="tu-heading">
        <header>
            <select aria-label="Ir a un paso">${CHAPTERS.map((chapter) => `
                <optgroup label="${chapter.title}">${chapter.steps.map((step) => `<option value="${STEPS.indexOf(step)}">${STEPS.indexOf(step) + 1}. ${step.title}</option>`).join('')}</optgroup>`).join('')}
            </select>
            <button type="button" class="btn-icon" data-act="close" title="Salir del tutorial (Esc)" aria-label="Salir del tutorial">&times;</button>
        </header>
        <div class="tu-text">
            <h3 id="tu-heading"></h3>
            <p></p>
            <div class="tu-extra"></div>
            <ul></ul>
        </div>
        <div class="tu-now">
            <button type="button" class="btn-tool" data-act="pause"></button>
            <button type="button" class="btn-tool" data-act="try"></button>
        </div>
        <div class="tu-progress" aria-hidden="true"><i></i></div>
        <footer>
            <span class="tu-count"></span>
            <button type="button" class="btn btn-ghost btn-sm" data-act="prev">Anterior</button>
            <button type="button" class="btn btn-primary btn-sm" data-act="next"></button>
        </footer>
    </section>`;

const find = finder(() => window);
/** Lo que está en una lista con su propio desplazamiento se pone a la vista. */
const reveal = (node) => {
    if (node.closest('.cb-scroll, .modal-body, .song-list, .chp-grid, .wy-image-browser')) node.scrollIntoView({ block: 'nearest' });
};

let last = 0; // paso en el que se quedó, mientras no se recargue la página

export async function openTutorial(editor) {
    await editor.start();
    const opener = document.activeElement;
    const root = document.createElement('div');
    root.className = 'tu-tour';
    root.innerHTML = TEMPLATE;
    document.body.appendChild(root);

    const $ = (sel) => root.querySelector(sel);
    const button = (act) => $(`[data-act="${act}"]`);
    const card = $('.tu-card');
    const ring = $('.tu-ring');
    const dim = $('.tu-dim');
    const bubble = $('.tu-bubble');
    const isStill = matchMedia('(prefers-reduced-motion: reduce)').matches;
    // look: destinos iluminados todo el paso; target: el que se señala; allowed: el que se puede usar a mano
    const scene = { look: [], target: null, allowed: null, also: null };
    const parts = { extra: { editor }, reveal, watch: () => editor.state.lines.join('\n'), scene, cursor: $('.tu-cursor'), keys: $('.tu-keys'), caption: $('.tu-caption'), isStill };
    let index = last;
    let run = null;
    let isTry = false;
    let isPaused = false;
    let isDone = false;
    let isOpen = true;
    let spot = { left: 0, top: 0 }; // dónde está la ficha
    let side = NO_SIDE; // dónde está el bocadillo (placeBubble)

    // -----------------------------------------------------------------------
    // PANTALLA: se repasa en cada fotograma, porque el editor se mueve por debajo (zoom, páginas, menús)
    // -----------------------------------------------------------------------
    const rectOf = (node) => {
        const box = node.getBoundingClientRect();
        return {
            left: Math.max(0, box.left - LIT_PAD), top: Math.max(0, box.top - LIT_PAD),
            right: Math.min(innerWidth, box.right + LIT_PAD), bottom: Math.min(innerHeight, box.bottom + LIT_PAD),
        };
    };
    const rectsOf = (nodes) => nodes.filter(isVisible).map(rectOf).filter((r) => r.right > r.left && r.bottom > r.top);
    let painted = '';

    /** Busca para la ficha el sitio que menos tape; solo la mueve si donde está estorba. */
    function placeCard(target, lit) {
        const [w, h] = [card.offsetWidth, card.offsetHeight];
        const maxX = innerWidth - w - EDGE;
        const maxY = innerHeight - h - EDGE;
        const at = (left, top) => ({ left: Math.max(EDGE, Math.min(maxX, left)), top: Math.max(EDGE, Math.min(maxY, top)) });
        const cost = ({ left, top }) => {
            const box = { left, top, right: left + w, bottom: top + h };
            let sum = target && overlap(box, target) ? 1e7 + overlap(box, target) * 40 : 0; // nunca encima de lo que señala
            for (const r of lit) sum += overlap(box, r) * r.weight;
            return sum;
        };
        const spots = [EDGE, maxX / 2, maxX].flatMap((x) => [EDGE + 100, maxY / 2, maxY - 40].map((y) => at(x, y)));
        if (target) {
            const [midX, midY] = [(target.left + target.right - w) / 2, (target.top + target.bottom - h) / 2];
            spots.unshift(at(midX, target.bottom + GAP), at(target.right + GAP, midY), at(target.left - w - GAP, midY), at(midX, target.top - h - GAP));
        }
        const near = (s) => (target ? Math.hypot(s.left + w / 2 - (target.left + target.right) / 2, s.top + h / 2 - (target.top + target.bottom) / 2) * 25 : 0);
        const current = at(spot.left, spot.top);
        const currentCost = cost(current);
        const best = spots.reduce((a, b) => (cost(b) + near(b) < cost(a) + near(a) ? b : a));
        spot = spot.isFresh || currentCost > cost(best) + w * h * 0.35 ? best : current;
        card.style.transform = `translate(${Math.round(spot.left)}px, ${Math.round(spot.top)}px)`;
    }

    function paint() {
        if (!isOpen) return;
        requestAnimationFrame(paint);
        const windows = [...document.querySelectorAll(OPEN_WINDOW)].filter(isVisible);
        const aimed = scene.target ? find(scene.target) : null;
        const target = isVisible(aimed) ? rectsOf([aimed])[0] : null;
        const also = scene.also ? rectsOf([find(scene.also)]) : [];
        const look = windows.length ? [] : rectsOf(scene.look.map(find));
        const open = rectsOf([...document.querySelectorAll(OPEN_PARTS)]);
        const edited = windows.length ? [] : rectsOf([...document.querySelectorAll('#wy-spread .wy-item.selected')]);
        const keysAt = rectsOf([parts.keys])[0] || null; // si toca pulsar una tecla, el bocadillo va con ella
        const now = JSON.stringify([parts.caption.textContent, keysAt, target, also, edited, look, open, windows.length, innerWidth, innerHeight, card.offsetHeight, spot.isFresh]);
        if (now === painted) return;
        painted = now;
        // Una ventana ya oscurece lo que tiene detrás
        dim.classList.toggle('is-off', windows.length > 0 || !document.querySelector('#pdf-overlay').classList.contains('hidden'));
        dim.querySelector('g').innerHTML = [target, ...also, ...look, ...open].filter(Boolean)
            .map((r) => `<rect x="${r.left}" y="${r.top}" width="${r.right - r.left}" height="${r.bottom - r.top}" rx="9" fill="#000"/>`).join('');
        ring.classList.toggle('hidden', !target);
        if (target) Object.assign(ring.style, { left: `${target.left}px`, top: `${target.top}px`, width: `${target.right - target.left}px`, height: `${target.bottom - target.top}px` });
        // Un menú cerrado que se va a abrir también necesita su sitio
        if (target && aimed.matches('.mb-title')) open.push({ left: target.left, top: target.bottom, right: target.left + 310, bottom: target.bottom + 400 });
        const weigh = (rects, weight) => rects.map((r) => ({ ...r, weight }));
        const inWindow = rectsOf(windows.flatMap((node) => [...node.querySelectorAll(CONTROLS)]));
        const near = [...weigh([...also, ...edited], 40), ...weigh(open, 12), ...weigh(inWindow, 5)];
        const { box: said, side: next } = placeBubble({ bubble, side, anchor: keysAt || target, lit: near, width: innerWidth, height: innerHeight });
        side = next;
        placeCard(target, [...near, ...weigh([said, keysAt].filter(Boolean), 200), ...weigh(look, 1), ...weigh(rectsOf(windows), 1)]);
        spot.isFresh = false;
    }

    // -----------------------------------------------------------------------
    // PASOS
    // -----------------------------------------------------------------------
    function renderControls() {
        const isTour = Boolean(STEPS[index].isTour);
        const [icon, text] = isTry || isDone ? ['refresh', 'Repetir'] : isPaused ? ['play', 'Seguir'] : ['pause', 'Pausar'];
        button('pause').innerHTML = `<i class="ico i-${icon}" aria-hidden="true"></i>${text}`;
        button('try').innerHTML = `<i class="ico i-${isTry ? 'play' : 'hand'}" aria-hidden="true"></i>${isTry ? 'Ver la demostración' : 'Pruébalo tú'}`;
        button('try').classList.toggle('hidden', isTour);
    }

    async function play() {
        run?.stop();
        isPaused = false;
        isDone = false;
        const step = STEPS[index];
        Object.assign(scene, { look: [], target: null, allowed: null, also: null });
        const current = createRun({ ...parts, isTry });
        run = current;
        root.classList.toggle('is-try', isTry);
        parts.keys.classList.add('hidden');
        parts.caption.textContent = '';
        renderControls();
        try {
            editor.reset();
            step.look?.forEach((target) => scene.look.push(target));
            await step.setup?.(current.t);
            if (!card.contains(document.activeElement)) button('next').focus({ preventScroll: true });
            await current.t.wait(isTry ? 0 : 1100);
            await step.play(current.t);
            await current.t.wait(isTry ? 0 : 900);
            parts.caption.textContent = isTry ? '¡Hecho! Ya sabes cómo va.' : '';
            isDone = true;
        } catch (err) {
            if (err === STOPPED) return;
            console.error(err);
            parts.caption.textContent = 'No se ha podido completar la demostración.';
            isDone = true;
        }
        if (run === current) renderControls();
    }

    function show(to) {
        index = last = Math.max(0, Math.min(STEPS.length - 1, to));
        const step = STEPS[index];
        $('select').value = String(index);
        $('.tu-text h3').textContent = step.title;
        $('.tu-text p').textContent = step.text;
        $('.tu-extra').innerHTML = step.extra || '';
        $('.tu-text ul').innerHTML = (step.tips || []).map((tip) => `<li>${tip}</li>`).join('');
        $('.tu-text').scrollTop = 0;
        card.classList.toggle('is-wide', Boolean(step.extra));
        $('.tu-count').textContent = `Paso ${index + 1} de ${STEPS.length}`;
        $('.tu-progress i').style.width = `${((index + 1) / STEPS.length) * 100}%`;
        button('prev').disabled = index === 0;
        button('next').textContent = index === STEPS.length - 1 ? 'Terminar' : 'Siguiente';
        isTry = false;
        spot.isFresh = true;
        side = NO_SIDE;
        button('next').focus({ preventScroll: true });
        play();
    }

    function close() {
        isOpen = false;
        run?.stop();
        for (const type of BLOCKED) window.removeEventListener(type, onPointer, { capture: true });
        window.removeEventListener('keydown', onKey, true);
        root.remove();
        editor.stop();
        opener?.focus?.();
    }

    function next() {
        if (index < STEPS.length - 1) {
            show(index + 1);
            return;
        }
        last = 0; // terminado: la próxima vez, desde el principio
        close();
    }

    // -----------------------------------------------------------------------
    // RATÓN Y TECLADO: del editor solo se puede usar lo que el paso está pidiendo
    // -----------------------------------------------------------------------
    const BLOCKED = ['pointerdown', 'mousedown', 'touchstart', 'click', 'dblclick', 'auxclick', 'contextmenu', 'dragstart', 'wheel'];
    const isAllowed = (node) => node instanceof Node && (card.contains(node) || Boolean(scene.allowed && find(scene.allowed)?.contains(node)));

    function onPointer(ev) {
        if (!ev.isTrusted) return; // lo hace la demostración
        if (ev.type === 'wheel' ? !(ev.ctrlKey || ev.metaKey) : isAllowed(ev.target)) return;
        ev.preventDefault();
        ev.stopPropagation();
    }
    for (const type of BLOCKED) window.addEventListener(type, onPointer, { capture: true, passive: false });

    function onTab(ev) {
        const stops = [...card.querySelectorAll('button, select')].filter((node) => !node.disabled && isVisible(node));
        const target = scene.allowed && find(scene.allowed);
        if (target?.matches('button, a, input, select, textarea, [tabindex]')) stops.push(target);
        const at = stops.indexOf(document.activeElement);
        stops[(at + (ev.shiftKey ? -1 : 1) + stops.length) % stops.length].focus({ preventScroll: true });
    }

    // En la fase de captura, para que las teclas no lleguen al editor
    function onKey(ev) {
        if (!ev.isTrusted) return;
        const isInCard = card.contains(ev.target);
        const isMine = !isInCard && isAllowed(ev.target); // p. ej. el deslizador que hay que mover
        if (isMine && !['Escape', 'Tab'].includes(ev.key)) return;
        ev.stopPropagation();
        if (run.onKey(ev)) ev.preventDefault();
        else if (ev.key === 'Escape') close();
        else if (ev.key === 'Tab') {
            ev.preventDefault();
            onTab(ev);
        } else if (isInCard && ev.target.matches('select')) return;
        else if (ev.key === 'ArrowRight' && index < STEPS.length - 1) show(index + 1);
        else if (ev.key === 'ArrowLeft' && index > 0) show(index - 1);
        else if (!isInCard || ev.ctrlKey || ev.metaKey) ev.preventDefault();
    }
    window.addEventListener('keydown', onKey, true);

    $('select').addEventListener('change', (ev) => show(Number(ev.target.value)));
    card.addEventListener('click', (ev) => {
        const act = ev.target.closest('[data-act]')?.dataset.act;
        if (act === 'close') close();
        else if (act === 'prev') show(index - 1);
        else if (act === 'next') next();
        else if (act === 'try') {
            isTry = !isTry;
            play();
        } else if (act === 'pause') {
            if (isTry || isDone) {
                play();
                return;
            }
            isPaused = !isPaused;
            run.setPaused(isPaused);
            renderControls();
        }
    });

    parts.cursor.style.transform = `translate(${innerWidth / 2}px, ${innerHeight / 2}px)`;
    show(index);
    paint();
}
