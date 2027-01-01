export const FONT_OPTIONS = [
    { key: "outfit", label: "Outfit", stack: '"Outfit", system-ui, sans-serif' },
    { key: "bricolage", label: "Bricolage", stack: '"Bricolage Grotesque", system-ui, sans-serif' },
    { key: "fraunces", label: "Fraunces", stack: '"Fraunces", Georgia, serif' },
    { key: "space", label: "Space Grotesk", stack: '"Space Grotesk", system-ui, sans-serif' },
    { key: "syne", label: "Syne", stack: '"Syne", system-ui, sans-serif' },
    { key: "dmsans", label: "DM Sans", stack: '"DM Sans", system-ui, sans-serif' },
];

const STORAGE_KEY = "gw_font_choice";

export function getSavedFontKey() {
    try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (FONT_OPTIONS.some((f) => f.key === saved)) return saved;
    } catch {
        // Ignore storage errors
    }
    return FONT_OPTIONS[0].key;
}

export function applyFont(fontKey) {
    const found = FONT_OPTIONS.find((f) => f.key === fontKey) || FONT_OPTIONS[0];
    document.documentElement.style.setProperty("--font-ui", found.stack);
    try {
        localStorage.setItem(STORAGE_KEY, found.key);
    } catch {
        // Ignore storage errors
    }
    return found;
}

export function cycleFont(currentKey) {
    const idx = FONT_OPTIONS.findIndex((f) => f.key === currentKey);
    const next = FONT_OPTIONS[(idx + 1) % FONT_OPTIONS.length];
    return applyFont(next.key);
}
