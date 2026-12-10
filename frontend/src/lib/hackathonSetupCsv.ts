import * as XLSX from "xlsx";
import {
  ScheduleSlot,
  SlotType,
  TaskField,
  buildSampleScheduleSlots,
  formatForDateTimeInput,
  formatForExcelDisplay,
  formatTaskFieldsString,
  parseTaskFieldsString,
} from "./scheduleUtils";

export interface DomainSetupDraft {
  id?: string;
  name: string;
  description: string;
  evaluation_schema: { name: string; max_score: number }[];
}

export interface FoodSlotSetupDraft {
  id?: string;
  sort_order: number;
  name: string;
  meal_type: string;
  start_time: string;
  end_time: string;
  allocated_count: string;
  is_active: boolean;
}

export interface HackathonSetupCsvData {
  hackathon: {
    name: string;
    description: string;
    instructions: string;
    start_date: string;
    end_date: string;
    registration_deadline: string;
    winner_count: number;
    max_team_size: number;
    is_active: boolean;
    timer_enabled: boolean;
    food_tokens_enabled: boolean;
    leaderboard_published: boolean;
    marks_visible: boolean;
    feedback_visible: boolean;
    phase_scores_visible: boolean;
    results_locked: boolean;
    communication_label: string;
    communication_url: string;
    resources: { title: string; url: string; description?: string }[];
  };
  domains: DomainSetupDraft[];
  slots: ScheduleSlot[];
  food_slots: FoodSlotSetupDraft[];
}

function parseBool(val: unknown, fallback: boolean): boolean {
  if (typeof val === "boolean") return val;
  if (typeof val === "number") return val === 1;
  const s = String(val ?? "").trim().toLowerCase();
  if (!s) return fallback;
  if (["yes", "true", "1", "y", "on", "active", "enabled"].includes(s)) return true;
  if (["no", "false", "0", "n", "off", "inactive", "disabled"].includes(s)) return false;
  return fallback;
}

function parseNum(val: unknown, fallback: number): number {
  if (val === null || val === undefined || val === "") return fallback;
  const n = Number(val);
  return isNaN(n) ? fallback : n;
}

function parseDateCell(val: unknown): string {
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
  if (!str) return "";
  const normalized = str.includes(" ") && !str.includes("T") ? str.replace(" ", "T") : str;
  const d = new Date(normalized);
  return isNaN(d.getTime()) ? "" : formatForDateTimeInput(d.toISOString());
}

function normalizeSlotTypeVal(val: unknown): SlotType {
  const s = String(val ?? "").trim().toLowerCase().replace(/[\s/-]+/g, "_");
  if (s.includes("ceremony") || s.includes("inauguration") || s.includes("valedictory") || s.includes("briefing")) return "ceremony";
  if (s.includes("mentor")) return "mentoring";
  if (s.includes("eval") || s.includes("pitch") || s.includes("jury") || s.includes("presentation")) return "evaluation";
  if (s.includes("break") || s.includes("lunch") || s.includes("network") || s.includes("dinner")) return "break";
  return "submission_phase";
}

function formatCriteria(criteria: { name: string; max_score: number }[]): string {
  return (criteria || [])
    .filter((c) => c.name?.trim())
    .map((c) => `${c.name.trim()}:${Number(c.max_score) || 10}`)
    .join("; ");
}

