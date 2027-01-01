// Lightweight Web Audio API paper/card flip SFX (no external audio files needed)
let audioCtx = null;

function getAudioContext() {
    if (typeof window === "undefined") return null;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === "suspended") {
        audioCtx.resume().catch(() => {});
    }
    return audioCtx;
}

/**
 * Plays a subtle, crisp book-page / cardstock flip sound.
 * @param {"down" | "up"} direction - "down" when eliminating a card, "up" when restoring
 */
export function playCardFlipSfx(direction = "down") {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const duration = 0.115;

    // 1. Short filtered noise burst (paper brush / page turn)
    const sampleCount = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
        const env = Math.sin((i / sampleCount) * Math.PI);
        data[i] = (Math.random() * 2 - 1) * env;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.Q.value = 1.6;
    if (direction === "down") {
        filter.frequency.setValueAtTime(1650, now);
        filter.frequency.exponentialRampToValueAtTime(620, now + duration);
    } else {
        filter.frequency.setValueAtTime(750, now);
        filter.frequency.exponentialRampToValueAtTime(1850, now + duration);
    }

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.001, now);
    noiseGain.gain.linearRampToValueAtTime(0.16, now + 0.018);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + duration);

    // 2. Soft low wooden/cardstock thump at the end of the flip
    const osc = ctx.createOscillator();
    osc.type = "triangle";
    const startFreq = direction === "down" ? 190 : 240;
    const endFreq = direction === "down" ? 85 : 140;
    osc.frequency.setValueAtTime(startFreq, now + 0.03);
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.095);

    const oscGain = ctx.createGain();
    oscGain.gain.setValueAtTime(0.001, now + 0.03);
    oscGain.gain.linearRampToValueAtTime(0.09, now + 0.042);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);

    osc.connect(oscGain);
    oscGain.connect(ctx.destination);
    osc.start(now + 0.03);
    osc.stop(now + 0.105);
}
