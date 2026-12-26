// ── Theater Lines ─────────────────────────────────────────────────────────────
// Bridge between the script parser and the editor's line elements.

import { classifyLine, nameKey } from './parser.js';
import { isTheaterOn } from './store.js';

const LINE_CLASS = { heading: 'theater-heading', direction: 'theater-direction', speech: 'theater-speech' };
const ALL_CLASSES = Object.values(LINE_CLASS);
const LINES = '#editor-container .page-content > .editor-line';

/** Every text line of the document, in order (tables and images excluded). */
export function scriptLines() {
    return Array.from(document.querySelectorAll(LINES)).filter(el => el.tagName !== 'IMG');
}

export function scriptTexts() {
    return scriptLines().map(el => el.textContent);
}

/** Line decorator for pageMode.js: runs before pages are measured. */
export function decoratePages(contentEls) {
    if (!isTheaterOn()) return;
    for (const contentEl of contentEls) {
        for (const el of contentEl.children) {
            if (!el.classList.contains('editor-line') || el.tagName === 'IMG') continue;
            const wanted = LINE_CLASS[classifyLine(el.textContent).type];
            for (const name of ALL_CLASSES) {
                if (el.classList.contains(name) !== (name === wanted)) el.classList.toggle(name);
            }
        }
    }
}

export function undecorateAll() {
    document.querySelectorAll(ALL_CLASSES.map(name => `.${name}`).join(','))
        .forEach(el => el.classList.remove(...ALL_CLASSES));
}

/** When the browser joins or copies lines it "preserves" their computed look by
 *  writing inline styles into the content. Taking our classes off while it
 *  works keeps the theater styling out of the user's text. */
export function initStyleLeakGuard(container) {
    const guard = () => {
        if (!isTheaterOn()) return;
        undecorateAll();
        // Also covers edits that end up changing nothing (no `input` event).
        setTimeout(() => decoratePages(container.querySelectorAll('.page-content')), 0);
    };
    container.addEventListener('beforeinput', (e) => {
        const typing = e.inputType === 'insertText' || e.inputType === 'insertCompositionText';
        if (!typing || !window.getSelection().isCollapsed) guard();
    }, true);
    container.addEventListener('copy', guard, true);
    container.addEventListener('cut', guard, true);
}

/** DOM range covering characters [start, end) of a line. */
export function rangeInLine(lineEl, start, end) {
    const range = document.createRange();
    range.selectNodeContents(lineEl);
    const walker = document.createTreeWalker(lineEl, NodeFilter.SHOW_TEXT);
    let offset = 0;
    let startSet = false;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const next = offset + node.length;
        if (!startSet && start < next) {
            range.setStart(node, start - offset);
            startSet = true;
        }
        if (end <= next) {
            range.setEnd(node, end - offset);
            break;
        }
        offset = next;
    }
    return range;
}

/** Replace characters [start, end) through the browser's editing command, so
 *  that Ctrl+Z works, leaving the caret after the new text. */
export function replaceInLine(lineEl, start, end, text) {
    lineEl.closest('.page-content')?.focus({ preventScroll: true });
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(rangeInLine(lineEl, start, end));
    document.execCommand('insertText', false, text);
}

/** Rename a character in front of its speeches only. Returns how many. */
export function renameSpeaker(fromKey, label) {
    // Each replacement fires `input`, which would repaginate and save every
    // time: hold them back, the caller repaginates once at the end.
    const hold = (e) => e.stopImmediatePropagation();
    document.addEventListener('input', hold, true);
    let count = 0;
    try {
        for (const lineEl of scriptLines()) {
            const info = classifyLine(lineEl.textContent);
            if (info.type !== 'speech' || nameKey(info.name) !== fromKey) continue;
            if (info.name !== label) replaceInLine(lineEl, info.start, info.end, label);
            count++;
        }
    } finally {
        document.removeEventListener('input', hold, true);
    }
    return count;
}
