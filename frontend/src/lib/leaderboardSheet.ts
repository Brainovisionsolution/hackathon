import * as XLSX from "xlsx";

export interface LeaderboardOverridePayload {
  team_id: string;
  team_code?: string | null;
  team_name?: string;
  manual_score?: number | null;
  manual_rank?: number | null;
  admin_adjustment_note?: string | null;
  reset?: boolean;
}

export interface ParsedLeaderboardUploadItem {
  rowNumber: number;
  matchedTeam: any | null;
  teamLabel: string;
  teamCode: string;
  action: "update" | "reset" | "unchanged" | "unmatched" | "invalid";
  error?: string;
  prevScore: number;
  nextScore: number | null;
  prevRank: number | null;
  nextRank: number | null;
  pinRankExplicit: boolean;
  overallRankChanged: boolean;
  note: string | null;
  payload?: LeaderboardOverridePayload;
}

function getCol(row: Record<string, any>, candidates: string[]): string {
  const lowerMap: Record<string, any> = {};
  for (const [k, v] of Object.entries(row)) {
    lowerMap[k.trim().toLowerCase().replace(/[\s/]+/g, "_")] = v;
  }
  for (const c of candidates) {
    const key = c.trim().toLowerCase().replace(/[\s/]+/g, "_");
    if (lowerMap[key] !== undefined && lowerMap[key] !== null && String(lowerMap[key]).trim() !== "") {
      return String(lowerMap[key]).trim();
    }
  }
  return "";
}

export function buildLeaderboardExportRows(leaderboard: any[]): {
  phaseColumns: string[];
  rows: Record<string, any>[];
} {
  const phaseColumns: string[] = [];
  const phaseSeen = new Set<string>();

  for (const team of leaderboard || []) {
    for (const ps of team.phase_scores || []) {
      const pName = ps.phase_name || "Round";
      if (!phaseSeen.has(pName)) {
        phaseSeen.add(pName);
        phaseColumns.push(pName);
      }
    }
  }

  const rows = (leaderboard || []).map((t: any) => {
    const row: Record<string, any> = {
      "Rank": t.rank ?? "",
      "Domain Rank": t.domain_rank ?? "",
      "Pin Rank": t.manual_rank ?? "",
      "Team UUID": t.id,
      "Team ID": t.team_code || "",
      "Team Name": t.name || "",
      "College": t.college_name || "",
      "Domain": t.domains?.name || t.domain_name || "",
    };

    for (const pName of phaseColumns) {
      const match = (t.phase_scores || []).find((ps: any) => ps.phase_name === pName);
      row[`Round: ${pName}`] = match ? match.score : "";
    }

    const juryText = (t.jury_scores || [])
      .map(
        (js: any) =>
          `${js.jury_name || "Jury"}${js.jury_code ? ` (${js.jury_code})` : ""} [${js.phase_name}]: ${js.total_score}`
      )
      .join(" | ");

    row["Jury Marks Breakdown"] = juryText;
    row["Auto Integrated Score"] = t.calculated_score ?? 0;
    row["Manual Score"] = t.manual_score ?? "";
    row["Final Score"] = t.avg_score ?? 0;
    row["Evaluations"] = t.eval_count ?? 0;
    row["Adjustment Note"] = t.admin_adjustment_note ?? "";
    row["Reset Override"] = "";

    return row;
  });

  return { phaseColumns, rows };
}