function parseCriteria(val: string): { name: string; max_score: number }[] {
  const str = String(val || "").trim();
  if (!str) {
    return [
      { name: "Problem Understanding", max_score: 10 },
      { name: "Solution Planning", max_score: 10 },
      { name: "Architecture & Implementation", max_score: 10 },
      { name: "Functionality & Reliability", max_score: 10 },
      { name: "Presentation & Demo", max_score: 10 },
    ];
  }
  if (str.startsWith("[")) {
    try {
      const parsed = JSON.parse(str);
      if (Array.isArray(parsed)) return parsed;
    } catch { /* fallback */ }
  }
  return str
    .split(/[;,]/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((part) => {
      const idx = part.lastIndexOf(":");
      if (idx > 0) {
        const name = part.slice(0, idx).trim();
        const max = Number(part.slice(idx + 1).trim());
        return { name, max_score: isNaN(max) || max <= 0 ? 10 : max };
      }
      return { name: part, max_score: 10 };
    });
}

function formatResources(resources: { title: string; url: string; description?: string }[]): string {
  return (resources || [])
    .filter((r) => r.title?.trim() && r.url?.trim())
    .map((r) => `${r.title.trim()} | ${r.url.trim()}`)
    .join(" ; ");
}

function parseResources(val: string): { title: string; url: string }[] {
  const str = String(val || "").trim();
  if (!str) return [];
  if (str.startsWith("[")) {
    try {
      const parsed = JSON.parse(str);
      if (Array.isArray(parsed)) return parsed;
    } catch { /* fallback */ }
  }
  return str
    .split(";")
    .map((p) => p.trim())
    .filter(Boolean)
    .map((item) => {
      const [title, url] = item.split("|").map((s) => s.trim());
      return { title: title || url || "Resource", url: url || title || "" };
    })
    .filter((r) => r.url);
}

export function buildSampleHackathonSetupData(): HackathonSetupCsvData {
  const slots = buildSampleScheduleSlots();
  const baseStart = slots[0]?.start_date || formatForDateTimeInput(new Date().toISOString());
  const baseEnd = slots[slots.length - 1]?.end_date || baseStart;
  const startMs = new Date(baseStart).getTime() || Date.now();
  const makeFoodWindow = (offsetHours: number, durationMins: number) => ({
    start_time: formatForDateTimeInput(new Date(startMs + offsetHours * 3600000).toISOString()),
    end_time: formatForDateTimeInput(new Date(startMs + offsetHours * 3600000 + durationMins * 60000).toISOString()),
  });

  return {
    hackathon: {
      name: "Sample National Hackathon 2026",
      description: "24-hour national innovation hackathon bringing student teams together to build real-world prototypes.",
      instructions: "Carry College ID, laptop & charger. Attend inauguration, Ideation Round, and Final Jury Pitch.",
      start_date: baseStart,
      end_date: baseEnd,
      registration_deadline: baseStart,
      winner_count: 3,
      max_team_size: 4,
      is_active: true,
      timer_enabled: true,
      food_tokens_enabled: true,
      leaderboard_published: false,
      marks_visible: false,
      feedback_visible: true,
      phase_scores_visible: false,
      results_locked: false,
      communication_label: "Join Hackathon Discord",
      communication_url: "https://discord.gg/example-hackathon",
      resources: [
        { title: "Official Guidelines", url: "https://example.com/guidelines.pdf" },
      ],
    },
    domains: [
      {
        name: "Agentic AI",
        description: "Autonomous AI agents, RAG, tool calling, and LLM applications.",
        evaluation_schema: [
          { name: "Problem Understanding", max_score: 10 },
          { name: "AI Agent Strategy", max_score: 10 },
          { name: "Architecture & Implementation", max_score: 10 },
          { name: "Functionality & Reliability", max_score: 10 },
          { name: "Final Demo", max_score: 10 },
        ],
      },
      {
        name: "IoT & Robotics",
        description: "Embedded hardware, sensors, microcontrollers, and smart automation.",
        evaluation_schema: [
          { name: "Problem Understanding", max_score: 10 },
          { name: "System Design", max_score: 10 },
          { name: "Hardware & Software Architecture", max_score: 10 },
          { name: "Prototype Performance", max_score: 10 },
          { name: "Final Demo", max_score: 10 },
        ],
      },
      {
        name: "Open Domain",
        description: "Web, mobile, fintech, healthtech, and general engineering solutions.",
        evaluation_schema: [
          { name: "Problem Understanding", max_score: 10 },
          { name: "Solution Planning", max_score: 10 },
          { name: "Technical Architecture", max_score: 10 },
          { name: "Functionality & Applicability", max_score: 10 },
          { name: "Final Demo", max_score: 10 },
        ],
      },
    ],
    slots,
    food_slots: [
      { sort_order: 1, name: "Morning Breakfast", meal_type: "breakfast", ...makeFoodWindow(0, 90), allocated_count: "", is_active: true },
      { sort_order: 2, name: "Afternoon Lunch", meal_type: "lunch", ...makeFoodWindow(4, 90), allocated_count: "", is_active: true },
      { sort_order: 3, name: "Evening Snacks", meal_type: "snacks", ...makeFoodWindow(8, 60), allocated_count: "", is_active: true },
      { sort_order: 4, name: "Dinner", meal_type: "dinner", ...makeFoodWindow(11.5, 90), allocated_count: "", is_active: true },
    ],
  };
}

export function buildHackathonSetupCsvRows(data: HackathonSetupCsvData): Record<string, any>[] {
  const h = data.hackathon;
  const rows: Record<string, any>[] = [];

  const addMeta = (key: string, value: string | number | boolean) => {
    rows.push({
      Section: "HACKATHON",
      "Order / Key": key,
      "Name / Value": typeof value === "boolean" ? (value ? "Yes" : "No") : value ?? "",
      "Type / SubType": "",
      "Start DateTime": "",
      "End DateTime": "",
      "Marks / Count": "",
      Active: "",
      Timer: "",
      "Description / Details": "",
      "Extra / Fields / Criteria": "",
    });
  };

  addMeta("Hackathon Name", h.name);
  addMeta("Description", h.description);
  addMeta("Instructions", h.instructions);
  addMeta("Start DateTime", formatForExcelDisplay(h.start_date));
  addMeta("End DateTime", formatForExcelDisplay(h.end_date));
  addMeta("Registration Deadline", formatForExcelDisplay(h.registration_deadline));
  addMeta("Winner Count", h.winner_count);
  addMeta("Max Team Size", h.max_team_size);
  addMeta("Is Active", h.is_active);
  addMeta("Timer Enabled", h.timer_enabled);
  addMeta("Food Tokens Enabled", h.food_tokens_enabled);
  addMeta("Leaderboard Published", h.leaderboard_published);
  addMeta("Show Marks", h.marks_visible);
  addMeta("Show Feedback", h.feedback_visible);
  addMeta("Show Phase Scores", h.phase_scores_visible);
  addMeta("Results Locked", h.results_locked);
  addMeta("Communication Label", h.communication_label);
  addMeta("Communication URL", h.communication_url);
  addMeta("Resources", formatResources(h.resources));

  data.domains.forEach((d, idx) => {
    if (!d.name?.trim()) return;
    rows.push({
      Section: "DOMAIN",
      "Order / Key": idx + 1,
      "Name / Value": d.name.trim(),
      "Type / SubType": "",
      "Start DateTime": "",
      "End DateTime": "",
      "Marks / Count": "",
      Active: "Yes",
      Timer: "",
      "Description / Details": d.description || "",
      "Extra / Fields / Criteria": formatCriteria(d.evaluation_schema),
    });
  });

  data.slots.forEach((s, idx) => {
    if (!s.name?.trim()) return;
    rows.push({
      Section: "SLOT",
      "Order / Key": s.sort_order ?? idx + 1,
      "Name / Value": s.name.trim(),
      "Type / SubType": s.slot_type || "submission_phase",
      "Start DateTime": formatForExcelDisplay(s.start_date),
      "End DateTime": formatForExcelDisplay(s.end_date),
      "Marks / Count": s.max_marks ?? 0,
      Active: s.is_active ? "Yes" : "No",
      Timer: s.timer_enabled ? "Yes" : "No",
      "Description / Details": s.description || "",
      "Extra / Fields / Criteria": formatTaskFieldsString(s.task_schema),
    });
  });

  data.food_slots.forEach((fs, idx) => {
    if (!fs.name?.trim()) return;
    rows.push({
      Section: "FOOD_SLOT",
      "Order / Key": fs.sort_order ?? idx + 1,
      "Name / Value": fs.name.trim(),
      "Type / SubType": fs.meal_type || "meal",
      "Start DateTime": formatForExcelDisplay(fs.start_time),
      "End DateTime": formatForExcelDisplay(fs.end_time),
      "Marks / Count": fs.allocated_count ?? "",
      Active: fs.is_active ? "Yes" : "No",
      Timer: "",
      "Description / Details": "",
      "Extra / Fields / Criteria": "",
    });
  });

  return rows;
}

export function downloadHackathonSetupCsv(data?: HackathonSetupCsvData) {
  const payload = data && data.hackathon.name?.trim() ? data : buildSampleHackathonSetupData();
  const rows = buildHackathonSetupCsvRows(payload);
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "HackathonSetup");

  const slug = payload.hackathon.name
    ? payload.hackathon.name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "")
    : "sample";
  XLSX.writeFile(wb, `hackathon_setup_${slug || "sample"}.csv`, { bookType: "csv" });
}

