export const LIVE_REPLAY_MAX_BYTES = 50 * 1024 * 1024;

export type LiveRecordingResult = { blob: Blob; mime: 'video/webm' | 'video/mp4' | 'video/ogg'; duration: number };

export function liveRecorderMime(): LiveRecordingResult['mime'] | null {
 if (typeof MediaRecorder === 'undefined') return null;
 for (const [candidate, mime] of [['video/webm;codecs=vp9,opus', 'video/webm'], ['video/webm;codecs=vp8,opus', 'video/webm'], ['video/mp4', 'video/mp4'], ['video/ogg;codecs=theora,opus', 'video/ogg']] as const) {
  if (MediaRecorder.isTypeSupported(candidate)) return mime;
 }
 return null;
}

export function liveRecordingName(mime: string, startedAt = Date.now()) {
 const extension = mime === 'video/mp4' ? 'mp4' : mime === 'video/ogg' ? 'ogv' : 'webm';
 return `panu-live-${new Date(startedAt).toISOString().replaceAll(':', '-').replaceAll('.', '-')}.${extension}`;
}

/** Déclenche un téléchargement réel ; le navigateur ne confirme jamais son rangement dans la galerie. */
export function downloadLiveRecording(blob: Blob, mime: string) {
 const url = URL.createObjectURL(blob);
 const anchor = document.createElement('a');
 anchor.href = url;
 anchor.download = liveRecordingName(mime);
 anchor.style.display = 'none';
 document.body.appendChild(anchor);
 anchor.click();
 anchor.remove();
 setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** Enregistrement navigateur du programme : canvas de l’hôte, vignettes invités et mixage des pistes audio disponibles. */
export class BrowserLiveRecorder {
 private recorder: MediaRecorder | null = null;
 private chunks: Blob[] = [];
 private canvas: HTMLCanvasElement | null = null;
 private frame = 0;
 private remote = new Map<string, MediaStream>();
 private videos = new Map<string, HTMLVideoElement>();
 private audio: AudioContext | null = null;
 private audioSources = new Map<string, MediaStreamAudioSourceNode>();
 private output: MediaStream | null = null;
 private startedAt = 0;
 private mime: LiveRecordingResult['mime'] | null = null;
 private failed: Error | null = null;

 start(hostCanvas: HTMLCanvasElement, hostStream: MediaStream, remote: Map<string, MediaStream>, onError: (message: string) => void) {
  if (this.recorder) return;
  const mime = liveRecorderMime();
  if (!mime) throw new Error('L’enregistrement vidéo n’est pas pris en charge par ce navigateur.');
  this.mime = mime;
  this.remote = new Map(remote);
  this.canvas = document.createElement('canvas');
  this.canvas.width = hostCanvas.width || 720;
  this.canvas.height = hostCanvas.height || 1280;
  const context = this.canvas.getContext('2d');
  if (!context) throw new Error('Composition du replay indisponible.');
  this.output = this.canvas.captureStream(30);
  this.setupAudio(hostStream);
  const recorderMime = mime === 'video/webm' ? 'video/webm;codecs=vp8,opus' : mime;
  this.recorder = new MediaRecorder(this.output, { mimeType: recorderMime, videoBitsPerSecond: 1_500_000 });
  this.recorder.ondataavailable = (event) => {
   if (event.data.size) this.chunks.push(event.data);
   if (this.chunks.reduce((sum, chunk) => sum + chunk.size, 0) > LIVE_REPLAY_MAX_BYTES) {
    this.failed = new Error('Le replay dépasse la limite de 50 Mo. Téléchargement et publication interrompus.');
    onError(this.failed.message);
    if (this.recorder?.state === 'recording') this.recorder.stop();
   }
  };
  this.recorder.start(1000);
  this.startedAt = Date.now();
  const draw = () => {
   if (!this.recorder) return;
   context.drawImage(hostCanvas, 0, 0, this.canvas!.width, this.canvas!.height);
   this.syncRemote();
   const videos = [...this.videos.values()].filter((video) => video.readyState >= 2);
   const columns = videos.length > 4 ? 3 : 2;
   const gap = 8;
   const width = (this.canvas!.width - gap * (columns + 1)) / columns;
   const height = width * 1.25;
   videos.forEach((video, index) => {
    const x = gap + (index % columns) * (width + gap);
    const y = 110 + Math.floor(index / columns) * (height + gap);
    context.drawImage(video, x, y, width, height);
   });
   this.frame = requestAnimationFrame(draw);
  };
  draw();
 }

 setRemote(remote: Map<string, MediaStream>) { this.remote = new Map(remote); }

 private setupAudio(hostStream: MediaStream) {
  if (!this.output) return;
  try {
   this.audio = new AudioContext();
   const destination = this.audio.createMediaStreamDestination();
   const connect = (id: string, stream: MediaStream) => {
    if (!stream.getAudioTracks().length || this.audioSources.has(id)) return;
    const source = this.audio!.createMediaStreamSource(new MediaStream(stream.getAudioTracks()));
    source.connect(destination);
    this.audioSources.set(id, source);
   };
   connect('host', hostStream);
   for (const [id, stream] of this.remote) connect(id, stream);
   destination.stream.getAudioTracks().forEach((track) => this.output!.addTrack(track));
   void this.audio.resume().catch(() => undefined);
  } catch {
   hostStream.getAudioTracks().forEach((track) => this.output!.addTrack(track));
  }
 }

 private syncRemote() {
  for (const [id, stream] of this.remote) {
   if (!this.videos.has(id)) {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.srcObject = stream;
    void video.play().catch(() => undefined);
    this.videos.set(id, video);
   }
   if (this.audio && this.output && !this.audioSources.has(id) && stream.getAudioTracks().length) {
    const destination = this.audio.createMediaStreamDestination();
    const source = this.audio.createMediaStreamSource(new MediaStream(stream.getAudioTracks()));
    source.connect(destination);
    destination.stream.getAudioTracks().forEach((track) => this.output!.addTrack(track));
    this.audioSources.set(id, source);
   }
  }
  for (const [id, video] of this.videos) if (!this.remote.has(id)) {
   video.pause(); video.srcObject = null; this.videos.delete(id);
   this.audioSources.get(id)?.disconnect(); this.audioSources.delete(id);
  }
 }

 async stop(): Promise<LiveRecordingResult | null> {
  const recorder = this.recorder;
  if (!recorder || !this.mime) return null;
  if (recorder.state === 'inactive') { this.cleanup(); throw this.failed ?? new Error('Enregistrement déjà arrêté.'); }
  const result = new Promise<LiveRecordingResult>((resolve, reject) => {
   recorder.addEventListener('stop', () => {
    const blob = new Blob(this.chunks, { type: this.mime ?? '' });
    if (this.failed || !blob.size || blob.size > LIVE_REPLAY_MAX_BYTES) reject(this.failed ?? new Error('Aucune donnée vidéo enregistrée.'));
    else resolve({ blob, mime: this.mime!, duration: Math.max(0, (Date.now() - this.startedAt) / 1000) });
   }, { once: true });
  });
  recorder.stop();
  try { return await result; } finally { this.cleanup(); }
 }

 cancel() { if (this.recorder?.state === 'recording') this.recorder.stop(); this.chunks = []; this.cleanup(); }

 private cleanup() {
  cancelAnimationFrame(this.frame);
  for (const video of this.videos.values()) { video.pause(); video.srcObject = null; }
  this.videos.clear();
  for (const source of this.audioSources.values()) source.disconnect();
  this.audioSources.clear();
  void this.audio?.close().catch(() => undefined);
  this.audio = null;
  this.output?.getTracks().forEach((track) => { if (track.kind === 'video') track.stop(); });
  this.output = null;
  this.recorder = null;
 }
}
