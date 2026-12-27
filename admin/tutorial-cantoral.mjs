/**
 * Tutorial del editor de cantorales: una visita guiada sobre la propia pantalla. Cada paso ilumina los elementos
 * reales, un cursor los usa con un cantoral de prácticas, un bocadillo dice al lado qué se está haciendo y una ficha
 * explica la función. Con «Pruébalo tú» las
 * acciones esperan a que las haga quien mira. Los pasos están en tutorial-escenas.mjs; lo que el tutorial puede
 * hacer con el editor, en practiceEditor (editor/practicas.js).
 */
import { CHAPTERS } from './tutorial-escenas.mjs';

const STEPS = CHAPTERS.flatMap((chapter) => chapter.steps);
const STOPPED = Symbol('paso detenido');
const LIT_PAD = 6;   // aire alrededor de lo iluminado
const GAP = 18;      // separación entre la ficha y lo que señala
const BUBBLE_GAP = 12; // separación entre el bocadillo y lo que señala
const EDGE = 12;     // separación entre la ficha y el borde de la ventana

const KEYS = {
    Ctrl: null, Alt: null, Esc: 'Escape', Supr: 'Delete', Intro: 'Enter', '←': 'ArrowLeft', '→': 'ArrowRight', '↑': 'ArrowUp', '↓': 'ArrowDown',
};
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

const sleep = (ms) => new Promise((done) => { setTimeout(done, ms); });
/** Un destino es un selector o una función; se busca cada vez, porque el editor vuelve a dibujar las páginas. */
const find = (target) => (typeof target === 'function' ? target() : document.querySelector(target)) || null;
const isVisible = (node) => Boolean(node?.isConnected && node.getClientRects().length);
const centerOf = (node, at = 0.5) => {
    const box = node.getBoundingClientRect();
    return { x: box.left + box.width / 2, y: box.top + box.height * at };
};
/** Punto del tirador de un deslizador para un valor. */
const thumbOf = (range, value) => {
    const box = range.getBoundingClientRect();
    return { x: box.left + 8 + (box.width - 16) * ((value - range.min) / (range.max - range.min)), y: box.top + box.height / 2 };
};
const overlap = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

/**
 * Reproduce un paso. `scene` es el estado que dibuja la pantalla: { look, target, allowed }.
 * Los pasos solo usan lo que se devuelve en `t`.
 */
