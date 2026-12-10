import { describe, it, expect } from "vitest";
import * as XLSX from "xlsx";
import {
  buildHackathonSetupCsvRows,
  buildSampleHackathonSetupData,
  parseHackathonSetupCsv,
} from "@/lib/hackathonSetupCsv";

describe("hackathonSetupCsv", () => {
  it("round-trips full hackathon metadata, domains, schedule slots, and food slots through CSV", async () => {
    const sample = buildSampleHackathonSetupData();
    sample.hackathon.name = "CSV Test Hack 2026";
    sample.hackathon.max_team_size = 3;
    sample.hackathon.food_tokens_enabled = true;

    const rows = buildHackathonSetupCsvRows(sample);
    const ws = XLSX.utils.json_to_sheet(rows);
    const csvStr = XLSX.utils.sheet_to_csv(ws);
    const csvBytes = new TextEncoder().encode(csvStr).buffer;

    const fakeFile = {
      name: "hackathon_setup.csv",
      arrayBuffer: async () => csvBytes,
    } as unknown as File;

    const { data, errors } = await parseHackathonSetupCsv(fakeFile);
    expect(errors).toEqual([]);
    expect(data.hackathon.name).toBe("CSV Test Hack 2026");
    expect(data.hackathon.max_team_size).toBe(3);
    expect(data.hackathon.food_tokens_enabled).toBe(true);
    expect(data.domains.length).toBe(sample.domains.length);
    expect(data.domains[0].name).toBe("Agentic AI");
    expect(data.domains[0].evaluation_schema.length).toBe(5);
    expect(data.slots.length).toBe(sample.slots.length);
    expect(data.slots[2].task_schema.length).toBe(2);
    expect(data.food_slots.length).toBe(sample.food_slots.length);
    expect(data.food_slots[0].name).toBe("Morning Breakfast");
  });
});
