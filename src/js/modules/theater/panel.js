// ── Theater Panel ─────────────────────────────────────────────────────────────
// Side panel of the active document: character and setting cards, and an index
// of scenes. Everything but the cards is worked out from the text.
// User text only ever reaches the page through textContent/value.

import { debounce } from '../../utils/debounce.js';
import { repaginateAll } from '../pageMode.js';
import { analyzeScript, fold, isValidSpeaker, nameKey, scenesMentioning, speakerLabel } from './parser.js';
import { addCard, removeCard, renameCard } from './model.js';
import { renameSpeaker, scriptLines, undecorateAll } from './lines.js';
import { activeTextDocument, activeTheater, saveSoon, setTheaterEnabled } from './store.js';

const SECTIONS = { characters: 'Personajes', settings: 'Escenarios', scenes: 'Escenas' };
const KIND_TEXT = {
    characters: { add: 'Nuevo personaje', search: 'Buscar personaje', empty: 'Aún no hay fichas de personajes.' },
    settings: { add: 'Nuevo escenario', search: 'Buscar escenario', empty: 'Aún no hay fichas de escenarios.' },
};
const ERRORS = {
    empty: 'Escribe un nombre.',
    duplicate: 'Ya existe una ficha con ese nombre.',
    invalid: 'Usa hasta 40 letras, números, espacios, puntos, guiones o apóstrofos, empezando por una letra.',
};

let _panel = null;
let _toggle = null;
let _open = false;
let _pointerDown = false;
let _refreshPending = false; // can wait until the user leaves the field
let _renderPending = false;  // only waits for the current click
let _ui = _freshUi();
let _script = { scenes: [], speakers: new Map() };

function _freshUi() {
    return { section: 'characters', search: '', expanded: null, confirming: null, renaming: null, addError: null, nameError: null };
}

/** Tiny element builder: h('button', { class, onclick, ... }, ...children). */
function h(tag, props = {}, ...children) {
    const el = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
        if (value === null || value === undefined || value === false) continue;
        if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
        else if (key === 'value') el.value = value;
        else el.setAttribute(key, value === true ? '' : value);
    }
    el.append(...children.filter(child => child !== null && child !== undefined));
    return el;
}

const _button = (label, key, onclick, extra = {}) =>
    h('button', { type: 'button', class: 'theater-btn', 'data-key': key, onclick, ...extra }, label);

const _plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

// ── Rendering ─────────────────────────────────────────────────────────────────

/** Rebuild the panel, keeping the focused control (or moving to `focusKey`). */
function _render(focusKey = null) {
    _refreshPending = false;
    _renderPending = false;
    const doc = activeTextDocument();
    const visible = _open && doc !== null;
    _toggle.disabled = doc === null;
    _toggle.classList.toggle('active', visible);
    _toggle.setAttribute('aria-expanded', String(visible));

    const focused = _panel.contains(document.activeElement) ? document.activeElement : null;
    const key = focusKey || focused?.dataset.key;
    const caret = !focusKey && focused?.matches('input, textarea') ? focused.selectionStart : null;
    const scroll = _panel.scrollTop;

    _panel.classList.toggle('hidden', !visible);
    if (!visible) return _panel.replaceChildren();

    const lines = scriptLines();
    _script = analyzeScript(lines.map(el => el.textContent));
    _script.scenes.forEach(scene => { scene.lineEl = lines[scene.line]; });

    const theater = activeTheater();
    _panel.replaceChildren(_header(theater), ...(theater?.enabled ? [_tabs(), _section(theater)] : [_offMessage()]));

    _panel.scrollTop = scroll;
    if (key) {
        const target = _panel.querySelector(`[data-key="${CSS.escape(key)}"]`);
        target?.focus();
        if (target && caret !== null) target.setSelectionRange(caret, caret);
    }
}

/** Refresh caused by something outside the panel's own buttons. Waits while the
 *  user is filling in a field or halfway through a click, so neither is lost. */
