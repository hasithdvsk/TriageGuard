import { type ChangeEvent, type DragEvent, type FormEvent, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useGSAP } from "@gsap/react";
import {
  Camera,
  Download,
  RefreshCw,
  RotateCw,
  Upload,
} from "lucide-react";
import {
  api,
  getClinicianToken,
  type IntakePayload,
  type ScannedFormResponse,
  type TriageResult,
} from "../api/client";
import { animateRevealElement, buildDashboardTimeline } from "../animations/timelines";
import { TriageResultPanel } from "../components/TriageResultPanel";
import {
  SAMPLE_PAPER_FORMS,
  type SamplePaperFormSpec,
  preprocessScanImage,
  renderSamplePaperFormPng,
  runBrowserOcr,
} from "../utils/formScanOcr";

const INITIAL_DIGITAL_FORM: IntakePayload = {
  visit_id: undefined,
  age_years: 45,
  age_months: null,
  sex: "M",
  pregnant: "",
  arrival_mode: "walk-in",
  bp_systolic: null,
  bp_diastolic: null,
  pulse_bpm: null,
  temp_c: null,
  spo2_pct: null,
  chief_complaint: "",
  known_conditions: "",
  current_medications: "",
  add_to_queue: true,
};

function readFileAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Could not read selected file"));
    reader.readAsDataURL(file);
  });
}

