import { type FormEvent, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, MessageSquare, Mic, MicOff, Send, Volume2, VolumeX, X } from "lucide-react";
import { api, type ChatResponse, type ProviderStatus } from "../api/client";
import { SPEECH_LANGUAGES, type SpeechLangCode, startAudioRecording, startSpeechCapture } from "../utils/speech";
import { animateRevealElement } from "../animations/timelines";
import { LevelBadge } from "./LevelBadge";

interface ChatTurn {
  id: string;
  role: "user" | "assistant";
  text: string;
  response?: ChatResponse;
}

const QUICK_PROMPTS = [
  "68y male chest pain and sweating, SpO2 89",
  "seene mein dard aur saans phool rahi hai",
  "How many patients are waiting in queue?",
  "Show validation metrics & wait cut",
  "When does ABSTAIN trigger?",
];

export function VoiceAssistantWidget() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [speechLang, setSpeechLang] = useState<SpeechLangCode>("en-IN");
  const [speakReplies, setSpeakReplies] = useState(true);
  const [listening, setListening] = useState(false);
  const [sending, setSending] = useState(false);
  const [input, setInput] = useState("");
  const [voiceNote, setVoiceNote] = useState<string | null>(null);
  const [providers, setProviders] = useState<ProviderStatus | null>(null);
  const [turns, setTurns] = useState<ChatTurn[]>([
    {
      id: "welcome",
      role: "assistant",
      text: "Hello / Namaste! Pick your spoken language below before pressing the mic (English, Hindi, Tamil, Telugu, Marathi, Bengali, Kannada, Malayalam, Gujarati, Punjabi, Urdu), or type in any language.",
    },
  ]);

  const speechLangRef = useRef<SpeechLangCode>(speechLang);
  speechLangRef.current = speechLang;

  const sessionRef = useRef<{ stop: () => void } | null>(null);
  const listEndRef = useRef<HTMLDivElement>(null);
  const drawerRef = useRef<HTMLElement>(null);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [turns, open]);

  useEffect(() => {
    if (open) {
      animateRevealElement(drawerRef.current);
    }
  }, [open]);

  useEffect(() => {
    if (open) {
      api.assistantProviders().then(setProviders).catch(() => {});
    }
  }, [open]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && open) {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      sessionRef.current?.stop();
      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [open]);

  function speakText(text: string, ttsLang: string) {
    if (!speakReplies || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = ttsLang || speechLangRef.current;
    utter.rate = 1.0;
    window.speechSynthesis.speak(utter);
  }

  async function submitQuery(text: string, overrideLang?: SpeechLangCode) {
    const trimmed = text.trim();
    if (!trimmed || sending) return;

    const activeLang = overrideLang ?? speechLangRef.current;
    const userTurn: ChatTurn = { id: `u-${Date.now()}`, role: "user", text: trimmed };
    setTurns((prev) => [...prev, userTurn]);
    setInput("");
    setVoiceNote(null);
    setSending(true);

    try {
      // If user typed in English mode, let backend auto-detect script/Hinglish; if voice/non-EN selected, honour it
      const reqLang = overrideLang ? overrideLang : activeLang === "en-IN" ? "auto" : activeLang;
      const res = await api.chat({ message: trimmed, language: reqLang });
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

  async function toggleVoiceInput() {
    if (listening) {
      sessionRef.current?.stop();
      setListening(false);
      return;
    }

    const chosenLang = speechLangRef.current;
    const langLabel = SPEECH_LANGUAGES.find((l) => l.code === chosenLang)?.label ?? chosenLang;

    if (providers?.stt_available) {
      setVoiceNote(`Recording in ${langLabel} for Groq Whisper… Click mic again to send.`);
      setListening(true);
      const rec = await startAudioRecording({
        onRecorded: async (blob) => {
          setVoiceNote(`Transcribing ${langLabel} audio via Whisper…`);
          try {
            const res = await api.transcribeAudio(blob, chosenLang);
            setVoiceNote(null);
            if (res.transcript.trim()) {
              submitQuery(res.transcript, chosenLang);
            } else {
              setVoiceNote("Could not detect words in recording. Please try again.");
            }
          } catch (err) {
            setVoiceNote(err instanceof Error ? err.message : "Whisper transcription failed");
          }
        },
        onError: (msg) => {
          setListening(false);
          setVoiceNote(msg);
        },
        onEnd: () => setListening(false),
      });
      if (!rec) setListening(false);
      else sessionRef.current = rec;
      return;
    }

    setVoiceNote(`Listening in ${langLabel}… Speak now.`);
    setListening(true);

    const session = startSpeechCapture({
      lang: chosenLang,
      onInterim: (partial) => {
        setInput(partial);
      },
      onFinal: (finalText) => {
        setListening(false);
        setVoiceNote(null);
        submitQuery(finalText, chosenLang);
      },
      onError: (msg) => {
        setListening(false);
        setVoiceNote(msg);
      },
      onEnd: () => {
        setListening(false);
      },
    });

    if (!session) {
      setListening(false);
    } else {
      sessionRef.current = session;
    }
  }

  const activeLangMeta = SPEECH_LANGUAGES.find((l) => l.code === speechLang) ?? SPEECH_LANGUAGES[0];

  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col items-end gap-3">
      {open && (
        <section
          ref={drawerRef}
          aria-label="TriageGuard Multilingual Voice and Chat Assistant"
          className="tg-card tg-brass-frame w-[calc(100vw-2.5rem)] max-w-md flex flex-col overflow-hidden"
          style={{ maxHeight: "min(82vh, 650px)", boxShadow: "0 22px 54px rgba(0, 0, 0, 0.65)" }}
        >
          {/* Header */}
          <div
            className="px-4 py-3 border-b flex items-center justify-between gap-2"
            style={{ backgroundColor: "var(--dark-bg)", color: "var(--dark-ink)", borderColor: "var(--line)" }}
          >
            <div className="flex items-center gap-2 min-w-0">
              <MessageSquare size={16} style={{ color: "var(--accent)" }} aria-hidden="true" />
              <div className="flex flex-col min-w-0">
                <span className="font-heading text-sm font-semibold truncate">Voice &amp; Query Assistant</span>
                {providers && (
                  <span className="text-[10px] opacity-75 truncate">
                    LLM: {providers.active_llm} · STT: {providers.stt_provider}
                  </span>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <select
                aria-label="Spoken and reply language"
                value={speechLang}
                onChange={(e) => {
                  const next = e.target.value as SpeechLangCode;
                  setSpeechLang(next);
                  if (listening) {
                    sessionRef.current?.stop();
                    setListening(false);
                  }
                }}
                className="rounded-md border px-2 py-1 text-xs"
                style={{
                  backgroundColor: "rgba(255,255,255,0.08)",
                  color: "var(--dark-ink)",
                  borderColor: "rgba(247,247,245,0.2)",
                }}
              >
                {SPEECH_LANGUAGES.map((l) => (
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

          {/* 1-tap Spoken Language Strip */}
          <div
            className="px-3 py-2 border-b flex items-center gap-1.5 overflow-x-auto whitespace-nowrap"
            style={{ borderColor: "var(--line)", backgroundColor: "var(--surface)" }}
          >
            <span className="text-[11px] font-medium mr-1 shrink-0" style={{ color: "var(--muted)" }}>
              Speak in:
            </span>
            {SPEECH_LANGUAGES.map((l) => {
              const active = l.code === speechLang;
              return (
                <button
                  key={l.code}
                  type="button"
                  onClick={() => {
                    setSpeechLang(l.code);
                    if (listening) {
                      sessionRef.current?.stop();
                      setListening(false);
                    }
                  }}
                  className="rounded-full border px-2.5 py-0.5 text-[11px] font-medium cursor-pointer shrink-0"
                  style={{
                    backgroundColor: active ? "var(--accent)" : "var(--bg)",
                    borderColor: active ? "var(--accent)" : "var(--line)",
                    color: active ? "var(--accent-ink)" : "var(--ink)",
                  }}
                >
                  {l.short}
                </button>
              );
            })}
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
                    color: turn.role === "user" ? "var(--accent-ink)" : "var(--ink)",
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
                      style={{ backgroundColor: "var(--accent)", color: "var(--accent-ink)" }}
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
            <div
              className="px-4 py-1.5 text-[11px] border-t font-medium"
              style={{
                borderColor: "var(--line)",
                color: listening ? "var(--accent)" : "var(--l1)",
                backgroundColor: "var(--surface)",
              }}
            >
              {voiceNote}
            </div>
          )}

          {/* Input bar */}
          <form onSubmit={handleFormSubmit} className="p-3 border-t flex items-center gap-2" style={{ borderColor: "var(--line)", backgroundColor: "var(--surface)" }}>
            <button
              type="button"
              onClick={toggleVoiceInput}
              aria-label={listening ? "Stop voice input" : `Start voice input in ${activeLangMeta.label}`}
              title={`Speak in ${activeLangMeta.label}`}
              className="rounded-full border p-2 cursor-pointer shrink-0"
              style={{
                borderColor: listening ? "var(--l1)" : "var(--line)",
                backgroundColor: listening ? "var(--l1)" : "var(--bg)",
                color: listening ? "var(--accent-ink)" : "var(--ink)",
              }}
            >
              {listening ? <MicOff size={16} /> : <Mic size={16} />}
            </button>

            <input
              type="text"
              maxLength={1000}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={listening ? `Listening (${activeLangMeta.short})…` : `Ask in ${activeLangMeta.short} or type any language…`}
              className="flex-1 rounded-full border px-3.5 py-2 text-xs min-w-0"
              style={{ borderColor: "var(--line)", backgroundColor: "var(--bg)", color: "var(--ink)" }}
            />

            <button
              type="submit"
              disabled={sending || !input.trim()}
              aria-label="Send message"
              className="rounded-full p-2 border-0 cursor-pointer shrink-0 disabled:opacity-50"
              style={{ backgroundColor: "var(--accent)", color: "var(--accent-ink)" }}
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
        className="tg-brass-frame inline-flex items-center gap-2.5 rounded-full px-5 py-3 text-sm font-semibold cursor-pointer"
        style={{
          backgroundColor: "var(--surface)",
          color: "var(--ink)",
          boxShadow: "0 14px 32px rgba(0, 0, 0, 0.55)",
        }}
      >
        <Mic size={16} style={{ color: "var(--accent)" }} aria-hidden="true" />
        <span>Voice &amp; Chat</span>
      </button>
    </div>
  );
}
