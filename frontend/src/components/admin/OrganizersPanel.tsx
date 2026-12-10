import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { UserCheck, Plus, Copy, Trash2, Phone, Mail, KeyRound } from "lucide-react";
import { useAdminOrganizers, useCreateOrganizer, useDeleteOrganizer } from "@/hooks/useData";
import { toast } from "sonner";

export function OrganizersPanel() {
  const { data: organizers, isLoading } = useAdminOrganizers();
  const createOrganizer = useCreateOrganizer();
  const deleteOrganizer = useDeleteOrganizer();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [latestCode, setLatestCode] = useState<string | null>(null);

  const handleAddOrganizer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim() || !phone.trim()) {
      toast.error("Please fill in name, email ID, and phone number.");
      return;
    }
    try {
      const created = await createOrganizer.mutateAsync({
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim(),
      });
      setLatestCode(created.organizer_code);
      setName("");
      setEmail("");
      setPhone("");
      toast.success(`Organizer added! Generated code: ${created.organizer_code}`);
    } catch (err: any) {
      toast.error(err.message || "Failed to add organizer");
    }
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      toast.success(`Copied organizer code ${code}`);
    } catch {
      toast.info(`Organizer code: ${code}`);
    }
  };

  const handleDelete = async (id: string, orgName: string) => {
    if (!confirm(`Remove organizer "${orgName}"? Their login code will stop working.`)) return;
    try {
      await deleteOrganizer.mutateAsync(id);
      toast.success("Organizer removed.");
    } catch (err: any) {
      toast.error(err.message || "Failed to remove organizer");
    }
  };

  return (
    <Card className="glass-card border-primary/25">
      <CardHeader className="flex flex-wrap flex-row items-center justify-between gap-2">
        <div>
          <CardTitle className="text-lg flex items-center gap-2">
            <UserCheck className="h-5 w-5 text-primary" />
            Organizers & Access Codes
          </CardTitle>
          <p className="text-xs text-muted-foreground mt-0.5">
            Add event organizers to generate their 6-character login code (e.g. MS0001). Only visible to Admin.
          </p>
        </div>
        <Badge variant="outline" className="border-primary/30 text-primary bg-primary/10">
          {(organizers || []).length} Organizers
        </Badge>
      </CardHeader>

      <CardContent className="space-y-6">
        <form onSubmit={handleAddOrganizer} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end p-3 sm:p-4 rounded-xl bg-background/40 border border-border/40">
          <div className="space-y-1.5">
            <Label htmlFor="org-name" className="text-xs">Organizer Name</Label>
            <Input
              id="org-name"
              placeholder="e.g. Ravi Kumar"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="bg-background/60 rounded-xl"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="org-email" className="text-xs">Email ID</Label>
            <Input
              id="org-email"
              type="email"
              placeholder="organizer@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="bg-background/60 rounded-xl"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="org-phone" className="text-xs">Phone Number</Label>
            <Input
              id="org-phone"
              type="tel"
              placeholder="+91 9876543210"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="bg-background/60 rounded-xl"
            />
          </div>
          <Button
            type="submit"
            disabled={createOrganizer.isPending}
            className="bg-gradient-to-r from-primary to-neon-blue text-primary-foreground rounded-xl gap-2"
          >
            <Plus className="h-4 w-4" />
            {createOrganizer.isPending ? "Generating..." : "Add Organizer"}
          </Button>
        </form>

        {latestCode && (
          <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-sm">
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-emerald-400" />
              <span>
                Organizer created! Share login code{" "}
                <strong className="font-mono text-emerald-300 tracking-wider">{latestCode}</strong>{" "}
                along with their email for Organizer Login.
              </span>
            </div>
            <Button size="sm" variant="outline" onClick={() => handleCopyCode(latestCode)} className="h-7 text-xs gap-1 rounded-lg">
              <Copy className="h-3 w-3" /> Copy Code
            </Button>
          </div>
        )}

        <div>
          <h3 className="text-sm font-semibold mb-3">Registered Organizers List</h3>
          {isLoading ? (
            <div className="flex justify-center py-8">
              <div className="h-6 w-6 border-2 border-primary border-t-transparent rounded-full animate-spin" />
            </div>
          ) : !organizers || organizers.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6 border border-dashed border-border/40 rounded-xl">
              No organizers added yet. Add your first organizer above to generate a code like MS0001.
            </p>
          ) : (
            <>
              <div className="md:hidden space-y-3">
                {organizers.map((org: any) => (
                  <div key={org.id} className="p-3.5 rounded-xl bg-background/40 border border-border/50 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <Badge className="font-mono tracking-wider bg-primary/15 text-primary border border-primary/30">
                          {org.organizer_code}
                        </Badge>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-muted-foreground hover:text-foreground"
                          onClick={() => handleCopyCode(org.organizer_code)}
                          title="Copy code"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-destructive hover:bg-destructive/10"
                        onClick={() => handleDelete(org.id, org.name)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                    <div>
                      <p className="font-semibold text-sm">{org.name}</p>
                      <p className="text-xs text-muted-foreground flex items-center gap-1.5 mt-1 break-all">
                        <Mail className="h-3.5 w-3.5 shrink-0" /> {org.email}
                      </p>
                      <p className="text-xs text-muted-foreground flex items-center gap-1.5 mt-1">
                        <Phone className="h-3.5 w-3.5 shrink-0" /> {org.phone}
                      </p>
                    </div>
                  </div>
                ))}
              </div>

              <div className="hidden md:block rounded-xl overflow-x-auto border border-border/50">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/50">
                      <TableHead>Organizer Code</TableHead>
                      <TableHead>Name</TableHead>
                      <TableHead>Email ID</TableHead>
                      <TableHead>Phone No</TableHead>
                      <TableHead>Added On</TableHead>
                      <TableHead className="w-[80px] text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {organizers.map((org: any) => (
                      <TableRow key={org.id} className="hover:bg-muted/30">
                        <TableCell>
                          <div className="inline-flex items-center gap-1.5">
                            <Badge className="font-mono tracking-wider bg-primary/15 text-primary border border-primary/30 hover:bg-primary/20">
                              {org.organizer_code}
                            </Badge>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-6 w-6 text-muted-foreground hover:text-foreground"
                              onClick={() => handleCopyCode(org.organizer_code)}
                              title="Copy code"
                            >
                              <Copy className="h-3 w-3" />
                            </Button>
                          </div>
                        </TableCell>
                        <TableCell className="font-medium">{org.name}</TableCell>
                        <TableCell>
                          <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                            <Mail className="h-3.5 w-3.5" /> {org.email}
                          </span>
                        </TableCell>
                        <TableCell>
                          <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                            <Phone className="h-3.5 w-3.5" /> {org.phone}
                          </span>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {org.created_at ? new Date(org.created_at).toLocaleDateString() : "—"}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-destructive hover:bg-destructive/10"
                            onClick={() => handleDelete(org.id, org.name)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