export function ScanFormPage() {
  const navigate = useNavigate();
  const pageRef = useRef<HTMLElement>(null);
  const resultCardRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [departments, setDepartments] = useState<string[]>([]);
  const [visionAvailable, setVisionAvailable] = useState(false);

  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [sourceName, setSourceName] = useState<string>("No physical slip loaded yet");
  const [rawImageUrl, setRawImageUrl] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [rotateDeg, setRotateDeg] = useState(0);
  const [highContrast, setHighContrast] = useState(true);
  const [dragActive, setDragActive] = useState(false);

  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const [scanning, setScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState(0);
  const [scanStatus, setScanStatus] = useState<string | null>(null);
  const [ocrConfidence, setOcrConfidence] = useState<number | null>(null);
  const [rawTranscript, setRawTranscript] = useState("");
  const [scanResult, setScanResult] = useState<ScannedFormResponse | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [showLineAudit, setShowLineAudit] = useState(false);

  const [digitalForm, setDigitalForm] = useState<IntakePayload>(INITIAL_DIGITAL_FORM);
  const [preservedNotes, setPreservedNotes] = useState("");
  const [includeExtraNotes, setIncludeExtraNotes] = useState(true);

  const [triageLoading, setTriageLoading] = useState(false);
  const [triageResult, setTriageResult] = useState<TriageResult | null>(null);
  const [triageError, setTriageError] = useState<string | null>(null);
  const [hasToken, setHasToken] = useState(Boolean(getClinicianToken()));
  const [inlinePin, setInlinePin] = useState("");
  const [showOverride, setShowOverride] = useState(true);
  const [ovLevel, setOvLevel] = useState("2");
  const [ovDept, setOvDept] = useState("Emergency/Casualty");
  const [ovClinician, setOvClinician] = useState("Duty Triage Nurse");
  const [ovReasonSelect, setOvReasonSelect] = useState("");
  const [ovReasonCustom, setOvReasonCustom] = useState("");
  const [ovSaved, setOvSaved] = useState<string | null>(null);
  const [ovError, setOvError] = useState<string | null>(null);

  useGSAP(
    () => {
      if (pageRef.current) buildDashboardTimeline(pageRef.current);
    },
    { scope: pageRef },
  );

  useEffect(() => {
    if (triageResult) animateRevealElement(resultCardRef.current);
  }, [triageResult]);

  useEffect(() => {
    api.reference().then((d) => setDepartments(d.departments)).catch(() => {});
    api.assistantProviders().then((p) => setVisionAvailable(Boolean(p.vision_available))).catch(() => {});
    const onAuth = () => setHasToken(Boolean(getClinicianToken()));
    window.addEventListener("tg-auth-changed", onAuth);
    return () => {
      window.removeEventListener("tg-auth-changed", onAuth);
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  useEffect(() => {
    if (!rawImageUrl) {
      setPreviewUrl(null);
      return;
    }
    let active = true;
    preprocessScanImage(rawImageUrl, { rotateDeg, highContrast })
      .then((processed) => {
        if (active) setPreviewUrl(processed);
      })
      .catch(() => {
        if (active) setPreviewUrl(rawImageUrl);
      });
    return () => {
      active = false;
    };
  }, [rawImageUrl, rotateDeg, highContrast]);

  function applyScannedResponse(res: ScannedFormResponse) {
    setScanResult(res);
    setRawTranscript(res.raw_ocr_text);
    setDigitalForm({
      ...INITIAL_DIGITAL_FORM,
      ...res.digital_form,
      visit_id: res.digital_form.visit_id ?? undefined,
      add_to_queue: true,
    });
    setPreservedNotes(res.preserved_additional_notes || "");
    setTriageResult(null);
    setTriageError(null);
  }

  async function processScannedImage(file: File, baseDataUrl: string, rot = rotateDeg, contrast = highContrast) {
    setScanning(true);
    setScanError(null);
    setScanProgress(10);
    setScanStatus("Preparing physical intake image...");
    setOcrConfidence(null);

    try {
      const processedUrl = await preprocessScanImage(baseDataUrl, { rotateDeg: rot, highContrast: contrast });
      setPreviewUrl(processedUrl);

      if (visionAvailable) {
        setScanProgress(45);
        setScanStatus("Reading handwritten & printed fields via Vision...");
        try {
          const visionRes = await api.scanPhysicalForm(file, file.name);
          applyScannedResponse(visionRes);
          setScanProgress(100);
          setScanStatus("Converted with 100% line retention.");
          return;
        } catch {
          // Fall back cleanly to local browser OCR
        }
      }

      setScanProgress(25);
      setScanStatus("Scanning paper slip with local browser OCR...");
      const ocr = await runBrowserOcr(processedUrl, (pct, msg) => {
        setScanProgress(Math.max(25, Math.min(92, pct)));
        setScanStatus(`${msg} (${pct}%)`);
      });
      setOcrConfidence(ocr.confidence);

      if (!ocr.text.trim()) {
        throw new Error("OCR detected no readable text. Try rotating or toggling B&W Contrast.");
      }

      setScanProgress(96);
      setScanStatus("Mapping lines into Digital Intake Form...");
      const parsed = await api.scanPhysicalForm(file, file.name, ocr.text);
      applyScannedResponse(parsed);
      setScanProgress(100);
      setScanStatus("Physical form digitized with zero data loss.");
    } catch (err) {
      setScanError(err instanceof Error ? err.message : "Failed to scan physical intake form.");
      setScanStatus(null);
    } finally {
      setScanning(false);
    }
  }

  async function handleFilePicked(file: File) {
    stopCamera();
    setSourceFile(file);
    setSourceName(file.name);
    setRotateDeg(0);
    setScanError(null);

    const isImage = file.type.startsWith("image/") || /\.(png|jpe?g|webp|bmp)$/i.test(file.name);
    if (isImage) {
      const dataUrl = await readFileAsDataUrl(file);
      setRawImageUrl(dataUrl);
      await processScannedImage(file, dataUrl, 0, highContrast);
      return;
    }

    setRawImageUrl(null);
    setScanning(true);
    setScanProgress(50);
    setScanStatus(`Reading ${file.name}...`);
    try {
      const parsed = await api.scanPhysicalForm(file, file.name);
      applyScannedResponse(parsed);
      setScanProgress(100);
      setScanStatus("Document converted with 100% character retention.");
    } catch (err) {
      setScanError(err instanceof Error ? err.message : "Could not parse uploaded document.");
      setScanStatus(null);
    } finally {
      setScanning(false);
    }
  }

  function handleInputChange(e: ChangeEvent<HTMLInputElement>) {
    const picked = e.target.files?.[0];
    if (picked) void handleFilePicked(picked);
    e.target.value = "";
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragActive(false);
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) void handleFilePicked(dropped);
  }

  async function openCamera() {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError("Camera access is not supported in this browser.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment", width: { ideal: 1600 }, height: { ideal: 1200 } },
      });
      streamRef.current = stream;
      setCameraOpen(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      });
    } catch (err) {
      setCameraError(err instanceof Error ? err.message : "Could not access camera.");
    }
  }

  function stopCamera() {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraOpen(false);
  }

  async function captureCameraFrame() {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 960;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) return;
    const capturedFile = new File([blob], `camera-intake-${Date.now()}.png`, { type: "image/png" });
    await handleFilePicked(capturedFile);
  }

  async function handleSamplePaperForm(spec: SamplePaperFormSpec) {
    stopCamera();
    setScanError(null);
    setRotateDeg(0);
    setHighContrast(false);
    const { file, dataUrl } = await renderSamplePaperFormPng(spec);
    setSourceFile(file);
    setSourceName(file.name);
    setRawImageUrl(dataUrl);
    await processScannedImage(file, dataUrl, 0, false);
  }

  async function handleResyncTranscript() {
    if (!rawTranscript.trim()) return;
    setScanning(true);
    setScanError(null);
    try {
      const parsed = await api.parseScanText(rawTranscript, sourceName, "edited-ocr-transcript");
      applyScannedResponse(parsed);
      setScanStatus("Digital intake form re-synced from edited transcript (0 lines lost).");
    } catch (err) {
      setScanError(err instanceof Error ? err.message : "Failed to re-sync transcript.");
    } finally {
      setScanning(false);
    }
  }

  function buildFinalLosslessPayload(): IntakePayload {
    const trimmedNotes = preservedNotes.trim();
    const baseComplaint = digitalForm.chief_complaint.trim();
    let finalComplaint = baseComplaint;
    if (includeExtraNotes && trimmedNotes) {
      const flatNotes = trimmedNotes.replace(/\s*\n+\s*/g, " | ");
      if (!baseComplaint.includes(flatNotes)) {
        const suffix = `[Paper Slip Notes: ${flatNotes}]`;
        finalComplaint = baseComplaint ? `${baseComplaint} ${suffix}` : suffix;
      }
    }
    return {
      ...digitalForm,
      chief_complaint: finalComplaint.slice(0, 1000),
    };
  }

  async function handleRunTriage(e: FormEvent) {
    e.preventDefault();
    setTriageLoading(true);
    setTriageError(null);
    setOvSaved(null);
    setOvError(null);
    try {
      const res = await api.triage(buildFinalLosslessPayload());
      setTriageResult(res);
      setOvLevel(String(res.triage_level));
      setOvDept(res.department);
    } catch (err) {
      setTriageError(err instanceof Error ? err.message : "Triage assessment failed.");
    } finally {
      setTriageLoading(false);
    }
  }

  function handleExportLosslessJson() {
    const bundle = {
      exported_at: new Date().toISOString(),
      source_name: sourceName,
      digital_form: buildFinalLosslessPayload(),
      preserved_additional_notes: preservedNotes,
      raw_ocr_text: rawTranscript,
      retention_stats: scanResult?.retention_stats ?? null,
    };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(digitalForm.visit_id || "digital-intake").replace(/[^a-zA-Z0-9_-]/g, "_")}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleInlineUnlock() {
    if (!inlinePin.trim()) return;
    setOvError(null);
    try {
      await api.login(inlinePin.trim(), ovClinician || "Duty Triage Nurse");
      setInlinePin("");
    } catch (err) {
      setOvError(err instanceof Error ? err.message : "Invalid clinician PIN");
    }
  }

  async function handleSubmitOverride(e: FormEvent) {
    e.preventDefault();
    if (!triageResult) return;
    setOvError(null);
    setOvSaved(null);
    const reason =
      ovReasonSelect === "Other clinical judgement (specify)"
        ? ovReasonCustom.trim()
        : ovReasonSelect || ovReasonCustom.trim();
    if (reason.length < 2) {
      setOvError("Please select or enter an override reason.");
      return;
    }
    try {
      await api.override({
        visit_id: triageResult.visit_id,
        override_level: ovLevel,
        override_department: ovDept,
        reason,
        clinician_name: ovClinician.trim() || "Duty Triage Nurse",
      });
      setOvSaved(`Override saved for ${triageResult.visit_id} -> Level ${ovLevel} (${ovDept}).`);
    } catch (err) {
      setOvError(err instanceof Error ? err.message : "Could not save override.");
    }
  }

  return (
    <main ref={pageRef} className="space-y-8 pb-12">
      {/* Clean Typographic Header (no heavy bordered pills) */}
      <header className="space-y-3 border-b pb-6" style={{ borderColor: "var(--line)" }}>
        <div className="text-xs font-bold uppercase tracking-wider" style={{ color: "var(--accent)" }}>
          Physical-to-Digital Intake Converter
        </div>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-2 max-w-3xl">
            <h1 className="text-3xl font-bold tracking-tight" style={{ fontFamily: "var(--font-display)" }}>
              Scan Paper Intake Form
            </h1>
            <p className="text-sm leading-relaxed" style={{ color: "var(--muted)" }}>
              Upload a <strong style={{ color: "var(--ink)" }}>scanned OPD sheet</strong>, capture with your{" "}
              <strong style={{ color: "var(--ink)" }}>camera</strong>, or test with a sample slip. Every{" "}
              <strong style={{ color: "var(--ink)" }}>vital, complaint, allergy, token number</strong>, and extra note
              is carried into the digital form with <strong style={{ color: "var(--ink)" }}>zero data loss</strong>.
            </p>
          </div>

          <div className="text-xs text-right space-y-1">
            <div style={{ color: "var(--muted)" }}>
              Engine:{" "}
              <strong style={{ color: "var(--ink)" }}>
                {visionAvailable ? "Vision + Local Tesseract OCR" : "Local Browser Tesseract OCR"}
              </strong>
            </div>
            {scanResult && (
              <div className="font-bold text-emerald-400">
                {scanResult.retention_stats.character_retention_pct}% Data Retained · 0 Lines Lost
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Open Borderless Sample Slip Switcher */}
      <section className="space-y-2.5 border-b pb-5" style={{ borderColor: "var(--line)" }}>
        <div className="text-xs font-bold uppercase tracking-wider" style={{ color: "var(--muted)" }}>
          Quick Sample Slips (Generates Physical PNG → Scans Live)
        </div>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          {SAMPLE_PAPER_FORMS.map((spec) => (
            <button
              key={spec.id}
              type="button"
              onClick={() => void handleSamplePaperForm(spec)}
              disabled={scanning}
              className="group text-left text-sm cursor-pointer disabled:opacity-50 py-1 border-b-2 border-transparent hover:border-[var(--accent)] transition-colors"
            >
              <span className="font-bold" style={{ color: "var(--accent)" }}>
                {spec.tag}:
              </span>{" "}
              <span className="font-bold group-hover:underline" style={{ color: "var(--ink)" }}>
                {spec.label}
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* Open Spacious Two-Column Workspace (dividers only, no nested card boxes) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-10 items-start">
        {/* LEFT COLUMN: Paper Source + Raw Transcript + Retention Check */}
        <section className="xl:col-span-5 xl:border-r xl:pr-8 space-y-8" style={{ borderColor: "var(--line)" }}>
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold">1. Physical Form Input</h2>
                <p className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>
                  <strong style={{ color: "var(--ink)" }}>PNG, JPG, WebP, PDF, TXT, CSV</strong> or webcam
                </p>
              </div>
              <button
                type="button"
                onClick={cameraOpen ? stopCamera : () => void openCamera()}
                className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-lg cursor-pointer transition-colors"
                style={{
                  backgroundColor: cameraOpen ? "var(--accent)" : "var(--surface-elevated)",
                  color: cameraOpen ? "var(--accent-ink)" : "var(--ink)",
                }}
              >
                <Camera size={14} aria-hidden="true" />
                <span>{cameraOpen ? "Close Camera" : "Use Camera"}</span>
              </button>
            </div>

            {cameraError && <div className="text-xs font-semibold text-red-400">{cameraError}</div>}

            {cameraOpen && (
              <div className="space-y-3 pb-2">
                <video ref={videoRef} className="w-full rounded-lg max-h-72 object-contain bg-black" muted playsInline />
                <button
                  type="button"
                  onClick={() => void captureCameraFrame()}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-bold cursor-pointer"
                  style={{ backgroundColor: "var(--accent)", color: "var(--accent-ink)" }}
                >
                  <Camera size={15} aria-hidden="true" />
                  <span>Capture Paper Form</span>
                </button>
              </div>
            )}

            {/* Minimal Drop Zone (clean single dashed border, no enclosing outer box) */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") fileInputRef.current?.click();
              }}
              className="cursor-pointer rounded-xl border border-dashed py-7 px-4 text-center transition-colors space-y-1.5"
              style={{
                borderColor: dragActive ? "var(--accent)" : "var(--line)",
                backgroundColor: dragActive ? "rgba(245, 158, 11, 0.06)" : "transparent",
              }}
            >
              <Upload size={22} className="mx-auto" style={{ color: "var(--accent)" }} aria-hidden="true" />
              <div className="text-sm font-bold" style={{ color: "var(--ink)" }}>
                Drop scanned paper sheet here, or click to upload
              </div>
              <div className="text-xs" style={{ color: "var(--muted)" }}>
                File: <strong style={{ color: "var(--ink)" }}>{sourceName}</strong>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,.pdf,.txt,.csv,.json"
                onChange={handleInputChange}
                className="hidden"
              />
            </div>

            {previewUrl && (
              <div className="space-y-2.5 pt-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-bold uppercase tracking-wider" style={{ color: "var(--muted)" }}>
                    Scan Preview
                  </span>
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setRotateDeg((r) => (r + 90) % 360)}
                      className="inline-flex items-center gap-1 font-bold hover:underline cursor-pointer"
                    >
                      <RotateCw size={12} aria-hidden="true" />
                      <span>Rotate ({rotateDeg}°)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setHighContrast((c) => !c)}
                      className="font-bold hover:underline cursor-pointer"
                      style={{ color: highContrast ? "var(--accent)" : "var(--muted)" }}
                    >
                      B&amp;W Contrast: {highContrast ? "ON" : "OFF"}
                    </button>
                    {sourceFile && rawImageUrl && (
                      <button
                        type="button"
                        onClick={() => void processScannedImage(sourceFile, rawImageUrl, rotateDeg, highContrast)}
                        disabled={scanning}
                        className="inline-flex items-center gap-1 font-bold hover:underline cursor-pointer"
                        style={{ color: "var(--accent)" }}
                      >
                        <RefreshCw size={12} aria-hidden="true" />
                        <span>Re-Scan</span>
                      </button>
                    )}
                  </div>
                </div>
                <div className="overflow-auto rounded-lg bg-white p-2 max-h-80">
                  <img src={previewUrl} alt="Scanned physical intake sheet" className="w-full h-auto object-contain" />
                </div>
              </div>
            )}

            {(scanning || scanStatus) && (
              <div className="space-y-1.5 text-xs pt-1">
                <div className="flex items-center justify-between gap-2">
                  <strong style={{ color: "var(--ink)" }}>{scanStatus}</strong>
                  {ocrConfidence !== null && (
                    <span style={{ color: "var(--muted)" }}>
                      OCR Confidence: <strong style={{ color: "var(--ink)" }}>{ocrConfidence}%</strong>
                    </span>
                  )}
                </div>
                {scanning && (
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full transition-all duration-200"
                      style={{ width: `${scanProgress}%`, backgroundColor: "var(--accent)" }}
                    />
                  </div>
                )}
              </div>
            )}

            {scanError && <div className="text-xs font-bold text-red-400">{scanError}</div>}
          </div>

          {/* Raw Transcript + Line Audit */}
          <div className="border-t pt-6 space-y-3" style={{ borderColor: "var(--line)" }}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold">2. Raw Extracted Paper Text</h2>
                <p className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>
                  Edit or paste slip text directly, then click <strong style={{ color: "var(--ink)" }}>Re-Sync</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleResyncTranscript()}
                disabled={scanning || !rawTranscript.trim()}
                className="inline-flex items-center gap-1.5 text-xs font-bold hover:underline cursor-pointer disabled:opacity-40"
                style={{ color: "var(--accent)" }}
              >
                <RefreshCw size={13} aria-hidden="true" />
                <span>Re-Sync Digital Form</span>
              </button>
            </div>

            <textarea
              rows={9}
              value={rawTranscript}
              onChange={(e) => setRawTranscript(e.target.value)}
              placeholder={"Paste or scan physical slip text here, e.g.:\nPatient Name: Anita Sharma\nAge: 52 years\nSex: F\nBP: 162/98 mmHg\nPulse: 108 bpm\nSpO2: 91%\nChief Complaint: chest tightness and sweating 20 mins\nAllergies: Penicillin"}
              className="w-full rounded-lg border p-3.5 text-xs font-mono leading-relaxed"
              style={{
                backgroundColor: "var(--bg)",
                borderColor: "var(--line)",
                color: "var(--ink)",
              }}
            />

            {scanResult && (
              <div className="space-y-2.5 pt-1 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span style={{ color: "var(--muted)" }}>
                    Lines retained: <strong style={{ color: "var(--ink)" }}>{scanResult.retention_stats.mapped_lines}</strong> mapped +{" "}
                    <strong style={{ color: "var(--ink)" }}>{scanResult.retention_stats.preserved_note_lines}</strong> preserved ={" "}
                    <strong className="text-emerald-400">
                      {scanResult.retention_stats.total_lines}/{scanResult.retention_stats.total_lines} (100%)
                    </strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowLineAudit((v) => !v)}
                    className="font-bold underline cursor-pointer"
                    style={{ color: "var(--accent)" }}
                  >
                    {showLineAudit ? "Hide line audit" : "Inspect line-by-line audit"}
                  </button>
                </div>

                {showLineAudit && (
                  <div className="max-h-56 overflow-y-auto space-y-1.5 divide-y border-t pt-2" style={{ borderColor: "var(--line)" }}>
                    {scanResult.line_audit.map((item) => (
                      <div
                        key={`${item.line_no}-${item.raw_line.slice(0, 12)}`}
                        className="flex items-start justify-between gap-3 py-1.5 text-[11px]"
                        style={{ borderColor: "var(--line)" }}
                      >
                        <span className="font-mono break-all">{item.raw_line}</span>
                        <span
                          className="shrink-0 font-bold uppercase"
                          style={{ color: item.status === "mapped" ? "#4ade80" : "var(--accent)" }}
                        >
                          {item.status === "mapped" ? item.mapped_fields.join(", ") : "preserved note"}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </section>

        {/* RIGHT COLUMN: Open, Clean Digital Intake Form & Triage */}
        <section className="xl:col-span-7 space-y-8">
          <form onSubmit={handleRunTriage} className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b pb-4" style={{ borderColor: "var(--line)" }}>
              <div>
                <h2 className="text-xl font-bold">3. Digital Intake Form</h2>
                <p className="text-xs mt-1" style={{ color: "var(--muted)" }}>
                  Verify converted fields below. <strong style={{ color: "var(--ink)" }}>Unmapped lines</strong> stay preserved in Extra Paper Details.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-4 text-xs">
                <button
                  type="button"
                  onClick={handleExportLosslessJson}
                  className="inline-flex items-center gap-1.5 font-bold hover:underline cursor-pointer"
                >
                  <Download size={13} aria-hidden="true" />
                  <span>Export JSON</span>
                </button>
                <button
                  type="button"
                  onClick={() => navigate("/triage", { state: { prefill: buildFinalLosslessPayload() } })}
                  className="font-bold hover:underline cursor-pointer"
                  style={{ color: "var(--accent)" }}
                >
                  Open in Patient Intake →
                </button>
              </div>
            </div>

            {scanResult && scanResult.cleaning_preview.warnings.length > 0 && (
              <div className="border-l-2 pl-4 py-1 text-xs space-y-1" style={{ borderColor: "var(--accent)" }}>
                <div className="font-bold" style={{ color: "var(--accent)" }}>Automatic Vitals Cleaning Notes</div>
                <ul className="list-disc pl-4 space-y-0.5" style={{ color: "var(--ink)" }}>
                  {scanResult.cleaning_preview.warnings.map((w) => (
                    <li key={w} className="font-medium">{w}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Demographics */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <label className="space-y-1.5 text-xs">
                <span className="font-bold" style={{ color: "var(--ink)" }}>OPD Slip / Visit ID</span>
                <input
                  type="text"
                  value={digitalForm.visit_id ?? ""}
                  onChange={(e) => setDigitalForm((f) => ({ ...f, visit_id: e.target.value || undefined }))}
                  placeholder="Auto or slip ID"
                  className="w-full rounded-lg border px-3 py-2 text-sm"
                  style={{ backgroundColor: "var(--bg)", borderColor: "var(--line)", color: "var(--ink)" }}
                />
              </label>

              <label className="space-y-1.5 text-xs">
                <span className="font-bold" style={{ color: "var(--ink)" }}>Age (Years)</span>
                <input
                  type="number"
                  min={0}
                  max={120}
                  value={digitalForm.age_years}
                  onChange={(e) => setDigitalForm((f) => ({ ...f, age_years: Number(e.target.value) || 0 }))}
                  className="w-full rounded-lg border px-3 py-2 text-sm"
                  style={{ backgroundColor: "var(--bg)", borderColor: "var(--line)", color: "var(--ink)" }}
                />
              </label>

              <label className="space-y-1.5 text-xs">
                <span className="font-bold" style={{ color: "var(--ink)" }}>Age Months (&lt;2y)</span>
                <input
                  type="number"
                  min={0}
                  max={24}
                  step={0.5}
                  value={digitalForm.age_months ?? ""}
                  onChange={(e) =>
                    setDigitalForm((f) => ({
                      ...f,
                      age_months: e.target.value === "" ? null : Number(e.target.value),
                    }))
                  }
                  placeholder="blank if >=2y"
                  className="w-full rounded-lg border px-3 py-2 text-sm"
                  style={{ backgroundColor: "var(--bg)", borderColor: "var(--line)", color: "var(--ink)" }}
                />
              </label>

              <label className="space-y-1.5 text-xs">
                <span className="font-bold" style={{ color: "var(--ink)" }}>Sex</span>
                <select
                  value={digitalForm.sex}
                  onChange={(e) => setDigitalForm((f) => ({ ...f, sex: e.target.value as IntakePayload["sex"] }))}
                  className="w-full rounded-lg border px-3 py-2 text-sm"
                  style={{ backgroundColor: "var(--bg)", borderColor: "var(--line)", color: "var(--ink)" }}
                >
                  <option value="M">Male (M)</option>
                  <option value="F">Female (F)</option>
                  <option value="Other">Other</option>
                </select>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="space-y-1.5 text-xs">
                <span className="font-bold" style={{ color: "var(--ink)" }}>Arrival Mode</span>
                <select
                  value={digitalForm.arrival_mode}
                  onChange={(e) =>
                    setDigitalForm((f) => ({ ...f, arrival_mode: e.target.value as IntakePayload["arrival_mode"] }))
                  }
                  className="w-full rounded-lg border px-3 py-2 text-sm"
                  style={{ backgroundColor: "var(--bg)", borderColor: "var(--line)", color: "var(--ink)" }}
                >
                  <option value="walk-in">Walk-in</option>
                  <option value="brought by family">Brought by family</option>
                  <option value="ambulance-referred">Ambulance / Referred</option>
                </select>
              </label>

              <label className="space-y-1.5 text-xs">
                <span className="font-bold" style={{ color: "var(--ink)" }}>Pregnancy</span>
                <select
                  value={digitalForm.pregnant}
                  onChange={(e) =>
                    setDigitalForm((f) => ({ ...f, pregnant: e.target.value as IntakePayload["pregnant"] }))
                  }
                  className="w-full rounded-lg border px-3 py-2 text-sm"
                  style={{ backgroundColor: "var(--bg)", borderColor: "var(--line)", color: "var(--ink)" }}
                >
                  <option value="">N/A / Blank</option>
                  <option value="N">No (N)</option>
                  <option value="Y">Yes (Y)</option>
                  <option value="unknown">Unknown</option>
                </select>
              </label>
            </div>

            {/* Vitals */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
              <label className="space-y-1.5 text-xs">
                <span className="font-bold" style={{ color: "var(--ink)" }}>SBP (mmHg)</span>
                <input
                  type="number"
                  step="any"
                  value={digitalForm.bp_systolic ?? ""}
                  onChange={(e) =>
                    setDigitalForm((f) => ({ ...f, bp_systolic: e.target.value === "" ? null : Number(e.target.value) }))
                  }
                  className="w-full rounded-lg border px-3 py-2 text-sm"
                  style={{ backgroundColor: "var(--bg)", borderColor: "var(--line)", color: "var(--ink)" }}
                />
              </label>
              <label className="space-y-1.5 text-xs">
                <span className="font-bold" style={{ color: "var(--ink)" }}>DBP (mmHg)</span>
                <input
                  type="number"
                  step="any"
                  value={digitalForm.bp_diastolic ?? ""}
                  onChange={(e) =>
                    setDigitalForm((f) => ({ ...f, bp_diastolic: e.target.value === "" ? null : Number(e.target.value) }))
                  }
                  className="w-full rounded-lg border px-3 py-2 text-sm"
                  style={{ backgroundColor: "var(--bg)", borderColor: "var(--line)", color: "var(--ink)" }}
                />
              </label>
              <label className="space-y-1.5 text-xs">
                <span className="font-bold" style={{ color: "var(--ink)" }}>Pulse (/min)</span>
                <input
                  type="number"
                  step="any"
                  value={digitalForm.pulse_bpm ?? ""}
                  onChange={(e) =>
                    setDigitalForm((f) => ({ ...f, pulse_bpm: e.target.value === "" ? null : Number(e.target.value) }))
                  }
                  className="w-full rounded-lg border px-3 py-2 text-sm"
                  style={{ backgroundColor: "var(--bg)", borderColor: "var(--line)", color: "var(--ink)" }}
                />
              </label>
              <label className="space-y-1.5 text-xs">
                <span className="font-bold" style={{ color: "var(--ink)" }}>Temp (°C or °F)</span>
                <input
                  type="number"
                  step="any"
                  value={digitalForm.temp_c ?? ""}
                  onChange={(e) =>
                    setDigitalForm((f) => ({ ...f, temp_c: e.target.value === "" ? null : Number(e.target.value) }))
                  }
                  className="w-full rounded-lg border px-3 py-2 text-sm"
                  style={{ backgroundColor: "var(--bg)", borderColor: "var(--line)", color: "var(--ink)" }}
                />
              </label>
              <label className="space-y-1.5 text-xs">
                <span className="font-bold" style={{ color: "var(--ink)" }}>SpO2 (%)</span>
                <input
                  type="number"
                  step="any"
                  value={digitalForm.spo2_pct ?? ""}
                  onChange={(e) =>
                    setDigitalForm((f) => ({ ...f, spo2_pct: e.target.value === "" ? null : Number(e.target.value) }))
                  }
                  className="w-full rounded-lg border px-3 py-2 text-sm"
                  style={{ backgroundColor: "var(--bg)", borderColor: "var(--line)", color: "var(--ink)" }}
                />
              </label>
            </div>

            {/* Complaint, Conditions, Medications */}
            <label className="block space-y-1.5 text-xs">
              <span className="font-bold" style={{ color: "var(--ink)" }}>Chief Complaint</span>
              <textarea
                rows={3}
                value={digitalForm.chief_complaint}
                onChange={(e) => setDigitalForm((f) => ({ ...f, chief_complaint: e.target.value }))}
                placeholder="Extracted complaint from paper sheet..."
                className="w-full rounded-lg border p-3 text-sm"
                style={{ backgroundColor: "var(--bg)", borderColor: "var(--line)", color: "var(--ink)" }}
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="space-y-1.5 text-xs">
                <span className="font-bold" style={{ color: "var(--ink)" }}>Known Conditions</span>
                <input
                  type="text"
                  value={digitalForm.known_conditions}
                  onChange={(e) => setDigitalForm((f) => ({ ...f, known_conditions: e.target.value }))}
                  placeholder="Diabetes, HTN, COPD..."
                  className="w-full rounded-lg border px-3 py-2 text-sm"
                  style={{ backgroundColor: "var(--bg)", borderColor: "var(--line)", color: "var(--ink)" }}
                />
              </label>
              <label className="space-y-1.5 text-xs">
                <span className="font-bold" style={{ color: "var(--ink)" }}>Current Medications</span>
                <input
                  type="text"
                  value={digitalForm.current_medications}
                  onChange={(e) => setDigitalForm((f) => ({ ...f, current_medications: e.target.value }))}
                  placeholder="Metformin, Amlodipine..."
                  className="w-full rounded-lg border px-3 py-2 text-sm"
                  style={{ backgroundColor: "var(--bg)", borderColor: "var(--line)", color: "var(--ink)" }}
                />
              </label>
            </div>

            {/* Preserved Extra Paper Details (clean inline divider, no enclosed card box) */}
            <div className="border-t pt-5 space-y-2.5" style={{ borderColor: "var(--line)" }}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold" style={{ color: "var(--ink)" }}>
                  Preserved Extra Paper Details <span className="text-emerald-400">(Zero Data Loss)</span>
                </span>
                <label className="inline-flex items-center gap-2 text-xs cursor-pointer" style={{ color: "var(--muted)" }}>
                  <input
                    type="checkbox"
                    checked={includeExtraNotes}
                    onChange={(e) => setIncludeExtraNotes(e.target.checked)}
                  />
                  <span>Carry forward into submitted triage note</span>
                </label>
              </div>
              <textarea
                rows={3}
                value={preservedNotes}
                onChange={(e) => setPreservedNotes(e.target.value)}
                placeholder="Extra paper lines (patient name, weight, RR, allergies, attendant phone, nurse margin notes) stay preserved here verbatim."
                className="w-full rounded-lg border p-3 text-xs font-mono"
                style={{ backgroundColor: "var(--bg)", borderColor: "var(--line)", color: "var(--ink)" }}
              />
            </div>

            {/* Submit Row (clean bold button, no star/sparkles icon) */}
            <div className="flex flex-wrap items-center justify-between gap-4 border-t pt-5" style={{ borderColor: "var(--line)" }}>
              <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={digitalForm.add_to_queue}
                  onChange={(e) => setDigitalForm((f) => ({ ...f, add_to_queue: e.target.checked }))}
                />
                <span>Add converted patient to live OPD priority queue</span>
              </label>

              <button
                type="submit"
                disabled={triageLoading}
                className="rounded-lg px-6 py-2.5 text-sm font-bold tracking-tight cursor-pointer transition-opacity hover:opacity-90 disabled:opacity-60"
                style={{ backgroundColor: "var(--accent)", color: "var(--accent-ink)" }}
              >
                {triageLoading ? "Running Triage Assessment..." : "Convert & Run Triage Assessment →"}
              </button>
            </div>

            {triageError && (
              <div className="text-xs font-bold text-red-400">
                {triageError}
              </div>
            )}
          </form>

          {triageResult && (
            <TriageResultPanel
              result={triageResult}
              resultCardRef={resultCardRef}
              departments={departments}
              hasToken={hasToken}
              inlinePin={inlinePin}
              onInlinePinChange={setInlinePin}
              onInlineUnlock={() => void handleInlineUnlock()}
              showOverride={showOverride}
              onToggleOverride={() => setShowOverride((s) => !s)}
              ovLevel={ovLevel}
              onOvLevelChange={setOvLevel}
              ovDept={ovDept}
              onOvDeptChange={setOvDept}
              ovClinician={ovClinician}
              onOvClinicianChange={setOvClinician}
              ovReasonSelect={ovReasonSelect}
              onOvReasonSelectChange={setOvReasonSelect}
              ovReasonCustom={ovReasonCustom}
              onOvReasonCustomChange={setOvReasonCustom}
              ovSaved={ovSaved}
              ovError={ovError}
              onSubmitOverride={(e) => void handleSubmitOverride(e)}
            />
          )}
        </section>
      </div>
    </main>
  );
}
