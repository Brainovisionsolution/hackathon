import { describe, expect, it } from "vitest";
import { buildLeaderboardExportRows, parseUploadedLeaderboardRows } from "@/lib/leaderboardSheet";

const sampleLeaderboard = [
  {
    id: "uuid-1",
    team_code: "MS26-001",
    name: "Neural Sparks",
    college_name: "PSCMR Engineering College",
    domains: { name: "AI & Automations" },
    rank: 1,
    domain_rank: 1,
    calculated_score: 85,
    manual_score: null,
    manual_rank: null,
    avg_score: 85,
    eval_count: 2,
    is_overridden: false,
    admin_adjustment_note: null,
    phase_scores: [
      { phase_name: "Round 1", score: 40 },
      { phase_name: "Round 2", score: 45 },
    ],
    jury_scores: [
      { jury_name: "Dr. Rajesh", jury_code: "JURY001", phase_name: "Round 1", total_score: 40 },
    ],
  },
  {
    id: "uuid-2",
    team_code: "MS26-002",
    name: "Team Spark",
    college_name: "VIT-AP University",
    domains: { name: "IoT & Robotics" },
    rank: 2,
    domain_rank: 1,
    calculated_score: 72,
    manual_score: 78,
    manual_rank: 2,
    avg_score: 78,
    eval_count: 1,
    is_overridden: true,
    admin_adjustment_note: "Tie-breaker",
    phase_scores: [{ phase_name: "Round 1", score: 72 }],
    jury_scores: [],
  },
];

describe("leaderboardSheet", () => {
  it("builds export rows with round columns, jury breakdown, and editable fields", () => {
    const { phaseColumns, rows } = buildLeaderboardExportRows(sampleLeaderboard);
    expect(phaseColumns).toEqual(["Round 1", "Round 2"]);
    expect(rows[0]["Team ID"]).toBe("MS26-001");
    expect(rows[0]["Round: Round 1"]).toBe(40);
    expect(rows[0]["Round: Round 2"]).toBe(45);
    expect(rows[0]["Jury Marks Breakdown"]).toContain("Dr. Rajesh (JURY001) [Round 1]: 40");
    expect(rows[1]["Manual Score"]).toBe(78);
    expect(rows[1]["Pin Rank"]).toBe(2);
  });

  it("parses edited Final Score, Pin Rank, changed Rank, and Reset Override rows", () => {
    const { rows } = buildLeaderboardExportRows(sampleLeaderboard);
    const edited = [
      {
        ...rows[0],
        "Final Score": 92, // edited directly without touching Manual Score
        "Adjustment Note": "Jury boost",
      },
      {
        ...rows[1],
        "Reset Override": "YES",
      },
    ];

    const parsed = parseUploadedLeaderboardRows(edited, sampleLeaderboard);
    expect(parsed.items).toHaveLength(2);
    expect(parsed.items[0].action).toBe("update");
    expect(parsed.items[0].payload?.manual_score).toBe(92);
    expect(parsed.items[0].payload?.admin_adjustment_note).toBe("Jury boost");

    expect(parsed.items[1].action).toBe("reset");
    expect(parsed.items[1].payload?.reset).toBe(true);
  });

  it("detects edits made directly in Rank column when Pin Rank is blank", () => {
    const { rows } = buildLeaderboardExportRows(sampleLeaderboard);
    const rankSwapped = [
      {
        ...rows[0],
        "Rank": 2,
      },
    ];
    const parsed = parseUploadedLeaderboardRows(rankSwapped, sampleLeaderboard, {
      useChangedRankColumn: true,
    });
    expect(parsed.hasOverallRankEdits).toBe(true);
    expect(parsed.items[0].action).toBe("update");
    expect(parsed.items[0].payload?.manual_rank).toBe(2);
  });
});