function createRun({ editor, scene, cursor, keys, caption, isTry, isStill }) {
    let isStopped = false;
    let isPaused = false;
    let resume = null;
    let waiting = null; // { done, reject, onKey? } de la acción que se espera a mano

    const check = () => { if (isStopped) throw STOPPED; };
    const place = ({ x, y }) => { cursor.style.transform = `translate(${x}px, ${y}px)`; };
    const say = (text) => { caption.textContent = isTry ? `Tu turno: ${text}` : text; };

    async function wait(ms) {
        await sleep(isTry ? Math.min(ms, 350) : ms);
        while (isPaused && !isStopped) await new Promise((done) => { resume = done; });
        check();
    }

    /** Espera a que algo aparezca o cambie en el editor. */
    async function until(test, ms = 15000) {
        const limit = performance.now() + ms;
        for (;;) {
            check();
            const value = typeof test === 'function' ? test() : isVisible(find(test));
            if (value) return value;
            if (performance.now() > limit) throw new Error(`El tutorial esperaba ${test}`);
            await sleep(60);
        }
    }

    /** Señala un destino y lo devuelve ya a la vista. */
    async function aim(target) {
        await until(() => isVisible(find(target)));
        const node = find(target);
        const pane = node.closest('.cb-scroll, .modal-body, .song-list, .chp-grid, .wy-image-browser');
        if (pane) node.scrollIntoView({ block: 'nearest' });
        scene.target = target;
        return node;
    }

    async function moveTo(target, at) {
        place(centerOf(await aim(target), at));
        await wait(isStill ? 200 : 750);
        const node = await aim(target);
        place(centerOf(node, at)); // por si se ha movido mientras tanto
        return node;
    }

    /** Espera a que se haga a mano: solo entonces se puede usar ese elemento. */
    function byHand(target, listen, extra = {}) {
        scene.allowed = target;
        find(target)?.focus?.({ preventScroll: true });
        let stop = null;
        return new Promise((done, reject) => {
            waiting = { done, reject, ...extra };
            stop = listen?.(done);
        }).finally(() => {
            waiting = null;
            scene.allowed = null;
            stop?.();
        }).then(() => sleep(60)).then(check);
    }

    const listenTo = (type, test, done) => {
        const on = (ev) => { if (test(ev)) setTimeout(done); }; // después de que el editor lo atienda
        window.addEventListener(type, on, true);
        return () => window.removeEventListener(type, on, true);
    };
    const isOn = (target) => (ev) => Boolean(find(target)?.contains(ev.target));

    async function press(times = 1) {
        for (let i = 0; i < times; i++) {
            cursor.classList.remove('is-down');
            void cursor.offsetWidth; // reinicia la animación
            cursor.classList.add('is-down');
            await wait(times > 1 ? 160 : 240);
        }
    }

    async function click(target, text, times = 1) {
        await aim(target);
        say(text);
        if (isTry) {
            const isHit = isOn(target);
            await byHand(target, (done) => listenTo('click', (ev) => isHit(ev) && (ev.detail === 0 || ev.detail >= times), done));
            return;
        }
        const node = await moveTo(target);
        await press(times);
        node.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: times }));
        await wait(650);
    }

    /** Pulsa una tecla o combinación: key('Ctrl', 'K', texto). on: elemento que la recibe; si no, el documento. */
    async function key(...args) {
        const on = typeof args.at(-1) === 'object' ? args.pop().on : null;
        const text = args.pop();
        const name = args.at(-1);
        const code = KEYS[name] || name.toLowerCase();
        const [ctrlKey, altKey] = [args.includes('Ctrl'), args.includes('Alt')];
        const send = () => {
            if (document.activeElement?.matches('input, select, textarea')) document.activeElement.blur();
            const node = on ? find(on) : document;
            if (on) node.focus({ preventScroll: true });
            node.dispatchEvent(new KeyboardEvent('keydown', { key: code, ctrlKey, altKey, bubbles: true, cancelable: true }));
        };
        if (on) await aim(on);
        say(text);
        keys.innerHTML = args.map((label) => `<kbd>${label}</kbd>`).join('<span>+</span>');
        keys.classList.remove('hidden');
        try {
            if (isTry) {
                await byHand(() => keys, (done) => listenTo('click', isOn(() => keys), done), {
                    onKey: (ev) => (ev.ctrlKey || ev.metaKey) === ctrlKey && ev.altKey === altKey
                        && (ev.key.toLowerCase() === code.toLowerCase() || (name === 'Supr' && ev.key === 'Backspace')),
                });
            } else {
                await wait(700);
                keys.classList.add('is-down');
                await wait(260);
            }
            send();
        } finally {
            keys.classList.remove('is-down');
            keys.classList.add('hidden');
        }
        await wait(700);
    }

    /** Escribe en un campo letra a letra. */
    async function type(target, value, text) {
        await click(target, text);
        const node = find(target);
        node.classList.add('tu-focus');
        node.value = '';
        for (const letter of String(value)) {
            node.value += letter;
            node.dispatchEvent(new Event('input', { bubbles: true }));
            await sleep(isStill ? 0 : 70);
            await wait(0);
        }
        await wait(350);
        node.classList.remove('tu-focus');
        node.dispatchEvent(new Event('change', { bubbles: true }));
        if (document.activeElement === node) node.blur();
        else node.dispatchEvent(new FocusEvent('blur'));
        await wait(500);
    }

    /** Lleva el cursor de un punto a otro llamando a step(punto, avance) en cada fotograma. */
    async function glide(from, to, step, ms = 1000) {
        cursor.classList.add('is-dragging');
        try {
            const t0 = performance.now();
            for (let p = isStill ? 1 : 0; ; p = Math.min(1, (performance.now() - t0) / ms)) {
                const eased = p * p * (3 - 2 * p);
                const point = { x: from.x + (to.x - from.x) * eased, y: from.y + (to.y - from.y) * eased };
                place(point);
                step(point, eased);
                if (p === 1) break;
                await new Promise(requestAnimationFrame);
                check();
            }
        } finally {
            cursor.classList.remove('is-dragging');
        }
    }

    /** Lleva un deslizador hasta un valor. */
    async function slide(target, value, text) {
        const node = await aim(target);
        const first = Number(node.value);
        say(text);
        if (isTry) {
            await byHand(target, (done) => listenTo('change', (ev) => isOn(target)(ev) && Math.abs(node.value - first) >= Math.abs(value - first) * 0.4, done));
            return;
        }
        place(thumbOf(node, first));
        await wait(isStill ? 200 : 750);
        await press();
        const send = (type) => node.dispatchEvent(new Event(type, { bubbles: true }));
        await glide(thumbOf(node, first), thumbOf(node, value), (point, p) => {
            node.value = first + (value - first) * p;
            send('input');
        }, 1300);
        send('change');
        await wait(600);
    }

    /** Elige una opción de una lista desplegable. */
    async function choose(target, value, text) {
        const node = await aim(target);
        say(text);
        if (isTry) {
            await byHand(target, (done) => listenTo('change', (ev) => isOn(target)(ev) && ev.target.value === value, done));
            return;
        }
        await moveTo(target);
        await press();
        node.value = value;
        node.dispatchEvent(new Event('change', { bubbles: true }));
        await wait(700);
    }

    /**
     * Arrastra de un sitio a otro. to: destino, o [dx, dy] desde el origen; at: altura del destino, de 0 a 1.
     * isNative: usa el arrastre del navegador (el de las listas). watch: lo que debe cambiar para darlo por hecho.
     */
    async function drag(from, to, text, { at = 0.5, isNative = false, watch = () => editor.state.lines.join('\n') } = {}) {
        await aim(from);
        say(text);
        const before = watch();
        scene.also = Array.isArray(to) ? null : to;
        if (isTry) {
            try {
                await byHand(from, (done) => {
                    // «drop» y no «dragend»: al soltar, la lista se vuelve a dibujar y lo arrastrado ya no está
                    const type = isNative ? 'drop' : 'pointerup';
                    return listenTo(type, () => true, () => { if (watch() !== before) done(); });
                });
            } finally {
                scene.also = null;
            }
            return;
        }
        const node = await moveTo(from);
        const start = centerOf(node);
        const end = Array.isArray(to) ? { x: start.x + to[0], y: start.y + to[1] } : centerOf(find(to), at);
        await press();
        const data = isNative ? new DataTransfer() : null;
        const send = (on, type, { x, y }) => on.dispatchEvent(isNative
            ? new DragEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer: data })
            : new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 }));
        let ghost = null;
        let held = null; // por dónde se ha cogido
        if (isNative) {
            const source = node.closest('.cb-block-head') || node;
            ghost = source.cloneNode(true);
            ghost.className += ' tu-ghost';
            ghost.style.width = `${source.offsetWidth}px`;
            const box = source.getBoundingClientRect();
            held = { x: start.x - box.left, y: start.y - box.top };
            cursor.before(ghost);
        }
        send(node, isNative ? 'dragstart' : 'pointerdown', start);
        try {
            await glide(start, end, (point) => {
                if (ghost) ghost.style.transform = `translate(${point.x - held.x}px, ${point.y - held.y}px)`;
                const under = isNative ? document.elementFromPoint(point.x, point.y) : window;
                if (under) send(under, isNative ? 'dragover' : 'pointermove', point);
            }, 1500);
            await wait(400);
            if (isNative) send(document.elementFromPoint(end.x, end.y), 'drop', end);
        } finally {
            ghost?.remove();
            scene.also = null;
            send(isNative ? node : window, isNative ? 'dragend' : 'pointerup', end);
        }
        await wait(700);
    }

    /** Señala algo mientras se explica. */
    async function point(target, text) {
        const node = await aim(target);
        caption.textContent = text;
        place(centerOf(node));
        await sleep(isStill ? 0 : 500);
        for (let left = 600 + text.length * 42; left > 0; left -= 200) {
            await sleep(200);
            while (isPaused && !isStopped) await new Promise((done) => { resume = done; });
            check();
        }
    }

    return {
        t: {
            editor, isTry, wait, until, click, dblclick: (target, text) => click(target, text, 2), key, type, slide, choose, drag, point,
            /** Lo que queda iluminado durante el paso, además de lo que se señala. */
            look: (...targets) => { scene.look = targets; },
        },
        /** Tecla pulsada de verdad: true si es la que se esperaba. */
        onKey(ev) {
            if (!waiting?.onKey?.(ev)) return false;
            waiting.done();
            return true;
        },
        setPaused(value) {
            isPaused = value;
            if (!value) resume?.();
        },
        stop() {
            isStopped = true;
            resume?.();
            waiting?.reject(STOPPED);
        },
    };
}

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
    const parts = { editor, scene, cursor: $('.tu-cursor'), keys: $('.tu-keys'), caption: $('.tu-caption'), isStill };
    let index = last;
    let run = null;
    let isTry = false;
    let isPaused = false;
    let isDone = false;
    let isOpen = true;
    let spot = { left: 0, top: 0 }; // dónde está la ficha
    let side = { name: '', text: '', base: null }; // a qué lado de lo señalado está el bocadillo, y con qué texto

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

    /** Pone el bocadillo junto a lo que se señala, por el lado que menos tape. Devuelve su sitio, o null si no hay nada que decir. */
    function placeBubble(anchor, lit) {
        const text = parts.caption.textContent;
        bubble.classList.toggle('hidden', !text);
        if (!text) return null;
        const [w, h] = [bubble.offsetWidth, bubble.offsetHeight];
        const base = anchor || side.base || { // si lo señalado ya no está (un menú que se cierra), se queda donde estaba
            left: innerWidth / 2, right: innerWidth / 2, top: innerHeight - 90, bottom: innerHeight - 90 };
        const [midX, midY] = [(base.left + base.right) / 2, (base.top + base.bottom) / 2];
        const options = [
            ['bottom', midX - w / 2, base.bottom + BUBBLE_GAP], ['top', midX - w / 2, base.top - h - BUBBLE_GAP],
            ['right', base.right + BUBBLE_GAP, midY - h / 2], ['left', base.left - w - BUBBLE_GAP, midY - h / 2],
            ['inside', midX - w / 2, base.bottom - h - 24], // para lo que ocupa toda la pantalla
        ].map(([name, x, y]) => {
            const left = Math.max(EDGE, Math.min(innerWidth - w - EDGE, x));
            const top = Math.max(EDGE, Math.min(innerHeight - h - EDGE, y));
            const box = { name, left, top, right: left + w, bottom: top + h };
            box.cost = overlap(box, base) * 30 + lit.reduce((sum, r) => sum + overlap(box, r) * r.weight, 0);
            return box;
        });
        const best = options.reduce((a, b) => (b.cost < a.cost ? b : a));
        // Con el mismo texto no cambia de lado sin motivo: lo señalado puede estar moviéndose
        const same = side.text === text && options.find((o) => o.name === side.name);
        const box = same && same.cost <= best.cost + w * h ? same : best;
        side = { name: box.name, text, base: anchor || side.base };
        bubble.dataset.side = anchor && !overlap(box, base) ? box.name : 'inside';
        bubble.style.transform = `translate(${Math.round(box.left)}px, ${Math.round(box.top)}px)`;
        const isVertical = ['top', 'bottom'].includes(box.name);
        const tip = isVertical ? Math.max(16, Math.min(w - 16, midX - box.left)) : Math.max(14, Math.min(h - 14, midY - box.top));
        bubble.style.setProperty('--tip', `${Math.round(tip)}px`);
        return box;
    }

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
        const said = placeBubble(keysAt || target, near);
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
        side = { name: '', text: '', base: null };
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