export function exportLeaderboardSheet(
  leaderboard: any[],
  hackathonName: string | undefined,
  format: "xlsx" | "csv"
): number {
  const { rows } = buildLeaderboardExportRows(leaderboard);
  const safeBase = (hackathonName || "hackathon")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "") || "hackathon";

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Final Scores");

  if (format === "xlsx") {
    const guideWs = XLSX.utils.aoa_to_sheet([
      ["Final Scores & Rankings Re-Upload Guide"],
      [""],
      ["Column", "How to Edit Before Re-Uploading"],
      ["Manual Score", "Enter a custom final score to override Auto Integrated Score (or edit Final Score directly)."],
      ["Final Score", "If edited to a value different from Auto Integrated Score (and Manual Score is blank), it is automatically applied as Manual Score."],
      ["Pin Rank", "Enter 1, 2, 3... to pin a specific final rank (or edit Rank directly)."],
      ["Adjustment Note", "Optional note explaining score or rank change."],
      ["Reset Override", "Enter YES to clear manual overrides and revert the team to automatic marks & rank."],
      ["Team UUID / Team ID / Team Name", "Used to match rows back to database teams. Do not delete all three."],
    ]);
    XLSX.utils.book_append_sheet(wb, guideWs, "Upload Guide");
    XLSX.writeFile(wb, `${safeBase}_leaderboard_marks.xlsx`);
  } else {
    XLSX.writeFile(wb, `${safeBase}_leaderboard_marks.csv`, { bookType: "csv" });
  }

  return rows.length;
}

