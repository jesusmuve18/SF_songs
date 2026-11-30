document.addEventListener('DOMContentLoaded', () => {
    try {
        const sesiones = JSON.parse(localStorage.getItem('sesiones') || '[]');
        const descSesiones = document.getElementById('desc-sesiones');
        const bloqueSesiones = document.getElementById('inicio-sesiones');
        const chips = document.getElementById('sesiones-chips');

        if (Array.isArray(sesiones) && sesiones.length > 0) {
            if (descSesiones) {
                descSesiones.textContent = sesiones.length === 1
                    ? '1 sesión guardada'
                    : `${sesiones.length} sesiones guardadas`;
            }
            if (bloqueSesiones && chips) {
                chips.innerHTML = '';
                sesiones.forEach((s, idx) => {
                    if (!Array.isArray(s) || !s[0]) return;
                    const a = document.createElement('a');
                    a.className = 'sesion-chip';
                    a.href = `./sesiones.html#abrir=${idx}`;
                    a.textContent = s[0];
                    chips.appendChild(a);
                });
                bloqueSesiones.classList.remove('hidden');
            }
        }
    } catch {
        // Ignorar si localStorage no está disponible
    }
});
