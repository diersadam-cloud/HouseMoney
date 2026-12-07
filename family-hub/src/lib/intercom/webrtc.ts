/**
 * Browser-side WebRTC helpers for the intercom. Media flows peer-to-peer; Postgres +
 * Realtime only carry the offer/answer (non-trickle: ICE candidates are gathered
 * first and travel inside the SDP, so one row update per side is enough).
 *
 * ICE servers: none by default, which works for devices on the same network.
 * Set NEXT_PUBLIC_ICE_SERVERS (JSON RTCIceServer[]) to add STUN/TURN for calls
 * across networks — see INTEGRATIONS.md.
 */
export function iceServers(): RTCIceServer[] {
  try {
    const raw = process.env.NEXT_PUBLIC_ICE_SERVERS;
    const parsed = raw ? (JSON.parse(raw) as RTCIceServer[]) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function createPeer(onTrack: (s: MediaStream) => void): RTCPeerConnection {
  const pc = new RTCPeerConnection({ iceServers: iceServers() });
  pc.ontrack = (e) => onTrack(e.streams[0] ?? new MediaStream([e.track]));
  return pc;
}

export function waitForIce(pc: RTCPeerConnection, timeoutMs = 3000): Promise<void> {
  if (pc.iceGatheringState === "complete") return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => { pc.removeEventListener("icegatheringstatechange", check); clearTimeout(t); resolve(); };
    const check = () => { if (pc.iceGatheringState === "complete") done(); };
    const t = setTimeout(done, timeoutMs);
    pc.addEventListener("icegatheringstatechange", check);
  });
}

export async function getMicrophone(): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error("This browser can't use a microphone here (HTTPS is required).");
  try {
    return await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false });
  } catch (e) {
    const name = (e as DOMException).name;
    throw new Error(name === "NotAllowedError" ? "Microphone access was blocked. Allow it in the browser's site settings." : name === "NotFoundError" ? "No microphone found on this device." : "Couldn't start the microphone.");
  }
}

/** Caller side: returns the local offer SDP (with gathered candidates). */
export async function makeOffer(pc: RTCPeerConnection, mic: MediaStream): Promise<string> {
  mic.getTracks().forEach((t) => pc.addTrack(t, mic));
  await pc.setLocalDescription(await pc.createOffer({ offerToReceiveAudio: true }));
  await waitForIce(pc);
  return pc.localDescription!.sdp;
}

/** Callee side: applies the offer and returns the answer SDP. */
export async function makeAnswer(pc: RTCPeerConnection, mic: MediaStream, offer: string): Promise<string> {
  mic.getTracks().forEach((t) => pc.addTrack(t, mic));
  await pc.setRemoteDescription({ type: "offer", sdp: offer });
  await pc.setLocalDescription(await pc.createAnswer());
  await waitForIce(pc);
  return pc.localDescription!.sdp;
}

export function stopAll(pc: RTCPeerConnection | null, mic: MediaStream | null) {
  mic?.getTracks().forEach((t) => t.stop());
  try { pc?.close(); } catch { /* already closed */ }
}

/** Two-tone chime generated with Web Audio (no audio files or network). */
export function playChime(urgent = false) {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    const notes = urgent ? [880, 660, 880, 660] : [660, 880];
    notes.forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = f;
      o.type = "sine";
      const t0 = ctx.currentTime + i * 0.22;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.3, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.2);
      o.connect(g).connect(ctx.destination);
      o.start(t0);
      o.stop(t0 + 0.21);
    });
    setTimeout(() => void ctx.close(), notes.length * 250 + 200);
  } catch { /* audio unavailable */ }
}

/** Reads text aloud with the device's built-in speech synthesis (on-device; no API). */
export function speak(text: string) {
  try {
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 0.95;
    setTimeout(() => window.speechSynthesis.speak(u), 700); // after the chime
  } catch { /* unsupported */ }
}
