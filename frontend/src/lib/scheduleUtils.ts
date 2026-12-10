import * as XLSX from "xlsx";

export type SlotType = "ceremony" | "submission_phase" | "mentoring" | "evaluation" | "break";

export interface TaskField {
  label: string;
  type: "text" | "textarea" | "link" | "file";
  required: boolean;
}

export interface ScheduleSlot {
  id?: string;
  sort_order: number;
  name: string;
  slot_type: SlotType;
  start_date: string;
  end_date: string;
  max_marks: number;
  timer_enabled: boolean;
  is_active: boolean;
  description: string;
  task_schema: TaskField[];
  assigned_jury_ids: string[];
}

export const SLOT_TYPE_OPTIONS: { value: SlotType; label: string; colorClass: string }[] = [
  { value: "submission_phase", label: "Submission Phase", colorClass: "border-primary/40 text-primary bg-primary/10" },
  { value: "evaluation", label: "Evaluation / Pitch", colorClass: "border-cyan-500/40 text-cyan-400 bg-cyan-500/10" },
  { value: "mentoring", label: "Mentoring Slot", colorClass: "border-amber-500/40 text-amber-400 bg-amber-500/10" },
  { value: "ceremony", label: "Ceremony / Briefing", colorClass: "border-purple-500/40 text-purple-400 bg-purple-500/10" },
  { value: "break", label: "Break / Networking", colorClass: "border-slate-500/40 text-slate-400 bg-slate-500/10" },
];

export function isEvaluableSlot(phase: { slot_type?: string | null; max_marks?: number | null }): boolean {
  if (!phase) return false;
  if (!phase.slot_type) return true;
  if (phase.slot_type === "submission_phase" || phase.slot_type === "evaluation") return true;
  return Number(phase.max_marks || 0) > 0;
}

export function formatForDateTimeInput(val?: string | null): string {
  if (!val) return "";
  const d = new Date(val);
  if (isNaN(d.getTime())) {
    // Handle YYYY-MM-DDTHH:mm directly if valid
    return typeof val === "string" ? val.slice(0, 16) : "";
  }
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function formatForExcelDisplay(val?: string | null): string {
  if (!val) return "";
  const d = new Date(val);
  if (isNaN(d.getTime())) return String(val);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function parseBooleanCell(val: unknown, fallback: boolean): boolean {
  if (typeof val === "boolean") return val;
  if (typeof val === "number") return val === 1;
  const s = String(val ?? "").trim().toLowerCase();
  if (!s) return fallback;
  if (["yes", "true", "1", "y", "on", "active", "enabled"].includes(s)) return true;
  if (["no", "false", "0", "n", "off", "inactive", "disabled"].includes(s)) return false;
  return fallback;
}

function normalizeSlotType(val: unknown): SlotType {
  const s = String(val ?? "").trim().toLowerCase().replace(/[\s/-]+/g, "_");
  if (s.includes("ceremony") || s.includes("inauguration") || s.includes("valedictory") || s.includes("briefing")) return "ceremony";
  if (s.includes("mentor")) return "mentoring";
  if (s.includes("eval") || s.includes("pitch") || s.includes("jury") || s.includes("presentation")) return "evaluation";
  if (s.includes("break") || s.includes("lunch") || s.includes("network")) return "break";
  return "submission_phase";
}

function parseDateTimeCell(val: unknown): string {
  if (val === null || val === undefined || val === "") return "";
  if (val instanceof Date) {
    return isNaN(val.getTime()) ? "" : formatForDateTimeInput(val.toISOString());
  }
  if (typeof val === "number") {
    const parsed = XLSX.SSF.parse_date_code(val);
    if (parsed) {
      const d = new Date(parsed.y, parsed.m - 1, parsed.d, parsed.H || 0, parsed.M || 0, parsed.S || 0);
      return isNaN(d.getTime()) ? "" : formatForDateTimeInput(d.toISOString());
    }
  }
  const str = String(val).trim();
  // Try standard Date parse (handles YYYY-MM-DD HH:mm and ISO)
  const normalized = str.includes(" ") && !str.includes("T") ? str.replace(" ", "T") : str;
  const d = new Date(normalized);
  if (!isNaN(d.getTime())) {
    return formatForDateTimeInput(d.toISOString());
  }
  return "";
}

export function parseTaskFieldsString(val: unknown): TaskField[] {
  if (!val) return [];
  if (Array.isArray(val)) return val;
  const str = String(val).trim();
  if (!str) return [];
  if (str.startsWith("[")) {
    try {
      const parsed = JSON.parse(str);
      if (Array.isArray(parsed)) return parsed;
    } catch { /* fallback to text parser */ }
  }
  // Format: "Problem Statement (textarea)*, GitHub Link (link), Pitch Deck (file)"
  return str
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const required = part.endsWith("*") || !part.toLowerCase().includes("(optional)");
      const cleanPart = part.replace(/\*$/, "").replace(/\(optional\)/i, "").trim();
      const match = cleanPart.match(/^(.*?)\((text|textarea|link|file)\)$/i);
      if (match) {
        return {
          label: match[1].trim(),
          type: match[2].toLowerCase() as TaskField["type"],
          required,
        };
      }
      return { label: cleanPart, type: "text" as const, required };
    });
}

