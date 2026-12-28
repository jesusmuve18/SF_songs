/**
 * Lo que comparten los tutoriales de la web (javascript/tutorial.js) y del editor de cantorales
 * (admin/tutorial-cantoral.mjs): un cursor que usa la página de verdad mientras un bocadillo dice qué se está
 * haciendo, o que espera a que lo haga quien mira. Sus estilos están en styles/demostracion.css.
 */
export const STOPPED = Symbol('paso detenido');
const BUBBLE_GAP = 12; // separación entre el bocadillo y lo que señala
const EDGE = 12;       // y con el borde de la ventana

const KEYS = {
    Ctrl: null, Alt: null, Esc: 'Escape', Supr: 'Delete', Intro: 'Enter', '←': 'ArrowLeft', '→': 'ArrowRight', '↑': 'ArrowUp', '↓': 'ArrowDown',
};

export const sleep = (ms) => new Promise((done) => { setTimeout(done, ms); });

/**
 * Un destino es un selector o una función, y se busca cada vez, porque la página vuelve a dibujar sus partes.
 * view(): la ventana en la que está, que puede ser la de un marco.
 */
export const finder = (view) => (target) => (typeof target === 'function' ? target(view().document) : view().document?.querySelector(target)) || null;

export const isVisible = (node) => Boolean(node?.isConnected && node.getClientRects().length);
const centerOf = (node, at = 0.5) => {
    const box = node.getBoundingClientRect();
    return { x: box.left + box.width / 2, y: box.top + box.height * at };
};
/** Punto del tirador de un deslizador para un valor. */
const thumbOf = (range, value) => {
    const box = range.getBoundingClientRect();
    return { x: box.left + 8 + (box.width - 16) * ((value - range.min) / (range.max - range.min)), y: box.top + box.height / 2 };
};
export const overlap = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

/**
 * Reproduce un paso. `scene` es el estado que dibuja la pantalla: { look, target, allowed }.
 * Los pasos solo usan lo que se devuelve en `t`, que lleva también lo que haya en `extra`.
 *   view(): la ventana de la página; reveal(nodo): la pone a la vista; watch(): lo que cambia al arrastrar algo
 */
export function createRun({ extra, scene, cursor, keys, caption, isTry, isStill, reveal, watch: watchPage, view = () => window }) {
    const find = finder(view);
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

    /** Espera a que algo aparezca o cambie en la página. */
    async function until(test, ms = 15000) {
        const limit = performance.now() + ms;
        for (;;) {
            check();
            const value = typeof test === 'function' ? test(view().document) : isVisible(find(test));
            if (value) return value;
            if (performance.now() > limit) throw new Error(`El tutorial esperaba ${test}`);
            await sleep(60);
        }
    }

    /** Señala un destino y lo devuelve ya a la vista. */
    async function aim(target) {
        await until(() => isVisible(find(target)));
        const node = find(target);
        reveal(node);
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
        const on = (ev) => { if (test(ev)) setTimeout(done); }; // después de que la página lo atienda
        const page = view(); // al pulsar un enlace se cambia de página
        page.addEventListener(type, on, true);
        return () => page.removeEventListener(type, on, true);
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

    async function click(target, text, times = 1, ctrlKey = false) {
        await aim(target);
        say(text);
        if (isTry) {
            const isHit = isOn(target);
            await byHand(target, (done) => listenTo('click', (ev) => isHit(ev) && (!ctrlKey || ev.ctrlKey || ev.metaKey) && (ev.detail === 0 || ev.detail >= times), done));
            return;
        }
        const node = await moveTo(target);
        await press(times);
        node.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: times, ctrlKey }));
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
            const { document } = view();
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
        if (node.ownerDocument.activeElement === node) node.blur();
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
    async function drag(from, to, text, { at = 0.5, isNative = false, watch = watchPage } = {}) {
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
        const { document } = view();
        const start = centerOf(node);
        const end = Array.isArray(to) ? { x: start.x + to[0], y: start.y + to[1] } : centerOf(find(to), at);
        await press();
        const data = isNative ? new DataTransfer() : null;
        const send = (on, type, { x, y }) => on.dispatchEvent(isNative
            ? new DragEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer: data })
            : new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, pointerType: 'mouse', isPrimary: true }));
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
                const under = isNative ? document.elementFromPoint(point.x, point.y) : document.documentElement;
                if (under) send(under, isNative ? 'dragover' : 'pointermove', point);
            }, 1500);
            await wait(400);
            if (isNative) send(document.elementFromPoint(end.x, end.y), 'drop', end);
        } finally {
            ghost?.remove();
            scene.also = null;
            send(isNative ? node : document.documentElement, isNative ? 'dragend' : 'pointerup', end);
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
            ...extra, isTry, find, wait, until, click, dblclick: (target, text) => click(target, text, 2), key, type, slide, choose, drag, point,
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

export const NO_SIDE = { name: '', text: '', base: null };

/**
 * Pone el bocadillo junto a lo que se señala, por el lado que menos tape. side: lo que devolvió la vez anterior (a qué
 * lado estaba y con qué texto). Devuelve { box, side }; box es su sitio, o null si no hay nada que decir.
 */
export function placeBubble({ bubble, side, anchor, lit, width, height }) {
    const text = bubble.textContent;
    bubble.classList.toggle('hidden', !text);
    if (!text) return { box: null, side };
    const [w, h] = [bubble.offsetWidth, bubble.offsetHeight];
    const base = anchor || side.base || { // si lo señalado ya no está (un menú que se cierra), se queda donde estaba
        left: width / 2, right: width / 2, top: height - 90, bottom: height - 90 };
    const [midX, midY] = [(base.left + base.right) / 2, (base.top + base.bottom) / 2];
    const options = [
        ['bottom', midX - w / 2, base.bottom + BUBBLE_GAP], ['top', midX - w / 2, base.top - h - BUBBLE_GAP],
        ['right', base.right + BUBBLE_GAP, midY - h / 2], ['left', base.left - w - BUBBLE_GAP, midY - h / 2],
        ['inside', midX - w / 2, base.bottom - h - 24], // para lo que ocupa toda la pantalla
    ].map(([name, x, y]) => {
        const left = Math.max(EDGE, Math.min(width - w - EDGE, x));
        const top = Math.max(EDGE, Math.min(height - h - EDGE, y));
        const box = { name, left, top, right: left + w, bottom: top + h };
        box.cost = overlap(box, base) * 30 + lit.reduce((sum, r) => sum + overlap(box, r) * r.weight, 0);
        return box;
    });
    const best = options.reduce((a, b) => (b.cost < a.cost ? b : a));
    // Con el mismo texto no cambia de lado sin motivo: lo señalado puede estar moviéndose
    const same = side.text === text && options.find((o) => o.name === side.name);
    const box = same && same.cost <= best.cost + w * h ? same : best;
    const next = { name: box.name, text, base: anchor || side.base };
    bubble.dataset.side = anchor && !overlap(box, base) ? box.name : 'inside';
    bubble.style.transform = `translate(${Math.round(box.left)}px, ${Math.round(box.top)}px)`;
    const isVertical = ['top', 'bottom'].includes(box.name);
    const tip = isVertical ? Math.max(16, Math.min(w - 16, midX - box.left)) : Math.max(14, Math.min(h - 14, midY - box.top));
    bubble.style.setProperty('--tip', `${Math.round(tip)}px`);
    return { box, side: next };
}
