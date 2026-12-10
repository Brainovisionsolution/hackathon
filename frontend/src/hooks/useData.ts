import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { fetchApi } from "@/integrations/api";

function useRealtimeInvalidation() { } // Disabled local websockets for now

// ============ HACKATHONS ============
export function useHackathons() {
  return useQuery({
    queryKey: ["hackathons"],
    queryFn: () => fetchApi("/hackathons"),
  });
}
export function useHackathon(id?: string) {
  return useQuery({
    queryKey: ["hackathons", id],
    enabled: !!id,
    queryFn: () => fetchApi(`/hackathons/${id}`),
  });
}
export function useCreateHackathon() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (values: any) => fetchApi("/hackathons", { method: "POST", body: JSON.stringify(values) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["hackathons"] }),
  });
}
export function useUpdateHackathon() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...values }: any) => fetchApi(`/hackathons/${id}`, { method: "PUT", body: JSON.stringify(values) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["hackathons"] }),
  });
}

// ============ DOMAINS ============
export function useDomains(hackathonId?: string) {
  return useQuery({
    queryKey: ["domains", hackathonId],
    queryFn: () => fetchApi(`/domains${hackathonId ? `?hackathon_id=${hackathonId}` : ''}`),
  });
}
export function useCreateDomain() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (values: any) => fetchApi("/domains", { method: "POST", body: JSON.stringify(values) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["domains"] }),
  });
}
export function useUpdateDomain() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...values }: any) => fetchApi(`/domains/${id}`, { method: "PUT", body: JSON.stringify(values) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["domains"] }),
  });
}
export function useDeleteDomain() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => fetchApi(`/domains/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["domains"] }),
  });
}

// ============ PHASES ============
export function usePhases(hackathonId?: string) {
  return useQuery({
    queryKey: ["phases", hackathonId],
    queryFn: () => fetchApi(`/phases${hackathonId ? `?hackathon_id=${hackathonId}` : ''}`),
  });
}
export function useCreatePhase() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (values: any) => fetchApi("/phases", { method: "POST", body: JSON.stringify(values) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["phases"] }),
  });
}
export function useUpdatePhase() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...values }: any) => fetchApi(`/phases/${id}`, { method: "PUT", body: JSON.stringify(values) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["phases"] }),
  });
}
export function useDeletePhase() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => fetchApi(`/phases/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["phases"] }),
  });
}

// ============ JOIN REQUESTS ============
export function useJoinRequests(hackathonId?: string) {
  return useQuery({
    queryKey: ["join-requests", hackathonId],
    queryFn: () => fetchApi(`/join-requests${hackathonId ? `?hackathon_id=${hackathonId}` : ''}`),
  });
}
export function useMyJoinRequests() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["my-join-requests", user?.id],
    enabled: !!user,
    queryFn: () => fetchApi("/my-join-requests"),
  });
}
export function useCreateJoinRequest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (hackathonId: string) => fetchApi("/join-requests", { method: "POST", body: JSON.stringify({ hackathon_id: hackathonId }) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["my-join-requests"] });
      qc.invalidateQueries({ queryKey: ["join-requests"] });
    },
  });
}
export function useCancelJoinRequest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => fetchApi(`/join-requests/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["my-join-requests"] });
      qc.invalidateQueries({ queryKey: ["join-requests"] });
    },
  });
}
export function useUpdateJoinRequest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...rest }: any) => fetchApi(`/join-requests/${id}`, { method: "PUT", body: JSON.stringify(rest) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["join-requests"] });
      qc.invalidateQueries({ queryKey: ["my-join-requests"] });
    },
  });
}

// ============ TEAMS ============
export function useTeams(hackathonId?: string) {
  return useQuery({
    queryKey: ["teams", hackathonId],
    queryFn: () => fetchApi(`/teams${hackathonId ? `?hackathon_id=${hackathonId}` : ''}`),
  });
}
export function useMyTeam(hackathonId?: string) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["my-team", user?.id, hackathonId],
    enabled: !!user,
    queryFn: () => fetchApi(`/my-team${hackathonId ? `?hackathon_id=${hackathonId}` : ''}`),
  });
}
export function useCreateTeam() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (values: any) => fetchApi("/teams", { method: "POST", body: JSON.stringify(values) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["my-team"] });
      qc.invalidateQueries({ queryKey: ["teams"] });
      qc.invalidateQueries({ queryKey: ["admin-teams"] });
      qc.invalidateQueries({ queryKey: ["organizer-teams"] });
    },
  });
}
export function useAddTeamMember() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (values: any) => fetchApi("/team-members", { method: "POST", body: JSON.stringify(values) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["my-team"] }),
  });
}
export function useRemoveTeamMember() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => fetchApi(`/team-members/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["my-team"] });
      qc.invalidateQueries({ queryKey: ["admin-teams"] });
    },
  });
}
export function useCreateInviteLink() {
  return useMutation({
    mutationFn: (teamId: string) => fetchApi("/team-invites", { method: "POST", body: JSON.stringify({ team_id: teamId }) }),
  });
}
export function useSearchProfiles(query: string) {
  return useQuery({
    queryKey: ["profiles", "search", query],
    enabled: query.length > 2,
    queryFn: () => fetchApi(`/profiles/search?query=${query}`),
  });
}