export function formatTaskFieldsString(fields: TaskField[] | string | null | undefined): string {
  let list: TaskField[] = [];
  if (typeof fields === "string") {
    try { list = JSON.parse(fields); } catch { list = []; }
  } else if (Array.isArray(fields)) {
    list = fields;
  }
  return list.map((f) => `${f.label} (${f.type})${f.required ? "*" : ""}`).join(", ");
}

export function buildSampleScheduleSlots(): ScheduleSlot[] {
  const base = new Date();
  base.setDate(base.getDate() + 1);
  base.setHours(9, 0, 0, 0);

  const makeSlot = (
    order: number,
    name: string,
    slot_type: SlotType,
    startOffsetMin: number,
    durationMin: number,
    max_marks: number,
    is_active: boolean,
    description: string,
    task_schema: TaskField[] = []
  ): ScheduleSlot => {
    const start = new Date(base.getTime() + startOffsetMin * 60000);
    const end = new Date(start.getTime() + durationMin * 60000);
    return {
      sort_order: order,
      name,
      slot_type,
      start_date: formatForDateTimeInput(start.toISOString()),
      end_date: formatForDateTimeInput(end.toISOString()),
      max_marks,
      timer_enabled: true,
      is_active,
      description,
      task_schema,
      assigned_jury_ids: [],
    };
  };

  return [
    makeSlot(1, "Registration & Check-in", "ceremony", 0, 60, 0, false, "Team check-in, badge distribution, and Wi-Fi setup."),
    makeSlot(2, "Inauguration & Briefing", "ceremony", 60, 45, 0, false, "Welcome note, rules walkthrough, and problem statement release."),
    makeSlot(
      3,
      "Phase 1: Ideation & Problem Framing",
      "submission_phase",
      105,
      120,
      20,
      true,
      "Submit your problem statement, proposed solution, and architecture.",
      [
        { label: "Problem Statement", type: "textarea", required: true },
        { label: "Proposed Solution & Tech Stack", type: "textarea", required: true },
      ]
    ),
    makeSlot(4, "Mentoring Round 1", "mentoring", 225, 90, 0, false, "1-on-1 feedback sessions with domain mentors."),
    makeSlot(5, "Lunch & Networking Break", "break", 315, 60, 0, false, "Lunch break for all participants and jury."),
    makeSlot(
      6,
      "Phase 2: Prototype & Code Development",
      "submission_phase",
      375,
      300,
      50,
      false,
      "Build the working prototype and upload repository & demo links.",
      [
        { label: "GitHub Repository URL", type: "link", required: true },
        { label: "Demo Video URL", type: "link", required: false },
        { label: "Architecture / Pitch Deck", type: "file", required: true },
      ]
    ),
    makeSlot(
      7,
      "Phase 3: Final Jury Pitch & Evaluation",
      "evaluation",
      675,
      120,
      30,
      false,
      "Live 5-minute demo + Q&A before the jury panel.",
      [
        { label: "Final Presentation Deck", type: "file", required: true },
        { label: "Live Deployed URL", type: "link", required: false },
      ]
    ),
    makeSlot(8, "Valedictory & Prize Distribution", "ceremony", 795, 60, 0, false, "Announcement of winners, certificates, and closing ceremony."),
  ];
}

