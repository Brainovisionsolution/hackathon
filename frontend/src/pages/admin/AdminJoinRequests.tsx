import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Check, X, UserPlus, Filter, Building2, Wand2 } from "lucide-react";
import { motion } from "framer-motion";
import { useJoinRequests, useUpdateJoinRequest, useHackathons, useCollegeInquiries, useUpdateCollegeInquiry } from "@/hooks/useData";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { useState } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export default function AdminJoinRequests() {
  const navigate = useNavigate();
  const [hackathonFilter, setHackathonFilter] = useState<string>("all");
  const { data: hackathons } = useHackathons();
  const { data: requests, isLoading } = useJoinRequests(hackathonFilter !== "all" ? hackathonFilter : undefined);
  const { data: collegeInquiries, isLoading: loadingInquiries } = useCollegeInquiries();
  const updateRequest = useUpdateJoinRequest();
  const updateInquiry = useUpdateCollegeInquiry();

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [rejectDialogOpen, setRejectDialogOpen] = useState(false);
  const [rejectingIds, setRejectingIds] = useState<string[]>([]);
  const [rejectionReason, setRejectionReason] = useState("");
  const [processing, setProcessing] = useState(false);

  const pendingRequests = requests?.filter((r: any) => r.status === "pending") || [];

  const handleAction = async (id: string, status: "approved" | "rejected", reason?: string) => {
    try {
      await updateRequest.mutateAsync({ id, status, rejection_reason: reason });
      toast.success(`Request ${status}`);
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleBulkApprove = async () => {
    if (selected.size === 0) return;
    setProcessing(true);
    try {
      const promises = Array.from(selected).map((id) =>
        updateRequest.mutateAsync({ id, status: "approved" })
      );
      await Promise.all(promises);
      toast.success(`${selected.size} request(s) approved`);
      setSelected(new Set());
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setProcessing(false);
    }
  };

  const openBulkReject = () => {
    if (selected.size === 0) return;
    setRejectingIds(Array.from(selected));
    setRejectionReason("");
    setRejectDialogOpen(true);
  };

  const openSingleReject = (id: string) => {
    setRejectingIds([id]);
    setRejectionReason("");
    setRejectDialogOpen(true);
  };

  const confirmReject = async () => {
    setProcessing(true);
    try {
      const promises = rejectingIds.map((id) =>
        updateRequest.mutateAsync({
          id,
          status: "rejected",
          rejection_reason: rejectionReason.trim() || undefined,
        })
      );
      await Promise.all(promises);
      toast.success(`${rejectingIds.length} request(s) rejected`);
      setSelected(new Set());
      setRejectDialogOpen(false);
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setProcessing(false);
    }
  };

  const toggleSelect = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    if (selected.size === pendingRequests.length) {
      setSelected(new Set());
    } else {
      setSelected(new Set(pendingRequests.map((r: any) => r.id)));
    }
  };

  const statusClass = (s: string) =>
    s === "approved" ? "status-completed" : s === "rejected" ? "bg-destructive/20 text-destructive border-destructive/30" : "status-pending";

  const pendingInquiriesCount = (collegeInquiries || []).filter((c: any) => c.status === "pending").length;

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
          <h1 className="text-2xl font-bold">Join & Hosting Requests</h1>
          <p className="text-muted-foreground text-sm">Approve student requests to join hackathons or review college requests to conduct new events.</p>
        </motion.div>

        <Tabs defaultValue="students" className="space-y-4">
          <TabsList className="w-full sm:w-auto grid grid-cols-2 sm:inline-flex h-auto">
            <TabsTrigger value="students" className="text-xs sm:text-sm py-2">Student Requests ({pendingRequests.length})</TabsTrigger>
            <TabsTrigger value="colleges" className="text-xs sm:text-sm py-2">College Requests ({pendingInquiriesCount})</TabsTrigger>
          </TabsList>

          <TabsContent value="students" className="space-y-4">

        {/* Filters & Bulk Actions */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <Filter className="h-4 w-4 text-muted-foreground" />
            <Select value={hackathonFilter} onValueChange={setHackathonFilter}>
              <SelectTrigger className="w-full sm:w-[200px] bg-background/50 border-border/50">
                <SelectValue placeholder="All Hackathons" />
              </SelectTrigger>
              <SelectContent className="glass-card">
                <SelectItem value="all">All Hackathons</SelectItem>
                {(hackathons || []).map((h: any) => (
                  <SelectItem key={h.id} value={h.id}>{h.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {selected.size > 0 && (
            <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="flex items-center gap-2">
              <Badge variant="outline" className="status-pending">{selected.size} selected</Badge>
              <Button size="sm" variant="outline" className="h-8 text-success border-success/30 hover:bg-success/20 gap-1" onClick={handleBulkApprove} disabled={processing}>
                <Check className="h-3 w-3" /> Approve All
              </Button>
              <Button size="sm" variant="outline" className="h-8 text-destructive border-destructive/30 hover:bg-destructive/20 gap-1" onClick={openBulkReject} disabled={processing}>
                <X className="h-3 w-3" /> Reject All
              </Button>
            </motion.div>
          )}
        </div>

        {/* Select All for pending */}
        {pendingRequests.length > 0 && (
          <div className="flex items-center gap-2 px-1">
            <Checkbox
              checked={selected.size === pendingRequests.length && pendingRequests.length > 0}
              onCheckedChange={toggleAll}
            />
            <span className="text-sm text-muted-foreground">Select all pending ({pendingRequests.length})</span>
          </div>
        )}

        {isLoading ? (
          <div className="flex justify-center py-12">
            <div className="h-8 w-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
          </div>
        ) : !requests || requests.length === 0 ? (
          <Card className="glass-card p-8 text-center">
            <p className="text-muted-foreground">No join requests yet.</p>
          </Card>
        ) : (
          <div className="space-y-3">
            {requests.map((req: any, i: number) => (
              <motion.div key={req.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }}>
                <Card className="glass-card-hover">
                  <CardContent className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 sm:p-5">
                    <div className="flex items-center gap-4">
                      {req.status === "pending" && (
                        <Checkbox
                          checked={selected.has(req.id)}
                          onCheckedChange={() => toggleSelect(req.id)}
                        />
                      )}
                      <UserPlus className="h-5 w-5 text-primary" />
                      <div>
                        <p className="font-semibold">{req.full_name || "Unknown"}</p>
                        <p className="text-sm text-muted-foreground">{req.email}</p>
                        <p className="text-xs text-muted-foreground mt-1">{req.hackathon_name || "—"} • {new Date(req.created_at).toLocaleDateString()}</p>
                        {req.team_name && (
                          <div className="mt-2">
                            <Badge variant="outline" className="bg-primary/10 text-primary border-primary/20 text-[10px]">Team: {req.team_name}</Badge>
                          </div>
                        )}
                        {req.status === "rejected" && req.rejection_reason && (
                          <p className="text-xs text-destructive mt-1">Reason: {req.rejection_reason}</p>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant="outline" className={statusClass(req.status)}>{req.status}</Badge>
                      {req.status === "pending" && (
                        <>
                          <Button size="sm" variant="outline" className="h-8 w-8 p-0 text-success border-success/30 hover:bg-success/20" onClick={() => handleAction(req.id, "approved")}>
                            <Check className="h-4 w-4" />
                          </Button>
                          <Button size="sm" variant="outline" className="h-8 w-8 p-0 text-destructive border-destructive/30 hover:bg-destructive/20" onClick={() => openSingleReject(req.id)}>
                            <X className="h-4 w-4" />
                          </Button>
                        </>
                      )}
                    </div>
                  </CardContent>
                </Card>
              </motion.div>
            ))}
          </div>
        )}
          </TabsContent>

          <TabsContent value="colleges" className="space-y-3">
            {loadingInquiries ? (
              <div className="flex justify-center py-12">
                <div className="h-8 w-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
              </div>
            ) : !collegeInquiries || collegeInquiries.length === 0 ? (
              <Card className="glass-card p-8 text-center">
                <p className="text-muted-foreground">No college hosting requests yet.</p>
              </Card>
            ) : (
              collegeInquiries.map((inq: any) => (
                <Card key={inq.id} className="glass-card-hover">
                  <CardContent className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="flex items-start gap-3">
                      <Building2 className="h-5 w-5 text-primary mt-1 shrink-0" />
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="font-semibold">{inq.proposed_title}</p>
                          <Badge variant="outline" className={statusClass(inq.status)}>{inq.status}</Badge>
                        </div>
                        <p className="text-sm text-muted-foreground">
                          {inq.college_name} • Coordinator: {inq.contact_name} ({inq.email}{inq.phone ? `, ${inq.phone}` : ""})
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Expected: {inq.expected_participants || 100} participants
                          {inq.preferred_date ? ` • Preferred Date: ${new Date(inq.preferred_date).toLocaleString()}` : ""}
                          {inq.domains_interest ? ` • Tracks: ${inq.domains_interest}` : ""}
                        </p>
                        {inq.message && <p className="text-xs text-muted-foreground/90 italic">"{inq.message}"</p>}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <Button
                        size="sm"
                        variant="outline"
                        className="rounded-xl gap-1.5 text-xs"
                        onClick={async () => {
                          await updateInquiry.mutateAsync({ id: inq.id, status: "approved" });
                          const params = new URLSearchParams({
                            title: inq.proposed_title,
                            college: inq.college_name,
                            ...(inq.preferred_date ? { startDate: inq.preferred_date } : {}),
                          });
                          navigate(`/admin/setup-wizard?${params.toString()}`);
                        }}
                      >
                        <Wand2 className="h-3.5 w-3.5 text-primary" /> Approve & Launch in Wizard
                      </Button>
                      {inq.status === "pending" && (
                        <>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-8 w-8 p-0 text-success border-success/30 hover:bg-success/20"
                            onClick={async () => {
                              await updateInquiry.mutateAsync({ id: inq.id, status: "approved" });
                              toast.success("College request approved!");
                            }}
                          >
                            <Check className="h-4 w-4" />
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-8 w-8 p-0 text-destructive border-destructive/30 hover:bg-destructive/20"
                            onClick={async () => {
                              await updateInquiry.mutateAsync({ id: inq.id, status: "rejected" });
                              toast.info("College request rejected");
                            }}
                          >
                            <X className="h-4 w-4" />
                          </Button>
                        </>
                      )}
                    </div>
                  </CardContent>
                </Card>
              ))
            )}
          </TabsContent>
        </Tabs>
      </div>

      {/* Rejection Reason Dialog */}
      <Dialog open={rejectDialogOpen} onOpenChange={setRejectDialogOpen}>
        <DialogContent className="glass-card">
          <DialogHeader>
            <DialogTitle>Reject Request{rejectingIds.length > 1 ? "s" : ""}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              You're rejecting {rejectingIds.length} request{rejectingIds.length > 1 ? "s" : ""}. Optionally provide a reason.
            </p>
            <div className="space-y-2">
              <Label>Rejection Reason (optional)</Label>
              <Textarea
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                placeholder="e.g. Hackathon is full, or eligibility criteria not met..."
                className="bg-background/50 border-border/50"
              />
            </div>
            <div className="flex gap-2 justify-end">
              <Button variant="outline" onClick={() => setRejectDialogOpen(false)}>Cancel</Button>
              <Button onClick={confirmReject} disabled={processing} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
                {processing ? "Rejecting..." : "Reject"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}