function _refresh() {
    if (!_open) return;
    const typing = _panel.contains(document.activeElement) && document.activeElement.matches('input, textarea');
    if (typing || _pointerDown) _refreshPending = true;
    else _render();
}

function _header(theater) {
    const on = theater?.enabled === true;
    return h('div', { class: 'theater-header' },
        h('h2', {}, 'Teatro'),
        _button('✕', 'close', () => _setOpen(false), { 'aria-label': 'Cerrar panel', title: 'Cerrar panel' }),
        h('button', {
            type: 'button', id: 'theater-switch', class: 'theater-switch', role: 'switch',
            'aria-checked': String(on), 'data-key': 'switch', onclick: () => _setEnabled(!on),
        }, `Modo teatro: ${on ? 'activado' : 'desactivado'}`));
}

function _offMessage() {
    return h('p', { class: 'theater-hint' },
        'Actívalo para dar formato de guion a este documento, completar los nombres mientras escribes y llevar fichas de personajes y escenarios. ',
        'Al desactivarlo, las fichas se conservan.');
}

function _tabs() {
    const names = Object.keys(SECTIONS);
    const go = (section) => {
        _ui = { ..._freshUi(), section };
        _render(`tab-${section}`);
    };
    return h('div', {
        class: 'theater-tabs', role: 'tablist', 'aria-label': 'Secciones',
        onkeydown: (e) => {
            const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
            if (!step) return;
            e.preventDefault();
            go(names[(names.indexOf(_ui.section) + step + names.length) % names.length]);
        },
    }, ...names.map(section => h('button', {
        type: 'button', role: 'tab', id: `theater-tab-${section}`, 'data-key': `tab-${section}`,
        'aria-selected': String(section === _ui.section), 'aria-controls': 'theater-section',
        tabindex: section === _ui.section ? '0' : '-1', onclick: () => go(section),
    }, SECTIONS[section])));
}

function _section(theater) {
    const content = _ui.section === 'scenes' ? _scenesSection() : _cardsSection(theater, _ui.section);
    return h('div', { id: 'theater-section', role: 'tabpanel', 'aria-labelledby': `theater-tab-${_ui.section}` }, ...content);
}

// ── Characters and settings ───────────────────────────────────────────────────

function _cardsSection(theater, kind) {
    const text = KIND_TEXT[kind];
    const query = fold(_ui.search.trim());
    const matches = (value) => fold(value).includes(query);
    const cards = theater[kind].filter(c => [c.name, c.description, c.notes].some(matches));

    const add = (e) => {
        e.preventDefault();
        _addCard(kind, e.currentTarget.elements.name.value);
    };
    const nodes = [
        h('form', { class: 'theater-add', onsubmit: add },
            h('input', { name: 'name', class: 'theater-input', 'data-key': 'add', placeholder: text.add, 'aria-label': text.add, autocomplete: 'off', value: _ui.addError?.value }),
            h('button', { type: 'submit', class: 'theater-btn' }, 'Añadir')),
        _ui.addError && _error(_ui.addError.code),
    ];
    if (theater[kind].length) {
        nodes.push(h('input', {
            type: 'search', class: 'theater-input', 'data-key': 'search', placeholder: text.search, 'aria-label': text.search, value: _ui.search,
            oninput: (e) => { _ui.search = e.target.value; _render(); },
        }));
    }
    nodes.push(cards.length
        ? h('ul', { class: 'theater-list' }, ...cards.map(card => _card(kind, card)))
        : h('p', { class: 'theater-hint' }, theater[kind].length ? 'Ninguna ficha coincide con la búsqueda.' : text.empty));

    if (kind === 'characters') nodes.push(_unlisted(theater, matches));
    return nodes.filter(Boolean);
}

const _error = (code) => h('p', { class: 'theater-error', role: 'alert' }, ERRORS[code]);

