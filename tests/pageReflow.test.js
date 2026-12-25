// ── Page Reflow Tests ─────────────────────────────────────────────────────────
// jsdom has no layout, so block heights are faked: each line's text is its own
// height in px, and a page is as tall as the --page-height set by pageMode.js.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { state } from '/js/state.js';
import { initPageMode, renderPages } from '/js/modules/pageMode.js';

const pages = () => Array.from(document.querySelectorAll('.page-content'))
    .map(page => Array.from(page.children).map(el => Number(el.textContent)));

const selectSize = (id) => {
    const select = document.getElementById('page-size-select');
    select.value = id;
    select.dispatchEvent(new Event('change'));
};

const setMargin = (axis, value) => {
    const input = document.getElementById(`page-margin-${axis}`);
    input.value = value;
    input.dispatchEvent(new Event('input'));
};

const margin = (axis) => document.getElementById('editor-container')
    .style.getPropertyValue(`--page-padding-${axis}`);

describe('Page reflow', () => {
    beforeEach(() => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function () {
            return Number(this.textContent) || 0;
        });
        vi.spyOn(Element.prototype, 'clientHeight', 'get').mockImplementation(() =>
            parseFloat(document.getElementById('editor-container').style.getPropertyValue('--page-height')));

        document.body.innerHTML = `
            <style>.page-content { padding: 0px; }</style>
            <input type="number" id="page-margin-y" value="60" min="20" max="200">
            <input type="number" id="page-margin-x" value="60" min="20" max="200">
            <select id="page-size-select"><option value="letter"></option><option value="a4"></option></select>
            <div id="editor-container"><div id="editor"></div></div>`;
        state.pageSize = 'a4';
        initPageMode(document.getElementById('editor'));
    });

    afterEach(() => { vi.restoreAllMocks(); });

    it('should repaginate later pages even when the first one still fits', () => {
        renderPages('600\n800\n300');
        expect(pages()).toEqual([[600], [800, 300]]);

        selectSize('letter');
        expect(pages()).toEqual([[600], [800], [300]]);

        selectSize('a4');
        expect(pages()).toEqual([[600], [800, 300]]);
    });

    it('should keep a block taller than the page in place and push only what follows', () => {
        renderPages('100\n2000\n200');
        expect(pages()).toEqual([[100], [2000], [200]]);
        expect(console.warn).not.toHaveBeenCalled();
    });

    it('should change each margin without touching the other', () => {
        setMargin('y', '40');
        setMargin('x', '90');
        expect([margin('y'), margin('x')]).toEqual(['40px', '90px']);
    });

    it.each(['', '5', '600'])('should ignore the invalid margin "%s" and restore the field on leaving it', (value) => {
        setMargin('y', value);
        expect(margin('y')).toBe('60px');

        const input = document.getElementById('page-margin-y');
        input.dispatchEvent(new Event('change'));
        expect(input.value).toBe('60');
    });

    it.each(['y', 'x'])('should repaginate every page when the %s margin changes', (axis) => {
        renderPages('600\n800\n300');
        expect(pages()).toEqual([[600], [800, 300]]);

        // Stand-in for the space a bigger margin takes away from the page.
        vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(1000);
        setMargin(axis, '80');
        expect(pages()).toEqual([[600], [800], [300]]);
    });
});
