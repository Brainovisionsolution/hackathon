import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { UtensilsCrossed, Plus, Copy, Trash2, Phone, Mail, KeyRound } from "lucide-react";
import {
  useAdminFoodDistributors,
  useCreateFoodDistributor,
  useDeleteFoodDistributor,
} from "@/hooks/useData";
import { toast } from "sonner";

export function FoodDistributorsPanel() {
  const { data: distributors, isLoading } = useAdminFoodDistributors();
  const createDistributor = useCreateFoodDistributor();
  const deleteDistributor = useDeleteFoodDistributor();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [latestCode, setLatestCode] = useState<string | null>(null);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim() || !phone.trim()) {
      toast.error("Please fill in name, email ID, and phone number.");
      return;
    }
    try {
      const created = await createDistributor.mutateAsync({
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim(),
      });
      setLatestCode(created.distributor_code);
      setName("");
      setEmail("");
      setPhone("");
      toast.success(`Food Distributor added! Generated code: ${created.distributor_code}`);
    } catch (err: any) {
      toast.error(err.message || "Failed to add food distributor");
    }
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      toast.success(`Copied distributor code ${code}`);
    } catch {
      toast.info(`Distributor code: ${code}`);
    }
  };

  const handleDelete = async (id: string, distName: string) => {
    if (!confirm(`Remove food distributor "${distName}"? Their login code will stop working.`)) return;
    try {
      await deleteDistributor.mutateAsync(id);
      toast.success("Food distributor removed.");
    } catch (err: any) {
      toast.error(err.message || "Failed to remove food distributor");
    }
  };

  return (
    <Card className="glass-card border-primary/25">
      <CardHeader className="flex flex-wrap flex-row items-center justify-between gap-2">
        <div>
          <CardTitle className="text-lg flex items-center gap-2">
            <UtensilsCrossed className="h-5 w-5 text-primary" />
            Food Distributors & Login Codes
          </CardTitle>
          <p className="text-xs text-muted-foreground mt-0.5">
            Create Food Distributor staff logins (e.g. FD0001) to scan participant QRs and mark meals served at /food-distributor-login.
          </p>
        </div>
        <Badge variant="outline" className="border-primary/30 text-primary bg-primary/10">
          {(distributors || []).length} Distributors
        </Badge>
      </CardHeader>

      <CardContent className="space-y-6">
        <form onSubmit={handleAdd} className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end p-4 rounded-xl bg-background/40 border border-border/40">
          <div className="space-y-1.5">
            <Label htmlFor="fd-name" className="text-xs">Distributor Name</Label>
            <Input
              id="fd-name"
              placeholder="e.g. Suresh Meal Counter"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="bg-background/60 rounded-xl"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fd-email" className="text-xs">Email ID</Label>
            <Input
              id="fd-email"
              type="email"
              placeholder="food@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="bg-background/60 rounded-xl"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fd-phone" className="text-xs">Phone Number</Label>
            <Input
              id="fd-phone"
              type="tel"
              placeholder="+91 9876543210"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="bg-background/60 rounded-xl"
            />
          </div>
          <Button
            type="submit"
            disabled={createDistributor.isPending}
            className="bg-gradient-to-r from-primary to-neon-blue text-primary-foreground rounded-xl gap-2"
          >
            <Plus className="h-4 w-4" />
            {createDistributor.isPending ? "Generating..." : "Add Distributor"}
          </Button>
        </form>

        {latestCode && (
          <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-sm">
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-emerald-400" />
              <span>
                Food Distributor created! Share login code{" "}
                <strong className="font-mono text-emerald-300 tracking-wider">{latestCode}</strong>{" "}
                along with their email at <span className="font-mono text-xs">/food-distributor-login</span>.
              </span>
            </div>
            <Button size="sm" variant="outline" onClick={() => handleCopyCode(latestCode)} className="h-7 text-xs gap-1 rounded-lg">
              <Copy className="h-3 w-3" /> Copy Code
            </Button>
          </div>
        )}

        <div>
          <h3 className="text-sm font-semibold mb-3">Registered Food Distributors</h3>
          {isLoading ? (
            <div className="flex justify-center py-8">
              <div className="h-6 w-6 border-2 border-primary border-t-transparent rounded-full animate-spin" />
            </div>
          ) : !distributors || distributors.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6 border border-dashed border-border/40 rounded-xl">
              No food distributors added yet. Add one above to generate a code like FD0001.
            </p>
          ) : (
            <div className="rounded-xl overflow-hidden border border-border/50">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/50">
                    <TableHead>Distributor Code</TableHead>
                    <TableHead>Name</TableHead>
                    <TableHead>Email ID</TableHead>
                    <TableHead>Phone No</TableHead>
                    <TableHead>Added On</TableHead>
                    <TableHead className="w-[80px] text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {distributors.map((d: any) => (
                    <TableRow key={d.id} className="hover:bg-muted/30">
                      <TableCell>
                        <div className="inline-flex items-center gap-1.5">
                          <Badge className="font-mono tracking-wider bg-primary/15 text-primary border border-primary/30">
                            {d.distributor_code}
                          </Badge>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6 text-muted-foreground hover:text-foreground"
                            onClick={() => handleCopyCode(d.distributor_code)}
                          >
                            <Copy className="h-3 w-3" />
                          </Button>
                        </div>
                      </TableCell>
                      <TableCell className="font-medium">{d.name}</TableCell>
                      <TableCell>
                        <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                          <Mail className="h-3.5 w-3.5" /> {d.email}
                        </span>
                      </TableCell>
                      <TableCell>
                        <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                          <Phone className="h-3.5 w-3.5" /> {d.phone}
                        </span>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {d.created_at ? new Date(d.created_at).toLocaleDateString() : "—"}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-destructive hover:bg-destructive/10"
                          onClick={() => handleDelete(d.id, d.name)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