function _summary(kind, card) {
    if (kind === 'characters') {
        const speaker = _script.speakers.get(nameKey(card.name));
        if (!speaker) return 'Aún no habla';
        return `${_plural(speaker.speeches, 'intervención', 'intervenciones')} · ${_plural(speaker.scenes, 'escena', 'escenas')}`;
    }
    const scenes = scenesMentioning(card.name, _script.scenes);
    return scenes.length ? `Aparece en: ${scenes.map(s => (s.act ? `${s.act}, ${s.title}` : s.title)).join(' · ')}` : 'No aparece en ninguna escena';
}

function _card(kind, card) {
    const expanded = _ui.expanded === card.id;
    const toggle = () => {
        _ui = { ..._ui, expanded: expanded ? null : card.id, confirming: null, renaming: null, nameError: null };
        _render(`card-${card.id}`);
    };
    return h('li', { class: 'theater-card' },
        h('button', {
            type: 'button', class: 'theater-card-title', 'data-key': `card-${card.id}`,
            'aria-expanded': String(expanded), onclick: toggle,
        }, card.name),
        h('p', { class: 'theater-meta' }, _summary(kind, card)),
        !expanded && card.description ? h('p', { class: 'theater-excerpt' }, card.description) : null,
        expanded ? _cardForm(kind, card) : null);
}

function _cardForm(kind, card) {
    const field = (label, control) => h('label', { class: 'theater-field' }, label, control);
    const area = (prop, rows) => h('textarea', {
        class: 'theater-input', rows, 'data-key': `${prop}-${card.id}`, value: card[prop],
        oninput: (e) => { card[prop] = e.target.value; saveSoon(); },
    });
    const { nameError, renaming } = _ui;
    return h('div', { class: 'theater-form' },
        field('Nombre', h('input', {
            class: 'theater-input', 'data-key': `name-${card.id}`, autocomplete: 'off', value: nameError?.value ?? card.name,
            onchange: (e) => _renameCard(kind, card, e.target.value),
        })),
        nameError && _error(nameError.code),
        renaming && _renamePrompt(renaming),
        field('Descripción', area('description', 3)),
        field('Notas', area('notes', 4)),
        _ui.confirming === card.id
            ? h('div', { class: 'theater-confirm' },
                h('p', {}, '¿Eliminar la ficha? El texto de la obra no cambia.'),
                _button('Sí, eliminar', 'delete-yes', () => _deleteCard(kind, card), { class: 'theater-btn danger' }),
                _button('Cancelar', 'delete-no', () => { _ui.confirming = null; _render(`delete-${card.id}`); }))
            : _button('Eliminar', `delete-${card.id}`, () => { _ui.confirming = card.id; _render('delete-no'); }, { class: 'theater-btn danger' }));
}

function _renamePrompt({ from, to, count, merges, cardId }) {
    const close = () => { _ui.renaming = null; _render(`name-${cardId}`); };
    return h('div', { class: 'theater-confirm' },
        h('p', { role: 'status' },
            `¿Cambiar también «${from}» por «${to}» en ${_plural(count, 'intervención', 'intervenciones')} del texto?`,
            merges ? ` «${to}» ya habla en la obra: sus intervenciones quedarán juntas.` : ''),
        _button('Cambiar en el texto', 'rename-yes', () => {
            renameSpeaker(nameKey(from), to);
            repaginateAll();
            saveSoon();
            close();
        }),
        _button('Solo la ficha', 'rename-no', close));
}

/** People who speak in the text but have no card yet. */
function _unlisted(theater, matches) {
    const known = new Set(theater.characters.map(card => nameKey(card.name)));
    const missing = [..._script.speakers].filter(([key, { name }]) => !known.has(key) && matches(name));
    if (!missing.length) return null;
    return h('div', {},
        h('h3', { class: 'theater-subtitle' }, 'Hablan en el texto sin ficha'),
        h('ul', { class: 'theater-list' }, ...missing.map(([key, speaker]) => h('li', { class: 'theater-card theater-unlisted' },
            h('span', {}, speaker.name),
            h('p', { class: 'theater-meta' }, _plural(speaker.speeches, 'intervención', 'intervenciones')),
            _button('Añadir ficha', `create-${key}`, () => _addCard('characters', speaker.name), { 'aria-label': `Añadir ficha de ${speaker.name}` })))));
}

