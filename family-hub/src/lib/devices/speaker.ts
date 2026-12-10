"use client";
import { playChime } from "@/lib/intercom/webrtc";
import { isNativeApp, nativeDevice } from "./native";
import { fullySpeak, getFully, STREAM_MUSIC, STREAM_TTS } from "./fully";

export interface SpeakOptions { text: string; voice?: string | null; rate?: number; chime?: boolean; urgent?: boolean; volume?: number | null }
export interface SpeakResult { played: boolean; via: "native" | "browser" | "none"; volumeBefore: number | null; volumeRestored: boolean; error?: string }

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Speaks an announcement and resolves when playback has finished (or failed), so the
 * caller can report real playback status. On the Android app the native plugin also
 * raises the volume temporarily and restores the previous level afterwards.
 */
export async function speakAnnouncement(o: SpeakOptions): Promise<SpeakResult> {
  if (isNativeApp()) {
    try {
      const r = await nativeDevice.speak({ text: o.text, voice: o.voice ?? null, rate: o.rate ?? 1, volume: o.volume ?? null, chime: o.chime ?? true });
      return { played: r.played, via: "native", volumeBefore: r.volumeBefore, volumeRestored: r.volumeRestored };
    } catch (e) {
      return { played: false, via: "native", volumeBefore: null, volumeRestored: false, error: (e as Error).message };
    }
  }
  const fully = getFully();
  if (fully) {
    try {
      // Raise the speech volume for the announcement, then put both streams back (devices differ in which one TTS uses).
      const before = o.volume != null ? { music: fully.getAudioVolume(STREAM_MUSIC), tts: fully.getAudioVolume(STREAM_TTS) } : null;
      if (o.volume != null) { fully.setAudioVolume(o.volume, STREAM_MUSIC); fully.setAudioVolume(o.volume, STREAM_TTS); }
      if (o.chime !== false) { playChime(o.urgent); await wait(800); }
      const ok = await fullySpeak(fully, o.text);
      if (before) { fully.setAudioVolume(before.music, STREAM_MUSIC); fully.setAudioVolume(before.tts, STREAM_TTS); }
      return { played: ok, via: "native", volumeBefore: before?.music ?? null, volumeRestored: before != null };
    } catch (e) {
      return { played: false, via: "native", volumeBefore: null, volumeRestored: false, error: (e as Error).message };
    }
  }
  if (!("speechSynthesis" in window)) return { played: false, via: "none", volumeBefore: null, volumeRestored: false, error: "This browser can't speak" };
  if (o.chime !== false) { playChime(o.urgent); await wait(800); }
  return new Promise<SpeakResult>((resolve) => {
    const u = new SpeechSynthesisUtterance(o.text);
    u.rate = o.rate ?? 1;
    // Network voices send the text to an online service; only on-device voices are used.
    const local = speechSynthesis.getVoices().filter((x) => x.localService);
    const v = (o.voice ? local.find((x) => x.voiceURI === o.voice || x.name === o.voice) : null) ?? local.find((x) => x.default) ?? local[0];
    if (v) u.voice = v;
    // A browser can't change the tablet's volume; it can only play quieter than the system level.
    if (o.volume != null) u.volume = Math.max(0, Math.min(1, o.volume / 100));
    let done = false;
    const finish = (r: SpeakResult) => { if (!done) { done = true; resolve(r); } };
    u.onend = () => finish({ played: true, via: "browser", volumeBefore: null, volumeRestored: false });
    u.onerror = (e) => finish({ played: false, via: "browser", volumeBefore: null, volumeRestored: false, error: e.error });
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
    // Some engines never fire onend; give up after a generous estimate of the speech length.
    setTimeout(() => finish({ played: !speechSynthesis.speaking, via: "browser", volumeBefore: null, volumeRestored: false, error: speechSynthesis.speaking ? "timed out" : undefined }), 15_000 + o.text.length * 120);
  });
}

export function browserVoices(): { id: string; name: string; lang: string }[] {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return [];
  return speechSynthesis.getVoices().filter((v) => v.localService).map((v) => ({ id: v.voiceURI, name: v.name, lang: v.lang }));
}
