import { createWorker } from "tesseract.js";

export interface SamplePaperFormSpec {
  id: string;
  label: string;
  tag: string;
  lines: string[];
}

export const SAMPLE_PAPER_FORMS: SamplePaperFormSpec[] = [
  {
    id: "cardiac-paper",
    label: "Cardiac Elderly Slip (Swapped BP + Hinglish)",
    tag: "L1/L2 Priority",
    lines: [
      "CHANDRAPURI DISTRICT HOSPITAL - OPD PAPER INTAKE SLIP",
      "Token No: OPD-2026-418",
      "Patient Name: Rameshwar Prasad",
      "Age: 64 years",
      "Sex: Male",
      "Arrival Mode: Brought by family",
      "BP: 92/148 mmHg",
      "Pulse: 114 bpm",
      "Temp: 36.7 C",
      "SpO2: 91%",
      "Chief Complaint: seene mein bhaaripan, pet mein gas aur ghabrahat with cold sweat 25 mins",
      "Known Conditions: Diabetes Type 2; Hypertension",
      "Current Medications: Metformin 500mg, Amlodipine 5mg",
      "Allergies: Sulfa drugs (preserved extra note)",
      "Weight: 71 kg | Attendant Phone: 98XXXXXX12",
    ],
  },
  {
    id: "infant-fever-paper",
    label: "Paediatric Fever Slip (Temp in F + Infant)",
    tag: "Paeds Red Flag",
    lines: [
      "CHANDRAPURI DISTRICT HOSPITAL - PAEDIATRIC COUNTER SLIP",
      "Slip: OPD-2026-509",
      "Patient Name: Baby Kavya",
      "Age: 5 months",
      "Sex: Female",
      "Arrival: Walk-in",
      "BP: 0/0 mmHg",
      "Pulse: 168 bpm",
      "Temp: 102.4 F",
      "SpO2: 94%",
      "Chief Complaint: bachchi ko tez bukhar aur doodh nahi pee rahi since morning",
      "Known Conditions: None",
      "Current Medications: Paracetamol drops 2 hours ago",
      "Weight: 6.4 kg | Immunization Card Verified",
    ],
  },
  {
    id: "routine-paper",
    label: "Routine OPD Slip (Extra Clinical Notes Preserved)",
    tag: "Routine L4/L5",
    lines: [
      "CHANDRAPURI DISTRICT HOSPITAL - GENERAL OPD SLIP",
      "Token: OPD-2026-612",
      "Patient Name: Meena Kumari",
      "Age: 34 years",
      "Sex: Female",
      "Pregnant: N",
      "Arrival Mode: Walk-in",
      "BP: 118/76 mmHg",
      "Pulse: 78 bpm",
      "Temp: 36.9 C",
      "SpO2: 99%",
      "Chief Complaint: mild seasonal sore throat and dry cough 2 days, no breathing difficulty",
      "Known Conditions: Hypothyroid",
      "Current Medications: Levothyroxine 50mcg daily",
      "Allergies: None known | Nurse Note: comfortable, speaking full sentences",
    ],
  },
];

export async function preprocessScanImage(
  imageDataUrl: string,
  options: { rotateDeg: number; highContrast: boolean },
): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const swapAxes = options.rotateDeg % 180 !== 0;
      const canvas = document.createElement("canvas");
      canvas.width = swapAxes ? img.height : img.width;
      canvas.height = swapAxes ? img.width : img.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        reject(new Error("Canvas context unavailable"));
        return;
      }

      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.save();
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate((options.rotateDeg * Math.PI) / 180);
      ctx.drawImage(img, -img.width / 2, -img.height / 2);
      ctx.restore();

      if (options.highContrast) {
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const px = imgData.data;
        for (let i = 0; i < px.length; i += 4) {
          const lum = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
          const stretched = lum > 158 ? 255 : Math.max(0, Math.round((lum - 45) * 1.45));
          px[i] = stretched;
          px[i + 1] = stretched;
          px[i + 2] = stretched;
        }
        ctx.putImageData(imgData, 0, 0);
      }

      resolve(canvas.toDataURL("image/png"));
    };
    img.onerror = () => reject(new Error("Could not decode image for preprocessing"));
    img.src = imageDataUrl;
  });
}

export async function runBrowserOcr(
  imageSource: string | Blob,
  onProgress?: (pct: number, status: string) => void,
): Promise<{ text: string; confidence: number }> {
  const worker = await createWorker("eng", 1, {
    logger: (msg) => {
      if (onProgress && typeof msg.progress === "number") {
        onProgress(Math.round(msg.progress * 100), msg.status || "Scanning paper form");
      }
    },
  });
  try {
    const res = await worker.recognize(imageSource);
    return {
      text: res.data.text.trim(),
      confidence: Math.round(res.data.confidence ?? 0),
    };
  } finally {
    await worker.terminate();
  }
}

export async function renderSamplePaperFormPng(spec: SamplePaperFormSpec): Promise<{
  file: File;
  dataUrl: string;
}> {
  const width = 1040;
  const lineHeight = 36;
  const height = 130 + spec.lines.length * lineHeight;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");

  // Crisp paper background + clinical slip border so Tesseract achieves high recognition accuracy
  ctx.fillStyle = "#faf8f2";
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = "#1f2937";
  ctx.lineWidth = 3;
  ctx.strokeRect(24, 24, width - 48, height - 48);

  ctx.fillStyle = "#111827";
  ctx.font = "bold 22px monospace";
  ctx.fillText(spec.lines[0], 48, 72);

  ctx.strokeStyle = "#9ca3af";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(48, 90);
  ctx.lineTo(width - 48, 90);
  ctx.stroke();

  ctx.font = "20px monospace";
  spec.lines.slice(1).forEach((line, idx) => {
    ctx.fillStyle = "#111827";
    ctx.fillText(line, 48, 132 + idx * lineHeight);
  });

  const dataUrl = canvas.toDataURL("image/png");
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("PNG encode failed"))), "image/png");
  });
  const file = new File([blob], `${spec.id}.png`, { type: "image/png" });
  return { file, dataUrl };
}
