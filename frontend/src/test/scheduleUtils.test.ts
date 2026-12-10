import { describe, it, expect } from "vitest";
import * as XLSX from "xlsx";
import {
  buildSampleScheduleSlots,
  formatForExcelDisplay,
  formatTaskFieldsString,
  isEvaluableSlot,
  parseScheduleFile,
  parseTaskFieldsString,
} from "@/lib/scheduleUtils";

describe("scheduleUtils", () => {
  it("parses and formats task submission fields", () => {
    const parsed = parseTaskFieldsString("Problem Statement (textarea)*, GitHub URL (link), Pitch Deck (file)(optional)");
    expect(parsed).toEqual([
      { label: "Problem Statement", type: "textarea", required: true },
      { label: "GitHub URL", type: "link", required: true },
      { label: "Pitch Deck", type: "file", required: false },
    ]);
    expect(formatTaskFieldsString(parsed)).toContain("Problem Statement (textarea)*");
  });

  it("distinguishes evaluable slots from ceremony/break slots", () => {
    expect(isEvaluableSlot({ slot_type: "submission_phase", max_marks: 20 })).toBe(true);
    expect(isEvaluableSlot({ slot_type: "evaluation", max_marks: 30 })).toBe(true);
    expect(isEvaluableSlot({ slot_type: "ceremony", max_marks: 0 })).toBe(false);
    expect(isEvaluableSlot({ slot_type: "break", max_marks: 0 })).toBe(false);
    expect(isEvaluableSlot({ slot_type: "mentoring", max_marks: 10 })).toBe(true);
  });

  it("round-trips schedule slots through Excel spreadsheet upload parsing", async () => {
    const sample = buildSampleScheduleSlots();
    const rows = sample.map((s) => ({
      "Slot Order": s.sort_order,
      "Slot Name": s.name,
      "Slot Type": s.slot_type,
      "Start DateTime": formatForExcelDisplay(s.start_date),
      "End DateTime": formatForExcelDisplay(s.end_date),
      "Max Marks": s.max_marks,
      "Timer Enabled": s.timer_enabled ? "Yes" : "No",
      "Is Active": s.is_active ? "Yes" : "No",
      Description: s.description,
      "Submission Fields": formatTaskFieldsString(s.task_schema),
      "Phase ID": s.id || "",
    }));

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Schedule");
    const out = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;

    const fakeFile = {
      name: "schedule.xlsx",
      arrayBuffer: async () => out,
    } as unknown as File;

    const { slots, errors } = await parseScheduleFile(fakeFile);
    expect(errors).toEqual([]);
    expect(slots.length).toBe(sample.length);
    expect(slots[0].name).toBe(sample[0].name);
    expect(slots[2].slot_type).toBe("submission_phase");
    expect(slots[2].is_active).toBe(true);
    expect(slots[2].task_schema.length).toBe(2);
  });
});
