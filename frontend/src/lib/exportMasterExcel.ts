import * as XLSX from "xlsx";
import { fetchApi } from "@/integrations/api";

export async function downloadMasterExcel(hackathonId?: string, hackathonName?: string) {
  const query = hackathonId ? `?hackathon_id=${encodeURIComponent(hackathonId)}` : "";
  const data = await fetchApi(`/admin/master-export${query}`);

  const participantRows = (data.participants || []).map((p: any, idx: number) => ({
    "#": idx + 1,
    "Hackathon": p.hackathon_name,
    "Hackathon Status": p.hackathon_status,
    "Team ID": p.team_id,
    "Team Name": p.team_name,
    "Domain": p.domain_name,
    "Participant Name": p.participant_name,
    "Team Role": p.team_role,
    "Account Email": p.account_email,
    "Contact Email": p.contact_email,
    "Country Code": p.country_code,
    "Phone": p.phone,
    "College Name": p.college_name,
    "Department": p.department,
    "City": p.city,
    "Address": p.address,
    "State": p.state_name,
    "Gender": p.gender,
    "Attendance Mode": p.attendance_mode,
    "Referred By": p.referred_by,
    "Payment Date": p.payment_date,
    "Check-In Status": p.checkin_status,
    "Join Status": p.join_request_status,
    "Joined At": p.joined_at,
    "Submissions Count": p.submissions_count,
    "Phases Submitted": p.phases_submitted,
    "Phase Scores": p.phase_scores_summary,
    "Integrated Score": p.integrated_score,
    "Final Published Score": p.final_score,
    "Final Rank": p.final_rank,
  }));

  const teamRows = (data.teams || []).map((t: any, idx: number) => ({
    "#": idx + 1,
    "Hackathon": t.hackathon_name,
    "Team ID": t.team_id,
    "Team Name": t.team_name,
    "Domain": t.domain_name,
    "Members Count": t.member_count,
    "Registered Count": t.registered_count,
    "Came Count": t.checked_in_count,
    "Check-In Status": t.checkin_status,
    "Leader Name": t.leader_name,
    "Leader Email": t.leader_email,
    "All Members": t.members_list,
    "Submissions Summary": t.submissions_summary,
    "Phase-Wise Scores": t.phase_scores_summary,
    "Integrated Score (Auto)": t.calculated_score,
    "Manual Score Override": t.manual_score,
    "Manual Rank Override": t.manual_rank,
    "Final Score": t.final_score,
    "Final Rank": t.final_rank,
    "Evaluations Count": t.eval_count,
    "Admin Note": t.admin_adjustment_note,
  }));

  const evalRows = (data.evaluations || []).map((e: any, idx: number) => ({
    "#": idx + 1,
    "Hackathon": e.hackathon_name,
    "Team Name": e.team_name,
    "Domain": e.domain_name,
    "Phase": e.phase_name,
    "Jury Name": e.jury_name,
    "Jury Email": e.jury_email,
    "Submission Status": e.submission_status,
    "Total Score": e.total_score,
    "Criteria Breakdown": e.scores_json,
    "Feedback": e.feedback,
    "Evaluated At": e.evaluated_at,
  }));

  const wb = XLSX.utils.book_new();
  const wsParticipants = XLSX.utils.json_to_sheet(
    participantRows.length > 0 ? participantRows : [{ Info: "No participant records found" }]
  );
  const wsTeams = XLSX.utils.json_to_sheet(
    teamRows.length > 0 ? teamRows : [{ Info: "No team records found" }]
  );
  const wsEvals = XLSX.utils.json_to_sheet(
    evalRows.length > 0 ? evalRows : [{ Info: "No evaluation records found" }]
  );

  XLSX.utils.book_append_sheet(wb, wsParticipants, "Master Participants");
  XLSX.utils.book_append_sheet(wb, wsTeams, "Teams & Scores");
  XLSX.utils.book_append_sheet(wb, wsEvals, "Evaluations Detail");

  const slug = hackathonName
    ? hackathonName.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "")
    : "all_hackathons";
  XLSX.writeFile(wb, `master_data_${slug}.xlsx`);
  return {
    participantsCount: participantRows.length,
    teamsCount: teamRows.length,
    evaluationsCount: evalRows.length,
  };
}