// ============ ADMIN USERS & TEAMS ============
export function useAllAdminUsers() {
  return useQuery({
    queryKey: ["all-admin-users"],
    queryFn: () => fetchApi("/admin/users"),
  });
}
export function useCreateAdminUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (values: any) => fetchApi("/admin/users", { method: "POST", body: JSON.stringify(values) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["all-admin-users"] });
      qc.invalidateQueries({ queryKey: ["admin-users"] });
      qc.invalidateQueries({ queryKey: ["approved-jury-users"] });
    },
  });
}
export function useUpdateAdminUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...values }: any) => fetchApi(`/admin/users/${id}`, { method: "PUT", body: JSON.stringify(values) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["all-admin-users"] });
      qc.invalidateQueries({ queryKey: ["admin-users"] });
      qc.invalidateQueries({ queryKey: ["approved-jury-users"] });
    },
  });
}
export function useApproveUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) => fetchApi(`/admin/users/${userId}/approve`, { method: "PUT" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["all-admin-users"] });
      qc.invalidateQueries({ queryKey: ["admin-users"] });
      qc.invalidateQueries({ queryKey: ["approved-jury-users"] });
    },
  });
}
export function useRevokeUserApproval() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) => fetchApi(`/admin/users/${userId}/revoke`, { method: "PUT" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["all-admin-users"] });
      qc.invalidateQueries({ queryKey: ["admin-users"] });
      qc.invalidateQueries({ queryKey: ["approved-jury-users"] });
    },
  });
}
export function useDeleteAdminUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => fetchApi(`/admin/users/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["all-admin-users"] });
      qc.invalidateQueries({ queryKey: ["admin-users"] });
      qc.invalidateQueries({ queryKey: ["approved-jury-users"] });
    },
  });
}

export function useAdminTeams() {
  return useQuery({
    queryKey: ["admin-teams"],
    queryFn: () => fetchApi("/admin/teams"),
  });
}
export function useAdminDeleteTeam() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => fetchApi(`/admin/teams/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-teams"] });
      qc.invalidateQueries({ queryKey: ["teams"] });
      qc.invalidateQueries({ queryKey: ["team-jury-assignments"] });
    },
  });
}

export function useAllUsersWithRoles() {
  return useQuery({
    queryKey: ["admin-users"],
    queryFn: () => fetchApi("/users/roles"),
  });
}
export function useApproveRole() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (roleId: string) => fetchApi(`/users/roles/${roleId}/approve`, { method: "PUT" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["all-admin-users"] });
      qc.invalidateQueries({ queryKey: ["admin-users"] });
      qc.invalidateQueries({ queryKey: ["approved-jury-users"] });
    },
  });
}
export function useRejectRole() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (roleId: string) => fetchApi(`/users/roles/${roleId}`, { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["all-admin-users"] });
      qc.invalidateQueries({ queryKey: ["admin-users"] });
      qc.invalidateQueries({ queryKey: ["approved-jury-users"] });
    },
  });
}

// ============ SUBMISSIONS ============
export function useSubmissions(teamId?: string) {
  return useQuery({
    queryKey: ["submissions", teamId],
    enabled: !!teamId,
    queryFn: () => fetchApi(`/submissions?team_id=${teamId}`),
  });
}
export function useCreateSubmission() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (values: any) => fetchApi("/submissions", { method: "POST", body: JSON.stringify(values) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["submissions"] }),
  });
}