// ── Scenes ────────────────────────────────────────────────────────────────────

function _scenesSection() {
    if (!_script.scenes.length) {
        return [h('p', { class: 'theater-hint' }, 'Aquí aparecerán los actos y escenas. Empieza una línea con, por ejemplo, «ACTO I» o «ESCENA 1. La cocina».')];
    }
    return [h('ol', { class: 'theater-list' }, ..._script.scenes.map(scene => h('li', { class: 'theater-card' },
        h('button', { type: 'button', class: 'theater-card-title', 'data-key': `scene-${scene.line}`, onclick: () => _scrollTo(scene.lineEl) }, scene.title),
        h('p', { class: 'theater-meta' }, scene.speakers.size ? [...scene.speakers.values()].join(', ') : 'Sin diálogo'))))];
}

function _scrollTo(lineEl) {
    if (!lineEl?.isConnected) return _render();
    const container = document.getElementById('editor-container');
    const box = container.getBoundingClientRect();
    const zoom = box.height / container.offsetHeight || 1;
    container.scrollTop += (lineEl.getBoundingClientRect().top - box.top) / zoom - 40;
}

// ── Actions ───────────────────────────────────────────────────────────────────

function _setOpen(open) {
    _open = open;
    _render(open ? 'switch' : null);
    if (!open) _toggle.focus();
}

function _setEnabled(enabled) {
    setTheaterEnabled(enabled);
    if (!enabled) undecorateAll();
    repaginateAll(); // styled lines have different heights
    _render('switch');
}

function _addCard(kind, name) {
    const { card, error } = addCard(activeTheater(), kind, name);
    if (error) {
        _ui.addError = { code: error, value: name };
        return _render('add');
    }
    _ui = { ..._freshUi(), section: kind, expanded: card.id };
    saveSoon();
    _render(`description-${card.id}`);
}

function _renameCard(kind, card, name) {
    const { error, previous } = renameCard(activeTheater(), kind, card.id, name);
    _ui.nameError = error ? { code: error, value: name } : null;
    _ui.renaming = null;
    if (!error) {
        saveSoon();
        if (kind === 'characters') _offerRename(card, previous);
    }
    // Later, so the focus has already moved on when this comes from Tab.
    setTimeout(() => {
        if (_pointerDown) _renderPending = true;
        else _render();
    }, 0);
}

function _offerRename(card, previous) {
    if (!isValidSpeaker(previous)) return;
    const from = speakerLabel(previous);
    const to = speakerLabel(card.name);
    const count = _script.speakers.get(nameKey(from))?.speeches || 0;
    if (!count || from === to) return;
    const merges = nameKey(from) !== nameKey(to) && _script.speakers.has(nameKey(to));
    _ui.renaming = { from, to, count, merges, cardId: card.id };
}

function _deleteCard(kind, card) {
    removeCard(activeTheater(), kind, card.id);
    _ui = { ..._ui, expanded: null, confirming: null, renaming: null, nameError: null };
    saveSoon();
    _render('add');
}

// ── Wiring ────────────────────────────────────────────────────────────────────

export const onDocumentChanged = debounce(_refresh, 250);

export function onTabLoaded() {
    _ui = { ..._freshUi(), section: _ui.section };
    _render();
}

export function initPanel() {
    _panel = document.getElementById('theater-panel');
    _toggle = document.getElementById('btn-theater');
    _toggle.addEventListener('click', () => _setOpen(!_open));

    _panel.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        document.activeElement.blur(); // commits a name being edited
        _setOpen(false);
    });
    _panel.addEventListener('pointerdown', () => { _pointerDown = true; });
    // After the click that follows, so its target still exists.
    const release = () => setTimeout(() => {
        _pointerDown = false;
        if (_renderPending) _render();
        else if (_refreshPending) _refresh();
    }, 0);
    document.addEventListener('pointerup', release);
    document.addEventListener('pointercancel', release);
    _panel.addEventListener('focusout', () => setTimeout(() => {
        if (_refreshPending) _refresh();
    }, 0));
}
