/**
 * En la aplicación a pantalla completa, el navegador dice cuánto tapa la cámara (env(safe-area-inset-*)). En algunos
 * móviles, al apagar y encender la pantalla pasa a decir 0 y la página se mete debajo. Aquí se recuerda lo último que
 * dijo y, si se pierde sin que la página haya encogido, se sigue usando: --hueco-top, --hueco-left y --hueco-right.
 */
const KEY = 'huecoCamara'; // por cada giro de la pantalla: { top, left, right, width, height }
const SIDES = ['top', 'left', 'right'];
const root = document.documentElement;

const probe = document.createElement('div');
probe.setAttribute('aria-hidden', 'true');
probe.style.cssText = 'position:fixed;top:0;left:0;visibility:hidden;pointer-events:none;width:0;height:0;'
    + SIDES.map((side) => `padding-${side}:env(safe-area-inset-${side},0px)`).join(';');

function readSaved() {
    try {
        return JSON.parse(localStorage.getItem(KEY)) || {};
    } catch {
        return {};
    }
}

function update() {
    const style = getComputedStyle(probe);
    const now = Object.fromEntries(SIDES.map((side) => [side, parseFloat(style.getPropertyValue(`padding-${side}`)) || 0]));
    const size = { width: root.clientWidth, height: root.clientHeight };
    const turn = screen.orientation?.angle ?? 0;
    const saved = readSaved();
    const last = saved[turn];
    let used = {};
    if (SIDES.some((side) => now[side] > 0)) {
        const next = { ...now, ...size };
        if (JSON.stringify(next) !== JSON.stringify(last)) {
            try {
                localStorage.setItem(KEY, JSON.stringify({ ...saved, [turn]: next }));
            } catch { /* sin espacio */ }
        }
    } else if (last && size.height > last.height - Math.max(last.top, 1) && size.width > last.width - Math.max(last.left + last.right, 1)) {
        used = last; // si hubiera vuelto la barra de la hora, la página sería más baja y el hueco no haría falta
    }
    for (const side of SIDES) {
        if (used[side] > 0) root.style.setProperty(`--hueco-${side}`, `${Number(used[side])}px`);
        else root.style.removeProperty(`--hueco-${side}`);
    }
}

if (matchMedia('(display-mode: fullscreen)').matches) {
    root.append(probe);
    update();
    new ResizeObserver(update).observe(probe, { box: 'border-box' }); // avisa en cuanto cambia el dato del navegador
    addEventListener('resize', update);
    addEventListener('pageshow', update);
    document.addEventListener('visibilitychange', update);
}