// ============ JURY ASSIGNMENTS ============
export function useJuryAssignments(hackathonId?: string) {
  return useQuery({
    queryKey: ["jury-assignments", hackathonId],
    queryFn: () => fetchApi(`/jury-assignments${hackathonId ? `?hackathon_id=${hackathonId}` : ''}`),
  });
}
export function useCreateJuryAssignment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (values: any) => fetchApi("/jury-assignments", { method: "POST", body: JSON.stringify(values) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["jury-assignments"] }),
  });
}
export function useDeleteJuryAssignment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => fetchApi(`/jury-assignments/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["jury-assignments"] }),
  });
}
export function useMyJuryAssignments() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["my-jury-assignments", user?.id],
    enabled: !!user,
    queryFn: () => fetchApi("/my-jury-assignments"),
  });
}

export function useEvaluationsForSubmission(subId?: string) {
  return useQuery({
    queryKey: ["evaluations", subId],
    enabled: !!subId,
    queryFn: () => fetchApi(`/evaluations?submission_id=${subId}`),
  });
}
export function useCreateEvaluation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (values: any) => fetchApi("/evaluations", { method: "POST", body: JSON.stringify(values) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["my-assigned-teams"] })
  });
}
export function useNotifications() {
  const { user } = useAuth();
  return useQuery({ queryKey: ['notifications', user?.id], enabled: !!user, queryFn: () => fetchApi('/notifications') });
}
export function useMarkNotificationRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => fetchApi(`/notifications/${id}/read`, { method: 'PUT' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });
}
export function useMarkAllNotificationsRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => fetchApi('/notifications/read-all', { method: 'PUT' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });
}
export function usePhaseTasks(phaseId?: string) {
  return useQuery({
    queryKey: ["phase-tasks", phaseId],
    queryFn: () => fetchApi(`/phase-tasks${phaseId ? `?phase_id=${phaseId}` : ''}`),
  });
}
export function useCreatePhaseTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (values: any) => fetchApi("/phase-tasks", { method: "POST", body: JSON.stringify(values) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["phase-tasks"] }),
  });
}
export function useDeletePhaseTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => fetchApi(`/phase-tasks/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["phase-tasks"] }),
  });
}
export function useApprovedJuryUsers() {
  return useQuery({ queryKey: ["approved-jury-users"], queryFn: () => fetchApi("/users/jury/approved") });
}
export function useTaskSubmissions(teamId?: string) {
  return useQuery({
    queryKey: ["task-submissions", teamId],
    queryFn: () => fetchApi(`/task-submissions${teamId ? `?team_id=${teamId}` : ''}`),
  });
}
export function useTaskSubmissionsForTeam(teamId?: string) {
  return useQuery({
    queryKey: ["task-submissions-team", teamId],
    enabled: !!teamId,
    queryFn: () => fetchApi(`/task-submissions?team_id=${teamId}`),
  });
}
export function useUpsertTaskSubmission() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (values: any) => fetchApi("/task-submissions", { method: "POST", body: JSON.stringify(values) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["task-submissions"] });
      qc.invalidateQueries({ queryKey: ["task-submissions-team"] });
    },
  });
}
export function useLeaderboard(hackathonId?: string) {
  return useQuery({
    queryKey: ['leaderboard', hackathonId],
    enabled: !!hackathonId,
    queryFn: () => fetchApi(`/leaderboard?hackathon_id=${hackathonId}`),
  });
}
export function useTeamMembers(teamId?: string) {
  return useQuery({
    queryKey: ['team-members', teamId],
    enabled: !!teamId,
    queryFn: () => fetchApi(`/team-members?team_id=${teamId}`),
  });
}
export function useEvaluationsBySubmission(submissionId?: string) {
  return useQuery({
    queryKey: ['evaluations', submissionId],
    enabled: !!submissionId,
    queryFn: () => fetchApi(`/evaluations?submission_id=${submissionId}`),
  });
}
export function useUpdateSubmission() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...values }: any) => fetchApi(`/submissions/${id}`, { method: 'PUT', body: JSON.stringify(values) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['submissions'] }),
  });
}

// ============ TEAM JURY ASSIGNMENTS (Direct) ============
export function useTeamJuryAssignments(hackathonId?: string) {
  return useQuery({
    queryKey: ['team-jury-assignments', hackathonId],
    queryFn: () => fetchApi(`/team-jury-assignments${hackathonId ? `?hackathon_id=${hackathonId}` : ''}`),
  });
}
export function useCreateTeamJuryAssignment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (values: {
      hackathon_id: string;
      jury_user_id: string;
      team_id: string;
      phase_ids?: string[] | null;
      criteria_indices?: number[] | null;
    }) =>
      fetchApi('/team-jury-assignments', { method: 'POST', body: JSON.stringify(values) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['team-jury-assignments'] });
      qc.invalidateQueries({ queryKey: ['my-assigned-teams'] });
    },
  });
}
export function useDeleteTeamJuryAssignment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => fetchApi(`/team-jury-assignments/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['team-jury-assignments'] }),
  });
}
export function useMyAssignedTeams() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['my-assigned-teams', user?.id],
    enabled: !!user,
    queryFn: () => fetchApi('/my-assigned-teams'),
  });
}

// ============ COLLEGE HOSTING INQUIRIES ============
export function useCollegeInquiries() {
  return useQuery({
    queryKey: ['college-inquiries'],
    queryFn: () => fetchApi('/admin/college-inquiries'),
  });
}
export function useUpdateCollegeInquiry() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      fetchApi(`/admin/college-inquiries/${id}`, { method: 'PUT', body: JSON.stringify({ status }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['college-inquiries'] }),
  });
}

// ============ ORGANIZERS & TEAM CHECK-IN ============
export function useAdminOrganizers() {
  return useQuery({
    queryKey: ['admin-organizers'],
    queryFn: () => fetchApi('/admin/organizers'),
  });
}

export function useCreateOrganizer() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (values: { name: string; email: string; phone: string }) =>
      fetchApi('/admin/organizers', { method: 'POST', body: JSON.stringify(values) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-organizers'] }),
  });
}

export function useDeleteOrganizer() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => fetchApi(`/admin/organizers/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-organizers'] }),
  });
}

