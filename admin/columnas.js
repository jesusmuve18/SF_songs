/** Las cuatro columnas de los editores de canciones y de salmos: anchos (los mismos en los dos) y tamaño de la vista previa. */

const LAYOUT_STORAGE_KEY = 'sf_editor_layout_v1';
const LAYOUT_DEFAULTS = {
    sidebar: 248,
    meta: 272,
    preview: 400,
    sidebarCollapsed: false,
};
const LAYOUT_LIMITS = {
    sidebar: { min: 180, max: 460 },
    meta: { min: 210, max: 460 },
    preview: { min: 260, max: 720 },
    lyricsMin: 280,
};

/** Anchos que se arrastran y botón de la biblioteca. */
function initWidths() {
    const sidebar = document.getElementById('panel-sidebar');
    const meta = document.getElementById('panel-meta');
    const lyrics = document.getElementById('panel-lyrics');
    const preview = document.getElementById('panel-preview');
    const toggleBtn = document.getElementById('btn-toggle-sidebar');
    const splitter1 = document.getElementById('splitter-1');
    const splitter2 = document.getElementById('splitter-2');
    const splitter3 = document.getElementById('splitter-3');
    if (!sidebar || !meta || !lyrics || !preview) return;

    let layout = { ...LAYOUT_DEFAULTS };
    try {
        const saved = JSON.parse(localStorage.getItem(LAYOUT_STORAGE_KEY) || 'null');
        if (saved && typeof saved === 'object') {
            layout = { ...LAYOUT_DEFAULTS, ...saved };
        }
    } catch {
        // ignorar JSON corrupto
    }

    function clamp(val, min, max) {
        return Math.max(min, Math.min(max, val));
    }

    function saveLayout() {
        try {
            localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(layout));
        } catch {
            // ignorar cuota
        }
    }

    function applyLayout() {
        sidebar.style.flexBasis = `${layout.sidebar}px`;
        meta.style.flexBasis = `${layout.meta}px`;
        preview.style.flexBasis = `${layout.preview}px`;

        sidebar.classList.toggle('collapsed', !!layout.sidebarCollapsed);
        if (splitter1) splitter1.classList.toggle('hidden', !!layout.sidebarCollapsed);
        if (toggleBtn) {
            toggleBtn.classList.toggle('active', !layout.sidebarCollapsed);
            toggleBtn.setAttribute('aria-pressed', String(!layout.sidebarCollapsed));
        }
    }

    if (toggleBtn) {
        toggleBtn.addEventListener('click', () => {
            layout.sidebarCollapsed = !layout.sidebarCollapsed;
            applyLayout();
            saveLayout();
        });
    }

    function bindSplitter(splitterEl, targetKey, direction) {
        if (!splitterEl) return;
        const targetMap = { sidebar, meta, preview };
        const targetEl = targetMap[targetKey];

        splitterEl.addEventListener('pointerdown', (ev) => {
            if (ev.button !== 0) return;
            ev.preventDefault();
            splitterEl.setPointerCapture(ev.pointerId);
            splitterEl.classList.add('dragging');
            document.body.classList.add('resizing-panels');

            const startX = ev.clientX;
            const startWidth = targetEl.getBoundingClientRect().width;
            const startLyricsWidth = lyrics.getBoundingClientRect().width;
            const limits = LAYOUT_LIMITS[targetKey];

            function onMove(moveEv) {
                const dx = (moveEv.clientX - startX) * direction;
                // No dejar que el editor de letra baje de su ancho mínimo
                const maxAllowedByLyrics = startWidth + (startLyricsWidth - LAYOUT_LIMITS.lyricsMin);
                const effectiveMax = Math.max(limits.min, Math.min(limits.max, maxAllowedByLyrics));
                layout[targetKey] = Math.round(clamp(startWidth + dx, limits.min, effectiveMax));
                targetEl.style.flexBasis = `${layout[targetKey]}px`;
            }

            function onUp() {
                splitterEl.classList.remove('dragging');
                document.body.classList.remove('resizing-panels');
                splitterEl.removeEventListener('pointermove', onMove);
                splitterEl.removeEventListener('pointerup', onUp);
                splitterEl.removeEventListener('pointercancel', onUp);
                saveLayout();
            }

            splitterEl.addEventListener('pointermove', onMove);
            splitterEl.addEventListener('pointerup', onUp);
            splitterEl.addEventListener('pointercancel', onUp);
        });

        splitterEl.addEventListener('dblclick', () => {
            layout[targetKey] = LAYOUT_DEFAULTS[targetKey];
            applyLayout();
            saveLayout();
        });
    }

    bindSplitter(splitter1, 'sidebar', 1);
    bindSplitter(splitter2, 'meta', 1);
    bindSplitter(splitter3, 'preview', -1);

    applyLayout();
}

/** Vista previa como en un móvil o a todo el ancho. */
function initPreviewSize() {
    const frame = document.getElementById('preview-frame-wrap');
    const buttons = [document.getElementById('btn-view-mobile'), document.getElementById('btn-view-desktop')];
    buttons.forEach((button, i) => button.addEventListener('click', () => {
        frame.classList.toggle('mobile', i === 0);
        for (const other of buttons) other.classList.toggle('active', other === button);
    }));
}

export function initColumns() {
    initWidths();
    initPreviewSize();
}
