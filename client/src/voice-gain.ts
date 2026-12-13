// HTMLMediaElement.volume stops at 1.0. Route boosted streams directly through Web Audio
// (MediaStreamAudioSourceNode -> GainNode -> soft limiter -> AudioContext.destination)
// while keeping the original MediaStream playing muted on the <audio> element so WebRTC stays active.
type GainEntry = {
  source: MediaStreamAudioSourceNode;
  gain: GainNode;
  compressor: DynamicsCompressorNode;
  streamId: string;
  value: number;
  muted: boolean;
};

let context: AudioContext | null = null;
let currentSinkId = '';
const nodes = new Map<HTMLMediaElement, GainEntry>();

function gainCurve(value: number): number {
  if (value <= 1) return value;
  // Boost smoothly above 100% (up to 2.5x / +8 dB at 200%) with compressor protection like Discord.
  return 1 + (value - 1) * 1.5;
}

function syncEntry(el: HTMLMediaElement, entry: GainEntry) {
  const ctx = context;
  const active = !!ctx && ctx.state === 'running';
  if (active) {
    el.muted = true;
    const target = entry.muted ? 0 : gainCurve(entry.value);
    entry.gain.gain.setTargetAtTime(target, ctx.currentTime, 0.015);
  } else {
    // Until AudioContext is running, keep native playback audible instead of going silent.
    el.muted = entry.muted;
    el.volume = Math.min(1, entry.value);
    entry.gain.gain.setValueAtTime(0, ctx ? ctx.currentTime : 0);
  }
  if (el.paused) void el.play().catch(() => {});
}

function ensureContext(): AudioContext {
  if (!context || context.state === 'closed') {
    context = new AudioContext();
    context.onstatechange = () => {
      for (const [el, entry] of nodes) syncEntry(el, entry);
    };
    if (currentSinkId && typeof (context as any).setSinkId === 'function') {
      void (context as any).setSinkId(currentSinkId).catch(() => {});
    }
  }
  return context;
}

export function setAudioGainSink(sinkId: string) {
  currentSinkId = sinkId || '';
  if (context && context.state !== 'closed' && typeof (context as any).setSinkId === 'function') {
    void (context as any).setSinkId(currentSinkId).catch(() => {});
  }
}

export function applyAudioGain(el: HTMLMediaElement, value: number, muted = false) {
  value = Math.max(0, Math.min(2, Number.isFinite(value) ? value : 1));
  const stream = el.srcObject instanceof MediaStream ? el.srcObject : null;
  let entry = nodes.get(el);
  if (entry && (!stream || entry.streamId !== stream.id)) {
    disconnectAudioGain(el);
    entry = undefined;
  }

  if (!entry && value > 1 && stream) {
    try {
      const ctx = ensureContext();
      const source = ctx.createMediaStreamSource(stream);
      const gain = ctx.createGain();
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-3, ctx.currentTime);
      compressor.knee.setValueAtTime(10, ctx.currentTime);
      compressor.ratio.setValueAtTime(12, ctx.currentTime);
      compressor.attack.setValueAtTime(0.003, ctx.currentTime);
      compressor.release.setValueAtTime(0.08, ctx.currentTime);
      source.connect(gain);
      gain.connect(compressor);
      compressor.connect(ctx.destination);
      entry = { source, gain, compressor, streamId: stream.id, value, muted };
      nodes.set(el, entry);
      if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
    } catch {
      el.muted = muted;
      el.volume = Math.min(1, value);
      return;
    }
  }

  if (entry) {
    entry.value = value;
    entry.muted = muted;
    if (context?.state === 'suspended') void context.resume().catch(() => {});
    syncEntry(el, entry);
  } else {
    el.muted = muted;
    el.volume = Math.min(1, value);
  }
}

export function disconnectAudioGain(el: HTMLMediaElement) {
  const entry = nodes.get(el);
  if (!entry) return;
  try { entry.source.disconnect(); } catch {}
  try { entry.gain.disconnect(); } catch {}
  try { entry.compressor.disconnect(); } catch {}
  nodes.delete(el);
}

const resumeContext = () => {
  if (context?.state === 'suspended') {
    void context.resume().catch(() => {});
  }
};
window.addEventListener('pointerdown', resumeContext, { passive: true });
window.addEventListener('keydown', resumeContext, { passive: true });