export function useOrganizerTeams(hackathonId?: string) {
  return useQuery({
    queryKey: ['organizer-teams', hackathonId],
    queryFn: () => fetchApi(`/organizer/teams${hackathonId ? `?hackathon_id=${hackathonId}` : ''}`),
  });
}

export function useUpdateTeamCheckin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      checkin_status,
      checkin_notes,
      checked_in_count,
      registered_count,
      checked_in_member_ids,
    }: {
      id: string;
      checkin_status?: string;
      checkin_notes?: string;
      checked_in_count?: number;
      registered_count?: number;
      checked_in_member_ids?: string[];
    }) =>
      fetchApi(`/organizer/teams/${id}/checkin`, {
        method: 'PUT',
        body: JSON.stringify({
          checkin_status,
          checkin_notes,
          checked_in_count,
          registered_count,
          checked_in_member_ids,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['organizer-teams'] });
      qc.invalidateQueries({ queryKey: ['admin-teams'] });
      qc.invalidateQueries({ queryKey: ['admin-food-summary'] });
      qc.invalidateQueries({ queryKey: ['food-distributor-overview'] });
      qc.invalidateQueries({ queryKey: ['student-food-pass'] });
    },
  });
}

// ============ FOOD TOKENS & DISTRIBUTORS ============
export function useAdminFoodDistributors() {
  return useQuery({
    queryKey: ['admin-food-distributors'],
    queryFn: () => fetchApi('/admin/food-distributors'),
  });
}

export function useCreateFoodDistributor() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (values: { name: string; email: string; phone: string }) =>
      fetchApi('/admin/food-distributors', { method: 'POST', body: JSON.stringify(values) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-food-distributors'] }),
  });
}

export function useDeleteFoodDistributor() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => fetchApi(`/admin/food-distributors/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-food-distributors'] }),
  });
}

export function useAdminFoodSummary(hackathonId?: string) {
  return useQuery({
    queryKey: ['admin-food-summary', hackathonId],
    queryFn: () => fetchApi(`/admin/food-summary${hackathonId ? `?hackathon_id=${hackathonId}` : ''}`),
  });
}

export function useSyncHackathonFoodSlots() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      hackathonId,
      food_tokens_enabled,
      slots,
    }: {
      hackathonId: string;
      food_tokens_enabled?: boolean;
      slots?: any[];
    }) =>
      fetchApi(`/admin/hackathons/${hackathonId}/food-slots/sync`, {
        method: 'POST',
        body: JSON.stringify({ food_tokens_enabled, slots }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-food-summary'] });
      qc.invalidateQueries({ queryKey: ['hackathons'] });
      qc.invalidateQueries({ queryKey: ['food-distributor-overview'] });
      qc.invalidateQueries({ queryKey: ['student-food-pass'] });
    },
  });
}

export function useStudentFoodPass(hackathonId?: string) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['student-food-pass', user?.id, hackathonId],
    enabled: !!user,
    refetchInterval: 20000,
    queryFn: () => fetchApi(`/student/food-pass${hackathonId ? `?hackathon_id=${hackathonId}` : ''}`),
  });
}

export function useFoodDistributorOverview(hackathonId?: string) {
  return useQuery({
    queryKey: ['food-distributor-overview', hackathonId],
    refetchInterval: 15000,
    queryFn: () => fetchApi(`/food-distributor/overview${hackathonId ? `?hackathon_id=${hackathonId}` : ''}`),
  });
}

export function useRedeemFoodToken() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: { qr_token?: string; token_id?: string; expected_slot_id?: string }) =>
      fetchApi('/food-distributor/redeem', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['food-distributor-overview'] });
      qc.invalidateQueries({ queryKey: ['admin-food-summary'] });
      qc.invalidateQueries({ queryKey: ['student-food-pass'] });
    },
  });
}
