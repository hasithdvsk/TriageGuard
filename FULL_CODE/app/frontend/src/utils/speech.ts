import type { SupportedLanguage } from "../api/client";

export type SpeechLangCode = Exclude<SupportedLanguage, "auto">;

export const SPEECH_LANGUAGES: Array<{ code: SpeechLangCode; short: string; label: string }> = [
  { code: "en-IN", short: "EN", label: "English (IN)" },
  { code: "hi-IN", short: "हिन्दी", label: "हिन्दी / Hinglish" },
  { code: "ta-IN", short: "தமிழ்", label: "தமிழ் (Tamil)" },
  { code: "te-IN", short: "తెలుగు", label: "తెలుగు (Telugu)" },
  { code: "mr-IN", short: "मराठी", label: "मराठी (Marathi)" },
  { code: "bn-IN", short: "বাংলা", label: "বাংলা (Bengali)" },
  { code: "kn-IN", short: "ಕನ್ನಡ", label: "ಕನ್ನಡ (Kannada)" },
  { code: "ml-IN", short: "മലയാളം", label: "മലയാളം (Malayalam)" },
  { code: "gu-IN", short: "ગુજરાતી", label: "ગુજરાતી (Gujarati)" },
  { code: "pa-IN", short: "ਪੰਜਾਬੀ", label: "ਪੰਜਾਬੀ (Punjabi)" },
  { code: "ur-IN", short: "اردو", label: "اردو (Urdu)" },
];

interface SpeechAlt {
  transcript: string;
}

interface SpeechResultItem {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechAlt;
}

interface SpeechResultEvent {
  results: ArrayLike<SpeechResultItem>;
}

interface BrowserSpeechRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechResultEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechCtor = new () => BrowserSpeechRecognition;

function getSpeechConstructor(): SpeechCtor | null {
  const w = window as unknown as {
    SpeechRecognition?: SpeechCtor;
    webkitSpeechRecognition?: SpeechCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export interface SpeechSessionCallbacks {
  lang: SpeechLangCode;
  onInterim: (text: string) => void;
  onFinal: (text: string) => void;
  onError: (message: string) => void;
  onEnd: () => void;
}

export function startSpeechCapture(callbacks: SpeechSessionCallbacks): { stop: () => void } | null {
  const Ctor = getSpeechConstructor();
  if (!Ctor) {
    callbacks.onError("Speech recognition is not supported in this browser (try Chrome or Edge).");
    return null;
  }

  const recognition = new Ctor();
  recognition.lang = callbacks.lang;
  recognition.continuous = false;
  recognition.interimResults = true;
  recognition.maxAlternatives = 3;

  let latestTranscript = "";
  let committed = false;

  const commitIfAny = () => {
    if (committed) return;
    const text = latestTranscript.trim();
    if (text) {
      committed = true;
      callbacks.onFinal(text);
    }
  };

  recognition.onresult = (event) => {
    let finalChunk = "";
    let interimChunk = "";
    let hasFinal = false;

    for (let i = 0; i < event.results.length; i++) {
      const res = event.results[i];
      const text = res?.[0]?.transcript ?? "";
      if (res?.isFinal) {
        hasFinal = true;
        finalChunk += `${text} `;
      } else {
        interimChunk += `${text} `;
      }
    }

    const combined = `${finalChunk}${interimChunk}`.trim();
    if (combined) {
      latestTranscript = combined;
      callbacks.onInterim(combined);
    }
    if (hasFinal && finalChunk.trim()) {
      latestTranscript = finalChunk.trim();
      commitIfAny();
    }
  };

  recognition.onerror = (event) => {
    const langLabel = SPEECH_LANGUAGES.find((l) => l.code === callbacks.lang)?.label ?? callbacks.lang;
    const errorMap: Record<string, string> = {
      "language-not-supported": `Browser speech pack for ${langLabel} is not supported on this device/browser. Please try Chrome or type in ${langLabel}.`,
      "no-speech": `No speech heard for ${langLabel}. Speak closer to the mic and try again.`,
      "not-allowed": "Microphone permission denied. Allow microphone access in your browser address bar.",
      "service-not-allowed": "Microphone/speech service blocked. Ensure you are on http://127.0.0.1:8000 or localhost.",
      network: `Speech service network error while listening in ${langLabel}. Check internet or type your query below.`,
      "audio-capture": "No microphone detected on this device.",
    };
    callbacks.onError(errorMap[event.error] ?? `Mic error (${event.error}) in ${langLabel}.`);
  };

  recognition.onend = () => {
    commitIfAny();
    callbacks.onEnd();
  };

  recognition.start();
  return {
    stop: () => {
      try {
        recognition.stop();
      } catch {
        // Ignore already-stopped state
      }
    },
  };
}

export interface AudioCaptureCallbacks {
  onRecorded: (blob: Blob) => void;
  onError: (message: string) => void;
  onEnd: () => void;
}

export async function startAudioRecording(callbacks: AudioCaptureCallbacks): Promise<{ stop: () => void } | null> {
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
    callbacks.onError("Audio recording is unavailable in this browser.");
    return null;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const recorder = new MediaRecorder(stream);
    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (evt) => {
      if (evt.data.size > 0) chunks.push(evt.data);
    };
    recorder.onerror = () => {
      stream.getTracks().forEach((t) => t.stop());
      callbacks.onError("Microphone recording failed.");
      callbacks.onEnd();
    };
    recorder.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
      if (blob.size > 0) {
        callbacks.onRecorded(blob);
      } else {
        callbacks.onError("No audio captured. Please speak and try again.");
      }
      callbacks.onEnd();
    };
    recorder.start();
    return {
      stop: () => {
        if (recorder.state !== "inactive") {
          recorder.stop();
        }
      },
    };
  } catch {
    callbacks.onError("Microphone permission denied or no mic found.");
    return null;
  }
}