export function parseUploadedLeaderboardRows(
  rawRows: Record<string, any>[],
  existingLeaderboard: any[],
  options: { useChangedRankColumn?: boolean } = { useChangedRankColumn: true }
): {
  items: ParsedLeaderboardUploadItem[];
  hasOverallRankEdits: boolean;
} {
  const byUuid = new Map<string, any>();
  const byCode = new Map<string, any>();
  const byName = new Map<string, any>();

  for (const t of existingLeaderboard || []) {
    if (t.id) byUuid.set(String(t.id).trim().toLowerCase(), t);
    if (t.team_code) byCode.set(String(t.team_code).trim().toUpperCase(), t);
    if (t.name) byName.set(String(t.name).trim().toLowerCase(), t);
  }

  let hasOverallRankEdits = false;
  const items: ParsedLeaderboardUploadItem[] = [];

  rawRows.forEach((row, idx) => {
    const uuid = getCol(row, ["team_uuid", "uuid", "id"]);
    const teamCode = getCol(row, ["team_id", "team_code", "teamid", "code"]).toUpperCase();
    const teamName = getCol(row, ["team_name", "team", "name"]);

    if (!uuid && !teamCode && !teamName) return;

    const matched =
      (uuid && byUuid.get(uuid.toLowerCase())) ||
      (teamCode && byCode.get(teamCode)) ||
      (teamName && byName.get(teamName.toLowerCase())) ||
      null;

    if (!matched) {
      items.push({
        rowNumber: idx + 2,
        matchedTeam: null,
        teamLabel: teamName || teamCode || uuid,
        teamCode: teamCode || "",
        action: "unmatched",
        error: "Team not found in selected hackathon",
        prevScore: 0,
        nextScore: null,
        prevRank: null,
        nextRank: null,
        pinRankExplicit: false,
        overallRankChanged: false,
        note: null,
      });
      return;
    }

    const resetRaw = getCol(row, ["reset_override", "reset"]).toLowerCase();
    const shouldReset = ["yes", "y", "true", "1", "reset"].includes(resetRaw);

    const prevManualScore =
      matched.manual_score !== null && matched.manual_score !== undefined ? Number(matched.manual_score) : null;
    const prevManualRank =
      matched.manual_rank !== null && matched.manual_rank !== undefined ? Number(matched.manual_rank) : null;
    const prevAutoScore = Number(matched.calculated_score ?? 0);
    const prevEffectiveScore = Number(matched.avg_score ?? prevAutoScore);
    const prevNote = matched.admin_adjustment_note || null;

    if (shouldReset) {
      const wasOverridden = Boolean(matched.is_overridden);
      items.push({
        rowNumber: idx + 2,
        matchedTeam: matched,
        teamLabel: matched.name,
        teamCode: matched.team_code || teamCode || "",
        action: wasOverridden ? "reset" : "unchanged",
        prevScore: prevEffectiveScore,
        nextScore: prevAutoScore,
        prevRank: matched.rank ?? null,
        nextRank: null,
        pinRankExplicit: false,
        overallRankChanged: false,
        note: null,
        payload: {
          team_id: matched.id,
          team_code: matched.team_code || null,
          team_name: matched.name,
          reset: true,
        },
      });
      return;
    }

    const rawManualScore = getCol(row, ["manual_score", "override_score"]);
    const rawFinalScore = getCol(row, ["final_score", "total_score", "updated_score", "score"]);
    const rawPinRank = getCol(row, ["pin_rank", "manual_rank", "pinned_rank"]);
    const rawOverallRank = getCol(row, ["rank", "overall_rank", "new_rank"]);
    const rawNote = getCol(row, ["adjustment_note", "admin_adjustment_note", "note", "remarks"]);

    let nextManualScore: number | null = prevManualScore;
    if (rawManualScore !== "") {
      const n = Number(rawManualScore);
      if (isNaN(n)) {
        items.push({
          rowNumber: idx + 2,
          matchedTeam: matched,
          teamLabel: matched.name,
          teamCode: matched.team_code || "",
          action: "invalid",
          error: `Invalid Manual Score "${rawManualScore}"`,
          prevScore: prevEffectiveScore,
          nextScore: null,
          prevRank: matched.rank ?? null,
          nextRank: null,
          pinRankExplicit: false,
          overallRankChanged: false,
          note: rawNote || null,
        });
        return;
      }
      nextManualScore = n;
    } else if (rawFinalScore !== "") {
      const n = Number(rawFinalScore);
      if (isNaN(n)) {
        items.push({
          rowNumber: idx + 2,
          matchedTeam: matched,
          teamLabel: matched.name,
          teamCode: matched.team_code || "",
          action: "invalid",
          error: `Invalid Final Score "${rawFinalScore}"`,
          prevScore: prevEffectiveScore,
          nextScore: null,
          prevRank: matched.rank ?? null,
          nextRank: null,
          pinRankExplicit: false,
          overallRankChanged: false,
          note: rawNote || null,
        });
        return;
      }
      nextManualScore = n !== prevAutoScore ? n : null;
    } else {
      nextManualScore = null;
    }

    let nextManualRank: number | null = null;
    let pinRankExplicit = false;
    let overallRankChanged = false;

    if (rawPinRank !== "") {
      const r = parseInt(rawPinRank, 10);
      if (isNaN(r) || r < 1) {
        items.push({
          rowNumber: idx + 2,
          matchedTeam: matched,
          teamLabel: matched.name,
          teamCode: matched.team_code || "",
          action: "invalid",
          error: `Invalid Pin Rank "${rawPinRank}" (must be >= 1)`,
          prevScore: prevEffectiveScore,
          nextScore: nextManualScore ?? prevAutoScore,
          prevRank: matched.rank ?? null,
          nextRank: null,
          pinRankExplicit: true,
          overallRankChanged: false,
          note: rawNote || null,
        });
        return;
      }
      nextManualRank = r;
      pinRankExplicit = true;
    } else if (rawOverallRank !== "") {
      const r = parseInt(rawOverallRank, 10);
      if (!isNaN(r) && r >= 1 && matched.rank && r !== Number(matched.rank)) {
        overallRankChanged = true;
        hasOverallRankEdits = true;
        if (options.useChangedRankColumn) {
          nextManualRank = r;
        }
      }
    }

    const nextNote = rawNote || null;
    const scoreChanged = nextManualScore !== prevManualScore;
    const rankChanged = nextManualRank !== prevManualRank;
    const noteChanged = (nextNote || "") !== (prevNote || "");

    const action = scoreChanged || rankChanged || noteChanged ? "update" : "unchanged";

    items.push({
      rowNumber: idx + 2,
      matchedTeam: matched,
      teamLabel: matched.name,
      teamCode: matched.team_code || "",
      action,
      prevScore: prevEffectiveScore,
      nextScore: nextManualScore ?? prevAutoScore,
      prevRank: matched.rank ?? null,
      nextRank: nextManualRank,
      pinRankExplicit,
      overallRankChanged,
      note: nextNote,
      payload: {
        team_id: matched.id,
        team_code: matched.team_code || null,
        team_name: matched.name,
        manual_score: nextManualScore,
        manual_rank: nextManualRank,
        admin_adjustment_note: nextNote,
      },
    });
  });

  return { items, hasOverallRankEdits };
}
