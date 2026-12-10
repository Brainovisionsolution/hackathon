import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Plus, Trash2 } from "lucide-react";
import { motion } from "framer-motion";
import { useState } from "react";
import { useDomains, useCreateDomain, useUpdateDomain, useDeleteDomain, useHackathons } from "@/hooks/useData";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Settings2, X } from "lucide-react";

export default function AdminDomains() {
  const { data: hackathons } = useHackathons();
  const { data: domains, isLoading } = useDomains();
  const createDomain = useCreateDomain();
  const deleteDomain = useDeleteDomain();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [hackathonId, setHackathonId] = useState("");
  
  // Evaluation schema builder state
  const [schemaOpen, setSchemaOpen] = useState(false);
  const [selectedDomain, setSelectedDomain] = useState<any>(null);
  const [criteria, setCriteria] = useState<{name: string, max_score: number}[]>([]);
  const updateDomain = useUpdateDomain();

  const openSchemaBuilder = (domain: any) => {
    setSelectedDomain(domain);
    if (domain.evaluation_schema) {
      try {
        setCriteria(JSON.parse(domain.evaluation_schema));
      } catch(e) {
        setCriteria([]);
      }
    } else {
      setCriteria([]);
    }
    setSchemaOpen(true);
  };

  const addCriterion = () => setCriteria([...criteria, { name: "", max_score: 10 }]);
  const removeCriterion = (index: number) => setCriteria(criteria.filter((_, i) => i !== index));
  const updateCriterion = (index: number, field: string, value: any) => {
    const updated = [...criteria];
    (updated[index] as any)[field] = value;
    setCriteria(updated);
  };

  const saveSchema = async () => {
    if (!selectedDomain) return;
    try {
      await updateDomain.mutateAsync({
        id: selectedDomain.id,
        evaluation_schema: JSON.stringify(criteria)
      });
      toast.success("Evaluation form updated!");
      setSchemaOpen(false);
    } catch(err: any) {
      toast.error(err.message);
    }
  };

  const handleCreate = async () => {
    if (!name.trim() || !hackathonId) return toast.error("Name and hackathon are required");
    try {
      await createDomain.mutateAsync({ name, hackathon_id: hackathonId });
      toast.success("Domain created!");
      setOpen(false);
      setName("");
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Are you sure you want to delete this domain?")) return;
    try {
      await deleteDomain.mutateAsync(id);
      toast.success("Domain deleted");
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const getHackathonName = (hackathonId: string) => {
    return hackathons?.find((h) => h.id === hackathonId)?.name || "Unknown";
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">Domains</h1>
            <p className="text-muted-foreground text-sm">Manage hackathon domains.</p>
          </div>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button className="bg-gradient-to-r from-primary to-neon-blue hover:opacity-90 text-primary-foreground rounded-xl gap-2">
                <Plus className="h-4 w-4" /> Add Domain
              </Button>
            </DialogTrigger>
            <DialogContent className="glass-card">
              <DialogHeader>
                <DialogTitle>Create Domain</DialogTitle>
              </DialogHeader>
              <div className="space-y-4">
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
                  <Label>Domain Name</Label>
                  <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="AI / Machine Learning" className="bg-background/50 border-border/50" />
                </div>
                <Button onClick={handleCreate} disabled={createDomain.isPending} className="w-full bg-gradient-to-r from-primary to-neon-blue hover:opacity-90 text-primary-foreground rounded-xl">
                  Create
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </motion.div>

        {isLoading ? (
          <div className="flex justify-center py-12">
            <div className="h-8 w-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
          </div>
        ) : !domains || domains.length === 0 ? (
          <Card className="glass-card p-8 text-center">
            <p className="text-muted-foreground">No domains yet. Create your first one!</p>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {domains.map((domain, i) => (
              <motion.div key={domain.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
                <Card className="glass-card-hover">
                  <CardContent className="p-4 sm:p-6 flex items-center justify-between gap-3">
                    <div>
                      <h3 className="font-semibold">{domain.name}</h3>
                      <p className="text-xs text-muted-foreground mt-1">{domain.description || "No description"}</p>
                      <Badge variant="outline" className="mt-1 text-[10px]">{getHackathonName(domain.hackathon_id)}</Badge>
                      {domain.evaluation_schema && (
                        <p className="text-xs text-primary mt-2 flex items-center gap-1">
                          <Settings2 className="h-3 w-3"/> Custom Form Enabled
                        </p>
                      )}
                    </div>
                    <div className="flex gap-1">
                      <Button variant="ghost" size="icon" onClick={() => openSchemaBuilder(domain)} className="text-muted-foreground hover:text-primary">
                        <Settings2 className="h-4 w-4" />
                      </Button>
                      <Button variant="ghost" size="icon" className="text-destructive hover:bg-destructive/10" onClick={() => handleDelete(domain.id)}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              </motion.div>
            ))}
          </div>
        )}
      </div>

      {/* Schema Builder Dialog */}
      <Dialog open={schemaOpen} onOpenChange={setSchemaOpen}>
        <DialogContent className="glass-card max-w-lg">
          <DialogHeader>
            <DialogTitle>Evaluation Form Builder: {selectedDomain?.name}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-4">
            <p className="text-sm text-muted-foreground">Define the custom criteria that jury members will score against for this domain.</p>
            
            <div className="space-y-3">
              {criteria.map((c, idx) => (
                <div key={idx} className="flex flex-col sm:flex-row gap-2 sm:items-start p-2.5 sm:p-0 rounded-lg bg-background/30 sm:bg-transparent">
                  <div className="flex-1 space-y-1">
                    <Label className="text-xs">Criterion Name</Label>
                    <Input value={c.name} onChange={(e) => updateCriterion(idx, 'name', e.target.value)} placeholder="e.g. Innovation" className="bg-background/50 h-8 text-sm" />
                  </div>
                  <div className="flex items-end gap-2">
                    <div className="w-24 space-y-1">
                      <Label className="text-xs">Max Score</Label>
                      <Input type="number" value={c.max_score} onChange={(e) => updateCriterion(idx, 'max_score', parseInt(e.target.value))} className="bg-background/50 h-8 text-sm" />
                    </div>
                    <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive shrink-0" onClick={() => removeCriterion(idx)}>
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
            
            <Button variant="outline" size="sm" onClick={addCriterion} className="w-full border-dashed gap-2">
              <Plus className="h-4 w-4" /> Add Criterion
            </Button>
            
            <div className="pt-4 flex gap-2">
              <Button onClick={() => setSchemaOpen(false)} variant="ghost" className="w-full">Cancel</Button>
              <Button onClick={saveSchema} className="w-full">Save Form</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}
