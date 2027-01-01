import bookCloseUrl from "../assets/bookclose.wav";

/**
 * Plays bookclose.wav at a subtle volume when eliminating a card.
 */
export function playCardFlipSfx() {
    if (typeof Audio === "undefined") return;
    try {
        const audio = new Audio(bookCloseUrl);
        audio.volume = 0.28;
        audio.play().catch(() => {});
    } catch {
        // Ignore audio playback restrictions
    }
}
