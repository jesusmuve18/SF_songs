'use strict';

// Menús de la cabecera

const menus = Array.from(el.menubar.querySelectorAll('.mb-menu'), (root) => ({
    title: root.querySelector('.mb-title'),
    drop: root.querySelector('.mb-drop'),
}));

function openMenu(menu) {
    for (const m of menus) {
        const open = m === menu;
        m.drop.classList.toggle('hidden', !open);
        m.title.setAttribute('aria-expanded', String(open));
    }
    if (!menu) return;
    // Los elementos con data-proxy repiten un botón de la interfaz: copian su estado
    menu.drop.querySelectorAll('[data-proxy]').forEach((it) => {
        const target = document.getElementById(it.dataset.proxy);
        it.disabled = target.disabled || target.classList.contains('hidden');
    });
}

const currentMenu = () => menus.find((m) => !m.drop.classList.contains('hidden')) || null;

for (const menu of menus) {
    menu.title.addEventListener('click', () => openMenu(currentMenu() === menu ? null : menu));
    menu.title.addEventListener('pointerenter', () => {
        if (currentMenu() && currentMenu() !== menu) {
            openMenu(menu);
            menu.title.focus();
        }
    });
    menu.drop.addEventListener('click', (ev) => {
        const it = ev.target.closest('button, a');
        if (!it) return;
        openMenu(null);
        if (it.dataset.proxy) document.getElementById(it.dataset.proxy).click();
    });
}

document.addEventListener('pointerdown', (ev) => {
    if (!ev.target.closest('.mb-menu')) openMenu(null);
});

el.menubar.addEventListener('keydown', (ev) => {
    const menu = currentMenu();
    if (!menu || ev.ctrlKey || ev.metaKey) return;
    const items = Array.from(menu.drop.querySelectorAll('button, a, input')).filter((it) => !it.disabled && it.offsetParent);
    const at = items.indexOf(document.activeElement);
    const step = { ArrowDown: 1, ArrowUp: -1 }[ev.key];
    const side = { ArrowRight: 1, ArrowLeft: -1 }[ev.key];
    ev.stopPropagation(); // que las teclas no lleguen a los atajos del documento
    if (step) {
        ev.preventDefault();
        items[at === -1 ? (step === 1 ? 0 : items.length - 1) : (at + step + items.length) % items.length]?.focus();
    } else if (side) {
        ev.preventDefault();
        const next = menus[(menus.indexOf(menu) + side + menus.length) % menus.length];
        openMenu(next);
        next.title.focus();
    } else if (ev.key === 'Escape') {
        openMenu(null);
        menu.title.focus();
    }
});
