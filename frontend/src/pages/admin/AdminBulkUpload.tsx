import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Upload, Download, Users, AlertCircle, RefreshCw } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { motion } from "framer-motion";
import { useState, useRef } from "react";
import { useHackathons } from "@/hooks/useData";
import { fetchApi } from "@/integrations/api";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import * as XLSX from "xlsx";

interface ParsedRow {
  name: string;
  email: string;
  team: string;
  domain: string;
}

export default function AdminBulkUpload() {
  const qc = useQueryClient();
  const { data: hackathons } = useHackathons();
  const [hackathonId, setHackathonId] = useState("");
  const [parsedData, setParsedData] = useState<ParsedRow[]>([]);
  const [uploading, setUploading] = useState(false);
  const [fileName, setFileName] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  // Reassignment state
  const [sourceHackathonId, setSourceHackathonId] = useState("");
  const [targetHackathonId, setTargetHackathonId] = useState("");
  const [reassigning, setReassigning] = useState(false);

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const data = new Uint8Array(evt.target!.result as ArrayBuffer);
        const wb = XLSX.read(data, { type: "array" });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const json = XLSX.utils.sheet_to_json<any>(ws);

        const rows: ParsedRow[] = json.map((row: any) => ({
          name: (row.Name || row.name || row.FullName || row.full_name || "").toString().trim(),
          email: (row.Email || row.email || row.EMAIL || "").toString().trim().toLowerCase(),
          team: (row.Team || row.team || row.TeamName || row.team_name || "").toString().trim(),
          domain: (row.Domain || row.domain || row.Track || row.track || "").toString().trim(),
        }));

        const valid = rows.filter((r) => r.name && r.email);
        if (valid.length === 0) {
          toast.error("No valid rows found. Ensure columns: Name, Email, Team, Domain");
          return;
        }
        setParsedData(valid);
        toast.success(`Parsed ${valid.length} participants`);
      } catch {
        toast.error("Failed to parse file");
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const handleUpload = async () => {
    if (!hackathonId) return toast.error('Select a hackathon first');
    if (parsedData.length === 0) return toast.error('No data to upload');
    setUploading(true);
    try {
      const data = await fetchApi('/admin/bulk-upload', {
        method: 'POST',
        body: JSON.stringify({ hackathon_id: hackathonId, participants: parsedData }),
      });
      toast.success(`Successfully processed ${data.created || 0} participants.${data.errors?.length ? ` ${data.errors.length} errors.` : ''}`);
      if (data.errors?.length) console.warn('Bulk upload errors:', data.errors);
      qc.invalidateQueries({ queryKey: ["teams"] });
      qc.invalidateQueries({ queryKey: ["admin-teams"] });
      qc.invalidateQueries({ queryKey: ["all-admin-users"] });
      qc.invalidateQueries({ queryKey: ["domains"] });
      qc.invalidateQueries({ queryKey: ["join-requests"] });
      setParsedData([]);
      setFileName('');
      if (fileRef.current) fileRef.current.value = '';
    } catch (err: any) {
      toast.error(err.message || 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const handleReassign = async () => {
    if (!sourceHackathonId || !targetHackathonId) return toast.error('Select both hackathons');
    if (sourceHackathonId === targetHackathonId) return toast.error('Source and target must be different');
    setReassigning(true);
    try {
      const data = await fetchApi('/admin/reassign-participants', {
        method: 'POST',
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

  const downloadTemplate = () => {
    const ws = XLSX.utils.aoa_to_sheet([
      ["Name", "Email", "Team", "Domain"],
      ["John Doe", "john@example.com", "Team Alpha", "AI/ML"],
      ["Jane Smith", "jane@example.com", "Team Alpha", "AI/ML"],
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Participants");
    XLSX.writeFile(wb, "participants_template.xlsx");
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">Participants</h1>
            <p className="text-muted-foreground text-sm">Bulk upload or reassign participants between hackathons.</p>
          </div>
          <Button variant="outline" onClick={downloadTemplate} className="gap-2 rounded-xl">
            <Download className="h-4 w-4" /> Download Template
          </Button>
        </motion.div>

        <Tabs defaultValue="upload">
          <TabsList className="w-full sm:w-auto grid grid-cols-2 sm:inline-flex h-auto">
            <TabsTrigger value="upload">Bulk Upload</TabsTrigger>
            <TabsTrigger value="reassign">Reassign Participants</TabsTrigger>
          </TabsList>

          <TabsContent value="upload">
            <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }}>
              <Card className="glass-card">
                <CardContent className="space-y-4 p-4 sm:p-6">
                  <div className="space-y-2">
                    <Label>Hackathon</Label>
                    <Select value={hackathonId} onValueChange={setHackathonId}>
                      <SelectTrigger className="bg-background/50 border-border/50">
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
                    <Label>Upload File (CSV or Excel)</Label>
                    <div
                      className="border-2 border-dashed border-border/50 rounded-xl p-8 text-center cursor-pointer hover:border-primary/50 transition-colors"
                      onClick={() => fileRef.current?.click()}
                    >
                      <Upload className="h-8 w-8 text-muted-foreground mx-auto mb-2" />
                      <p className="text-sm text-muted-foreground">
                        {fileName || "Click to select CSV or Excel file"}
                      </p>
                      <input ref={fileRef} type="file" accept=".csv,.xlsx,.xls" onChange={handleFile} className="hidden" />
                    </div>
                  </div>

                  {parsedData.length > 0 && (
                    <div className="space-y-3">
                      <div className="flex items-center gap-2">
                        <Users className="h-4 w-4 text-primary" />
                        <span className="text-sm font-medium">{parsedData.length} participants parsed</span>
                      </div>
                      <div className="max-h-60 overflow-auto rounded-xl border border-border/50">
                        <table className="w-full text-sm">
                          <thead className="bg-secondary/50 sticky top-0">
                            <tr>
                              <th className="text-left p-2">#</th>
                              <th className="text-left p-2">Name</th>
                              <th className="text-left p-2">Email</th>
                              <th className="text-left p-2">Team</th>
                              <th className="text-left p-2">Domain</th>
                            </tr>
                          </thead>
                          <tbody>
                            {parsedData.slice(0, 50).map((row, i) => (
                              <tr key={i} className="border-t border-border/30">
                                <td className="p-2 text-muted-foreground">{i + 1}</td>
                                <td className="p-2">{row.name}</td>
                                <td className="p-2 text-muted-foreground">{row.email}</td>
                                <td className="p-2">{row.team}</td>
                                <td className="p-2">{row.domain}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                        {parsedData.length > 50 && (
                          <p className="text-xs text-muted-foreground p-2 text-center">Showing first 50 of {parsedData.length}</p>
                        )}
                      </div>

                      <div className="flex items-start gap-2 p-3 rounded-xl bg-info/10 border border-info/20">
                        <AlertCircle className="h-4 w-4 text-info mt-0.5 shrink-0" />
                        <p className="text-xs text-muted-foreground">
                          Accounts will be created for new emails with a default password. Existing users will be assigned to teams. Teams and domains will be auto-created if they don't exist.
                        </p>
                      </div>

                      <Button
                        onClick={handleUpload}
                        disabled={uploading}
                        className="w-full bg-gradient-to-r from-primary to-neon-blue hover:opacity-90 text-primary-foreground rounded-xl gap-2"
                      >
                        {uploading ? "Processing..." : `Upload ${parsedData.length} Participants`}
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            </motion.div>
          </TabsContent>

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
