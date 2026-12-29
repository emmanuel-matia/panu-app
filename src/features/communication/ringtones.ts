/** Sonnerie (appel entrant) et tonalité de retour (appel sortant) jouées dans PANU ouvert ; renvoie la fonction d'arrêt. */
export function startTone(mode: 'ring' | 'ringback', withSound = true, vibrate = true): () => void {
  let ctx: AudioContext | undefined;
  let timer: ReturnType<typeof setInterval> | undefined;
  const resume = () => { void ctx?.resume().catch(() => undefined); };
  const burst = (at: number, length: number, freqs: number[], gain: number) => {
    if (!ctx) return;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(gain, at + 0.03);
    g.gain.setValueAtTime(gain, at + length - 0.05); g.gain.linearRampToValueAtTime(0, at + length);
    g.connect(ctx.destination);
    for (const f of freqs) { const o = ctx.createOscillator(); o.frequency.value = f; o.connect(g); o.start(at); o.stop(at + length); }
  };
  const cycle = () => {
    if (vibrate && mode === 'ring' && 'vibrate' in navigator) { try { navigator.vibrate([500, 250, 500]); } catch { /* vibration refusée */ } }
    if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime + 0.02;
    if (mode === 'ring') { burst(t, 0.5, [440, 480], 0.22); burst(t + 0.75, 0.5, [440, 480], 0.22); }
    else burst(t, 1.4, [425], 0.07);
  };
  try {
    if (withSound) { ctx = new AudioContext(); resume(); window.addEventListener('pointerdown', resume); }
    cycle();
    timer = setInterval(cycle, mode === 'ring' ? 2500 : 4500);
  } catch { /* son indisponible : l'écran d'appel reste affiché */ }
  return () => {
    clearInterval(timer); window.removeEventListener('pointerdown', resume);
    if (mode === 'ring' && 'vibrate' in navigator) { try { navigator.vibrate(0); } catch { /* ignore */ } }
    void ctx?.close().catch(() => undefined);
  };
}

/** Deux notes brèves à l'arrivée d'un message dans PANU ouvert. Silencieux si le navigateur refuse le son. */
export function playMessageTone(): void {
  try {
    const ctx = new AudioContext();
    if (ctx.state !== 'running') { void ctx.close().catch(() => undefined); return; }
    const t = ctx.currentTime + 0.02;
    [[880, 0], [1175, 0.12]].forEach(([freq, delay]) => {
      const g = ctx.createGain(), o = ctx.createOscillator(), at = t + (delay ?? 0);
      g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.12, at + 0.02); g.gain.linearRampToValueAtTime(0, at + 0.16);
      o.frequency.value = freq ?? 880; o.connect(g); g.connect(ctx.destination); o.start(at); o.stop(at + 0.18);
    });
    setTimeout(() => { void ctx.close().catch(() => undefined); }, 600);
  } catch { /* son indisponible */ }
}
