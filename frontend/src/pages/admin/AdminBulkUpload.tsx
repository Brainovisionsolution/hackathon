import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Upload, Download, Users, AlertCircle, RefreshCw, ShieldCheck, Layers } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { motion } from "framer-motion";
import { useState, useRef, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { useHackathons } from "@/hooks/useData";
import { fetchApi } from "@/integrations/api";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import * as XLSX from "xlsx";

interface ParsedParticipantRow {
  team_id: string;
  password: string;
  name: string;
  email: string;
  team: string;
  domain: string;
  team_size: number;
  phone: string;
  college_name: string;
  city: string;
  address: string;
  state_name: string;
  gender: string;
  attendance_mode: string;
  referred_by: string;
  payment_date: string;
  checkin_status: string;
  checked_in_count: number;
  remarks: string;
}

interface ParsedJuryRow {
  jury_id: string;
  name: string;
  email: string;
  password: string;
  phone: string;
  organization: string;
  domain: string;
  expertise: string;
  approved: boolean;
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

function parseMemberCount(val: string): number {
  if (!val) return 1;
  const m = val.match(/\d+/);
  return m ? Math.max(1, parseInt(m[0], 10)) : 1;
}

export default function AdminBulkUpload() {
  const [searchParams] = useSearchParams();
  const initialTab = searchParams.get("tab") === "jury" ? "jury" : searchParams.get("tab") === "reassign" ? "reassign" : "upload";

  const qc = useQueryClient();
  const { data: hackathons } = useHackathons();

  // Participant Upload State
  const [hackathonId, setHackathonId] = useState("");
  const [parsedData, setParsedData] = useState<ParsedParticipantRow[]>([]);
  const [uploading, setUploading] = useState(false);
  const [fileName, setFileName] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  // Jury Upload State
  const [juryHackathonId, setJuryHackathonId] = useState("");
  const [parsedJury, setParsedJury] = useState<ParsedJuryRow[]>([]);
  const [uploadingJury, setUploadingJury] = useState(false);
  const [juryFileName, setJuryFileName] = useState("");
  const juryFileRef = useRef<HTMLInputElement>(null);

  // Reassignment State
  const [sourceHackathonId, setSourceHackathonId] = useState("");
  const [targetHackathonId, setTargetHackathonId] = useState("");
  const [reassigning, setReassigning] = useState(false);

  const participantDomainSummary = useMemo(() => {
    const map: Record<string, { teams: number; members: number }> = {};
    for (const r of parsedData) {
      const dom = r.domain || "Unassigned";
      if (!map[dom]) map[dom] = { teams: 0, members: 0 };
      map[dom].teams += 1;
      map[dom].members += r.team_size || 1;
    }
    return Object.entries(map).sort((a, b) => b[1].teams - a[1].teams);
  }, [parsedData]);

  const juryDomainSummary = useMemo(() => {
    const map: Record<string, number> = {};
    for (const j of parsedJury) {
      const dom = j.domain || "Unassigned";
      map[dom] = (map[dom] || 0) + 1;
    }
    return Object.entries(map).sort((a, b) => b[1] - a[1]);
  }, [parsedJury]);

  const handleParticipantFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const data = new Uint8Array(evt.target!.result as ArrayBuffer);
        const wb = XLSX.read(data, { type: "array" });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const json = XLSX.utils.sheet_to_json<Record<string, any>>(ws);

        const rows: ParsedParticipantRow[] = json.map((row) => {
          const team_id = getCol(row, ["team_id", "team_code", "teamid", "login_id", "participant_id"]).toUpperCase();
          const password = getCol(row, ["password", "team_password", "pass", "login_password"]);
          const name = getCol(row, ["team_lead_name", "name", "full_name", "fullname", "participant_name"]);
          const email = getCol(row, ["team_lead_email_id", "email", "email_id", "mail"]).toLowerCase();
          const team = getCol(row, ["team_name", "team", "teamname"]);
          const domain = getCol(row, ["selected_domain", "domain", "track"]);
          const rawSize = getCol(row, ["how_many_of_your_team", "team_size", "members_count", "members"]);
          const phone = getCol(row, ["team_lead_mobile_number", "mobile_number", "phone", "mobile", "contact"]);
          const college_name = getCol(row, ["college_or_organization_name", "college_name", "college", "organization_name", "organization"]);
          const city = getCol(row, ["city", "town"]);
          const address = getCol(row, ["address", "city_address", "street_address"]);
          const state_name = getCol(row, ["state_name", "state"]);
          const gender = getCol(row, ["gender"]);
          const attendance_mode = getCol(row, ["how_will_you_attend_the_hackathon", "attendance_mode", "mode"]);
          const referred_by = getCol(row, ["referred_by", "referral"]);
          const payment_date = getCol(row, ["payment_date", "payment date", "date"]);
          const checkin_status = getCol(row, ["checkin", "checkin_status", "check_in"]);
          const rawCount = getCol(row, ["count", "checked_in_count"]);
          const remarks = getCol(row, ["remarks_issues_changes", "remarks", "notes"]);

          return {
            team_id,
            password,
            name: name || email.split("@")[0] || "",
            email,
            team: team || (name ? `${name} Team` : ""),
            domain,
            team_size: parseMemberCount(rawSize),
            phone,
            college_name,
            city,
            address,
            state_name,
            gender,
            attendance_mode,
            referred_by,
            payment_date,
            checkin_status,
            checked_in_count: rawCount ? parseMemberCount(rawCount) : 0,
            remarks,
          };
        });

        const valid = rows.filter((r) => r.email);
        if (valid.length === 0) {
          toast.error("No valid rows found. Ensure Email / team_lead_email_id column is present.");
          return;
        }
        setParsedData(valid);
        toast.success(`Parsed ${valid.length} rows across ${new Set(valid.map((v) => v.domain || "Unassigned")).size} domain(s)!`);
      } catch {
        toast.error("Failed to parse file");
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const handleUploadParticipants = async () => {
    if (!hackathonId) return toast.error("Select a hackathon first");
    if (parsedData.length === 0) return toast.error("No data to upload");
    setUploading(true);
    try {
      const data = await fetchApi("/admin/bulk-upload", {
        method: "POST",
        body: JSON.stringify({ hackathon_id: hackathonId, participants: parsedData }),
      });
      toast.success(
        `Uploaded ${data.created || 0} entries (${data.teams_created || 0} new teams, ${data.domains_created || 0} new domains)!${
          data.errors?.length ? ` ${data.errors.length} errors.` : ""
        }`
      );
      if (data.errors?.length) console.warn("Bulk upload errors:", data.errors);
      qc.invalidateQueries({ queryKey: ["teams"] });
      qc.invalidateQueries({ queryKey: ["admin-teams"] });
      qc.invalidateQueries({ queryKey: ["organizer-teams"] });
      qc.invalidateQueries({ queryKey: ["all-admin-users"] });
      qc.invalidateQueries({ queryKey: ["domains"] });
      qc.invalidateQueries({ queryKey: ["join-requests"] });
      setParsedData([]);
      setFileName("");
      if (fileRef.current) fileRef.current.value = "";
    } catch (err: any) {
      toast.error(err.message || "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  const handleJuryFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setJuryFileName(file.name);

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const data = new Uint8Array(evt.target!.result as ArrayBuffer);
        const wb = XLSX.read(data, { type: "array" });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const json = XLSX.utils.sheet_to_json<Record<string, any>>(ws);

        const rows: ParsedJuryRow[] = json.map((row, idx) => {
          const jury_id = getCol(row, ["jury_id", "juryid", "jury_code", "id"]) || `JURY${String(idx + 1).padStart(3, "0")}`;
          const name = getCol(row, ["full_name", "name", "jury_name"]);
          const email = getCol(row, ["email", "email_id", "jury_email"]).toLowerCase();
          const password = getCol(row, ["password", "pass"]) || "Jury@2026";
          const phone = getCol(row, ["phone", "mobile", "mobile_number"]);
          const organization = getCol(row, ["organization_college", "organization", "college", "company"]);
          const domain = getCol(row, ["assigned_domain", "domain", "selected_domain", "track"]);
          const expertise = getCol(row, ["expertise_designation", "expertise", "designation", "role_expertise"]);
          const approvedStr = getCol(row, ["approved", "status"]).toLowerCase();
          const approved = !["no", "false", "0", "pending"].includes(approvedStr);

          return {
            jury_id,
            name: name || email.split("@")[0] || jury_id,
            email,
            password,
            phone,
            organization,
            domain,
            expertise,
            approved,
          };
        });

        const valid = rows.filter((r) => r.email);
        if (valid.length === 0) {
          toast.error("No valid jury rows found. Ensure Email column is present.");
          return;
        }
        setParsedJury(valid);
        toast.success(`Parsed ${valid.length} jury account(s)!`);
      } catch {
        toast.error("Failed to parse jury file");
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const handleUploadJury = async () => {
    if (parsedJury.length === 0) return toast.error("No jury data to upload");
    setUploadingJury(true);
    try {
      const data = await fetchApi("/admin/bulk-upload-jury", {
        method: "POST",
        body: JSON.stringify({
          hackathon_id: juryHackathonId || undefined,
          jury_members: parsedJury,
        }),
      });
      toast.success(
        `Jury Bulk Upload complete: ${data.created || 0} created, ${data.updated || 0} updated${
          data.domains_assigned ? `, ${data.domains_assigned} domain links assigned` : ""
        }!`
      );
      qc.invalidateQueries({ queryKey: ["all-admin-users"] });
      qc.invalidateQueries({ queryKey: ["approved-jury-users"] });
      qc.invalidateQueries({ queryKey: ["jury-assignments"] });
      qc.invalidateQueries({ queryKey: ["domains"] });
      setParsedJury([]);
      setJuryFileName("");
      if (juryFileRef.current) juryFileRef.current.value = "";
    } catch (err: any) {
      toast.error(err.message || "Jury upload failed");
    } finally {
      setUploadingJury(false);
    }
  };

  const handleReassign = async () => {
    if (!sourceHackathonId || !targetHackathonId) return toast.error("Select both hackathons");
    if (sourceHackathonId === targetHackathonId) return toast.error("Source and target must be different");
    setReassigning(true);
    try {
      const data = await fetchApi("/admin/reassign-participants", {
        method: "POST",
        body: JSON.stringify({ source_hackathon_id: sourceHackathonId, target_hackathon_id: targetHackathonId }),
      });
      toast.success(`Copied ${data.copiedTeams} teams and ${data.copiedMembers} members to target hackathon.`);
      qc.invalidateQueries({ queryKey: ["teams"] });
      qc.invalidateQueries({ queryKey: ["admin-teams"] });
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setReassigning(false);
    }
  };

  const downloadParticipantsSampleCsv = () => {
    const ws = XLSX.utils.aoa_to_sheet([
      [
        "team_id",
        "password",
        "team_name",
        "how_many_of_your_team",
        "team_lead_name",
        "team_lead_email_id",
        "team_lead_mobile_number",
        "college_or_organization_name",
        "selected_domain",
        "how_will_you_attend_the_hackathon",
        "gender",
        "city",
        "address",
        "state_name",
        "referred_by",
        "payment date",
        "CHECKIN",
        "COUNT",
        "REMARKS/ISSUES/CHANGES",
      ],
      [
        "MS26-001",
        "Team@1234",
        "Neural Sparks",
        "3 Members",
        "Aarav Sharma",
        "aarav.sharma@example.com",
        "919876543210",
        "PSCMR Engineering College",
        "AI & Automations",
        "Offline (PSCMR College premises)",
        "Male",
        "Vijayawada",
        "Kothapeta, Vijayawada",
        "Andhra Pradesh",
        "Dr. Ramesh",
        "01/12/2026 10:30:00",
        "",
        "",
        "",
      ],
      [
        "MS26-002",
        "Team@5678",
        "Team Spark",
        "2 Members",
        "Priya Nair",
        "priya.nair@example.com",
        "919123456789",
        "Vardhaman College of Engineering",
        "IoT & Robotics",
        "Offline (PSCMR College premises)",
        "Female",
        "Hyderabad",
        "Shamshabad, Hyderabad",
        "Telangana",
        "College Faculty",
        "01/12/2026 11:15:00",
        "",
        "",
        "",
      ],
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Participants");
    XLSX.writeFile(wb, "participants_sample.csv", { bookType: "csv" });
    toast.success("Downloaded participants_sample.csv");
  };

  const downloadJurySampleCsv = () => {
    const ws = XLSX.utils.aoa_to_sheet([
      [
        "Jury ID",
        "Full Name",
        "Email",
        "Password",
        "Phone",
        "Organization / College",
        "Assigned Domain",
        "Expertise / Designation",
        "Approved",
      ],
      [
        "JURY001",
        "Dr. Rajesh Kumar",
        "rajesh.jury@example.com",
        "Jury@1234",
        "9876543210",
        "Brainovision Solutions",
        "AI & Automations",
        "Principal AI Architect",
        "Yes",
      ],
      [
        "JURY002",
        "Ananya Verma",
        "ananya.jury@example.com",
        "Jury@5678",
        "9876501234",
        "IIT Hyderabad",
        "IoT & Robotics",
        "Embedded Systems Lead",
        "Yes",
      ],
      [
        "JURY003",
        "Vikram Reddy",
        "vikram.jury@example.com",
        "Jury@9012",
        "9988776655",
        "PSCMR Engineering College",
        "Open Domain",
        "Senior Engineering Manager",
        "Yes",
      ],
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Jury");
    XLSX.writeFile(wb, "jury_sample.csv", { bookType: "csv" });
    toast.success("Downloaded jury_sample.csv");
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex flex-wrap items-center justify-between gap-3"
        >
          <div>
            <h1 className="text-2xl font-bold">Bulk Upload Center</h1>
            <p className="text-muted-foreground text-sm">
              Import participants (domain-wise with college, city, address & state) and bulk-add Jury accounts with Jury ID & Password.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={downloadParticipantsSampleCsv} className="gap-2 rounded-xl text-xs">
              <Download className="h-4 w-4" /> Sample Participants CSV
            </Button>
            <Button variant="outline" onClick={downloadJurySampleCsv} className="gap-2 rounded-xl text-xs">
              <Download className="h-4 w-4" /> Sample Jury CSV
            </Button>
          </div>
        </motion.div>

        <Tabs defaultValue={initialTab}>
          <TabsList className="flex flex-wrap h-auto gap-1">
            <TabsTrigger value="upload">Participants Bulk Upload</TabsTrigger>
            <TabsTrigger value="jury">Jury Bulk Upload</TabsTrigger>
            <TabsTrigger value="reassign">Reassign Participants</TabsTrigger>
          </TabsList>

          {/* TAB 1: PARTICIPANTS BULK UPLOAD */}
          <TabsContent value="upload">
            <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }}>
              <Card className="glass-card">
                <CardContent className="space-y-4 p-4 sm:p-6">
                  <div className="space-y-2">
                    <Label>Target Hackathon *</Label>
                    <Select value={hackathonId} onValueChange={setHackathonId}>
                      <SelectTrigger className="bg-background/50 border-border/50 rounded-xl">
                        <SelectValue placeholder="Select hackathon" />
                      </SelectTrigger>
                      <SelectContent className="glass-card">
                        {(hackathons || []).map((h) => (
                          <SelectItem key={h.id} value={h.id}>{h.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label>Upload Participants CSV or Excel</Label>
                    <div
                      className="border-2 border-dashed border-border/50 rounded-xl p-6 sm:p-8 text-center cursor-pointer hover:border-primary/50 transition-colors"
                      onClick={() => fileRef.current?.click()}
                    >
                      <Upload className="h-8 w-8 text-muted-foreground mx-auto mb-2" />
                      <p className="text-sm font-medium">
                        {fileName || "Click to select CSV or Excel file (.csv, .xlsx, .xls)"}
                      </p>
                      <p className="text-xs text-muted-foreground mt-1">
                        Supports Team ID, Password, College/Org, City/Address, State, Mobile, Gender, Attendance Mode, Team Size, Selected Domain, Referred By & Payment Date.
                      </p>
                      <input ref={fileRef} type="file" accept=".csv,.xlsx,.xls" onChange={handleParticipantFile} className="hidden" />
                    </div>
                  </div>

                  {parsedData.length > 0 && (
                    <div className="space-y-4">
                      {/* Domain-Wise Auto-Breakdown */}
                      <div className="p-3.5 rounded-xl bg-primary/5 border border-primary/20 space-y-2">
                        <p className="text-xs font-semibold text-primary flex items-center gap-1.5">
                          <Layers className="h-3.5 w-3.5" />
                          Domain-Wise Automatic Grouping ({parsedData.length} rows)
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {participantDomainSummary.map(([domName, counts]) => (
                            <Badge key={domName} variant="outline" className="bg-background/60 border-primary/30 text-xs py-1 px-2.5">
                              {domName}: <strong className="ml-1">{counts.teams} teams</strong>
                              <span className="ml-1 text-muted-foreground">({counts.members} members)</span>
                            </Badge>
                          ))}
                        </div>
                      </div>

                      {/* Preview Table (scrollable) */}
                      <div className="max-h-72 overflow-auto rounded-xl border border-border/50">
                        <table className="w-full text-xs">
                          <thead className="bg-secondary/50 sticky top-0">
                            <tr>
                              <th className="text-left p-2">#</th>
                              <th className="text-left p-2">Team ID</th>
                              <th className="text-left p-2">Team & Size</th>
                              <th className="text-left p-2">Lead / Participant</th>
                              <th className="text-left p-2">Password</th>
                              <th className="text-left p-2">Domain</th>
                              <th className="text-left p-2">College / Org</th>
                              <th className="text-left p-2">City / Address / State</th>
                              <th className="text-left p-2">Mode & Referral</th>
                            </tr>
                          </thead>
                          <tbody>
                            {parsedData.slice(0, 50).map((row, i) => (
                              <tr key={i} className="border-t border-border/30">
                                <td className="p-2 text-muted-foreground">{i + 1}</td>
                                <td className="p-2 font-mono font-semibold text-primary">
                                  {row.team_id || <span className="text-muted-foreground font-normal">—</span>}
                                </td>
                                <td className="p-2">
                                  <p className="font-medium">{row.team}</p>
                                  <p className="text-[10px] text-muted-foreground">{row.team_size} member(s)</p>
                                </td>
                                <td className="p-2">
                                  <p className="font-medium">{row.name}</p>
                                  <p className="text-[10px] text-muted-foreground">{row.email}</p>
                                  {row.phone && <p className="text-[10px] text-muted-foreground">{row.phone}</p>}
                                </td>
                                <td className="p-2 font-mono text-[11px]">
                                  {row.password || <span className="text-muted-foreground">Default</span>}
                                </td>
                                <td className="p-2">
                                  <Badge variant="outline" className="text-[10px]">{row.domain || "Unassigned"}</Badge>
                                </td>
                                <td className="p-2 max-w-[180px] truncate">{row.college_name || "—"}</td>
                                <td className="p-2">
                                  {[row.city, row.address, row.state_name].filter(Boolean).join(", ") || "—"}
                                </td>
                                <td className="p-2">
                                  <p>{row.attendance_mode || "—"}</p>
                                  {row.referred_by && <p className="text-[10px] text-muted-foreground">Ref: {row.referred_by}</p>}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                        {parsedData.length > 50 && (
                          <p className="text-xs text-muted-foreground p-2 text-center">
                            Showing first 50 of {parsedData.length} rows
                          </p>
                        )}
                      </div>

                      <div className="flex items-start gap-2 p-3 rounded-xl bg-info/10 border border-info/20">
                        <AlertCircle className="h-4 w-4 text-info mt-0.5 shrink-0" />
                        <p className="text-xs text-muted-foreground">
                          Missing domains are created automatically with default evaluation criteria. Any Team ID and Password entered in the CSV are saved to the database so teams can immediately log in using their Team ID (or Email) + Password.
                        </p>
                      </div>

                      <Button
                        onClick={handleUploadParticipants}
                        disabled={uploading}
                        className="w-full bg-gradient-to-r from-primary to-neon-blue hover:opacity-90 text-primary-foreground rounded-xl gap-2"
                      >
                        <Users className="h-4 w-4" />
                        {uploading ? "Processing..." : `Upload ${parsedData.length} Participants & Create Domain Teams`}
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            </motion.div>
          </TabsContent>

          {/* TAB 2: BULK UPLOAD JURY */}
          <TabsContent value="jury">
            <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }}>
              <Card className="glass-card border-primary/25">
                <CardHeader className="flex flex-wrap flex-row items-center justify-between gap-2">
                  <div>
                    <CardTitle className="text-lg flex items-center gap-2">
                      <ShieldCheck className="h-5 w-5 text-primary" />
                      Bulk Upload Jury Accounts (with Jury ID & Password)
                    </CardTitle>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Creates approved Jury accounts with custom Jury IDs & Passwords, and optionally links them to Domains in a selected hackathon.
                    </p>
                  </div>
                  <Button variant="outline" size="sm" onClick={downloadJurySampleCsv} className="rounded-xl gap-1.5 text-xs">
                    <Download className="h-3.5 w-3.5" /> Download Sample Jury CSV
                  </Button>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-2">
                    <Label>Hackathon for Domain Auto-Assignment (Optional)</Label>
                    <Select value={juryHackathonId} onValueChange={setJuryHackathonId}>
                      <SelectTrigger className="bg-background/50 border-border/50 rounded-xl">
                        <SelectValue placeholder="Optional: Select hackathon to auto-assign domains" />
                      </SelectTrigger>
                      <SelectContent className="glass-card">
                        {(hackathons || []).map((h) => (
                          <SelectItem key={h.id} value={h.id}>{h.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label>Upload Jury CSV or Excel</Label>
                    <div
                      className="border-2 border-dashed border-border/50 rounded-xl p-6 sm:p-8 text-center cursor-pointer hover:border-primary/50 transition-colors"
                      onClick={() => juryFileRef.current?.click()}
                    >
                      <Upload className="h-8 w-8 text-muted-foreground mx-auto mb-2" />
                      <p className="text-sm font-medium">
                        {juryFileName || "Click to select Jury CSV or Excel file"}
                      </p>
                      <p className="text-xs text-muted-foreground mt-1">
                        Columns: Jury ID, Full Name, Email, Password, Phone, Organization / College, Assigned Domain, Expertise, Approved
                      </p>
                      <input ref={juryFileRef} type="file" accept=".csv,.xlsx,.xls" onChange={handleJuryFile} className="hidden" />
                    </div>
                  </div>

                  {parsedJury.length > 0 && (
                    <div className="space-y-4">
                      <div className="flex flex-wrap gap-2">
                        {juryDomainSummary.map(([dom, cnt]) => (
                          <Badge key={dom} variant="outline" className="bg-primary/10 border-primary/30 text-xs">
                            {dom}: {cnt} jury
                          </Badge>
                        ))}
                      </div>

                      <div className="max-h-72 overflow-auto rounded-xl border border-border/50">
                        <table className="w-full text-xs">
                          <thead className="bg-secondary/50 sticky top-0">
                            <tr>
                              <th className="text-left p-2">Jury ID</th>
                              <th className="text-left p-2">Full Name</th>
                              <th className="text-left p-2">Email</th>
                              <th className="text-left p-2">Password</th>
                              <th className="text-left p-2">Domain</th>
                              <th className="text-left p-2">Organization</th>
                              <th className="text-left p-2">Status</th>
                            </tr>
                          </thead>
                          <tbody>
                            {parsedJury.map((j, idx) => (
                              <tr key={idx} className="border-t border-border/30">
                                <td className="p-2 font-mono font-semibold text-primary">{j.jury_id}</td>
                                <td className="p-2 font-medium">{j.name}</td>
                                <td className="p-2 text-muted-foreground">{j.email}</td>
                                <td className="p-2 font-mono">{j.password}</td>
                                <td className="p-2">{j.domain || "—"}</td>
                                <td className="p-2">{j.organization || "—"}</td>
                                <td className="p-2">
                                  <Badge variant="outline" className="text-[10px]">
                                    {j.approved ? "Approved" : "Pending"}
                                  </Badge>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      <Button
                        onClick={handleUploadJury}
                        disabled={uploadingJury}
                        className="w-full bg-gradient-to-r from-primary to-neon-blue hover:opacity-90 text-primary-foreground rounded-xl gap-2"
                      >
                        <ShieldCheck className="h-4 w-4" />
                        {uploadingJury ? "Creating Jury Accounts..." : `Upload ${parsedJury.length} Jury Member(s)`}
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            </motion.div>
          </TabsContent>

          {/* TAB 3: REASSIGN PARTICIPANTS */}
          <TabsContent value="reassign">
            <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }}>
              <Card className="glass-card">
                <CardHeader>
                  <CardTitle className="text-lg flex items-center gap-2">
                    <RefreshCw className="h-5 w-5 text-primary" />
                    Reassign Participants
                  </CardTitle>
                  <p className="text-sm text-muted-foreground">Copy teams and their members from a previous hackathon to a new one.</p>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label>Source Hackathon</Label>
                      <Select value={sourceHackathonId} onValueChange={setSourceHackathonId}>
                        <SelectTrigger className="bg-background/50 border-border/50">
                          <SelectValue placeholder="Copy from..." />
                        </SelectTrigger>
                        <SelectContent className="glass-card">
                          {(hackathons || []).map((h) => (
                            <SelectItem key={h.id} value={h.id}>{h.name}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label>Target Hackathon</Label>
                      <Select value={targetHackathonId} onValueChange={setTargetHackathonId}>
                        <SelectTrigger className="bg-background/50 border-border/50">
                          <SelectValue placeholder="Copy to..." />
                        </SelectTrigger>
                        <SelectContent className="glass-card">
                          {(hackathons || []).filter((h) => h.id !== sourceHackathonId).map((h) => (
                            <SelectItem key={h.id} value={h.id}>{h.name}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="flex items-start gap-2 p-3 rounded-xl bg-info/10 border border-info/20">
                    <AlertCircle className="h-4 w-4 text-info mt-0.5 shrink-0" />
                    <p className="text-xs text-muted-foreground">
                      This will create new teams in the target hackathon with the same names, domains, and members as the source. Existing teams in the target won't be affected.
                    </p>
                  </div>

                  <Button
                    onClick={handleReassign}
                    disabled={reassigning || !sourceHackathonId || !targetHackathonId}
                    className="w-full bg-gradient-to-r from-primary to-neon-blue hover:opacity-90 text-primary-foreground rounded-xl gap-2"
                  >
                    <RefreshCw className={`h-4 w-4 ${reassigning ? "animate-spin" : ""}`} />
                    {reassigning ? "Copying..." : "Copy Participants"}
                  </Button>
                </CardContent>
              </Card>
            </motion.div>
          </TabsContent>
        </Tabs>
      </div>
    </DashboardLayout>
  );
}
