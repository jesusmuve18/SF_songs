'use strict';

// Selectores (.segmented) y números con botones (.wy-stepper), en cualquier página del panel. Los dibuja base.css.

// Con solo dos opciones, un selector es un interruptor: pulsar la que ya está puesta pone la otra.
// Se mira antes de que la página reciba la pulsación, que es la que cambia la opción.
document.addEventListener('click', (ev) => {
    const option = ev.target.closest('.segmented > .seg-btn');
    if (!option || ev.target.matches('input')) return; // el clic que el navegador repite en la casilla de un <label>
    const options = [...option.parentElement.children];
    if (options.length !== 2 || !option.matches('.active, [aria-pressed="true"], :has(:checked)')) return;
    ev.preventDefault();
    ev.stopPropagation();
    options.find((other) => other !== option).click();
}, true);

// − y + de un número. data-base: de dónde se parte si está vacío
document.addEventListener('click', (ev) => {
    const button = ev.target.closest('.wy-stepper [data-step]');
    if (!button) return;
    const input = button.closest('.wy-stepper').querySelector('input');
    const from = parseFloat(input.value || input.dataset.base);
    const next = Math.round((from + Number(button.dataset.step)) * 10) / 10;
    input.value = Math.min(Number(input.max), Math.max(Number(input.min), next));
    input.dispatchEvent(new Event('change', { bubbles: true }));
});
