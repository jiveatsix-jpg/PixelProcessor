// ── Page Size Tests ───────────────────────────────────────────────────────────
import { describe, it, expect, beforeEach } from 'vitest';
import { PAGE_SIZES, DEFAULT_PAGE_SIZE, LS_KEYS, getPageSize } from '/js/config.js';
import { state, loadStateFromStorage, savePageSizeToStorage } from '/js/state.js';

describe('Page size', () => {
    beforeEach(() => {
        localStorage.clear();
        state.documents = [];
        state.pageSize = DEFAULT_PAGE_SIZE;
    });

    it('should keep the historical letter dimensions as the default', () => {
        expect(DEFAULT_PAGE_SIZE).toBe('letter');
        expect(getPageSize(DEFAULT_PAGE_SIZE)).toMatchObject({ width: 816, height: 1056, pdfWIn: 8.5, pdfHIn: 11 });
    });

    it('should return the requested size', () => {
        expect(getPageSize('a4')).toBe(PAGE_SIZES.a4);
    });

    it.each(['tabloid', undefined, null])('should fall back to the default for %s', (id) => {
        expect(getPageSize(id)).toBe(PAGE_SIZES[DEFAULT_PAGE_SIZE]);
    });

    it.each(Object.entries(PAGE_SIZES))('should keep %s pixels consistent with its PDF inches at 96 dpi', (_id, size) => {
        expect(Math.abs(size.width - size.pdfWIn * 96)).toBeLessThan(1);
        expect(Math.abs(size.height - size.pdfHIn * 96)).toBeLessThan(1);
    });

    it('should restore the saved size on load', () => {
        state.pageSize = 'a4';
        savePageSizeToStorage();
        state.pageSize = DEFAULT_PAGE_SIZE;

        loadStateFromStorage();

        expect(localStorage.getItem(LS_KEYS.PAGE_SIZE)).toBe('a4');
        expect(state.pageSize).toBe('a4');
    });

    it('should keep the default when nothing was saved', () => {
        loadStateFromStorage();
        expect(state.pageSize).toBe(DEFAULT_PAGE_SIZE);
    });
});