export function normalizeDbPhaseToSlot(p: any, idx: number): ScheduleSlot {
  let taskSchema: TaskField[] = [];
  if (p.task_schema) {
    try { taskSchema = typeof p.task_schema === "string" ? JSON.parse(p.task_schema) : p.task_schema; } catch { taskSchema = []; }
  }
  let assignedJuryIds: string[] = [];
  if (p.assigned_jury_ids) {
    try { assignedJuryIds = typeof p.assigned_jury_ids === "string" ? JSON.parse(p.assigned_jury_ids) : p.assigned_jury_ids; } catch { assignedJuryIds = []; }
  }
  return {
    id: p.id,
    sort_order: p.sort_order ?? idx + 1,
    name: p.name || "",
    slot_type: (p.slot_type as SlotType) || (Number(p.max_marks || 0) === 0 ? "ceremony" : "submission_phase"),
    start_date: formatForDateTimeInput(p.start_date),
    end_date: formatForDateTimeInput(p.end_date),
    max_marks: Number(p.max_marks ?? 0),
    timer_enabled: p.timer_enabled === 1 || p.timer_enabled === true,
    is_active: p.is_active === 1 || p.is_active === true,
    description: p.description || "",
    task_schema: Array.isArray(taskSchema) ? taskSchema : [],
    assigned_jury_ids: Array.isArray(assignedJuryIds) ? assignedJuryIds : [],
  };
}

export function downloadSampleScheduleXlsx(hackathonName?: string, existingSlots?: ScheduleSlot[]) {
  const slotsToExport = existingSlots && existingSlots.length > 0 ? existingSlots : buildSampleScheduleSlots();

  const rows = slotsToExport.map((s, idx) => ({
    "Slot Order": s.sort_order ?? idx + 1,
    "Slot Name": s.name,
    "Slot Type": s.slot_type || "submission_phase",
    "Start DateTime": formatForExcelDisplay(s.start_date),
    "End DateTime": formatForExcelDisplay(s.end_date),
    "Max Marks": s.max_marks ?? 0,
    "Timer Enabled": s.timer_enabled ? "Yes" : "No",
    "Is Active": s.is_active ? "Yes" : "No",
    "Description": s.description || "",
    "Submission Fields": formatTaskFieldsString(s.task_schema),
    "Phase ID": s.id || "",
  }));

  const ws = XLSX.utils.json_to_sheet(rows);
  ws["!cols"] = [
    { wch: 11 }, // Slot Order
    { wch: 34 }, // Slot Name
    { wch: 18 }, // Slot Type
    { wch: 20 }, // Start DateTime
    { wch: 20 }, // End DateTime
    { wch: 11 }, // Max Marks
    { wch: 14 }, // Timer Enabled
    { wch: 11 }, // Is Active
    { wch: 44 }, // Description
    { wch: 46 }, // Submission Fields
    { wch: 38 }, // Phase ID
  ];

  const instructionsRows = [
    ["Column", "Description", "Allowed Values / Example"],
    ["Slot Order", "Display & sequence order", "1, 2, 3..."],
    ["Slot Name", "Title of the schedule slot or phase (Required)", "Ideation & Problem Framing"],
    ["Slot Type", "Category of the slot", "ceremony | submission_phase | mentoring | evaluation | break"],
    ["Start DateTime", "Slot start date & time (24h local format)", "2026-12-15 09:00"],
    ["End DateTime", "Slot end date & time (24h local format)", "2026-12-15 11:00"],
    ["Max Marks", "Maximum evaluation marks (0 for non-scored slots)", "0, 20, 50, 100"],
    ["Timer Enabled", "Show countdown timer for this slot", "Yes / No"],
    ["Is Active", "Mark the currently active slot/phase", "Yes / No"],
    ["Description", "Details shown to students & jury on schedule", "Submit GitHub repo and pitch deck"],
    ["Submission Fields", "Comma-separated form fields: Label (type)*", "Problem Statement (textarea)*, GitHub URL (link)*, Deck (file)"],
    ["Phase ID", "Leave blank for new slots; keep unchanged to update existing slot", "Auto-filled on export"],
  ];
  const wsHelp = XLSX.utils.aoa_to_sheet(instructionsRows);
  wsHelp["!cols"] = [{ wch: 20 }, { wch: 52 }, { wch: 58 }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Schedule");
  XLSX.utils.book_append_sheet(wb, wsHelp, "Instructions");

  const slug = hackathonName
    ? hackathonName.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "")
    : "sample";
  XLSX.writeFile(wb, `hackathon_schedule_${slug}.xlsx`);
}

