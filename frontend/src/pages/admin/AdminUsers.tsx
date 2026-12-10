import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { motion } from "framer-motion";
import { useAllAdminUsers, useCreateAdminUser, useUpdateAdminUser, useDeleteAdminUser, useApproveUser, useRevokeUserApproval } from "@/hooks/useData";
import { toast } from "sonner";
import { useState, useMemo } from "react";
import { UserPlus, Edit2, Trash2, CheckCircle2, Clock, XCircle, ShieldCheck, Filter } from "lucide-react";
import { Switch } from "@/components/ui/switch";

export default function AdminUsers() {
  const { data: users, isLoading } = useAllAdminUsers();
  const createUser = useCreateAdminUser();
  const updateUser = useUpdateAdminUser();
  const deleteUser = useDeleteAdminUser();
  const approveUser = useApproveUser();
  const revokeUser = useRevokeUserApproval();

  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<any>(null);
  const [roleFilter, setRoleFilter] = useState<string>("all");

  const [formData, setFormData] = useState({
    email: "",
    password: "",
    full_name: "",
    role: "student",
    approved: true
  });

  const pendingJuryCount = useMemo(() => {
    return (users || []).filter((u: any) => u.role === "jury" && !u.approved).length;
  }, [users]);

  const filteredUsers = useMemo(() => {
    if (!users) return [];
    if (roleFilter === "pending") {
      return users.filter((u: any) => u.role === "jury" && !u.approved);
    }
    if (roleFilter !== "all") {
      return users.filter((u: any) => u.role === roleFilter);
    }
    return users;
  }, [users, roleFilter]);

  const handleAddSubmit = async () => {
    if (!formData.email || !formData.password || !formData.full_name) {
      toast.error("Please fill all required fields");
      return;
    }
    try {
      await createUser.mutateAsync(formData);
      toast.success("User created successfully! ✅");
      setIsAddOpen(false);
      setFormData({ email: "", password: "", full_name: "", role: "student", approved: true });
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleEditSubmit = async () => {
    try {
      await updateUser.mutateAsync({ id: editingUser.id, ...formData });
      toast.success("User updated! ✅");
      setIsEditOpen(false);
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleDelete = async (id: string) => {
    if (confirm("Are you sure you want to delete this user?")) {
      try {
        await deleteUser.mutateAsync(id);
        toast.success("User deleted");
      } catch (err: any) {
        toast.error(err.message);
      }
    }
  };

  const handleApprove = async (userId: string, name?: string) => {
    try {
      await approveUser.mutateAsync(userId);
      toast.success(`Jury ${name ? `"${name}" ` : ""}approved successfully! 🚀`);
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleRevoke = async (userId: string, name?: string) => {
    try {
      await revokeUser.mutateAsync(userId);
      toast.info(`Jury ${name ? `"${name}" ` : ""}approval revoked.`);
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const openEdit = (user: any) => {
    setEditingUser(user);
    setFormData({
      email: user.email,
      password: "",
      full_name: user.full_name || "",
      role: user.role || "student",
      approved: Boolean(user.approved) || user.role === "admin" || user.role === "student"
    });
    setIsEditOpen(true);
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <h1 className="text-2xl font-bold">User Management</h1>
            <p className="text-muted-foreground text-sm">View, approve, edit, and add users across all roles.</p>
          </div>
          
          <div className="flex items-center gap-3">
            <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
              <DialogTrigger asChild>
                <Button className="gap-2 rounded-xl bg-primary hover:bg-primary/90">
                  <UserPlus className="h-4 w-4"/> Add User
                </Button>
              </DialogTrigger>
              <DialogContent className="glass-card sm:max-w-md">
                <DialogHeader><DialogTitle>Add New User</DialogTitle></DialogHeader>
                <div className="space-y-4 pt-4">
                  <div className="space-y-2">
                    <Label>Full Name</Label>
                    <Input value={formData.full_name} onChange={e => setFormData({...formData, full_name: e.target.value})} className="bg-background/50 border-border/50 rounded-xl" placeholder="e.g. Dr. John Doe" />
                  </div>
                  <div className="space-y-2">
                    <Label>Email</Label>
                    <Input type="email" value={formData.email} onChange={e => setFormData({...formData, email: e.target.value})} className="bg-background/50 border-border/50 rounded-xl" placeholder="e.g. jury@domain.com" />
                  </div>
                  <div className="space-y-2">
                    <Label>Password</Label>
                    <Input type="password" value={formData.password} onChange={e => setFormData({...formData, password: e.target.value})} className="bg-background/50 border-border/50 rounded-xl" placeholder="••••••••" />
                  </div>
                  <div className="space-y-2">
                    <Label>Role</Label>
                    <Select value={formData.role} onValueChange={v => setFormData({...formData, role: v, approved: true})}>
                      <SelectTrigger className="bg-background/50 border-border/50 rounded-xl"><SelectValue/></SelectTrigger>
                      <SelectContent className="glass-card">
                        <SelectItem value="student">Student</SelectItem>
                        <SelectItem value="jury">Jury (Judge)</SelectItem>
                        <SelectItem value="admin">Admin</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex items-center justify-between p-3 rounded-xl bg-background/40 border border-border/40">
                    <div className="space-y-0.5">
                      <Label className="text-sm font-medium">Account Approved</Label>
                      <p className="text-xs text-muted-foreground">User can log in and perform duties immediately</p>
                    </div>
                    <Switch
                      checked={formData.approved}
                      onCheckedChange={checked => setFormData({...formData, approved: checked})}
                    />
                  </div>
                  <Button onClick={handleAddSubmit} className="w-full rounded-xl">Create User</Button>
                </div>
              </DialogContent>
            </Dialog>
          </div>
        </motion.div>

        {/* Filter Badges */}
        <div className="flex flex-wrap gap-2 items-center">
          <Button
            size="sm"
            variant={roleFilter === "all" ? "default" : "outline"}
            onClick={() => setRoleFilter("all")}
            className="rounded-xl text-xs h-8"
          >
            All Users ({users?.length || 0})
          </Button>
          <Button
            size="sm"
            variant={roleFilter === "pending" ? "default" : "outline"}
            onClick={() => setRoleFilter("pending")}
            className={`rounded-xl text-xs h-8 ${pendingJuryCount > 0 ? "border-amber-500/50 text-amber-400 font-semibold" : ""}`}
          >
            <Clock className="h-3.5 w-3.5 mr-1" />
            Pending Approvals ({pendingJuryCount})
          </Button>
          <Button
            size="sm"
            variant={roleFilter === "jury" ? "default" : "outline"}
            onClick={() => setRoleFilter("jury")}
            className="rounded-xl text-xs h-8"
          >
            Jury Members ({(users || []).filter((u: any) => u.role === "jury").length})
          </Button>
          <Button
            size="sm"
            variant={roleFilter === "student" ? "default" : "outline"}
            onClick={() => setRoleFilter("student")}
            className="rounded-xl text-xs h-8"
          >
            Students ({(users || []).filter((u: any) => u.role === "student").length})
          </Button>
          <Button
            size="sm"
            variant={roleFilter === "admin" ? "default" : "outline"}
            onClick={() => setRoleFilter("admin")}
            className="rounded-xl text-xs h-8"
          >
            Admins ({(users || []).filter((u: any) => u.role === "admin").length})
          </Button>
        </div>

        {isLoading ? (
          <div className="flex justify-center py-12"><div className="h-8 w-8 border-2 border-primary border-t-transparent rounded-full animate-spin" /></div>
        ) : (
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}>
            <Card className="glass-card">
              <CardHeader className="flex flex-wrap flex-row items-center justify-between gap-2">
                <CardTitle className="text-lg flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5 text-primary" />
                  Users List ({filteredUsers.length})
                </CardTitle>
                {pendingJuryCount > 0 && (
                  <Badge className="bg-amber-500/20 text-amber-300 border-amber-500/40">
                    {pendingJuryCount} Jury awaiting approval
                  </Badge>
                )}
              </CardHeader>
              <CardContent>
                <div className="md:hidden space-y-3">
                  {filteredUsers.length === 0 ? (
                    <p className="text-center py-8 text-sm text-muted-foreground">No users found in this filter.</p>
                  ) : (
                    filteredUsers.map((u: any) => {
                      const isJury = u.role === "jury";
                      const isApproved = Boolean(u.approved);
                      return (
                        <div key={u.id} className="p-3.5 rounded-xl bg-background/40 border border-border/50 space-y-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-semibold text-sm truncate">{u.full_name || "N/A"}</p>
                              <p className="text-xs text-muted-foreground break-all">{u.email}</p>
                            </div>
                            <Badge variant="outline" className={
                              u.role === "admin"
                                ? "border-purple-500/40 text-purple-400 bg-purple-500/10"
                                : u.role === "jury"
                                  ? "border-cyan-500/40 text-cyan-400 bg-cyan-500/10"
                                  : "border-slate-500/40 text-slate-400"
                            }>
                              {u.role}
                            </Badge>
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                            <div>
                              {isJury ? (
                                isApproved ? (
                                  <Badge className="bg-emerald-500/15 text-emerald-400 border border-emerald-500/40 gap-1 text-[11px]">
                                    <CheckCircle2 className="h-3 w-3" /> Approved
                                  </Badge>
                                ) : (
                                  <Badge className="bg-amber-500/15 text-amber-400 border border-amber-500/40 gap-1 text-[11px]">
                                    <Clock className="h-3 w-3" /> Pending
                                  </Badge>
                                )
                              ) : (
                                <Badge variant="outline" className="text-[11px] border-border text-muted-foreground">Active</Badge>
                              )}
                            </div>
                            <div className="flex items-center gap-1">
                              {isJury && !isApproved && (
                                <Button size="sm" onClick={() => handleApprove(u.id, u.full_name)} className="h-7 px-2.5 text-xs bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg gap-1">
                                  <CheckCircle2 className="h-3 w-3" /> Approve
                                </Button>
                              )}
                              {isJury && isApproved && (
                                <Button variant="ghost" size="sm" onClick={() => handleRevoke(u.id, u.full_name)} className="h-7 px-2 text-xs text-amber-400">
                                  Revoke
                                </Button>
                              )}
                              <Button variant="ghost" size="icon" onClick={() => openEdit(u)} className="h-8 w-8 text-muted-foreground hover:text-primary">
                                <Edit2 className="h-4 w-4" />
                              </Button>
                              <Button variant="ghost" size="icon" onClick={() => handleDelete(u.id)} className="h-8 w-8 text-destructive hover:bg-destructive/10">
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                <div className="hidden md:block rounded-xl overflow-x-auto border border-border/50">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-muted/50">
                        <TableHead>Name</TableHead>
                        <TableHead>Email</TableHead>
                        <TableHead>Role</TableHead>
                        <TableHead>Approval Status</TableHead>
                        <TableHead>Joined</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredUsers.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                            No users found in this filter.
                          </TableCell>
                        </TableRow>
                      ) : (
                        filteredUsers.map((u: any) => {
                          const isJury = u.role === "jury";
                          const isApproved = Boolean(u.approved);

                          return (
                            <TableRow key={u.id} className="hover:bg-muted/30 transition-colors">
                              <TableCell className="font-medium">{u.full_name || 'N/A'}</TableCell>
                              <TableCell>{u.email}</TableCell>
                              <TableCell>
                                <Badge variant="outline" className={
                                  u.role === 'admin' 
                                    ? 'border-purple-500/40 text-purple-400 bg-purple-500/10' 
                                    : u.role === 'jury' 
                                      ? 'border-cyan-500/40 text-cyan-400 bg-cyan-500/10' 
                                      : 'border-slate-500/40 text-slate-400'
                                }>
                                  {u.role}
                                </Badge>
                              </TableCell>
                              <TableCell>
                                {isJury ? (
                                  isApproved ? (
                                    <div className="flex items-center gap-2">
                                      <Badge className="bg-emerald-500/15 text-emerald-400 border border-emerald-500/40 gap-1 font-medium">
                                        <CheckCircle2 className="h-3 w-3" /> Approved
                                      </Badge>
                                      <Button
                                        variant="ghost"
                                        size="sm"
                                        onClick={() => handleRevoke(u.id, u.full_name)}
                                        className="h-6 px-2 text-[11px] text-muted-foreground hover:text-amber-400 hover:bg-amber-500/10"
                                      >
                                        Revoke
                                      </Button>
                                    </div>
                                  ) : (
                                    <div className="flex items-center gap-2">
                                      <Badge className="bg-amber-500/15 text-amber-400 border border-amber-500/40 gap-1 font-medium animate-pulse">
                                        <Clock className="h-3 w-3" /> Pending Approval
                                      </Badge>
                                      <Button
                                        size="sm"
                                        onClick={() => handleApprove(u.id, u.full_name)}
                                        className="h-7 px-3 text-xs bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg shadow-sm font-medium gap-1"
                                      >
                                        <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                                      </Button>
                                    </div>
                                  )
                                ) : (
                                  <Badge variant="outline" className="border-border text-muted-foreground">
                                    Active
                                  </Badge>
                                )}
                              </TableCell>
                              <TableCell className="text-muted-foreground text-sm">
                                {u.created_at ? new Date(u.created_at).toLocaleDateString() : 'N/A'}
                              </TableCell>
                              <TableCell className="text-right">
                                <div className="flex justify-end gap-1">
                                  {isJury && !isApproved && (
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      title="Approve Jury"
                                      onClick={() => handleApprove(u.id, u.full_name)}
                                      className="h-8 w-8 text-emerald-400 hover:bg-emerald-500/10"
                                    >
                                      <CheckCircle2 className="h-4 w-4"/>
                                    </Button>
                                  )}
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    title="Edit User"
                                    onClick={() => openEdit(u)}
                                    className="h-8 w-8 text-muted-foreground hover:text-primary"
                                  >
                                    <Edit2 className="h-4 w-4"/>
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    title="Delete User"
                                    onClick={() => handleDelete(u.id)}
                                    className="h-8 w-8 text-destructive hover:bg-destructive/10"
                                  >
                                    <Trash2 className="h-4 w-4"/>
                                  </Button>
                                </div>
                              </TableCell>
                            </TableRow>
                          );
                        })
                      )}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          </motion.div>
        )}
      </div>

      <Dialog open={isEditOpen} onOpenChange={setIsEditOpen}>
        <DialogContent className="glass-card sm:max-w-md">
          <DialogHeader><DialogTitle>Edit User</DialogTitle></DialogHeader>
          <div className="space-y-4 pt-4">
            <div className="space-y-2">
              <Label>Full Name</Label>
              <Input value={formData.full_name} onChange={e => setFormData({...formData, full_name: e.target.value})} className="bg-background/50 border-border/50 rounded-xl" />
            </div>
            <div className="space-y-2">
              <Label>Email (Read-only)</Label>
              <Input value={formData.email} disabled className="bg-muted/50 rounded-xl" />
            </div>
            <div className="space-y-2">
              <Label>Role</Label>
              <Select value={formData.role} onValueChange={v => setFormData({...formData, role: v})}>
                <SelectTrigger className="bg-background/50 border-border/50 rounded-xl"><SelectValue/></SelectTrigger>
                <SelectContent className="glass-card">
                  <SelectItem value="student">Student</SelectItem>
                  <SelectItem value="jury">Jury (Judge)</SelectItem>
                  <SelectItem value="admin">Admin</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {formData.role === "jury" && (
              <div className="flex items-center justify-between p-3 rounded-xl bg-background/40 border border-border/40">
                <div className="space-y-0.5">
                  <Label className="text-sm font-medium">Jury Approval</Label>
                  <p className="text-xs text-muted-foreground">Grant permission to evaluate hackathon teams</p>
                </div>
                <Switch
                  checked={formData.approved}
                  onCheckedChange={checked => setFormData({...formData, approved: checked})}
                />
              </div>
            )}
            <Button onClick={handleEditSubmit} className="w-full rounded-xl">Save Changes</Button>
          </div>
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}
