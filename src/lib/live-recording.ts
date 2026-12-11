import { LIVE_REPLAY_AUDIO_BPS, LIVE_REPLAY_VIDEO_BPS, replayFull } from './live-replay-rules';

export type LiveRecordingResult = { blob: Blob; mime: 'video/webm' | 'video/mp4'; duration: number; truncated: boolean };

/** MP4 first (plays on every phone, iPhone included), WebM otherwise. */
const FORMATS = [['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4'], ['video/mp4', 'video/mp4'], ['video/webm;codecs=vp8,opus', 'video/webm'], ['video/webm', 'video/webm']] as const;
export function liveRecorderFormat(): { recorderMime: string; mime: LiveRecordingResult['mime'] } | null {
 if (typeof MediaRecorder === 'undefined') return null;
 for (const [recorderMime, mime] of FORMATS) if (MediaRecorder.isTypeSupported(recorderMime)) return { recorderMime, mime };
 return null;
}

export function liveRecordingName(mime: string, startedAt = Date.now()) {
 return `panu-live-${new Date(startedAt).toISOString().replaceAll(':', '-').replaceAll('.', '-')}.${mime === 'video/mp4' ? 'mp4' : 'webm'}`;
}

/** Déclenche un téléchargement réel ; le navigateur ne confirme jamais son rangement dans la galerie. */
export function downloadLiveRecording(blob: Blob, mime: string) {
 const url = URL.createObjectURL(blob);
 const anchor = document.createElement('a');
 anchor.href = url; anchor.download = liveRecordingName(mime); anchor.style.display = 'none';
 document.body.appendChild(anchor); anchor.click(); anchor.remove();
 setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/**
 * Records the broadcast on the host's device: the host canvas (effects included), guest thumbnails and one mix of
 * every audio source. All audio goes through a single destination node created before the recorder starts,
 * because MediaRecorder ignores tracks added later (camera flip, guest joining).
 */
export class BrowserLiveRecorder {
 private recorder: MediaRecorder | null = null;
 private chunks: Blob[] = [];
 private bytes = 0;
 private canvas: HTMLCanvasElement | null = null;
 private frame = 0;
 private remote = new Map<string, MediaStream>();
 private videos = new Map<string, HTMLVideoElement>();
 private audio: AudioContext | null = null;
 private mix: MediaStreamAudioDestinationNode | null = null;
 private sources = new Map<string, MediaStreamAudioSourceNode>();
 private output: MediaStream | null = null;
 private mime: LiveRecordingResult['mime'] | null = null;
 private truncated = false;
 private activeMs = 0;
 private resumedAt = 0;

 start(hostCanvas: HTMLCanvasElement, hostAudio: MediaStreamTrack | undefined, onFull: () => void) {
  if (this.recorder) return;
  const format = liveRecorderFormat();
  if (!format) throw new Error('L’enregistrement vidéo n’est pas pris en charge par ce navigateur.');
  this.mime = format.mime;
  const canvas = document.createElement('canvas');
  canvas.width = hostCanvas.width || 720; canvas.height = hostCanvas.height || 1280;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Composition de la rediffusion indisponible.');
  this.canvas = canvas;
  this.output = canvas.captureStream(30);
  try {
   this.audio = new AudioContext();
   this.mix = this.audio.createMediaStreamDestination();
   this.mix.stream.getAudioTracks().forEach((track) => this.output!.addTrack(track));
   void this.audio.resume().catch(() => undefined);
  } catch { this.audio = null; this.mix = null; if (hostAudio) this.output.addTrack(hostAudio); }
  this.connect('host', hostAudio);
  const recorder = new MediaRecorder(this.output, { mimeType: format.recorderMime, videoBitsPerSecond: LIVE_REPLAY_VIDEO_BPS, audioBitsPerSecond: LIVE_REPLAY_AUDIO_BPS });
  recorder.ondataavailable = (event) => {
   if (!event.data.size) return;
   this.chunks.push(event.data); this.bytes += event.data.size;
   // Storage limit reached: keep what is recorded, stop recording the rest.
   if (!this.truncated && replayFull(this.bytes) && recorder.state !== 'inactive') { this.truncated = true; this.tick(); recorder.pause(); onFull(); }
  };
  recorder.start(1000);
  this.recorder = recorder;
  this.resumedAt = Date.now();
  let last = 0;
  const draw = (now: number) => {
   if (!this.recorder) return;
   if (now - last >= 33) {
    last = now;
    context.drawImage(hostCanvas, 0, 0, canvas.width, canvas.height);
    this.syncRemote();
    const videos = [...this.videos.values()].filter((video) => video.readyState >= 2);
    const columns = videos.length > 4 ? 3 : 2, gap = 8;
    const width = (canvas.width - gap * (columns + 1)) / columns, height = width * 1.25;
    videos.forEach((video, index) => context.drawImage(video, gap + (index % columns) * (width + gap), 110 + Math.floor(index / columns) * (height + gap), width, height));
   }
   this.frame = requestAnimationFrame(draw);
  };
  this.frame = requestAnimationFrame(draw);
 }

 private tick() { if (this.resumedAt) { this.activeMs += Date.now() - this.resumedAt; this.resumedAt = 0; } }
 private connect(id: string, track: MediaStreamTrack | undefined) {
  this.sources.get(id)?.disconnect(); this.sources.delete(id);
  if (!track || !this.audio || !this.mix) return;
  try { const source = this.audio.createMediaStreamSource(new MediaStream([track])); source.connect(this.mix); this.sources.set(id, source); } catch { /* this source stays silent in the replay */ }
 }
 /** The host's audio track changes when the camera is flipped or a file is played. */
 setHostAudio(track: MediaStreamTrack | undefined) { if (this.recorder) this.connect('host', track); }
 /** Guests on stage, keyed so that a changed track gives a new key. */
 setRemote(remote: Map<string, MediaStream>) { this.remote = new Map(remote); }
 pause() { if (this.recorder?.state === 'recording') { this.tick(); this.recorder.pause(); } }
 resume() { if (this.recorder?.state === 'paused' && !this.truncated) { this.recorder.resume(); this.resumedAt = Date.now(); } }

 private syncRemote() {
  for (const [id, stream] of this.remote) {
   if (this.videos.has(id)) continue;
   const video = document.createElement('video');
   video.muted = true; video.playsInline = true; video.srcObject = stream;
   void video.play().catch(() => undefined);
   this.videos.set(id, video);
   this.connect(id, stream.getAudioTracks()[0]);
  }
  for (const [id, video] of this.videos) if (!this.remote.has(id)) { video.pause(); video.srcObject = null; this.videos.delete(id); this.connect(id, undefined); }
 }

 async stop(): Promise<LiveRecordingResult | null> {
  const recorder = this.recorder, mime = this.mime;
  if (!recorder || !mime) return null;
  this.tick();
  try {
   if (recorder.state !== 'inactive') {
    const stopped = new Promise<void>((resolve) => recorder.addEventListener('stop', () => resolve(), { once: true }));
    recorder.stop();
    await stopped;
   }
   const blob = new Blob(this.chunks, { type: mime });
   if (!blob.size) throw new Error('Aucune donnée vidéo enregistrée.');
   return { blob, mime, duration: Math.max(0, this.activeMs / 1000), truncated: this.truncated };
  } finally { this.cleanup(); }
 }

 cancel() { try { if (this.recorder && this.recorder.state !== 'inactive') this.recorder.stop(); } catch { /* already stopped */ } this.chunks = []; this.cleanup(); }

 private cleanup() {
  cancelAnimationFrame(this.frame);
  for (const video of this.videos.values()) { video.pause(); video.srcObject = null; }
  this.videos.clear();
  for (const source of this.sources.values()) source.disconnect();
  this.sources.clear();
  void this.audio?.close().catch(() => undefined);
  this.audio = null; this.mix = null;
  this.output?.getVideoTracks().forEach((track) => track.stop());
  this.output = null; this.recorder = null; this.chunks = [];
 }
}
