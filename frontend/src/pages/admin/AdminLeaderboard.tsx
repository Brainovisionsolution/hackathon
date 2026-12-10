import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  Lock,
  Unlock,
  Download,
  FileText,
  Pencil,
  RotateCcw,
  FileSpreadsheet,
  Search,
  Building2,
  Layers,
  Filter,
  ChevronDown,
  ChevronUp,
  Save,
  X,
  Trophy,
  SlidersHorizontal,
  Upload,
} from "lucide-react";
import { motion } from "framer-motion";
import { useLeaderboard, useHackathons, useUpdateHackathon } from "@/hooks/useData";
import { useState, useMemo, useRef } from "react";
import { toast } from "sonner";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { exportLeaderboardPDF } from "@/lib/exportPDF";
import { downloadMasterExcel } from "@/lib/exportMasterExcel";
import { exportLeaderboardSheet, parseUploadedLeaderboardRows } from "@/lib/leaderboardSheet";
import { fetchApi } from "@/integrations/api";
import { useQueryClient } from "@tanstack/react-query";
import * as XLSX from "xlsx";

interface DraftOverride {
  manual_score: string;
  manual_rank: string;
  admin_adjustment_note: string;
}

export default function AdminLeaderboard() {
  const qc = useQueryClient();
  const { data: hackathons } = useHackathons();
  const [selectedHackathon, setSelectedHackathon] = useState<string>("");
  const hackathonId = selectedHackathon || hackathons?.[0]?.id;
  const { data: leaderboard, isLoading } = useLeaderboard(hackathonId);
  const updateHackathon = useUpdateHackathon();
  const currentHackathon = hackathons?.find((h) => h.id === hackathonId);

  // Filters & sorting
  const [searchQuery, setSearchQuery] = useState("");
  const [collegeFilter, setCollegeFilter] = useState("all");
  const [domainFilter, setDomainFilter] = useState("all");
  const [evalFilter, setEvalFilter] = useState("all");
  const [sortBy, setSortBy] = useState("rank_asc");

  // Expand details
  const [expandedTeamId, setExpandedTeamId] = useState<string | null>(null);

  // Modal edit override
  const [editTeam, setEditTeam] = useState<any>(null);
  const [manualScore, setManualScore] = useState("");
  const [manualRank, setManualRank] = useState("");
  const [adjustmentNote, setAdjustmentNote] = useState("");
  const [savingOverride, setSavingOverride] = useState(false);

  // Quick inline edit mode
  const [quickEditMode, setQuickEditMode] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, DraftOverride>>({});
  const [savingBulk, setSavingBulk] = useState(false);

  // Sheet upload state
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const [uploadRawRows, setUploadRawRows] = useState<Record<string, any>[]>([]);
  const [uploadFileName, setUploadFileName] = useState("");
  const [uploadDialogOpen, setUploadDialogOpen] = useState(false);
  const [useChangedRankColumn, setUseChangedRankColumn] = useState(true);
  const [applyingUpload, setApplyingUpload] = useState(false);

  const medals = ["🥇", "🥈", "🥉"];
  const winnerCount = currentHackathon?.winner_count || 3;

  const collegeOptions = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of leaderboard || []) {
      const col = t.college_name || "Unspecified College";
      map.set(col, (map.get(col) || 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [leaderboard]);

  const domainOptions = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of leaderboard || []) {
      const dom = t.domains?.name || t.domain_name || "Unassigned";
      map.set(dom, (map.get(dom) || 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [leaderboard]);

  const filteredLeaderboard = useMemo(() => {
    const list = (leaderboard || []).filter((team: any) => {
      const teamCollege = team.college_name || "Unspecified College";
      if (collegeFilter !== "all" && teamCollege !== collegeFilter) return false;

      const teamDomain = team.domains?.name || team.domain_name || "Unassigned";
      if (domainFilter !== "all" && teamDomain !== domainFilter) return false;

      if (evalFilter === "evaluated" && !(team.eval_count > 0 || team.manual_score !== null)) return false;
      if (evalFilter === "pending" && (team.eval_count > 0 || team.manual_score !== null)) return false;
      if (evalFilter === "overridden" && !team.is_overridden) return false;

      const q = searchQuery.trim().toLowerCase();
      if (!q) return true;

      const memberHit = (team.members || []).some(
        (m: any) =>
          (m.full_name || "").toLowerCase().includes(q) ||
          (m.email || "").toLowerCase().includes(q) ||
          (m.college_name || "").toLowerCase().includes(q)
      );
      const juryHit = (team.jury_scores || []).some(
        (js: any) =>
          (js.jury_name || "").toLowerCase().includes(q) ||
          (js.jury_code || "").toLowerCase().includes(q) ||
          (js.jury_email || "").toLowerCase().includes(q)
      );
      const directHit =
        (team.team_code || "").toLowerCase().includes(q) ||
        (team.id || "").toLowerCase().includes(q) ||
        (team.name || "").toLowerCase().includes(q) ||
        (team.college_name || "").toLowerCase().includes(q) ||
        (team.city || "").toLowerCase().includes(q) ||
        (team.leader_name || "").toLowerCase().includes(q) ||
        (team.leader_email || "").toLowerCase().includes(q) ||
        teamDomain.toLowerCase().includes(q);

      return directHit || memberHit || juryHit;
    });

    const sorted = [...list];
    sorted.sort((a: any, b: any) => {
      if (sortBy === "score_desc") return (b.avg_score ?? 0) - (a.avg_score ?? 0) || (a.rank ?? 0) - (b.rank ?? 0);
      if (sortBy === "score_asc") return (a.avg_score ?? 0) - (b.avg_score ?? 0) || (a.rank ?? 0) - (b.rank ?? 0);
      if (sortBy === "auto_desc") return (b.calculated_score ?? 0) - (a.calculated_score ?? 0);
      if (sortBy === "team_asc") return (a.name || "").localeCompare(b.name || "");
      if (sortBy === "college_asc") return (a.college_name || "zzz").localeCompare(b.college_name || "zzz");
      return (a.rank ?? 0) - (b.rank ?? 0);
    });
    return sorted;
  }, [leaderboard, collegeFilter, domainFilter, evalFilter, searchQuery, sortBy]);

  const hasActiveFilters =
    searchQuery.trim() !== "" || collegeFilter !== "all" || domainFilter !== "all" || evalFilter !== "all" || sortBy !== "rank_asc";

  const clearFilters = () => {
    setSearchQuery("");
    setCollegeFilter("all");
    setDomainFilter("all");
    setEvalFilter("all");
    setSortBy("rank_asc");
  };

  const toggleQuickEditMode = () => {
    if (!quickEditMode) {
      const nextDrafts: Record<string, DraftOverride> = {};
      for (const t of leaderboard || []) {
        nextDrafts[t.id] = {
          manual_score: t.manual_score !== null && t.manual_score !== undefined ? String(t.manual_score) : "",
          manual_rank: t.manual_rank !== null && t.manual_rank !== undefined ? String(t.manual_rank) : "",
          admin_adjustment_note: t.admin_adjustment_note || "",
        };
      }
      setDrafts(nextDrafts);
      setQuickEditMode(true);
    } else {
      setQuickEditMode(false);
    }
  };

  const updateDraftField = (teamId: string, field: keyof DraftOverride, value: string) => {
    setDrafts((prev) => ({
      ...prev,
      [teamId]: {
        manual_score: prev[teamId]?.manual_score ?? "",
        manual_rank: prev[teamId]?.manual_rank ?? "",
        admin_adjustment_note: prev[teamId]?.admin_adjustment_note ?? "",
        [field]: value,
      },
    }));
  };

  const changedOverrides = useMemo(() => {
    if (!quickEditMode || !leaderboard) return [];
    const list: Array<{ team_id: string; manual_score: number | null; manual_rank: number | null; admin_adjustment_note: string | null }> = [];
    for (const t of leaderboard) {
      const d = drafts[t.id];
      if (!d) continue;
      const origScore = t.manual_score !== null && t.manual_score !== undefined ? String(t.manual_score) : "";
      const origRank = t.manual_rank !== null && t.manual_rank !== undefined ? String(t.manual_rank) : "";
      const origNote = t.admin_adjustment_note || "";
      if (d.manual_score !== origScore || d.manual_rank !== origRank || d.admin_adjustment_note !== origNote) {
        list.push({
          team_id: t.id,
          manual_score: d.manual_score.trim() === "" ? null : Number(d.manual_score),
          manual_rank: d.manual_rank.trim() === "" ? null : parseInt(d.manual_rank, 10),
          admin_adjustment_note: d.admin_adjustment_note.trim() || null,
        });
      }
    }
    return list;
  }, [quickEditMode, drafts, leaderboard]);

  const handleSaveAllQuickEdits = async () => {
    if (changedOverrides.length === 0) {
      toast.info("No changes to save.");
      return;
    }
    for (const item of changedOverrides) {
      if (item.manual_score !== null && isNaN(item.manual_score)) {
        toast.error("Please enter valid numbers for manual scores.");
        return;
      }
      if (item.manual_rank !== null && (isNaN(item.manual_rank) || item.manual_rank < 1)) {
        toast.error("Manual rank must be 1 or greater.");
        return;
      }
    }
    setSavingBulk(true);
    try {
      await fetchApi("/admin/leaderboard/bulk-override", {
        method: "PUT",
        body: JSON.stringify({ overrides: changedOverrides }),
      });
      await qc.invalidateQueries({ queryKey: ["leaderboard"] });
      toast.success(`Saved score & rank updates for ${changedOverrides.length} team(s)!`);
      setQuickEditMode(false);
    } catch (err: any) {
      toast.error(err.message || "Failed to save batch overrides");
    } finally {
      setSavingBulk(false);
    }
  };

  const handleTogglePublish = async () => {
    if (!hackathonId) return;
    try {
      await updateHackathon.mutateAsync({ id: hackathonId, leaderboard_published: !currentHackathon?.leaderboard_published });
      toast.success(currentHackathon?.leaderboard_published ? "Leaderboard unpublished" : "Leaderboard published! 🎉");
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleToggleLock = async () => {
    if (!hackathonId) return;
    try {
      await updateHackathon.mutateAsync({ id: hackathonId, results_locked: !currentHackathon?.results_locked });
      toast.success(currentHackathon?.results_locked ? "Results unlocked" : "Results locked 🔒");
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleToggleMarksVisible = async (checked: boolean) => {
    if (!hackathonId) return;
    try {
      await updateHackathon.mutateAsync({ id: hackathonId, marks_visible: checked });
      toast.success(checked ? "Student marks visibility enabled" : "Student marks hidden");
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const openOverrideDialog = (team: any) => {
    setEditTeam(team);
    setManualScore(team.manual_score !== null && team.manual_score !== undefined ? String(team.manual_score) : "");
    setManualRank(team.manual_rank !== null && team.manual_rank !== undefined ? String(team.manual_rank) : "");
    setAdjustmentNote(team.admin_adjustment_note || "");
  };

  const handleSaveOverride = async (reset = false) => {
    if (!editTeam) return;
    setSavingOverride(true);
    try {
      await fetchApi(`/admin/leaderboard/${editTeam.id}/override`, {
        method: "PUT",
        body: JSON.stringify(
          reset
            ? { reset: true }
            : {
                manual_score: manualScore.trim() === "" ? null : Number(manualScore),
                manual_rank: manualRank.trim() === "" ? null : Number(manualRank),
                admin_adjustment_note: adjustmentNote.trim() || null,
              }
        ),
      });
      qc.invalidateQueries({ queryKey: ["leaderboard"] });
      toast.success(reset ? "Override cleared — using auto integrated score" : "Manual ranking/score saved!");
      setEditTeam(null);
    } catch (err: any) {
      toast.error(err.message || "Failed to update override");
    } finally {
      setSavingOverride(false);
    }
  };

  const handleMasterDownload = async () => {
    try {
      const res = await downloadMasterExcel(hackathonId, currentHackathon?.name);
      toast.success(`Exported ${res.participantsCount} participants & ${res.teamsCount} teams!`);
    } catch (err: any) {
      toast.error(err.message || "Master export failed");
    }
  };

  const parsedUpload = useMemo(
    () => parseUploadedLeaderboardRows(uploadRawRows, leaderboard || [], { useChangedRankColumn }),
    [uploadRawRows, leaderboard, useChangedRankColumn]
  );

  const actionableUploadItems = useMemo(
    () => parsedUpload.items.filter((it) => (it.action === "update" || it.action === "reset") && it.payload),
    [parsedUpload]
  );

  const handleUploadFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadFileName(file.name);
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const data = new Uint8Array(evt.target!.result as ArrayBuffer);
        const wb = XLSX.read(data, { type: "array" });
        const sheetName = wb.SheetNames.find((n) => n.toLowerCase().includes("score")) || wb.SheetNames[0];
        const ws = wb.Sheets[sheetName];
        const json = XLSX.utils.sheet_to_json<Record<string, any>>(ws, { defval: "" });
        if (!json.length) {
          toast.error("Uploaded file contains no rows.");
          return;
        }
        setUploadRawRows(json);
        setUseChangedRankColumn(true);
        setUploadDialogOpen(true);
      } catch {
        toast.error("Failed to read Excel/CSV file.");
      } finally {
        if (uploadInputRef.current) uploadInputRef.current.value = "";
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const handleApplyUploadedSheet = async () => {
    if (!hackathonId) return;
    if (actionableUploadItems.length === 0) {
      toast.info("No score or rank changes detected in the uploaded sheet.");
      return;
    }
    setApplyingUpload(true);
    try {
      const overrides = actionableUploadItems.map((it) => it.payload!);
      const res = await fetchApi("/admin/leaderboard/bulk-override", {
        method: "PUT",
        body: JSON.stringify({ hackathon_id: hackathonId, overrides }),
      });
      await qc.invalidateQueries({ queryKey: ["leaderboard"] });
      toast.success(`Updated ${res.updated || overrides.length} team score(s) & ranking(s)!`);
      setUploadDialogOpen(false);
      setUploadRawRows([]);
    } catch (err: any) {
      toast.error(err.message || "Failed to apply uploaded marks & rankings");
    } finally {
      setApplyingUpload(false);
    }
  };

  const exportCSV = () => {
    if (!filteredLeaderboard.length) {
      toast.error("No teams match the current filters.");
      return;
    }
    const count = exportLeaderboardSheet(filteredLeaderboard, currentHackathon?.name, "csv");
    toast.success(`Downloaded CSV with complete marks for ${count} team(s)!`);
  };

  const exportXLSX = () => {
    if (!filteredLeaderboard.length) {
      toast.error("No teams match the current filters.");
      return;
    }
    const count = exportLeaderboardSheet(filteredLeaderboard, currentHackathon?.name, "xlsx");
    toast.success(`Downloaded editable Excel sheet with complete marks for ${count} team(s)!`);
  };

  const exportPDF = () => {
    if (!filteredLeaderboard.length || !currentHackathon) {
      toast.error("No teams match the current filters.");
      return;
    }
    exportLeaderboardPDF(filteredLeaderboard as any, currentHackathon.name, winnerCount);
    toast.success("PDF exported!");
  };

  const evaluatedCount = (leaderboard || []).filter((t: any) => t.eval_count > 0 || t.manual_score !== null).length;
  const overriddenCount = (leaderboard || []).filter((t: any) => t.is_overridden).length;

  return (
    <DashboardLayout>
      <div className="space-y-6">
        {/* Header */}
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="flex items-center justify-between flex-wrap gap-4">
          <div>
            <h1 className="text-2xl font-bold">Final Scores & Leaderboard Control</h1>
            <p className="text-muted-foreground text-sm">
              Check all team & jury scores, filter by college, domain, or Team/Jury ID, and edit marks or rankings live.
            </p>
          </div>
          <div className="flex gap-2 flex-wrap">
            {hackathons && hackathons.length > 0 && (
              <Select value={hackathonId} onValueChange={(v) => { setSelectedHackathon(v); clearFilters(); setQuickEditMode(false); }}>
                <SelectTrigger className="w-56 bg-background/50 border-border/50 rounded-xl">
                  <SelectValue placeholder="Select Hackathon" />
                </SelectTrigger>
                <SelectContent className="glass-card">
                  {hackathons.map((h) => (
                    <SelectItem key={h.id} value={h.id}>{h.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            <Button variant="outline" className="rounded-xl gap-2 border-border/50" onClick={exportXLSX}>
              <Download className="h-4 w-4 text-primary" /> Download Leaderboard (.xlsx)
            </Button>
            <Button variant="outline" className="rounded-xl gap-2 border-border/50" onClick={exportCSV}>
              <Download className="h-4 w-4" /> CSV
            </Button>
            <Button
              variant="outline"
              className="rounded-xl gap-2 border-primary/40 text-primary hover:bg-primary/10"
              onClick={() => uploadInputRef.current?.click()}
            >
              <Upload className="h-4 w-4" /> Upload Updated Marks
            </Button>
            <input
              ref={uploadInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleUploadFileSelected}
              className="hidden"
            />
            <Button variant="outline" className="rounded-xl gap-2 border-border/50" onClick={handleMasterDownload}>
              <FileSpreadsheet className="h-4 w-4 text-emerald-400" /> Master Excel
            </Button>
            <Button variant="outline" className="rounded-xl gap-2 border-border/50" onClick={exportPDF}>
              <FileText className="h-4 w-4" /> PDF
            </Button>
            <Button variant="outline" className="rounded-xl gap-2 border-warning/50 text-warning hover:bg-warning/10" onClick={handleToggleLock}>
              <Lock className="h-4 w-4" /> {currentHackathon?.results_locked ? "Unlock" : "Lock"}
            </Button>
            <Button className="bg-gradient-to-r from-primary to-neon-blue hover:opacity-90 text-primary-foreground rounded-xl gap-2" onClick={handleTogglePublish}>
              <Unlock className="h-4 w-4" /> {currentHackathon?.leaderboard_published ? "Unpublish" : "Publish"}
            </Button>
          </div>
        </motion.div>

        {/* Visibility Status Bar & Stats */}
        {currentHackathon && (
          <Card className="glass-card">
            <CardContent className="p-4 flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-2.5 text-xs">
                <Badge variant="outline" className={currentHackathon.leaderboard_published ? "status-completed" : "status-pending"}>
                  {currentHackathon.leaderboard_published ? "Published to Students" : "Hidden from Students"}
                </Badge>
                <Badge variant="outline" className={(currentHackathon as any).marks_visible ? "status-completed" : "status-pending"}>
                  {(currentHackathon as any).marks_visible ? "Marks Visible" : "Marks Hidden"}
                </Badge>
                <Badge variant="outline" className={currentHackathon.results_locked ? "bg-destructive/15 text-destructive border-destructive/30" : ""}>
                  {currentHackathon.results_locked ? "Results Locked" : "Evaluations Open"}
                </Badge>
                <Badge variant="outline" className="bg-primary/10 text-primary border-primary/20">
                  <Trophy className="h-3 w-3 mr-1" /> {leaderboard?.length || 0} Teams • {evaluatedCount} Scored • {overriddenCount} Manual Overrides
                </Badge>
              </div>
              <div className="flex flex-wrap items-center gap-4">
                <label className="flex items-center gap-2 text-xs cursor-pointer">
                  <span>Show Marks to Students</span>
                  <Switch
                    checked={Boolean((currentHackathon as any).marks_visible)}
                    onCheckedChange={handleToggleMarksVisible}
                  />
                </label>
                <Button
                  type="button"
                  size="sm"
                  variant={quickEditMode ? "default" : "outline"}
                  onClick={toggleQuickEditMode}
                  className="rounded-xl gap-1.5 text-xs"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  {quickEditMode ? "Exit Quick Edit" : "Quick Edit Marks & Ranks"}
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Filters Toolbar */}
        <Card className="glass-card border-primary/20">
          <CardContent className="p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <p className="text-xs font-semibold uppercase tracking-wider text-primary flex items-center gap-1.5">
                <Filter className="h-3.5 w-3.5" /> Filter Final Scores & Rankings
              </p>
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground">
                  Showing <strong>{filteredLeaderboard.length}</strong> of {leaderboard?.length || 0} teams
                </span>
                {hasActiveFilters && (
                  <Button type="button" variant="ghost" size="sm" onClick={clearFilters} className="h-7 px-2 text-xs gap-1">
                    <X className="h-3 w-3" /> Reset Filters
                  </Button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {/* Search by ID / Team / Member / Jury / College */}
              <div className="relative lg:col-span-2">
                <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search Team ID, UUID, Team Name, Email, Jury ID, College..."
                  className="pl-9 bg-background/50 border-border/50 rounded-xl text-xs sm:text-sm"
                />
              </div>

              {/* Filter by College */}
              <Select value={collegeFilter} onValueChange={setCollegeFilter}>
                <SelectTrigger className="bg-background/50 border-border/50 rounded-xl text-xs">
                  <div className="flex items-center gap-1.5 truncate">
                    <Building2 className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                    <SelectValue placeholder="All Colleges" />
                  </div>
                </SelectTrigger>
                <SelectContent className="glass-card max-h-72">
                  <SelectItem value="all">All Colleges ({collegeOptions.length})</SelectItem>
                  {collegeOptions.map(([col, count]) => (
                    <SelectItem key={col} value={col}>
                      {col} ({count})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              {/* Filter by Domain */}
              <Select value={domainFilter} onValueChange={setDomainFilter}>
                <SelectTrigger className="bg-background/50 border-border/50 rounded-xl text-xs">
                  <div className="flex items-center gap-1.5 truncate">
                    <Layers className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                    <SelectValue placeholder="All Domains" />
                  </div>
                </SelectTrigger>
                <SelectContent className="glass-card max-h-72">
                  <SelectItem value="all">All Domains ({domainOptions.length})</SelectItem>
                  {domainOptions.map(([dom, count]) => (
                    <SelectItem key={dom} value={dom}>
                      {dom} ({count})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              {/* Sort By & Status */}
              <div className="grid grid-cols-2 gap-2">
                <Select value={evalFilter} onValueChange={setEvalFilter}>
                  <SelectTrigger className="bg-background/50 border-border/50 rounded-xl text-xs">
                    <SelectValue placeholder="All Status" />
                  </SelectTrigger>
                  <SelectContent className="glass-card">
                    <SelectItem value="all">All Status</SelectItem>
                    <SelectItem value="evaluated">Scored Only</SelectItem>
                    <SelectItem value="pending">Pending Eval</SelectItem>
                    <SelectItem value="overridden">Overridden</SelectItem>
                  </SelectContent>
                </Select>

                <Select value={sortBy} onValueChange={setSortBy}>
                  <SelectTrigger className="bg-background/50 border-border/50 rounded-xl text-xs">
                    <SelectValue placeholder="Sort" />
                  </SelectTrigger>
                  <SelectContent className="glass-card">
                    <SelectItem value="rank_asc">Rank #</SelectItem>
                    <SelectItem value="score_desc">Score High→Low</SelectItem>
                    <SelectItem value="score_asc">Score Low→High</SelectItem>
                    <SelectItem value="auto_desc">Auto Score</SelectItem>
                    <SelectItem value="team_asc">Team A–Z</SelectItem>
                    <SelectItem value="college_asc">College A–Z</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {quickEditMode && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-amber-300">
                  <strong>Quick Edit Mode Active:</strong> Modify Manual Score, Pin Rank (#), or Notes inline below, then save all {changedOverrides.length} change(s) at once. Leave blank to use automatic scores/ranks.
                </p>
                <div className="flex gap-2">
                  <Button type="button" size="sm" variant="ghost" onClick={toggleQuickEditMode} className="rounded-xl text-xs">
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={savingBulk || changedOverrides.length === 0}
                    onClick={handleSaveAllQuickEdits}
                    className="rounded-xl gap-1.5 text-xs bg-emerald-600 hover:bg-emerald-500 text-white"
                  >
                    <Save className="h-3.5 w-3.5" />
                    {savingBulk ? "Saving..." : `Save All Changes (${changedOverrides.length})`}
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Rankings & All Scores List */}
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08 }}>
          <Card className="glass-card">
            <CardHeader className="flex flex-row items-center justify-between gap-2 flex-wrap">
              <CardTitle className="text-lg">
                Rankings & All Scores ({filteredLeaderboard.length})
              </CardTitle>
              {collegeFilter !== "all" && (
                <Badge variant="outline" className="text-xs border-primary/30 text-primary">
                  College: {collegeFilter}
                </Badge>
              )}
              {domainFilter !== "all" && (
                <Badge variant="outline" className="text-xs border-neon-blue/40 text-neon-blue">
                  Domain: {domainFilter}
                </Badge>
              )}
            </CardHeader>
            <CardContent>
              {isLoading ? (
                <div className="flex justify-center py-8">
                  <div className="h-8 w-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                </div>
              ) : filteredLeaderboard.length === 0 ? (
                <div className="text-center py-10 space-y-2">
                  <p className="text-sm text-muted-foreground">No teams match your current filters.</p>
                  {hasActiveFilters && (
                    <Button variant="outline" size="sm" onClick={clearFilters} className="rounded-xl text-xs">
                      Reset Filters
                    </Button>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredLeaderboard.map((team: any) => {
                    const overallRank = team.rank ?? 0;
                    const isWinner = overallRank >= 1 && overallRank <= winnerCount;
                    const isExpanded = expandedTeamId === team.id;
                    const draft = drafts[team.id] || {
                      manual_score: team.manual_score !== null && team.manual_score !== undefined ? String(team.manual_score) : "",
                      manual_rank: team.manual_rank !== null && team.manual_rank !== undefined ? String(team.manual_rank) : "",
                      admin_adjustment_note: team.admin_adjustment_note || "",
                    };

                    return (
                      <div
                        key={team.id}
                        className={`p-4 rounded-xl border space-y-3 transition-colors ${
                          isWinner ? "bg-primary/5 border-primary/25 neon-glow" : "bg-background/30 border-border/30"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3 flex-wrap">
                          <div className="flex items-start gap-3 sm:gap-4 min-w-0 flex-1">
                            <div className="text-center shrink-0 w-12">
                              <span className="text-2xl block leading-none">
                                {overallRank >= 1 && overallRank <= 3 ? medals[overallRank - 1] : `#${overallRank}`}
                              </span>
                              {team.domain_rank && (
                                <span className="text-[10px] text-muted-foreground font-mono mt-1 block">
                                  Dom #{team.domain_rank}
                                </span>
                              )}
                            </div>

                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <p className="font-semibold text-base">{team.name}</p>
                                {team.team_code && (
                                  <Badge variant="outline" className="font-mono text-[10px] border-primary/40 text-primary bg-primary/5">
                                    {team.team_code}
                                  </Badge>
                                )}
                                <Badge variant="outline" className="text-[10px]">
                                  {team.domains?.name || team.domain_name || "Unassigned"}
                                </Badge>
                                {team.is_overridden && (
                                  <Badge variant="outline" className="text-[10px] border-amber-500/40 text-amber-400 bg-amber-500/10">
                                    Manual Override{team.manual_rank ? ` (Pin #${team.manual_rank})` : ""}
                                  </Badge>
                                )}
                              </div>

                              <p className="text-xs text-muted-foreground mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                {team.college_name && (
                                  <span className="inline-flex items-center gap-1 text-foreground/80">
                                    <Building2 className="h-3 w-3 text-muted-foreground" />
                                    {team.college_name}
                                    {team.city ? `, ${team.city}` : ""}
                                  </span>
                                )}
                                <span>• Auto Integrated: <strong>{team.calculated_score ?? 0}</strong> ({team.eval_count} eval{team.eval_count !== 1 ? "s" : ""})</span>
                                <span className="font-mono text-[10px] opacity-70">ID: {team.id.slice(0, 8)}</span>
                              </p>

                              {team.admin_adjustment_note && !quickEditMode && (
                                <p className="text-[11px] text-amber-400/90 mt-1">Note: {team.admin_adjustment_note}</p>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-2.5 flex-wrap shrink-0">
                            <div className="text-right">
                              <p className="text-xl font-bold gradient-text leading-tight">{team.avg_score ?? 0}</p>
                              <p className="text-[11px] text-muted-foreground">final score</p>
                            </div>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => openOverrideDialog(team)}
                              className="rounded-xl gap-1 text-xs"
                            >
                              <Pencil className="h-3.5 w-3.5" /> Edit Score / Rank
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setExpandedTeamId(isExpanded ? null : team.id)}
                              className="rounded-xl gap-1 text-xs"
                            >
                              {isExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                              Details
                            </Button>
                          </div>
                        </div>

                        {/* Inline Quick Edit Row */}
                        {quickEditMode && (
                          <div className="pt-2 border-t border-border/30 grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                            <div className="space-y-1">
                              <Label className="text-[10px] text-muted-foreground">Manual Final Score</Label>
                              <Input
                                type="number"
                                step="0.01"
                                value={draft.manual_score}
                                onChange={(e) => updateDraftField(team.id, "manual_score", e.target.value)}
                                placeholder={`Auto (${team.calculated_score ?? 0})`}
                                className="h-8 text-xs bg-background/60 rounded-lg"
                              />
                            </div>
                            <div className="space-y-1">
                              <Label className="text-[10px] text-muted-foreground">Pin Manual Rank (#)</Label>
                              <Input
                                type="number"
                                min={1}
                                value={draft.manual_rank}
                                onChange={(e) => updateDraftField(team.id, "manual_rank", e.target.value)}
                                placeholder={`Auto (#${team.rank})`}
                                className="h-8 text-xs bg-background/60 rounded-lg"
                              />
                            </div>
                            <div className="space-y-1 sm:col-span-2">
                              <Label className="text-[10px] text-muted-foreground">Adjustment Note</Label>
                              <Input
                                value={draft.admin_adjustment_note}
                                onChange={(e) => updateDraftField(team.id, "admin_adjustment_note", e.target.value)}
                                placeholder="Optional tie-breaker or panel adjustment note"
                                className="h-8 text-xs bg-background/60 rounded-lg"
                              />
                            </div>
                          </div>
                        )}

                        {/* Round Scores Pills */}
                        {team.phase_scores && team.phase_scores.length > 0 && (
                          <div className="pt-2 border-t border-border/20 flex flex-wrap gap-2">
                            {team.phase_scores.map((ps: any) => (
                              <Badge key={ps.phase_id} variant="outline" className="text-[11px] bg-background/40">
                                {ps.phase_name}: <span className="ml-1 font-bold text-primary">{ps.score}</span>
                                <span className="ml-1 text-muted-foreground">({ps.eval_count})</span>
                              </Badge>
                            ))}
                          </div>
                        )}

                        {/* Expanded Jury Scores & Team Roster */}
                        {isExpanded && (
                          <div className="pt-3 border-t border-border/30 grid grid-cols-1 lg:grid-cols-2 gap-4">
                            <div className="space-y-2">
                              <p className="text-xs font-semibold text-primary">
                                Individual Jury Evaluations ({team.jury_scores?.length || 0})
                              </p>
                              {team.jury_scores && team.jury_scores.length > 0 ? (
                                <div className="space-y-1.5">
                                  {team.jury_scores.map((js: any) => (
                                    <div key={js.evaluation_id} className="p-2.5 rounded-lg bg-background/50 border border-border/40 text-xs flex items-start justify-between gap-2">
                                      <div className="min-w-0">
                                        <p className="font-medium flex items-center gap-1.5 flex-wrap">
                                          <span>{js.jury_name}</span>
                                          {js.jury_code && (
                                            <Badge variant="outline" className="font-mono text-[10px] h-4 px-1">
                                              {js.jury_code}
                                            </Badge>
                                          )}
                                          <Badge variant="outline" className="text-[10px] h-4 px-1 text-muted-foreground">
                                            {js.phase_name}
                                          </Badge>
                                        </p>
                                        {js.feedback && (
                                          <p className="text-muted-foreground mt-0.5 text-[11px]">“{js.feedback}”</p>
                                        )}
                                      </div>
                                      <span className="font-bold text-primary shrink-0">{js.total_score}</span>
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <p className="text-xs text-muted-foreground">No jury evaluations submitted yet.</p>
                              )}
                            </div>

                            <div className="space-y-2">
                              <p className="text-xs font-semibold text-primary">
                                Team Roster & Info ({team.members?.length || 0} listed / {team.registered_count || 0} reg)
                              </p>
                              {team.members && team.members.length > 0 ? (
                                <div className="space-y-1.5">
                                  {team.members.map((m: any, idx: number) => (
                                    <div key={idx} className="p-2.5 rounded-lg bg-background/50 border border-border/40 text-xs">
                                      <p className="font-medium flex items-center gap-1.5">
                                        {m.full_name}
                                        {m.is_leader && <Badge className="text-[10px] h-4 px-1">Leader</Badge>}
                                      </p>
                                      <p className="text-[11px] text-muted-foreground">
                                        {m.email || "No email"} {m.college_name ? `• ${m.college_name}` : ""}
                                      </p>
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <p className="text-xs text-muted-foreground">No members recorded. Full Team UUID: <span className="font-mono">{team.id}</span></p>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </motion.div>
      </div>

      {/* Upload Updated Leaderboard Marks & Rankings Dialog */}
      <Dialog open={uploadDialogOpen} onOpenChange={setUploadDialogOpen}>
        <DialogContent className="glass-card sm:max-w-3xl max-h-[85vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Upload className="h-5 w-5 text-primary" />
              Review Uploaded Marks & Rankings — {uploadFileName}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-3 overflow-y-auto pr-1 flex-1">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Badge className="bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                {parsedUpload.items.filter((i) => i.action === "update").length} Update(s)
              </Badge>
              <Badge className="bg-amber-500/15 text-amber-400 border border-amber-500/30">
                {parsedUpload.items.filter((i) => i.action === "reset").length} Reset(s)
              </Badge>
              <Badge variant="outline">
                {parsedUpload.items.filter((i) => i.action === "unchanged").length} Unchanged
              </Badge>
              {parsedUpload.items.some((i) => i.action === "unmatched" || i.action === "invalid") && (
                <Badge className="bg-destructive/15 text-destructive border border-destructive/30">
                  {parsedUpload.items.filter((i) => i.action === "unmatched" || i.action === "invalid").length} Skipped / Error
                </Badge>
              )}
            </div>

            {parsedUpload.hasOverallRankEdits && (
              <label className="flex items-center gap-2 p-2.5 rounded-xl bg-primary/10 border border-primary/25 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={useChangedRankColumn}
                  onChange={(e) => setUseChangedRankColumn(e.target.checked)}
                  className="rounded"
                />
                <span>
                  Edits detected in the <strong>Rank</strong> column — automatically pin those modified ranks as Manual Ranks
                </span>
              </label>
            )}

            <div className="max-h-72 overflow-auto rounded-xl border border-border/50">
              <table className="w-full text-xs">
                <thead className="bg-secondary/50 sticky top-0">
                  <tr>
                    <th className="text-left p-2">Row</th>
                    <th className="text-left p-2">Team</th>
                    <th className="text-left p-2">Action</th>
                    <th className="text-left p-2">Score Change</th>
                    <th className="text-left p-2">Pin Rank</th>
                    <th className="text-left p-2">Note / Info</th>
                  </tr>
                </thead>
                <tbody>
                  {parsedUpload.items.map((item, idx) => (
                    <tr key={idx} className="border-t border-border/30">
                      <td className="p-2 text-muted-foreground">{item.rowNumber}</td>
                      <td className="p-2">
                        <p className="font-medium">{item.teamLabel}</p>
                        {item.teamCode && <p className="font-mono text-[10px] text-primary">{item.teamCode}</p>}
                      </td>
                      <td className="p-2">
                        <Badge
                          variant="outline"
                          className={`text-[10px] ${
                            item.action === "update"
                              ? "border-emerald-500/40 text-emerald-400"
                              : item.action === "reset"
                              ? "border-amber-500/40 text-amber-400"
                              : item.action === "unmatched" || item.action === "invalid"
                              ? "border-destructive/40 text-destructive"
                              : ""
                          }`}
                        >
                          {item.action}
                        </Badge>
                      </td>
                      <td className="p-2 font-mono">
                        {item.action === "unmatched" || item.action === "invalid"
                          ? "—"
                          : `${item.prevScore} → ${item.nextScore ?? item.prevScore}`}
                      </td>
                      <td className="p-2 font-mono">
                        {item.nextRank !== null ? `#${item.nextRank}` : "Auto"}
                      </td>
                      <td className="p-2 text-muted-foreground">
                        {item.error || item.note || "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-border/30">
            <Button type="button" variant="ghost" onClick={() => setUploadDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={applyingUpload || actionableUploadItems.length === 0}
              onClick={handleApplyUploadedSheet}
              className="bg-gradient-to-r from-primary to-neon-blue text-primary-foreground rounded-xl gap-1.5"
            >
              <Save className="h-4 w-4" />
              {applyingUpload ? "Applying..." : `Apply ${actionableUploadItems.length} Change(s)`}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Modal Edit Score / Rank */}
      <Dialog open={!!editTeam} onOpenChange={(open) => !open && setEditTeam(null)}>
        <DialogContent className="glass-card sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Manual Score / Rank Override — {editTeam?.name}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <p className="text-xs text-muted-foreground">
              Auto Integrated Score across all rounds & jury: <strong>{editTeam?.calculated_score ?? 0}</strong>.
              Leave fields blank to rely on the automatic value.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Manual Final Score</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={manualScore}
                  onChange={(e) => setManualScore(e.target.value)}
                  placeholder={String(editTeam?.calculated_score ?? 0)}
                  className="bg-background/50 border-border/50 rounded-xl"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Pin Manual Rank (#)</Label>
                <Input
                  type="number"
                  min={1}
                  value={manualRank}
                  onChange={(e) => setManualRank(e.target.value)}
                  placeholder="Auto"
                  className="bg-background/50 border-border/50 rounded-xl"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Adjustment Note (Optional)</Label>
              <Input
                value={adjustmentNote}
                onChange={(e) => setAdjustmentNote(e.target.value)}
                placeholder="e.g. Tie-breaker bonus or jury panel adjustment"
                className="bg-background/50 border-border/50 rounded-xl"
              />
            </div>
            <div className="flex gap-2 pt-2">
              {editTeam?.is_overridden && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={savingOverride}
                  onClick={() => handleSaveOverride(true)}
                  className="rounded-xl gap-1"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Reset Auto
                </Button>
              )}
              <Button
                type="button"
                disabled={savingOverride}
                onClick={() => handleSaveOverride(false)}
                className="flex-1 bg-gradient-to-r from-primary to-neon-blue text-primary-foreground rounded-xl"
              >
                {savingOverride ? "Saving..." : "Save Override"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}
