// ── Speaker Autocomplete ──────────────────────────────────────────────────────
// Popup with character names while typing at the start of a line, and Tab on an
// empty line to give the turn back to the previous speaker.

import { activeTheater, isTheaterOn } from './store.js';
import { knownSpeakers, matchSpeakers, nextSpeaker } from './suggestions.js';
import { replaceInLine, scriptLines, scriptTexts } from './lines.js';

const AFTER_NAME = '.— ';
const FOLLOW_SCROLL_MS = 200; // typing near the bottom makes the editor scroll by itself

let _popup = null;
let _names = [];
let _selected = 0;
let _lineEl = null;
let _shownAt = 0;

const _isOpen = () => _lineEl !== null;

export function closeSuggestions() {
    if (!_isOpen()) return;
    _lineEl = null;
    _popup.classList.add('hidden');
}

/** Line holding a collapsed caret, with the caret's position in its text. */
function _caretLine() {
    const sel = window.getSelection();
    if (!sel.rangeCount || !sel.isCollapsed) return null;
    const node = sel.anchorNode;
    const el = node.nodeType === Node.TEXT_NODE ? node.parentElement : node;
    const lineEl = el?.closest?.('.page-content > .editor-line');
    if (!lineEl || !el.isContentEditable) return null;
    const before = document.createRange();
    before.selectNodeContents(lineEl);
    before.setEnd(sel.anchorNode, sel.anchorOffset);
    return { lineEl, offset: before.toString().length };
}

function _render() {
    _popup.replaceChildren(..._names.map((name, i) => {
        const option = document.createElement('div');
        option.className = 'theater-suggestion' + (i === _selected ? ' selected' : '');
        option.setAttribute('role', 'option');
        option.setAttribute('aria-selected', String(i === _selected));
        option.textContent = name;
        // mousedown, not click: keeps the focus and the caret in the page.
        option.addEventListener('mousedown', (e) => {
            e.preventDefault();
            _accept(name);
        });
        return option;
    }));
}

function _place() {
    const caret = window.getSelection().getRangeAt(0).getBoundingClientRect();
    const line = _lineEl.getBoundingClientRect();
    const anchor = caret.height ? caret : line;
    const { offsetWidth: width, offsetHeight: height } = _popup;
    const below = anchor.bottom + 4;
    const top = below + height > window.innerHeight ? anchor.top - height - 4 : below;
    _popup.style.left = `${Math.max(4, Math.min(line.left, window.innerWidth - width - 4))}px`;
    _popup.style.top = `${Math.max(4, top)}px`;
}

function _update(canOpen) {
    if (!isTheaterOn() || (!canOpen && !_isOpen())) return;
    const caret = _caretLine();
    const text = caret?.lineEl.textContent ?? '';
    // Only while writing the beginning of a line, not when editing inside it.
    if (!caret || caret.offset !== text.length) return closeSuggestions();

    const names = matchSpeakers(text, knownSpeakers(activeTheater().characters, scriptTexts()));
    if (!names.length) return closeSuggestions();

    _names = names;
    _selected = 0;
    _lineEl = caret.lineEl;
    _shownAt = performance.now();
    _popup.classList.remove('hidden');
    _render();
    _place();
}

function _accept(name) {
    const lineEl = _lineEl;
    closeSuggestions();
    replaceInLine(lineEl, 0, lineEl.textContent.length, name + AFTER_NAME);
}

function _handleOpenKey(e) {
    switch (e.key) {
        case 'ArrowDown':
        case 'ArrowUp':
            _selected = (_selected + (e.key === 'ArrowDown' ? 1 : -1) + _names.length) % _names.length;
            _render();
            return true;
        case 'Tab':
        case 'Enter':
            _accept(_names[_selected]);
            return true;
        case 'Escape':
            closeSuggestions();
            return true;
        case 'ArrowLeft':
        case 'ArrowRight':
        case 'Home':
        case 'End':
        case 'PageUp':
        case 'PageDown':
            closeSuggestions();
    }
    return false;
}

/** Tab on an empty line: write the speaker whose turn it is, if any. */
function _insertNextSpeaker() {
    const caret = _caretLine();
    if (!caret || caret.lineEl.textContent.trim()) return false;
    const lines = scriptLines();
    const before = lines.slice(0, lines.indexOf(caret.lineEl)).map(el => el.textContent);
    const name = nextSpeaker(before);
    if (!name) return false;
    replaceInLine(caret.lineEl, 0, caret.lineEl.textContent.length, name + AFTER_NAME);
    return true;
}

function _handleKeyDown(e) {
    if (e.isComposing || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
    let handled = false;
    if (_isOpen()) handled = _handleOpenKey(e);
    else if (e.key === 'Tab' && isTheaterOn()) handled = _insertNextSpeaker();
    if (!handled) return;
    e.preventDefault();
    e.stopPropagation(); // pageMode.js has its own Tab and arrow handling
}

export function initAutocomplete(container) {
    _popup = document.createElement('div');
    _popup.id = 'theater-suggestions';
    _popup.className = 'theater-suggestions hidden';
    _popup.setAttribute('role', 'listbox');
    _popup.setAttribute('aria-label', 'Personajes');
    document.body.appendChild(_popup);

    // On document, so these run before the container's own capture listeners.
    document.addEventListener('keydown', (e) => {
        if (container.contains(e.target)) _handleKeyDown(e);
    }, true);
    container.addEventListener('input', (e) => _update(e.inputType === 'insertText' || e.inputType === 'insertCompositionText'));
    container.addEventListener('focusout', closeSuggestions);
    container.addEventListener('mousedown', closeSuggestions);
    container.addEventListener('scroll', () => {
        if (!_isOpen()) return;
        if (performance.now() - _shownAt < FOLLOW_SCROLL_MS) _place();
        else closeSuggestions();
    });
    window.addEventListener('resize', closeSuggestions);
}
