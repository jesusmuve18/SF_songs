import {
    NOTES_AMERICAN_FLAT, NOTES_AMERICAN_SHARP, NOTES_EUROPE_FLAT, NOTES_EUROPE_SHARP, spellNoteForKey, isMinorVariation, mod12,
} from './tonalidades.mjs';
import { renderChordSvg } from './chord_svg.mjs';

let _chordsDbPromise = null;
let _chordsDbCache = null;

function loadChordsDb() {
    if (_chordsDbCache) return Promise.resolve(_chordsDbCache);
    if (!_chordsDbPromise) {
        _chordsDbPromise = fetch('./data/chords.json', { cache: 'no-cache' })
            .then((r) => (r.ok ? r.json() : null))
            .then((d) => { _chordsDbCache = d; return d; })
            .catch(() => null);
    }
    return _chordsDbPromise;
}

function Cancion(capo = 0, speed = 60, tone = 0) {
    
    let _tone = tone;
    let _speed = speed;
    let _capo = capo;
    let _original_capo = 0;
    let _original_speed = speed;
    let _original_tone = tone;


    const _MIN_TONE = -12;
    const _MAX_TONE = 12;
    const _MIN_CAPO = 0;
    const _MAX_CAPO = 24;
    const _MIN_SPEED = 1;
    const _MAX_SPEED = 100;

    const _TONE_POINTER = document.getElementById("traspose");
    const _CAPO_POINTER = document.getElementById("capo");

    const _EUROPE = "europe";
    const _AMERICAN = "american";
    const _SHARP = "sharp";
    const _FLAT = "flat";
    const _STANDARD = "standard"

    const _INICIAL = JSON.stringify([_EUROPE, _STANDARD]);
    let _chordVariants = {};

    localStorage.setItem('notation', localStorage.getItem('notation') || _INICIAL);
    let notation = JSON.parse(localStorage.getItem('notation')); // Cojo la notación de lo que tengo guardado

    const setChordVariants = (variants) => {
        _chordVariants = (variants && typeof variants === 'object') ? variants : {};
    };

    const initialize = () => {
        Load();

        updateCapo();
        updateTone();
        updateSpeed();

        if (!_chordsDbCache) {
            loadChordsDb().then((db) => {
                if (db) Reload();
            });
        }
    }

    /**
     * Actualiza el número de tonos que está transpuesta la canción en su información
     */
    const updateTone = () => {
        const trasposeRow = document.getElementById('traspose-row');
        if (_TONE_POINTER) {
            const t = Number(_tone) || 0;
            if (t === 0) {
                _TONE_POINTER.innerHTML = 'no';
            } else {
                const sign = t > 0 ? '+' : '';
                _TONE_POINTER.innerHTML = Math.abs(t) === 1 ? `${sign}${t} semitono` : `${sign}${t} semitonos`;
            }
        }

        if (trasposeRow) {
            trasposeRow.classList.toggle('hidden', (Number(_tone) || 0) === 0);
        }

        Reload();
        document.dispatchEvent(new Event('sf-ajuste')); // lo escuchan sesion_en_curso.mjs y ajustes.mjs
    }
    /**
     * Actualiza el número de traste en el que se debe colocar la cejilla en la información de la
     * canción
     */
    const updateCapo = () => {
        if (_CAPO_POINTER) {
            if(_capo != 0) {
                _CAPO_POINTER.innerHTML = `traste ${_capo}`;
            } else {
                _CAPO_POINTER.innerHTML = `no`;
            }
            
        }

        Reload();
        document.dispatchEvent(new Event('sf-ajuste'));
    }

    /** Avisa a ajustes.mjs, que la enseña. */
    const updateSpeed = () => document.dispatchEvent(new Event('sf-velocidad'));

    /**
     * Incrementa el tono de la canción (en semitonos)
     * @param {valor} value cantidad que se quiere incrementar (o decrementar si es negativo)
     */
    const incTone = (value=1) => {

        let tmp = _tone + +value;

        if (tmp <= _MAX_TONE && tmp >= _MIN_TONE) {
            _tone = tmp;
            updateTone();
        }
    };

    /**
     * Incrementa la cejilla de la canción (en trastes)
     * @param {valor} value cantidad que se quiere incrementar (o decrementar si es negativo)
     */
    const incCapo = (value=1) => {

        let tmp = _capo + +value;

        if (tmp <= _MAX_CAPO && tmp >= _MIN_CAPO) {
            _capo = tmp;
            updateCapo();
        }
        
    };

    /**
     * Incrementa la velocidad de la canción
     * @param {valor} value cantidad que se quiere incrementar (o decrementar si es negativo)
     */
    const incSpeed = (value=1) => {

        setSpeed(_speed + +value);
    };

    const getTone = () => _tone;
    const getCapo = () => _capo;
    const getSpeed = () => _speed;

    const setTone = (value) => {

        if (value <= _MAX_TONE && value >= _MIN_TONE) {
            _tone = Math.round(value);
        }

        updateTone();
    };

    const setCapo = (value) => {

        if (value <= _MAX_CAPO && value >= _MIN_CAPO) {
            _capo = Math.round(value);
        }

        updateCapo();
    };

    const setSpeed = (value) => {

        // Lo que se elige en los ajustes llega como texto
        if (Number.isFinite(parseFloat(value))) {
            _speed = Math.max(_MIN_SPEED, Math.min(_MAX_SPEED, Math.round(value)));
        }

        updateSpeed();
    };

    /** Olvida los ajustes de la canción anterior: se va a pintar otra en la misma página. */
    const clear = () => {
        _tone = _original_tone;
        _capo = 0;
        _original_capo = 0;
        hidePopover();
        closeToneModal();
    };

    const setOriginalCapo = (value) => _original_capo = value;
    const setOriginalSpeed = (value) => _original_speed = value;

    const reset = () => {
        setTone(_original_tone);
        setCapo(_original_capo);
        setSpeed(_original_speed);
    }

    /** ¿Hay algo que reset() vaya a cambiar? */
    const isChanged = () => _tone !== _original_tone || _capo !== _original_capo || _speed !== _original_speed;


    /**
     * Grade
     * @param {*} note 
     * @returns the index of the numeric note (from 0 - 11)
     */
    const Grade = (note) => {
        while (note < 0){
            note += 12;
        }
        return note % 12;
    };

    /**
     * 
     * @param {*} note 
     * @returns the index of the written note (in any notation)
     */
    const Index = (note) => {
        note = note.charAt(0).toUpperCase() + note.slice(1); // Pongo la primera letra en mayúscula

        let num = NOTES_AMERICAN_SHARP.concat(NOTES_AMERICAN_FLAT, NOTES_EUROPE_SHARP, NOTES_EUROPE_FLAT).indexOf(note);

        if(num!=-1){ // Si se ha encontrado
            return Grade(num);
        } else{
            return undefined
        }
    };

    /**
     * Adjust a written note to the given variations using musical key-signature spelling.
     */
    const Chord = (note, keyTonic, keyIsMinor, shift) => {
        const idx = Index(note);
        if (idx === undefined) return note;
        const num = Grade(idx + shift);
        return spellNoteForKey(num, keyTonic, keyIsMinor, notation[0] || _EUROPE);
    };

    const getBaseKey = () => {
        const toneEl = document.getElementById('original-tone');
        const raw = toneEl ? (toneEl.getAttribute('acorde') || toneEl.textContent || '').trim() : '';
        if (!raw) return { tonic: 0, isMinor: false };
        const parts = raw.split(/\s+/);
        const idx = Index(parts[0]);
        if (idx === undefined) return { tonic: 0, isMinor: false };
        return { tonic: idx, isMinor: isMinorVariation(parts[1] || '') };
    };


    /** Nombre de una tonalidad del mismo modo que la canción: 9 es «La» o «lam». */
    const keyLabel = (tonic, isMinor) => {
        const system = notation[0] || _EUROPE;
        const name = spellNoteForKey(mod12(tonic), mod12(tonic), isMinor, system);
        return isMinor ? `${system === _EUROPE ? name.toLowerCase() : name}m` : name;
    };

    /**
     * En qué tono está la canción: `sounding`, como suena; `played`, el de los acordes que se tocan, distinto si hay
     * cejilla; `original`, como suena sin cambiar nada. `options`, los doce tonos, con los semitonos que hay que subirla.
     */
    const getKey = () => {
        const raw = document.getElementById('original-tone')?.getAttribute('acorde')?.trim();
        if (!raw) return { sounding: '', played: '', original: '', options: [] };
        const { tonic, isMinor } = getBaseKey();
        const original = mod12(tonic + _original_capo);
        const current = mod12(original + _tone);
        const options = Array.from({ length: 12 }, (_, pc) => {
            const up = mod12(pc - original);
            return { label: keyLabel(pc, isMinor), shift: up > 6 ? up - 12 : up, isCurrent: pc === current, isOriginal: pc === original };
        });
        return { sounding: keyLabel(current, isMinor), played: keyLabel(current - _capo, isMinor), original: keyLabel(original, isMinor), options };
    };

    const Load = () => {
        let chords = document.querySelectorAll("b, #original-tone");        
    
        // ajusto la cejilla original
        let given_capo_pointer = document.getElementById("cejilla-original");
    
        if(given_capo_pointer) {
            setOriginalCapo(+given_capo_pointer.innerHTML);
            _capo = _original_capo; // No lo hago con set para evitar Reload() 
            given_capo_pointer.outerHTML="";
        }
        
        for(let i=0; i<chords.length; i++){
            if(chords[i].getAttribute("id")!="reserved" && !chords[i].hasAttribute("acorde")){
                chords[i].setAttribute("acorde", `${chords[i].innerHTML}`);
            }
        }  
    
    };

    const buildPopoverContent = (chordKey, displayLabel) => {
        const entry = _chordsDbCache && _chordsDbCache.chords ? _chordsDbCache.chords[chordKey] : null;
        if (entry && Array.isArray(entry.diagrams) && entry.diagrams.length > 0) {
            const preferredId = _chordVariants[chordKey];
            const diag = (preferredId && entry.diagrams.find((d) => d.id === preferredId))
                || entry.diagrams.find((d) => d.primary)
                || entry.diagrams[0];
            return renderChordSvg(diag, { title: displayLabel, ariaLabel: `Acorde de ${displayLabel}` });
        }
        return `<p>${displayLabel}</p>`;
    };

    let _popoverEl = null;
    let _popoverPinnedEl = null;
    let _popoverBound = false;

    const ensurePopover = () => {
        if (!_popoverEl) {
            _popoverEl = document.getElementById('chord-popover');
            if (!_popoverEl) {
                _popoverEl = document.createElement('div');
                _popoverEl.id = 'chord-popover';
                _popoverEl.className = 'hidden';
                document.body.appendChild(_popoverEl);
            }
        }
        return _popoverEl;
    };

    const hidePopover = () => {
        _popoverPinnedEl = null;
        if (!_popoverEl) return;
        _popoverEl.classList.remove('visible');
        _popoverEl.classList.add('hidden');
    };

    const showPopoverFor = (targetEl) => {
        const key = targetEl.dataset.chordKey;
        const label = targetEl.dataset.chordLabel;
        if (!key) return;
        const pop = ensurePopover();
        pop.innerHTML = buildPopoverContent(key, label);
        pop.classList.remove('hidden');

        const rect = targetEl.getBoundingClientRect();
        const popW = pop.offsetWidth || 172;
        const popH = pop.offsetHeight || 205;
        const margin = 10;
        const gap = 8;

        // Horizontal: centrado sobre el acorde, pero sin salirse nunca de la pantalla
        const idealLeft = rect.left + rect.width / 2 - popW / 2;
        const left = Math.max(margin, Math.min(window.innerWidth - popW - margin, idealLeft));

        // Vertical: preferiblemente encima del acorde; si no cabe, debajo (y siempre dentro de la pantalla)
        let top;
        let originY;
        if (rect.top - popH - gap >= margin) {
            top = rect.top - popH - gap;
            originY = 'bottom';
        } else if (rect.bottom + gap + popH <= window.innerHeight - margin) {
            top = rect.bottom + gap;
            originY = 'top';
        } else {
            top = Math.max(margin, Math.min(window.innerHeight - popH - margin, rect.top - popH - gap));
            originY = 'center';
        }

        const originX = Math.max(12, Math.min(popW - 12, (rect.left + rect.width / 2) - left));
        pop.style.left = `${Math.round(left)}px`;
        pop.style.top = `${Math.round(top)}px`;
        pop.style.transformOrigin = `${Math.round(originX)}px ${originY}`;

        requestAnimationFrame(() => pop.classList.add('visible'));
    };

    let _toneModalEl = null;

    const closeToneModal = () => {
        if (_toneModalEl) _toneModalEl.classList.add('hidden');
    };

    /** Solo en la vista previa del panel: en la web se elige en los ajustes (ajustes.mjs). */
    const openTonePickerModal = () => {
        const toneEl = document.getElementById('original-tone');
        const raw = toneEl ? (toneEl.getAttribute('acorde') || '').trim() : '';
        if (!raw) return;

        if (!_toneModalEl) {
            _toneModalEl = document.createElement('div');
            _toneModalEl.id = 'tone-picker-modal';
            _toneModalEl.className = 'adv-modal-backdrop hidden';
            _toneModalEl.setAttribute('role', 'dialog');
            _toneModalEl.setAttribute('aria-modal', 'true');
            _toneModalEl.setAttribute('aria-label', 'Seleccionar tono');
            _toneModalEl.innerHTML = `
                <div class="adv-modal tone-picker-modal">
                    <div class="adv-modal-header">
                        <h3>Seleccionar tono</h3>
                        <button type="button" class="adv-modal-close" aria-label="Cerrar">&times;</button>
                    </div>
                    <div class="adv-modal-body">
                        <div class="tone-picker-grid"></div>
                    </div>
                    <div class="adv-modal-footer">
                        <button type="button" class="adv-btn-clear" data-action="reset-tone">Restablecer</button>
                    </div>
                </div>
            `;
            document.body.appendChild(_toneModalEl);

            _toneModalEl.querySelector('.adv-modal-close').addEventListener('click', closeToneModal);
            _toneModalEl.querySelector('[data-action="reset-tone"]').addEventListener('click', () => {
                setTone(_original_tone);
                closeToneModal();
            });
            _toneModalEl.addEventListener('click', (ev) => {
                if (ev.target === _toneModalEl) closeToneModal();
            });
        }

        const grid = _toneModalEl.querySelector('.tone-picker-grid');
        grid.innerHTML = '';

        for (const { label, shift, isCurrent } of getKey().options) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = `tone-picker-btn${isCurrent ? ' selected' : ''}`;
            btn.textContent = label;
            btn.addEventListener('click', () => {
                setTone(shift);
                closeToneModal();
            });
            grid.appendChild(btn);
        }

        _toneModalEl.classList.remove('hidden');
    };

    const bindChordPopover = () => {
        if (_popoverBound) return;
        _popoverBound = true;

        const matchChord = (node) => node && node.closest
            ? node.closest('#song-body b[data-chord-key]')
            : null;

        document.addEventListener('mouseover', (ev) => {
            if (_popoverPinnedEl) return;
            const target = matchChord(ev.target);
            if (target) showPopoverFor(target);
        });

        document.addEventListener('mouseout', (ev) => {
            if (_popoverPinnedEl) return;
            const target = matchChord(ev.target);
            if (target && !target.contains(ev.relatedTarget)) hidePopover();
        });

        document.addEventListener('click', (ev) => {
            if (ev.target && ev.target.closest && ev.target.closest('#original-tone')) {
                ev.stopPropagation();
                hidePopover();
                if (document.dispatchEvent(new Event('sf-elegir-tono', { cancelable: true }))) openTonePickerModal();
                return;
            }
            const target = matchChord(ev.target);
            if (target) {
                ev.stopPropagation();
                if (_popoverPinnedEl === target) {
                    hidePopover();
                } else {
                    _popoverPinnedEl = target;
                    showPopoverFor(target);
                }
                return;
            }
            if (_popoverPinnedEl) hidePopover();
        });

        window.addEventListener('scroll', () => {
            // Con el desplazamiento automático (scroll.mjs) el diagrama se queda hasta que se cierre
            if (!document.documentElement.classList.contains('is-autoscrolling')) hidePopover();
        }, { passive: true });
        document.addEventListener('keydown', (ev) => {
            if (ev.key === 'Escape') {
                hidePopover();
                closeToneModal();
            }
        });
    };

    const Reload = () => {
        bindChordPopover();
        const { tonic: baseTonic, isMinor: baseIsMinor } = getBaseKey();
        const transposeShift = +getTone() - +getCapo() + +_original_capo;

        const formatChordEl = (el, nextEl, activeKeyTonic, shift = transposeShift) => {
            const rawAttr = el.getAttribute('acorde');
            if (!rawAttr) return false;
            const tmp = rawAttr.split(' ');
            const w_note = tmp[0];
            let variation = tmp.length > 1 ? tmp[1] : '';

            let chord = Chord(w_note, activeKeyTonic, baseIsMinor, shift);
            if (isMinorVariation(variation) && notation[0] === _EUROPE) {
                chord = chord.toLowerCase();
            }

            const american_chord = NOTES_AMERICAN_FLAT[Grade(Index(w_note) + shift)];

            // Si es una nota del tipo nota(variación)/nota
            if (variation.length > 0 && variation[variation.length - 1] === '/' && nextEl && nextEl.hasAttribute('acorde')) {
                variation = variation.slice(0, -1);
                const tmp2 = nextEl.getAttribute('acorde').split(' ');
                const w_note2 = tmp2[0];
                const variation2 = tmp2.length > 1 ? tmp2[1] : '';

                let chord2 = Chord(w_note2, activeKeyTonic, baseIsMinor, shift);
                if (isMinorVariation(variation2) && notation[0] === _EUROPE) {
                    chord2 = chord2.toLowerCase();
                }

                const american_chord2 = NOTES_AMERICAN_FLAT[Grade(Index(w_note2) + shift)];
                const display = `${chord}${variation}/${chord2}${variation2}`;
                const key = `${american_chord}${variation}_${american_chord2}${variation2}`;
                el.textContent = display;
                el.dataset.chordKey = key;
                el.dataset.chordLabel = display;
                nextEl.textContent = '';
                delete nextEl.dataset.chordKey;
                return true;
            }

            const display = `${chord}${variation}`;
            const key = `${american_chord}${variation}`;
            el.textContent = display;
            el.dataset.chordKey = key;
            el.dataset.chordLabel = display;
            return false;
        };

        // 1. En la cabecera, el tono en que suena y, si hay cejilla, en cuál se toca
        const toneEl = document.getElementById('original-tone');
        if (toneEl && toneEl.hasAttribute('acorde')) {
            const { sounding, played } = getKey();
            const soundingShift = transposeShift + +getCapo();
            formatChordEl(toneEl, null, mod12(baseTonic + soundingShift), soundingShift);
            let playedEl = document.getElementById('tono-tocado');
            if (!playedEl) {
                playedEl = Object.assign(document.createElement('span'), { id: 'tono-tocado' });
                toneEl.after(playedEl);
            }
            playedEl.textContent = played && played !== sounding ? ` (se toca en ${played})` : '';
        }

        // 2. Acordes del cuerpo siguiendo en orden las marcas [CambioTono{N}]
        const nodes = Array.from(document.querySelectorAll('#song-body b, #song-body .cambio-tono'));
        let activeKeyDelta = 0;

        for (let i = 0; i < nodes.length; i++) {
            const node = nodes[i];
            if (node.classList.contains('cambio-tono')) {
                activeKeyDelta += parseInt(node.dataset.delta || '0', 10) || 0;
                continue;
            }
            if (node.getAttribute('id') === 'reserved') continue;

            const activeKeyTonic = mod12(baseTonic + transposeShift + activeKeyDelta);
            const nextNode = (i + 1 < nodes.length && nodes[i + 1].tagName === 'B') ? nodes[i + 1] : null;
            const consumedNext = formatChordEl(node, nextNode, activeKeyTonic);
            if (consumedNext) i++;
        }
    };


    return {    initialize, reset, clear, setChordVariants,
                incTone, incCapo, incSpeed, 
                getTone, getCapo, getSpeed, getKey, isChanged,
                setTone, setCapo, setSpeed,};
}


let cancion = new Cancion();
const _bodyEl = document.getElementById('song-body');
if (_bodyEl && _bodyEl.innerHTML.trim() !== '') {
    cancion.initialize();
}

export {cancion}