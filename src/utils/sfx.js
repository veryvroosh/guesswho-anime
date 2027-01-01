// Crisp Web Audio API playing-card flick/snap SFX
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
 * Plays a crisp, snappy playing-card flick sound (like flipping a stiff card over).
 * @param {"down" | "up"} direction
 */
export function playCardFlipSfx(direction = "down") {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    // 1. Sharp cardstock flick transient (~36ms)
    const flickDur = 0.038;
    const sampleCount = Math.floor(ctx.sampleRate * flickDur);
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
        const t = i / sampleCount;
        // Fast attack, exponential decay like a stiff card edge snapping
        const env = Math.pow(1 - t, 2.4) * Math.min(1, t * 14);
        data[i] = (Math.random() * 2 - 1) * env;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.setValueAtTime(direction === "down" ? 1400 : 1900, now);

    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(direction === "down" ? 2800 : 3400, now);
    bp.Q.value = 1.1;

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.28, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + flickDur);

    noise.connect(hp);
    hp.connect(bp);
    bp.connect(noiseGain);
    noiseGain.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + flickDur);

    // 2. Crisp short tabletop card-slap click 28ms later
    const slapTime = now + 0.028;
    const slapDur = 0.026;
    const slapSamples = Math.floor(ctx.sampleRate * slapDur);
    const slapBuf = ctx.createBuffer(1, slapSamples, ctx.sampleRate);
    const slapData = slapBuf.getChannelData(0);
    for (let i = 0; i < slapSamples; i++) {
        const t = i / slapSamples;
        slapData[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 3.2);
    }

    const slap = ctx.createBufferSource();
    slap.buffer = slapBuf;

    const slapFilter = ctx.createBiquadFilter();
    slapFilter.type = "bandpass";
    slapFilter.frequency.setValueAtTime(direction === "down" ? 950 : 1300, slapTime);
    slapFilter.Q.value = 1.4;

    const slapGain = ctx.createGain();
    slapGain.gain.setValueAtTime(0.2, slapTime);
    slapGain.gain.exponentialRampToValueAtTime(0.001, slapTime + slapDur);

    slap.connect(slapFilter);
    slapFilter.connect(slapGain);
    slapGain.connect(ctx.destination);
    slap.start(slapTime);
    slap.stop(slapTime + slapDur);
}
