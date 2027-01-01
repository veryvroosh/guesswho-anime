import bookCloseUrl from "../assets/bookclose.wav";

/**
 * Plays the bookclose.wav SFX whenever a card is clicked/flipped.
 * Creates a fresh Audio instance per click so rapid consecutive clicks overlap cleanly.
 * @param {"down" | "up"} direction
 */
export function playCardFlipSfx(direction = "down") {
    if (typeof Audio === "undefined") return;
    try {
        const audio = new Audio(bookCloseUrl);
        audio.volume = 0.7;
        audio.playbackRate = direction === "up" ? 1.12 : 1.0;
        audio.play().catch(() => {});
    } catch {
        // Ignore audio playback restrictions
    }
}