export async function parseHackathonSetupCsv(file: File): Promise<{
  data: HackathonSetupCsvData;
  errors: string[];
}> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: "array", cellDates: true });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const json = XLSX.utils.sheet_to_json<Record<string, any>>(ws, { defval: "" });

  const defaults = buildSampleHackathonSetupData();
  const hackathon = {
    ...defaults.hackathon,
    name: "",
    description: "",
    instructions: "",
    start_date: "",
    end_date: "",
    registration_deadline: "",
    communication_url: "",
    resources: [] as { title: string; url: string }[],
  };
  const domains: DomainSetupDraft[] = [];
  const slots: ScheduleSlot[] = [];
  const food_slots: FoodSlotSetupDraft[] = [];
  const errors: string[] = [];

  json.forEach((row, idx) => {
    const rowNum = idx + 2;
    const section = String(row["Section"] ?? row["section"] ?? "").trim().toUpperCase();
    const keyOrOrder = String(row["Order / Key"] ?? row["Key"] ?? row["Order"] ?? "").trim();
    const nameOrValue = String(row["Name / Value"] ?? row["Value"] ?? row["Name"] ?? "").trim();
    const subType = String(row["Type / SubType"] ?? row["Type"] ?? "").trim();
    const startRaw = row["Start DateTime"] ?? row["Start"] ?? "";
    const endRaw = row["End DateTime"] ?? row["End"] ?? "";
    const marksOrCount = row["Marks / Count"] ?? row["Count"] ?? row["Marks"] ?? "";
    const activeRaw = row["Active"] ?? "";
    const timerRaw = row["Timer"] ?? "";
    const desc = String(row["Description / Details"] ?? row["Description"] ?? "").trim();
    const extra = String(row["Extra / Fields / Criteria"] ?? row["Extra"] ?? "").trim();

    if (!section) return;

    if (section === "HACKATHON") {
      const k = keyOrOrder.toLowerCase().replace(/[^a-z0-9]+/g, "_");
      if (k === "hackathon_name" || k === "name") hackathon.name = nameOrValue;
      else if (k === "description") hackathon.description = nameOrValue;
      else if (k === "instructions") hackathon.instructions = nameOrValue;
      else if (k === "start_datetime" || k === "start_date") hackathon.start_date = parseDateCell(nameOrValue);
      else if (k === "end_datetime" || k === "end_date") hackathon.end_date = parseDateCell(nameOrValue);
      else if (k === "registration_deadline") hackathon.registration_deadline = parseDateCell(nameOrValue);
      else if (k === "winner_count") hackathon.winner_count = parseNum(nameOrValue, 3);
      else if (k === "max_team_size") hackathon.max_team_size = parseNum(nameOrValue, 4);
      else if (k === "is_active") hackathon.is_active = parseBool(nameOrValue, true);
      else if (k === "timer_enabled") hackathon.timer_enabled = parseBool(nameOrValue, true);
      else if (k === "food_tokens_enabled") hackathon.food_tokens_enabled = parseBool(nameOrValue, false);
      else if (k === "leaderboard_published") hackathon.leaderboard_published = parseBool(nameOrValue, false);
      else if (k === "show_marks" || k === "marks_visible") hackathon.marks_visible = parseBool(nameOrValue, false);
      else if (k === "show_feedback" || k === "feedback_visible") hackathon.feedback_visible = parseBool(nameOrValue, true);
      else if (k === "show_phase_scores" || k === "phase_scores_visible") hackathon.phase_scores_visible = parseBool(nameOrValue, false);
      else if (k === "results_locked") hackathon.results_locked = parseBool(nameOrValue, false);
      else if (k === "communication_label") hackathon.communication_label = nameOrValue || "Join Hackathon Discord";
      else if (k === "communication_url") hackathon.communication_url = nameOrValue;
      else if (k === "resources") hackathon.resources = parseResources(nameOrValue);
    } else if (section === "DOMAIN") {
      if (!nameOrValue) {
        errors.push(`Row ${rowNum}: DOMAIN row is missing Domain Name.`);
        return;
      }
      domains.push({
        name: nameOrValue,
        description: desc,
        evaluation_schema: parseCriteria(extra),
      });
    } else if (section === "SLOT") {
      if (!nameOrValue) {
        errors.push(`Row ${rowNum}: SLOT row is missing Slot Name.`);
        return;
      }
      const start_date = parseDateCell(startRaw);
      const end_date = parseDateCell(endRaw);
      if (startRaw && !start_date) errors.push(`Row ${rowNum} ("${nameOrValue}"): Invalid Start DateTime.`);
      if (endRaw && !end_date) errors.push(`Row ${rowNum} ("${nameOrValue}"): Invalid End DateTime.`);

      const slotType = normalizeSlotTypeVal(subType || "submission_phase");
      const task_schema: TaskField[] = parseTaskFieldsString(extra);
      slots.push({
        sort_order: parseNum(keyOrOrder, slots.length + 1),
        name: nameOrValue,
        slot_type: slotType,
        start_date,
        end_date,
        max_marks: parseNum(marksOrCount, 0),
        timer_enabled: parseBool(timerRaw, true),
        is_active: parseBool(activeRaw, false),
        description: desc,
        task_schema,
        assigned_jury_ids: [],
      });
    } else if (section === "FOOD_SLOT") {
      if (!nameOrValue) {
        errors.push(`Row ${rowNum}: FOOD_SLOT row is missing Meal Slot Name.`);
        return;
      }
      food_slots.push({
        sort_order: parseNum(keyOrOrder, food_slots.length + 1),
        name: nameOrValue,
        meal_type: (subType || "meal").toLowerCase(),
        start_time: parseDateCell(startRaw),
        end_time: parseDateCell(endRaw),
        allocated_count: marksOrCount !== "" && marksOrCount !== undefined ? String(marksOrCount) : "",
        is_active: parseBool(activeRaw, true),
      });
    }
  });

  if (!hackathon.name) {
    errors.push('Missing "Hackathon Name" row in HACKATHON section.');
  }

  slots.sort((a, b) => a.sort_order - b.sort_order);
  food_slots.sort((a, b) => a.sort_order - b.sort_order);

  return {
    data: {
      hackathon,
      domains: domains.length > 0 ? domains : defaults.domains,
      slots,
      food_slots,
    },
    errors,
  };
}