export async function parseScheduleFile(file: File): Promise<{ slots: ScheduleSlot[]; errors: string[] }> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: "array", cellDates: true });
  const sheetName = wb.SheetNames.find((n) => n.toLowerCase() === "schedule") || wb.SheetNames[0];
  const ws = wb.Sheets[sheetName];
  const json = XLSX.utils.sheet_to_json<Record<string, any>>(ws, { defval: "" });

  const slots: ScheduleSlot[] = [];
  const errors: string[] = [];

  json.forEach((row, index) => {
    const rowNum = index + 2;
    const name = String(
      row["Slot Name"] ?? row["Phase Name"] ?? row["Name"] ?? row["slot_name"] ?? row["name"] ?? ""
    ).trim();
    if (!name) return; // skip empty rows

    const rawStart = row["Start DateTime"] ?? row["Start Time"] ?? row["Start"] ?? row["start_date"] ?? "";
    const rawEnd = row["End DateTime"] ?? row["End Time"] ?? row["End"] ?? row["end_date"] ?? "";
    const start_date = parseDateTimeCell(rawStart);
    const end_date = parseDateTimeCell(rawEnd);

    if (rawStart && !start_date) {
      errors.push(`Row ${rowNum} ("${name}"): Invalid Start DateTime "${rawStart}".`);
    }
    if (rawEnd && !end_date) {
      errors.push(`Row ${rowNum} ("${name}"): Invalid End DateTime "${rawEnd}".`);
    }
    if (start_date && end_date && new Date(end_date).getTime() <= new Date(start_date).getTime()) {
      errors.push(`Row ${rowNum} ("${name}"): End DateTime must be after Start DateTime.`);
    }

    const slotType = normalizeSlotType(row["Slot Type"] ?? row["Type"] ?? row["slot_type"] ?? "submission_phase");
    const rawMarks = row["Max Marks"] ?? row["Marks"] ?? row["max_marks"];
    const max_marks = rawMarks !== "" && rawMarks !== undefined && !isNaN(Number(rawMarks))
      ? Number(rawMarks)
      : (slotType === "submission_phase" || slotType === "evaluation" ? 100 : 0);

    const sortOrderRaw = row["Slot Order"] ?? row["Order"] ?? row["sort_order"];
    const sort_order = sortOrderRaw !== "" && !isNaN(Number(sortOrderRaw)) ? Number(sortOrderRaw) : slots.length + 1;

    const timer_enabled = parseBooleanCell(row["Timer Enabled"] ?? row["Timer"] ?? row["timer_enabled"], true);
    const is_active = parseBooleanCell(row["Is Active"] ?? row["Active"] ?? row["is_active"], false);
    const description = String(row["Description"] ?? row["Instructions"] ?? row["description"] ?? "").trim();
    const task_schema = parseTaskFieldsString(row["Submission Fields"] ?? row["Fields"] ?? row["task_schema"] ?? "");
    const phaseId = String(row["Phase ID"] ?? row["phase_id"] ?? row["id"] ?? "").trim();

    slots.push({
      ...(phaseId ? { id: phaseId } : {}),
      sort_order,
      name,
      slot_type: slotType,
      start_date,
      end_date,
      max_marks,
      timer_enabled,
      is_active,
      description,
      task_schema,
      assigned_jury_ids: [],
    });
  });

  if (slots.length === 0 && errors.length === 0) {
    errors.push('No valid schedule slots found. Make sure the file has a "Slot Name" column.');
  }

  slots.sort((a, b) => a.sort_order - b.sort_order);
  return { slots, errors };
}
