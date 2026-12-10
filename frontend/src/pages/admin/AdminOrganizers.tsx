import { AdminLayout } from "@/components/layout/AdminLayout";
import { OrganizersPanel } from "@/components/admin/OrganizersPanel";
import { motion } from "framer-motion";

export default function AdminOrganizers() {
  return (
    <AdminLayout>
      <div className="space-y-6">
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
          <h1 className="text-2xl font-bold">Organizers Management</h1>
          <p className="text-muted-foreground text-sm">
            Create event organizers, generate 6-character login codes, and manage check-in staff.
          </p>
        </motion.div>

        <OrganizersPanel />
      </div>
    </AdminLayout>
  );
}
