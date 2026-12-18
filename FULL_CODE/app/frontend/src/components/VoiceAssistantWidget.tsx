import { type FormEvent, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, MessageSquare, Mic, MicOff, Send, Volume2, VolumeX, X } from "lucide-react";
import { api, type ChatPayload, type ChatResponse } from "../api/client";
import { LevelBadge } from "./LevelBadge";

interface ChatTurn {
  id: string;
  role: "user" | "assistant";
  text: string;
  response?: ChatResponse;
}

const LANGUAGES: Array<{ code: NonNullable<ChatPayload["language"]>; label: string; speech: string }> = [
  { code: "auto", label: "Auto (EN / HI)", speech: "en-IN" },
  { code: "en-IN", label: "English (IN)", speech: "en-IN" },
  { code: "hi-IN", label: "हिन्दी / Hinglish", speech: "hi-IN" },
  { code: "ta-IN", label: "தமிழ்", speech: "ta-IN" },
  { code: "te-IN", label: "తెలుగు", speech: "te-IN" },
  { code: "mr-IN", label: "मराठी", speech: "mr-IN" },
  { code: "bn-IN", label: "বাংলা", speech: "bn-IN" },
];

const QUICK_PROMPTS = [
  "68y male chest pain and sweating, SpO2 89",
  "seene mein dard aur saans phool rahi hai",
  "How many patients are waiting in queue?",
  "Show validation metrics & wait cut",
  "When does ABSTAIN trigger?",
];

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function getSpeechConstructor(): (new () => SpeechRecognitionInstance) | null {
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionInstance;
    webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function VoiceAssistantWidget() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [lang, setLang] = useState<NonNullable<ChatPayload["language"]>>("auto");
  const [speakReplies, setSpeakReplies] = useState(true);
  const [listening, setListening] = useState(false);
  const [sending, setSending] = useState(false);
  const [input, setInput] = useState("");
  const [voiceNote, setVoiceNote] = useState<string | null>(null);
  const [turns, setTurns] = useState<ChatTurn[]>([
    {
      id: "welcome",
      role: "assistant",
      text: "Hello / Namaste! Ask by voice or text about patient symptoms (English, Hindi/Hinglish, or Indic languages), live queue status, validation metrics, or red-flag/ABSTAIN rules.",
    },
  ]);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const listEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [turns, open]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && open) {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      recognitionRef.current?.stop();
      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [open]);

  function speakText(text: string, speechLang: string) {
    if (!speakReplies || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = speechLang || "en-IN";
    utter.rate = 1.0;
    window.speechSynthesis.speak(utter);
  }

  async function submitQuery(text: string) {
    const trimmed = text.trim();
    if (!trimmed || sending) return;

    const userTurn: ChatTurn = { id: `u-${Date.now()}`, role: "user", text: trimmed };
    setTurns((prev) => [...prev, userTurn]);
    setInput("");
    setVoiceNote(null);
    setSending(true);

    try {
      const res = await api.chat({ message: trimmed, language: lang });
      const botTurn: ChatTurn = { id: `a-${Date.now()}`, role: "assistant", text: res.reply, response: res };
      setTurns((prev) => [...prev, botTurn]);
      speakText(res.reply, res.language);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not reach assistant service";
      setTurns((prev) => [...prev, { id: `e-${Date.now()}`, role: "assistant", text: msg }]);
    } finally {
      setSending(false);
    }
  }

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    submitQuery(input);
  }

  function toggleVoiceInput() {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    const SpeechCtor = getSpeechConstructor();
    if (!SpeechCtor) {
      setVoiceNote("Browser speech recognition is unavailable here; type your query below.");
      return;
    }

    const recognition = new SpeechCtor();
    const langMeta = LANGUAGES.find((l) => l.code === lang);
    recognition.lang = langMeta?.speech ?? "en-IN";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript ?? "";
      setListening(false);
      if (transcript.trim()) {
        submitQuery(transcript);
      }
    };
    recognition.onerror = (event) => {
      setListening(false);
      setVoiceNote(`Mic error (${event.error}). You can type your query below.`);
    };
    recognition.onend = () => {
      setListening(false);
    };

    recognitionRef.current = recognition;
    setVoiceNote(null);
    setListening(true);
    recognition.start();
  }

  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col items-end gap-3">
      {open && (
        <section
          aria-label="TriageGuard Multilingual Voice and Chat Assistant"
          className="tg-card w-[calc(100vw-2.5rem)] max-w-md flex flex-col overflow-hidden"
          style={{ maxHeight: "min(78vh, 620px)", boxShadow: "0 16px 40px rgba(17, 24, 39, 0.16)" }}
        >
          {/* Header */}
          <div
            className="px-4 py-3 border-b flex items-center justify-between gap-2"
            style={{ backgroundColor: "var(--dark-bg)", color: "var(--dark-ink)", borderColor: "var(--line)" }}
          >
            <div className="flex items-center gap-2 min-w-0">
              <MessageSquare size={16} style={{ color: "var(--accent)" }} aria-hidden="true" />
              <span className="font-heading text-sm font-semibold truncate">Voice &amp; Query Assistant</span>
            </div>
            <div className="flex items-center gap-2">
              <select
                aria-label="Assistant language"
                value={lang}
                onChange={(e) => setLang(e.target.value as NonNullable<ChatPayload["language"]>)}
                className="rounded-md border px-2 py-1 text-xs"
                style={{
                  backgroundColor: "rgba(255,255,255,0.08)",
                  color: "var(--dark-ink)",
                  borderColor: "rgba(247,247,245,0.2)",
                }}
              >
                {LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code} style={{ color: "#111827" }}>
                    {l.label}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => {
                  const next = !speakReplies;
                  setSpeakReplies(next);
                  if (!next && "speechSynthesis" in window) window.speechSynthesis.cancel();
                }}
                aria-label={speakReplies ? "Mute spoken replies" : "Enable spoken replies"}
                className="rounded-md border p-1.5 bg-transparent cursor-pointer"
                style={{ borderColor: "rgba(247,247,245,0.2)", color: "var(--dark-ink)" }}
              >
                {speakReplies ? <Volume2 size={14} /> : <VolumeX size={14} />}
              </button>

              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close assistant"
                className="rounded-md border p-1.5 bg-transparent cursor-pointer"
                style={{ borderColor: "rgba(247,247,245,0.2)", color: "var(--dark-ink)" }}
              >
                <X size={14} />
              </button>
            </div>
          </div>

          {/* Quick prompts */}
          <div className="px-3 py-2 border-b flex gap-1.5 overflow-x-auto whitespace-nowrap" style={{ borderColor: "var(--line)", backgroundColor: "var(--bg)" }}>
            {QUICK_PROMPTS.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => submitQuery(q)}
                className="rounded-full border px-2.5 py-1 text-[11px] font-medium cursor-pointer shrink-0"
                style={{ backgroundColor: "var(--surface)", borderColor: "var(--line)", color: "var(--ink)" }}
              >
                {q}
              </button>
            ))}
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3" style={{ backgroundColor: "var(--bg)" }}>
            {turns.map((turn) => (
              <div
                key={turn.id}
                className={`flex flex-col gap-2 ${turn.role === "user" ? "items-end" : "items-start"}`}
              >
                <div
                  className="rounded-xl px-3.5 py-2.5 text-xs leading-relaxed max-w-[90%]"
                  style={{
                    backgroundColor: turn.role === "user" ? "var(--accent)" : "var(--surface)",
                    color: turn.role === "user" ? "#FFFFFF" : "var(--ink)",
                    border: turn.role === "user" ? "none" : "1px solid var(--line)",
                  }}
                >
                  {turn.text}
                </div>

                {turn.response?.triage_preview && (
                  <div
                    className="rounded-xl border p-3 text-xs w-full max-w-[92%] space-y-2"
                    style={{ backgroundColor: "var(--surface)", borderColor: "var(--line)" }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <LevelBadge level={turn.response.triage_preview.triage_level} size="sm" />
                      <span className="font-medium" style={{ color: "var(--ink)" }}>
                        {turn.response.triage_preview.department || "Nurse ABSTAIN"}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        navigate("/triage", { state: { prefill: turn.response?.triage_preview?.intake_prefill } });
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold border-0 cursor-pointer"
                      style={{ backgroundColor: "var(--accent)", color: "#FFFFFF" }}
                    >
                      <span>Open in Triage Desk</span>
                      <ArrowRight size={12} aria-hidden="true" />
                    </button>
                  </div>
                )}

                {turn.response?.suggested_route && !turn.response.triage_preview && (
                  <button
                    type="button"
                    onClick={() => {
                      const route = turn.response?.suggested_route;
                      setOpen(false);
                      if (route?.startsWith("/#")) {
                        navigate("/");
                      } else if (route) {
                        navigate(route);
                      }
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold bg-transparent border-0 cursor-pointer p-0"
                    style={{ color: "var(--accent)" }}
                  >
                    <span>Open {turn.response.suggested_route}</span>
                    <ArrowRight size={12} aria-hidden="true" />
                  </button>
                )}
              </div>
            ))}
            <div ref={listEndRef} />
          </div>

          {voiceNote && (
            <div className="px-4 py-1.5 text-[11px] border-t" style={{ borderColor: "var(--line)", color: "var(--muted)", backgroundColor: "var(--surface)" }}>
              {voiceNote}
            </div>
          )}

          {/* Input bar */}
          <form onSubmit={handleFormSubmit} className="p-3 border-t flex items-center gap-2" style={{ borderColor: "var(--line)", backgroundColor: "var(--surface)" }}>
            <button
              type="button"
              onClick={toggleVoiceInput}
              aria-label={listening ? "Stop voice input" : "Start multilingual voice input"}
              className="rounded-full border p-2 cursor-pointer shrink-0"
              style={{
                borderColor: listening ? "var(--l1)" : "var(--line)",
                backgroundColor: listening ? "var(--l1)" : "var(--bg)",
                color: listening ? "#FFFFFF" : "var(--ink)",
              }}
            >
              {listening ? <MicOff size={16} /> : <Mic size={16} />}
            </button>

            <input
              type="text"
              maxLength={1000}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={listening ? "Listening…" : "Ask in English, Hindi, Hinglish…"}
              className="flex-1 rounded-full border px-3.5 py-2 text-xs min-w-0"
              style={{ borderColor: "var(--line)", backgroundColor: "var(--bg)", color: "var(--ink)" }}
            />

            <button
              type="submit"
              disabled={sending || !input.trim()}
              aria-label="Send message"
              className="rounded-full p-2 border-0 cursor-pointer shrink-0 disabled:opacity-50"
              style={{ backgroundColor: "var(--accent)", color: "#FFFFFF" }}
            >
              <Send size={15} />
            </button>
          </form>
        </section>
      )}

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label="Toggle multilingual voice assistant and chatbot"
        className="inline-flex items-center gap-2.5 rounded-full px-5 py-3 text-sm font-semibold border-0 cursor-pointer"
        style={{
          backgroundColor: "var(--dark-bg)",
          color: "var(--dark-ink)",
          boxShadow: "0 10px 26px rgba(17, 24, 39, 0.22)",
        }}
      >
        <Mic size={16} style={{ color: "var(--accent)" }} aria-hidden="true" />
        <span>Voice &amp; Chat</span>
      </button>
    </div>
  );
}
