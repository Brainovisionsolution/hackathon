import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { motion } from "framer-motion";
import { useHackathons, useUpdateHackathon } from "@/hooks/useData";
import { useState, useEffect } from "react";
import { toast } from "sonner";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, Trash2, MessageSquare, FileDown, Upload } from "lucide-react";
import { API_URL } from "@/integrations/api";

interface ResourceItem {
  title: string;
  url: string;
  description?: string;
}

export default function AdminSettings() {
  const { data: hackathons } = useHackathons();
  const updateHackathon = useUpdateHackathon();
  const [selectedId, setSelectedId] = useState<string>("");
  const hackathon = hackathons?.find((h) => h.id === (selectedId || hackathons?.[0]?.id));

  const [winnerCount, setWinnerCount] = useState(3);
  const [timerEnabled, setTimerEnabled] = useState(true);
  const [leaderboardPublished, setLeaderboardPublished] = useState(false);
  const [marksVisible, setMarksVisible] = useState(false);
  const [resultsLocked, setResultsLocked] = useState(false);
  const [feedbackVisible, setFeedbackVisible] = useState(true);
  const [phaseScoresVisible, setPhaseScoresVisible] = useState(false);
  const [foodTokensEnabled, setFoodTokensEnabled] = useState(false);
  const [communicationLabel, setCommunicationLabel] = useState("Join Hackathon Discord");
  const [communicationUrl, setCommunicationUrl] = useState("");
  const [resources, setResources] = useState<ResourceItem[]>([]);

  useEffect(() => {
    if (hackathon) {
      setWinnerCount(hackathon.winner_count);
      setTimerEnabled(Boolean(hackathon.timer_enabled));
      setLeaderboardPublished(Boolean(hackathon.leaderboard_published));
      setMarksVisible(Boolean((hackathon as any).marks_visible ?? false));
      setResultsLocked(Boolean(hackathon.results_locked ?? false));
      setFeedbackVisible(Boolean((hackathon as any).feedback_visible ?? true));
      setPhaseScoresVisible(Boolean((hackathon as any).phase_scores_visible ?? false));
      setFoodTokensEnabled(Boolean((hackathon as any).food_tokens_enabled ?? false));
      setCommunicationLabel((hackathon as any).communication_label || "Join Hackathon Discord");
      setCommunicationUrl((hackathon as any).communication_url || "");
      try {
        const parsed = (hackathon as any).resources_json ? JSON.parse((hackathon as any).resources_json) : [];
        setResources(Array.isArray(parsed) ? parsed : []);
      } catch {
        setResources([]);
      }
    }
  }, [hackathon]);

  const handleResourceFileUpload = async (idx: number, file: File) => {
    try {
      const formData = new FormData();
      formData.append("file", file);
      const token = localStorage.getItem("access_token");
      const res = await fetch(`${API_URL}/storage/upload`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: formData,
      });
      if (!res.ok) throw new Error("Upload failed");
      const data = await res.json();
      setResources((prev) =>
        prev.map((r, i) => (i === idx ? { ...r, url: data.url, title: r.title || file.name } : r))
      );
      toast.success(`Uploaded ${file.name}`);
    } catch (err: any) {
      toast.error(err.message || "Failed to upload resource");
    }
  };

  const handleSave = async () => {
    if (!hackathon) return;
    try {
      await updateHackathon.mutateAsync({
        id: hackathon.id,
        winner_count: winnerCount,
        timer_enabled: timerEnabled,
        leaderboard_published: leaderboardPublished,
        marks_visible: marksVisible,
        results_locked: resultsLocked,
        feedback_visible: feedbackVisible,
        phase_scores_visible: phaseScoresVisible,
        food_tokens_enabled: foodTokensEnabled,
        communication_label: communicationLabel.trim() || "Join Hackathon Discord",
        communication_url: communicationUrl.trim() || null,
        resources_json: JSON.stringify(resources.filter((r) => r.title.trim() && r.url.trim())),
      });
      toast.success("Settings saved! ✅");
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6 max-w-3xl">
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
          <h1 className="text-2xl font-bold">Settings</h1>
          <p className="text-muted-foreground text-sm">Configure hackathon visibility, communication channels, and resource downloads.</p>
        </motion.div>

        {hackathons && hackathons.length > 1 && (
          <Select value={selectedId || hackathons[0]?.id} onValueChange={setSelectedId}>
            <SelectTrigger className="w-full sm:w-64 bg-background/50 border-border/50 rounded-xl">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="glass-card">
              {hackathons.map((h) => (
                <SelectItem key={h.id} value={h.id}>{h.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        {!hackathon ? (
          <Card className="glass-card p-8 text-center">
            <p className="text-muted-foreground">Create a hackathon first to configure settings.</p>
          </Card>
        ) : (
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }} className="space-y-6">
            <Card className="glass-card">
              <CardHeader>
                <CardTitle className="text-lg">{hackathon.name} — Controls & Visibility</CardTitle>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="space-y-2">
                  <Label>Number of Winners</Label>
                  <Input type="number" value={winnerCount} onChange={(e) => setWinnerCount(Number(e.target.value))} min={1} max={20} className="bg-background/50 border-border/50 w-32" />
                </div>
                <div className="flex items-center justify-between">
                  <div>
                    <Label>Enable Global Timer</Label>
                    <p className="text-xs text-muted-foreground">Show master countdown</p>
                  </div>
                  <Switch checked={timerEnabled} onCheckedChange={setTimerEnabled} />
                </div>
                <div className="flex items-center justify-between">
                  <div>
                    <Label>Public Leaderboard</Label>
                    <p className="text-xs text-muted-foreground">Allow students to see rankings</p>
                  </div>
                  <Switch checked={leaderboardPublished} onCheckedChange={setLeaderboardPublished} />
                </div>
                <div className="flex items-center justify-between">
                  <div>
                    <Label>Show Marks to Students</Label>
                    <p className="text-xs text-muted-foreground">Let participants see their scores</p>
                  </div>
                  <Switch checked={marksVisible} onCheckedChange={setMarksVisible} />
                </div>
                <div className="flex items-center justify-between">
                  <div>
                    <Label>Lock Results</Label>
                    <p className="text-xs text-muted-foreground">Prevent jury from submitting new evaluations</p>
                  </div>
                  <Switch checked={resultsLocked} onCheckedChange={setResultsLocked} />
                </div>
                <div className="flex items-center justify-between">
                  <div>
                    <Label>Show Feedback to Students</Label>
                    <p className="text-xs text-muted-foreground">Let students see jury feedback on submissions</p>
                  </div>
                  <Switch checked={feedbackVisible} onCheckedChange={setFeedbackVisible} />
                </div>
                <div className="flex items-center justify-between">
                  <div>
                    <Label>Show Phase-wise Scores</Label>
                    <p className="text-xs text-muted-foreground">Display per-phase score breakdown on leaderboard</p>
                  </div>
                  <Switch checked={phaseScoresVisible} onCheckedChange={setPhaseScoresVisible} />
                </div>
                <div className="flex items-center justify-between">
                  <div>
                    <Label>Enable Food Token & QR System</Label>
                    <p className="text-xs text-muted-foreground">Generate meal QR tokens for checked-in participants</p>
                  </div>
                  <Switch checked={foodTokensEnabled} onCheckedChange={setFoodTokensEnabled} />
                </div>
              </CardContent>
            </Card>

            {/* Communication Channel (Discord / Slack / WhatsApp) */}
            <Card className="glass-card">
              <CardHeader>
                <CardTitle className="text-lg flex items-center gap-2">
                  <MessageSquare className="h-5 w-5 text-primary" />
                  Communication Channel (Students, Jury & Admin)
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Channel Button Label</Label>
                    <Input
                      value={communicationLabel}
                      onChange={(e) => setCommunicationLabel(e.target.value)}
                      placeholder="e.g. Join Hackathon Discord"
                      className="bg-background/50 border-border/50 rounded-xl"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Discord / Community Invite URL</Label>
                    <Input
                      type="url"
                      value={communicationUrl}
                      onChange={(e) => setCommunicationUrl(e.target.value)}
                      placeholder="https://discord.gg/..."
                      className="bg-background/50 border-border/50 rounded-xl"
                    />
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Important Downloads & Resources */}
            <Card className="glass-card">
              <CardHeader className="flex flex-row items-center justify-between">
                <CardTitle className="text-lg flex items-center gap-2">
                  <FileDown className="h-5 w-5 text-primary" />
                  Important Info & Resource Downloads
                </CardTitle>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setResources([...resources, { title: "", url: "", description: "" }])}
                  className="rounded-xl gap-1"
                >
                  <Plus className="h-4 w-4" /> Add Resource
                </Button>
              </CardHeader>
              <CardContent className="space-y-3">
                {resources.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No resource links or files added yet. Add rulebooks, PPT templates, or datasets for participants & jury.</p>
                ) : (
                  resources.map((res, idx) => (
                    <div key={idx} className="p-3 rounded-xl bg-background/40 border border-border/40 space-y-2">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <Input
                          value={res.title}
                          onChange={(e) => setResources(resources.map((r, i) => (i === idx ? { ...r, title: e.target.value } : r)))}
                          placeholder="Resource Title (e.g. Rulebook PDF)"
                          className="h-9 bg-background/60 text-sm"
                        />
                        <div className="flex gap-2">
                          <Input
                            value={res.url}
                            onChange={(e) => setResources(resources.map((r, i) => (i === idx ? { ...r, url: e.target.value } : r)))}
                            placeholder="https://... or upload file"
                            className="h-9 bg-background/60 text-sm flex-1"
                          />
                          <label className="cursor-pointer inline-flex items-center px-3 h-9 rounded-lg border border-border/50 bg-background/60 hover:bg-accent text-xs gap-1 shrink-0">
                            <Upload className="h-3.5 w-3.5" /> File
                            <input
                              type="file"
                              className="hidden"
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                if (f) handleResourceFileUpload(idx, f);
                              }}
                            />
                          </label>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-9 w-9 text-destructive shrink-0"
                            onClick={() => setResources(resources.filter((_, i) => i !== idx))}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                      <Input
                        value={res.description || ""}
                        onChange={(e) => setResources(resources.map((r, i) => (i === idx ? { ...r, description: e.target.value } : r)))}
                        placeholder="Short note (optional)"
                        className="h-8 bg-background/50 text-xs"
                      />
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Button onClick={handleSave} disabled={updateHackathon.isPending} className="bg-gradient-to-r from-primary to-neon-blue hover:opacity-90 text-primary-foreground rounded-xl">
              {updateHackathon.isPending ? "Saving..." : "Save Settings"}
            </Button>
          </motion.div>
        )}
      </div>
    </DashboardLayout>
  );
}
