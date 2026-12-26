// ── Speaker Suggestions ───────────────────────────────────────────────────────
// Pure logic behind the typing help: who could be about to speak.

import { analyzeScript, classifyLine, fold, isValidSpeaker, nameKey, speakerLabel } from './parser.js';

const MAX_SUGGESTIONS = 6;
const TYPED_PREFIX = /^\s*(\p{L}[\p{L}\p{M}\p{N} .'’ºª&-]*)$/u;

/** Speaker labels from the cards first, then names only found in the text. */
export function knownSpeakers(characters, lines) {
    const byKey = new Map();
    for (const { name } of characters) {
        if (isValidSpeaker(name)) byKey.set(nameKey(name), speakerLabel(name));
    }
    for (const [key, { name }] of analyzeScript(lines).speakers) {
        if (!byKey.has(key)) byKey.set(key, name);
    }
    return [...byKey.values()];
}

/** Names starting with what was typed at the beginning of a line. */
export function matchSpeakers(typed, names) {
    const prefix = typed.match(TYPED_PREFIX)?.[1];
    if (!prefix) return [];
    const folded = fold(prefix);
    return names.filter(name => fold(name).startsWith(folded)).slice(0, MAX_SUGGESTIONS);
}

/** In a dialogue, the turn goes back to the last speaker who isn't the
 *  current one. Null if fewer than two characters have spoken. */
export function nextSpeaker(linesBefore) {
    let current = null;
    for (let i = linesBefore.length - 1; i >= 0; i--) {
        const info = classifyLine(linesBefore[i]);
        if (info.type !== 'speech') continue;
        const key = nameKey(info.name);
        if (current === null) current = key;
        else if (key !== current) return info.name;
    }
    return null;
}
