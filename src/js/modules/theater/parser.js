// ── Theater Script Parser ─────────────────────────────────────────────────────
// Pure functions (no DOM). The structure of a play is always derived from the
// text itself, so copy/paste, .txt and .pxp keep working without metadata.
//
//   ESCENA 1. La cocina            → heading
//   MARÍA.— (Bajito.) No abras.    → speech
//   (Se apaga la luz.)             → direction

const HEADING_WORD = /^(ACTO|CUADRO|ESCENA|PROLOGO|EPILOGO)(?![\p{L}\p{N}])/u;
const ORDINAL = /^(?:\d+[ºª]?|(?:PRIMER|SEGUND|TERCER|CUART|QUINT|SEXT|SEPTIM|OCTAV|NOVEN|DECIM|UNIC|ULTIM)[OA]|FINAL|UNO|DOS|TRES|CUATRO|CINCO|SEIS|SIETE|OCHO|NUEVE|DIEZ)(?![\p{L}\p{N}])/u;
const ROMAN = /^[IVXLC]+(?![\p{L}\p{N}])/u;

export const MAX_NAME_LENGTH = 40;
const NAME = `\\p{Lu}[\\p{Lu}\\p{M}\\p{N} .'’ºª&-]{0,${MAX_NAME_LENGTH - 1}}?`;
const SPEECH = new RegExp(`^(\\s*)(${NAME})\\s*(?:\\([^)]*\\)\\s*)?\\.[—–-]`, 'u');
const VALID_LABEL = new RegExp(`^${NAME}$`, 'u');

/** Uppercase without accents: for tolerant searching (Ñ matches N). */
export function fold(text) {
    return String(text).normalize('NFD').replace(/\p{M}/gu, '').toUpperCase();
}

/** Identity of a character name: ignores case, accents and extra spaces, but
 *  keeps Ñ, which is a different letter rather than an accent. */
export function nameKey(name) {
    return String(name).normalize('NFC').replace(/ñ/gi, '\u0001')
        .normalize('NFD').replace(/\p{M}/gu, '').toUpperCase()
        .replace(/\u0001/g, 'Ñ').replace(/\s+/g, ' ').trim();
}

/** The way a name is written in front of a speech. */
export function speakerLabel(name) {
    return String(name).normalize('NFC').replace(/\s+/g, ' ').trim().toUpperCase();
}

/** Whether a name, written as a speaker label, would be recognised as one. */
export function isValidSpeaker(name) {
    return VALID_LABEL.test(speakerLabel(name));
}

/** A heading is the keyword on its own, followed by a number/ordinal or by
 *  punctuation, or any fully uppercase line starting with the keyword. Prose
 *  such as "Escena que recuerdo" or "Acto seguido" is none of those. */
function _isHeading(text) {
    const folded = fold(text);
    const word = folded.match(HEADING_WORD);
    if (!word) return false;

    let rest = folded.slice(word[0].length).trimStart();
    if (rest === '') return true;
    if (text === text.toUpperCase()) return true;
    if (/^(?:[.:—–]|- )/.test(rest)) return true;

    // Roman numerals are only accepted in uppercase ("Escena vi" is prose).
    const originalRest = text.normalize('NFC').slice(word[0].length).trimStart();
    const number = rest.match(ORDINAL) || originalRest.match(ROMAN);
    if (!number) return false;
    rest = rest.slice(number[0].length).trimStart();
    return rest === '' || /^[.,:;(—–-]/.test(rest);
}

/** Classify one line. Speeches also carry the name and its position. */
export function classifyLine(raw) {
    const text = String(raw).replace(/[\u00a0\u200b]/g, ' ');
    const trimmed = text.trim();
    if (!trimmed) return { type: 'empty' };
    if (_isHeading(trimmed)) return { type: 'heading', title: trimmed };
    if (trimmed.startsWith('(')) return { type: 'direction' };

    const speech = text.match(SPEECH);
    if (speech) {
        const start = speech[1].length;
        return { type: 'speech', name: speech[2], start, end: start + speech[2].length };
    }
    return { type: 'text' };
}

/** Summarise a whole script.
 *  - scenes: every heading in order, with who speaks under it and the act it
 *    belongs to (null for acts themselves and for plays without acts)
 *  - speakers: nameKey → { name, speeches, scenes } */
export function analyzeScript(lines) {
    const scenes = [];
    const speakers = new Map();
    let scene = null;
    let act = null;

    lines.forEach((text, line) => {
        const info = classifyLine(text);
        if (info.type === 'heading') {
            const isAct = fold(info.title).startsWith('ACTO');
            if (isAct) act = info.title;
            scene = { line, title: info.title, act: isAct ? null : act, speakers: new Map(), stageText: [text] };
            scenes.push(scene);
            return;
        }
        if (info.type === 'direction') scene?.stageText.push(text);
        if (info.type !== 'speech') return;

        scene?.stageText.push(...(text.match(/\([^)]*\)/g) || []));
        const key = nameKey(info.name);
        if (!speakers.has(key)) speakers.set(key, { name: info.name, speeches: 0, scenes: 0 });
        const speaker = speakers.get(key);
        speaker.speeches++;
        if (scene && !scene.speakers.has(key)) {
            scene.speakers.set(key, info.name);
            speaker.scenes++;
        }
    });
    return { scenes, speakers };
}

const _words = (text) => ` ${fold(text).replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;

/** Scenes whose heading or stage directions mention `name` as whole words. */
export function scenesMentioning(name, scenes) {
    const needle = _words(name);
    if (!needle.trim()) return [];
    return scenes.filter(scene => scene.stageText.some(text => _words(text).includes(needle)));
}
