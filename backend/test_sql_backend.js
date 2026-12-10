const fs = require('fs');
const assert = require('assert');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const BASE = process.env.TEST_API_URL || `http://localhost:${process.env.PORT || 3000}/api`;

async function api(path, options = {}, token = null) {
    const headers = {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.headers || {}),
    };
    const res = await fetch(`${BASE}${path}`, { ...options, headers });
    const data = await res.json().catch(() => ({}));
    return { status: res.status, ok: res.ok, data };
}

async function testBackend() {
    const logFile = './test_results.log';
    const logs = [];
    const createdUserIds = [];
    let createdHackathonId = null;
    let createdInquiryId = null;
    let createdOrganizerId = null;
    let createdDistributorId = null;

    function log(msg) {
        console.log(msg);
        logs.push(msg);
    }

    try {
        log('=== Running End-to-End SQL Backend Verification ===');

        // 1. Health & Public Timer
        const health = await api('/health');
        assert.strictEqual(health.status, 200);
        assert.strictEqual(health.data.status, 'ok');
        assert.strictEqual(health.data.database, 'MySQL');
        log(`1. Health Check OK (MySQL ${health.data.version})`);

        const timer = await api('/public/timer');
        assert.strictEqual(timer.status, 200);
        log(`2. Public Timer OK (Active hackathon: ${timer.data.hackathon?.name || 'none'})`);

        const landing = await api('/public/landing');
        assert.strictEqual(landing.status, 200);
        assert.ok(Array.isArray(landing.data.hackathons));
        log(`2b. Public Landing OK (${landing.data.hackathons.length} hackathons listed)`);

        // 2. Admin Login (dedicated hidden admin endpoint; public /auth/login blocks admin)
        const publicAdminAttempt = await api('/auth/login', {
            method: 'POST',
            body: JSON.stringify({ email: 'it@brainovision.in', password: 'Admin@0987' }),
        });
        assert.strictEqual(publicAdminAttempt.status, 401);

        const adminLogin = await api('/auth/admin-login', {
            method: 'POST',
            body: JSON.stringify({ email: 'it@brainovision.in', password: 'Admin@0987' }),
        });
        assert.strictEqual(adminLogin.status, 200);
        assert.ok(adminLogin.data.token);
        const adminToken = adminLogin.data.token;
        log(`3. Hidden Admin Login OK (${adminLogin.data.user.email})`);

        // 3. Register temp student 1, student 2, student 3, and temp jury
        const suffix = Date.now();
        const s1 = await api('/auth/register', {
            method: 'POST',
            body: JSON.stringify({ email: `stu1_${suffix}@test.com`, password: 'Password123', full_name: 'Stu One', role: 'student' }),
        });
        assert.strictEqual(s1.status, 201);
        createdUserIds.push(s1.data.user.id);

        const s2 = await api('/auth/register', {
            method: 'POST',
            body: JSON.stringify({ email: `stu2_${suffix}@test.com`, password: 'Password123', full_name: 'Stu Two', role: 'student' }),
        });
        assert.strictEqual(s2.status, 201);
        createdUserIds.push(s2.data.user.id);

        const s3 = await api('/auth/register', {
            method: 'POST',
            body: JSON.stringify({ email: `stu3_${suffix}@test.com`, password: 'Password123', full_name: 'Stu Three', role: 'student' }),
        });
        assert.strictEqual(s3.status, 201);
        createdUserIds.push(s3.data.user.id);

        const jury = await api('/auth/register', {
            method: 'POST',
            body: JSON.stringify({ email: `jury_${suffix}@test.com`, password: 'Password123', full_name: 'Temp Jury', role: 'jury' }),
        });
        assert.strictEqual(jury.status, 201);
        assert.strictEqual(jury.data.user.approved, 0);
        createdUserIds.push(jury.data.user.id);
        log('4. Student & Jury Registration OK (jury starts unapproved)');

        // 4. Security Checks: Student blocked from admin endpoints; unapproved jury blocked from jury endpoints
        const stuAdminAttempt = await api('/admin/users', {}, s1.data.token);
        assert.strictEqual(stuAdminAttempt.status, 403);

        const unapprovedJuryAttempt = await api('/my-assigned-teams', {}, jury.data.token);
        assert.strictEqual(unapprovedJuryAttempt.status, 403);
        log('5. Security Guardrails OK (student blocked from admin, unapproved jury blocked from jury routes)');

        // 5. Admin approves jury
        const approveJury = await api(`/admin/users/${jury.data.user.id}/approve`, { method: 'PUT' }, adminToken);
        assert.strictEqual(approveJury.status, 200);
        const approvedJuryList = await api('/users/jury/approved', {}, adminToken);
        assert.ok(approvedJuryList.data.some((j) => j.user_id === jury.data.user.id));
        const approvedJuryAccess = await api('/my-assigned-teams', {}, jury.data.token);
        assert.strictEqual(approvedJuryAccess.status, 200);
        log('6. Admin Jury Approval & Access Grant OK');

        // 6. Create temp Hackathon, Domain, Active Phase
        const hack = await api('/hackathons', {
            method: 'POST',
            body: JSON.stringify({
                name: `Audit Hack ${suffix}`,
                max_team_size: 2,
                winner_count: 3,
                phases: [{ name: 'Round 1', max_marks: 100 }],
            }),
        }, adminToken);
        assert.strictEqual(hack.status, 200);
        createdHackathonId = hack.data.id;

        const dom = await api('/domains', {
            method: 'POST',
            body: JSON.stringify({ name: 'AI Track', hackathon_id: createdHackathonId }),
        }, adminToken);
        assert.strictEqual(dom.status, 200);

        const phases = await api(`/phases?hackathon_id=${createdHackathonId}`, {}, adminToken);
        assert.strictEqual(phases.data.length, 1);
        const phaseId = phases.data[0].id;

        const activatePhase = await api(`/phases/${phaseId}`, {
            method: 'PUT',
            body: JSON.stringify({ is_active: true }),
        }, adminToken);
        assert.strictEqual(activatePhase.status, 200);
        log('7. Hackathon, Domain, and Active Phase Creation OK');

        // 7. Join Request -> Pending Team Block -> Approval -> Team Create -> Invite -> Size Limit
        const reqJoin = await api('/join-requests', {
            method: 'POST',
            body: JSON.stringify({ hackathon_id: createdHackathonId }),
        }, s1.data.token);
        assert.strictEqual(reqJoin.status, 200);

        const pendingTeamAttempt = await api('/teams', {
            method: 'POST',
            body: JSON.stringify({ name: 'Early Team', hackathon_id: createdHackathonId, domain_id: dom.data.id }),
        }, s1.data.token);
        assert.strictEqual(pendingTeamAttempt.status, 403);

        const approveReq = await api(`/join-requests/${reqJoin.data.id}`, {
            method: 'PUT',
            body: JSON.stringify({ status: 'approved' }),
        }, adminToken);
        assert.strictEqual(approveReq.status, 200);

        const createTeam = await api('/teams', {
            method: 'POST',
            body: JSON.stringify({ name: 'Audit Team', hackathon_id: createdHackathonId, domain_id: dom.data.id }),
        }, s1.data.token);
        assert.strictEqual(createTeam.status, 201);
        const teamId = createTeam.data.id;

        const invite = await api('/team-invites', {
            method: 'POST',
            body: JSON.stringify({ team_id: teamId }),
        }, s1.data.token);
        assert.strictEqual(invite.status, 200);

        const s2Join = await api('/teams/join', {
            method: 'POST',
            body: JSON.stringify({
                team_id: teamId,
                invite_token: invite.data.token,
                college_name: 'Test College',
                phone: '9999999999',
                department: 'CSE',
                email: `stu2_${suffix}@test.com`,
                country_code: '+91',
            }),
        }, s2.data.token);
        assert.strictEqual(s2Join.status, 200);

        const s3FullAttempt = await api('/teams/join', {
            method: 'POST',
            body: JSON.stringify({
                team_id: teamId,
                invite_token: invite.data.token,
                college_name: 'Test College',
                phone: '8888888888',
                department: 'CSE',
                email: `stu3_${suffix}@test.com`,
                country_code: '+91',
            }),
        }, s3.data.token);
        assert.strictEqual(s3FullAttempt.status, 400);
        log('8. Join Request Approval, Team Invite, and Max Team Size Enforcement OK');

        // 8. Submission -> Jury Assign -> Evaluation & Reject -> Resubmit -> Score -> Leaderboard
        const sub = await api('/submissions', {
            method: 'POST',
            body: JSON.stringify({
                team_id: teamId,
                phase_id: phaseId,
                submission_data: { 'Project Title': 'Audit Project' },
            }),
        }, s1.data.token);
        assert.strictEqual(sub.status, 200);

        const assignJury = await api('/team-jury-assignments', {
            method: 'POST',
            body: JSON.stringify({ hackathon_id: createdHackathonId, jury_user_id: jury.data.user.id, team_id: teamId }),
        }, adminToken);
        assert.strictEqual(assignJury.status, 200);

        const rejectEval = await api('/evaluations', {
            method: 'POST',
            body: JSON.stringify({
                submission_id: sub.data.id,
                phase_id: phaseId,
                scores_json: {},
                total_score: 0,
                feedback: 'Missing GitHub URL',
                submission_status: 'rejected',
            }),
        }, jury.data.token);
        assert.strictEqual(rejectEval.status, 200);

        const resubmit = await api(`/submissions/${sub.data.id}`, {
            method: 'PUT',
            body: JSON.stringify({ submission_data: { 'Project Title': 'Audit Project v2' }, status: 'submitted' }),
        }, s1.data.token);
        assert.strictEqual(resubmit.status, 200);

        const scoreEval = await api('/evaluations', {
            method: 'POST',
            body: JSON.stringify({
                submission_id: sub.data.id,
                phase_id: phaseId,
                scores_json: { innovation: 22, technical: 23, feasibility: 20, presentation: 25 },
                total_score: 90,
                feedback: 'Great improvement!',
                submission_status: 'submitted',
            }),
        }, jury.data.token);
        assert.strictEqual(scoreEval.status, 200);

        // Unpublished leaderboard hidden from students
        const hiddenLb = await api(`/leaderboard?hackathon_id=${createdHackathonId}`, {}, s1.data.token);
        assert.strictEqual(hiddenLb.data.length, 0);

        // Publish leaderboard with marks & phase scores visible
        await api(`/hackathons/${createdHackathonId}`, {
            method: 'PUT',
            body: JSON.stringify({ leaderboard_published: true, marks_visible: true, phase_scores_visible: true }),
        }, adminToken);

        const pubLb = await api(`/leaderboard?hackathon_id=${createdHackathonId}`, {}, s1.data.token);
        assert.strictEqual(pubLb.data.length, 1);
        assert.strictEqual(pubLb.data[0].avg_score, 90);
        assert.strictEqual(pubLb.data[0].phase_scores.length, 1);
        log('9. Submission, Rejection/Resubmit, Evaluation, and Leaderboard Visibility OK');

        // 10. Apply Edited Schedule & Single-Flow Hackathon Setup Wizard Sync
        const applySched = await api(`/admin/hackathons/${createdHackathonId}/apply-schedule`, {
            method: 'POST',
            body: JSON.stringify({
                replace_existing: true,
                sync_hackathon_dates: true,
                slots: [
                    {
                        id: phaseId,
                        sort_order: 1,
                        name: 'Round 1 Updated',
                        slot_type: 'submission_phase',
                        start_date: '2026-12-20T09:00',
                        end_date: '2026-12-20T12:00',
                        max_marks: 100,
                        timer_enabled: true,
                        is_active: true,
                        description: 'Updated timing via schedule sheet',
                    },
                    {
                        sort_order: 2,
                        name: 'Valedictory',
                        slot_type: 'ceremony',
                        start_date: '2026-12-20T17:00',
                        end_date: '2026-12-20T18:00',
                        max_marks: 0,
                        timer_enabled: true,
                        is_active: false,
                        description: 'Closing ceremony',
                    },
                ],
            }),
        }, adminToken);
        assert.strictEqual(applySched.status, 200);
        assert.strictEqual(applySched.data.phases.length, 2);
        assert.strictEqual(applySched.data.phases[0].id, phaseId); // existing submission preserved
        assert.strictEqual(applySched.data.phases[1].slot_type, 'ceremony');

        const wizardRes = await api('/admin/hackathon-setup', {
            method: 'POST',
            body: JSON.stringify({
                hackathon: {
                    id: createdHackathonId,
                    name: `Audit Hack ${suffix} Wizard`,
                    winner_count: 5,
                    max_team_size: 3,
                    is_active: true,
                    timer_enabled: true,
                    leaderboard_published: true,
                    marks_visible: true,
                    communication_url: 'https://discord.gg/audit-test',
                    communication_label: 'Join Audit Discord',
                    resources_json: [{ title: 'Rulebook', url: 'https://example.com/rules.pdf' }],
                },
                domains: [{ id: dom.data.id, name: 'AI Track', description: 'Updated via wizard' }],
                replace_domains: true,
                slots: [
                    ...applySched.data.phases,
                    {
                        sort_order: 3,
                        name: 'Round 2 Direct Visit',
                        slot_type: 'evaluation',
                        start_date: '2026-12-20T14:00',
                        end_date: '2026-12-20T16:00',
                        max_marks: 50,
                        timer_enabled: true,
                        is_active: true,
                        description: 'Jury table visit evaluation',
                    },
                ],
                replace_slots: true,
                sync_hackathon_dates: true,
                team_jury_assignments: [{ jury_user_id: jury.data.user.id, team_id: teamId }],
                replace_assignments: true,
            }),
        }, adminToken);
        assert.strictEqual(wizardRes.status, 200);
        assert.strictEqual(wizardRes.data.hackathon.name, `Audit Hack ${suffix} Wizard`);
        assert.strictEqual(wizardRes.data.hackathon.communication_url, 'https://discord.gg/audit-test');
        assert.strictEqual(wizardRes.data.assignments.length, 1);
        log('10. Schedule Re-upload Sync & Single-Flow Setup Wizard OK');

        // 11. Direct Jury Visit Evaluation (NO prior student submission) + Multi-Round Integrated Score + Manual Override + Master Export
        const round2Phase = wizardRes.data.phases.find((p) => p.name === 'Round 2 Direct Visit');
        assert.ok(round2Phase);
        const directEval = await api('/evaluations', {
            method: 'POST',
            body: JSON.stringify({
                team_id: teamId,
                phase_id: round2Phase.id,
                scores_json: { innovation: 20, technical: 25 },
                total_score: 45,
                feedback: 'Evaluated directly at table visit!',
            }),
        }, jury.data.token);
        assert.strictEqual(directEval.status, 200);

        const integratedLb = await api(`/leaderboard?hackathon_id=${createdHackathonId}`, {}, adminToken);
        assert.strictEqual(integratedLb.data.length, 1);
        // Round 1 (90) + Round 2 (45) = 135 integrated across rounds
        assert.strictEqual(integratedLb.data[0].calculated_score, 135);
        assert.strictEqual(integratedLb.data[0].avg_score, 135);
        assert.strictEqual(integratedLb.data[0].domain_rank, 1);
        assert.strictEqual(integratedLb.data[0].jury_scores.length, 2);

        const bulkOverrideRes = await api('/admin/leaderboard/bulk-override', {
            method: 'PUT',
            body: JSON.stringify({
                hackathon_id: createdHackathonId,
                overrides: [{ team_id: teamId, manual_score: 142, manual_rank: 1, admin_adjustment_note: 'Batch adjusted' }],
            }),
        }, adminToken);
        assert.strictEqual(bulkOverrideRes.status, 200);
        assert.strictEqual(bulkOverrideRes.data.updated, 1);

        const bulkResetRes = await api('/admin/leaderboard/bulk-override', {
            method: 'PUT',
            body: JSON.stringify({
                hackathon_id: createdHackathonId,
                overrides: [{ team_name: 'Audit Team', reset: true }],
            }),
        }, adminToken);
        assert.strictEqual(bulkResetRes.status, 200);
        assert.strictEqual(bulkResetRes.data.updated, 1);

        const overrideRes = await api(`/admin/leaderboard/${teamId}/override`, {
            method: 'PUT',
            body: JSON.stringify({ manual_score: 140, manual_rank: 1, admin_adjustment_note: 'Bonus +5' }),
        }, adminToken);
        assert.strictEqual(overrideRes.status, 200);

        const overriddenLb = await api(`/leaderboard?hackathon_id=${createdHackathonId}`, {}, s1.data.token);
        assert.strictEqual(overriddenLb.data[0].avg_score, 140);
        assert.strictEqual(overriddenLb.data[0].rank, 1);
        assert.strictEqual(overriddenLb.data[0].is_overridden, true);

        const masterExport = await api(`/admin/master-export?hackathon_id=${createdHackathonId}`, {}, adminToken);
        assert.strictEqual(masterExport.status, 200);
        assert.strictEqual(masterExport.data.participants.length, 2);
        assert.strictEqual(masterExport.data.teams.length, 1);
        assert.strictEqual(masterExport.data.evaluations.length, 2);
        log('11. Direct Jury Visit Eval, Multi-Round Integrated Score, Admin Override & Master Export OK');

        // 12. Public College Hosting Inquiry & Admin Review
        const inquiryRes = await api('/public/college-inquiry', {
            method: 'POST',
            body: JSON.stringify({
                college_name: 'Audit Engineering College',
                contact_name: 'Dr. Test',
                email: `coord_${suffix}@college.edu`,
                proposed_title: `College Hack ${suffix}`,
                expected_participants: 200,
            }),
        });
        assert.strictEqual(inquiryRes.status, 201);
        createdInquiryId = inquiryRes.data.id;

        const inquiriesList = await api('/admin/college-inquiries', {}, adminToken);
        assert.ok(inquiriesList.data.some((c) => c.id === createdInquiryId));
        const approveInq = await api(`/admin/college-inquiries/${createdInquiryId}`, {
            method: 'PUT',
            body: JSON.stringify({ status: 'approved' }),
        }, adminToken);
        assert.strictEqual(approveInq.status, 200);
        log('12. Public College Hosting Inquiry & Admin Approval OK');

        // 13. Admin Organizer Creation (6-char MS code) -> Organizer Login -> Team Check-In -> Admin View
        const orgRes = await api('/admin/organizers', {
            method: 'POST',
            body: JSON.stringify({
                name: `Audit Organizer ${suffix}`,
                email: `org_${suffix}@test.com`,
                phone: '9876543210',
            }),
        }, adminToken);
        assert.strictEqual(orgRes.status, 201);
        assert.match(orgRes.data.organizer_code, /^MS\d{4}$/);
        createdOrganizerId = orgRes.data.id;

        const stuOrgListAttempt = await api('/admin/organizers', {}, s1.data.token);
        assert.strictEqual(stuOrgListAttempt.status, 403);

        const orgList = await api('/admin/organizers', {}, adminToken);
        assert.ok(orgList.data.some((o) => o.id === createdOrganizerId && o.organizer_code === orgRes.data.organizer_code));

        const badOrgLogin = await api('/auth/organizer-login', {
            method: 'POST',
            body: JSON.stringify({ email: `org_${suffix}@test.com`, organizer_code: 'MS9999' }),
        });
        assert.strictEqual(badOrgLogin.status, 401);

        const orgLogin = await api('/auth/organizer-login', {
            method: 'POST',
            body: JSON.stringify({ email: `org_${suffix}@test.com`, organizer_code: orgRes.data.organizer_code }),
        });
        assert.strictEqual(orgLogin.status, 200);
        assert.strictEqual(orgLogin.data.user.role, 'organizer');
        const orgToken = orgLogin.data.token;

        const adminAddedTeam = await api('/teams', {
            method: 'POST',
            body: JSON.stringify({
                name: `Admin Added Team ${suffix}`,
                hackathon_id: createdHackathonId,
                domain_id: dom.data.id,
            }),
        }, adminToken);
        assert.strictEqual(adminAddedTeam.status, 201);

        const orgTeamsBefore = await api(`/organizer/teams?hackathon_id=${createdHackathonId}`, {}, orgToken);
        assert.ok(orgTeamsBefore.data.some((t) => t.id === adminAddedTeam.data.id && t.checkin_status === 'pending'));

        const checkinRes = await api(`/organizer/teams/${adminAddedTeam.data.id}/checkin`, {
            method: 'PUT',
            body: JSON.stringify({ checkin_status: 'checked_in' }),
        }, orgToken);
        assert.strictEqual(checkinRes.status, 200);
        assert.strictEqual(checkinRes.data.checkin_status, 'checked_in');

        const adminTeamsAfter = await api(`/admin/teams?hackathon_id=${createdHackathonId}`, {}, adminToken);
        const checkedTeam = adminTeamsAfter.data.find((t) => t.id === adminAddedTeam.data.id);
        assert.ok(checkedTeam);
        assert.strictEqual(checkedTeam.checkin_status, 'checked_in');
        assert.strictEqual(checkedTeam.checked_in_by_code, orgRes.data.organizer_code);
        log(`13. Organizer Creation (${orgRes.data.organizer_code}), Organizer Login, Team Check-In & Admin Sync OK`);

        // 14. Partial Team Check-In (3 registered, 2 came -> 1 pending) & Food Token QR System
        const reqJoin3 = await api('/join-requests', {
            method: 'POST',
            body: JSON.stringify({ hackathon_id: createdHackathonId }),
        }, s3.data.token);
        assert.strictEqual(reqJoin3.status, 200);
        const approveReq3 = await api(`/join-requests/${reqJoin3.data.id}`, {
            method: 'PUT',
            body: JSON.stringify({ status: 'approved' }),
        }, adminToken);
        assert.strictEqual(approveReq3.status, 200);

        const team3 = await api('/teams', {
            method: 'POST',
            body: JSON.stringify({
                name: `Partial Checkin Team ${suffix}`,
                hackathon_id: createdHackathonId,
                domain_id: dom.data.id,
            }),
        }, s3.data.token);
        assert.strictEqual(team3.status, 201);
        const team3Id = team3.data.id;

        // Update partial check-in: 3 registered, 2 came -> 1 pending
        const partialCheckin = await api(`/organizer/teams/${team3Id}/checkin`, {
            method: 'PUT',
            body: JSON.stringify({
                registered_count: 3,
                checked_in_count: 2,
                checkin_notes: '2 arrived, 1 on the way',
            }),
        }, orgToken);
        assert.strictEqual(partialCheckin.status, 200);
        assert.strictEqual(partialCheckin.data.checkin_status, 'partial');
        assert.strictEqual(partialCheckin.data.registered_count, 3);
        assert.strictEqual(partialCheckin.data.checked_in_count, 2);
        assert.strictEqual(partialCheckin.data.pending_count, 1);

        // Enable Food Token System & create meal slots (Morning Breakfast, Afternoon Lunch)
        const nowIso = new Date(Date.now() - 10 * 60000).toISOString();
        const laterIso = new Date(Date.now() + 120 * 60000).toISOString();
        const nextStartIso = new Date(Date.now() + 180 * 60000).toISOString();
        const nextEndIso = new Date(Date.now() + 300 * 60000).toISOString();

        const syncFood = await api(`/admin/hackathons/${createdHackathonId}/food-slots/sync`, {
            method: 'POST',
            body: JSON.stringify({
                food_tokens_enabled: true,
                slots: [
                    { sort_order: 1, name: 'Morning Breakfast', meal_type: 'breakfast', start_time: nowIso, end_time: laterIso, allocated_count: null, is_active: true },
                    { sort_order: 2, name: 'Afternoon Lunch', meal_type: 'lunch', start_time: nextStartIso, end_time: nextEndIso, allocated_count: 50, is_active: true },
                ],
            }),
        }, adminToken);
        assert.strictEqual(syncFood.status, 200);
        assert.strictEqual(syncFood.data.hackathon.food_tokens_enabled, true);
        // Auto food count equals total checked-in participants across hackathon (Team 1 has 2 checked-in? No, Team 1 was 0; adminAddedTeam had 1; team3 has 2 -> total 3)
        assert.ok(syncFood.data.stats.total_checked_in_participants >= 2);
        assert.strictEqual(syncFood.data.slots[0].target_food_count, syncFood.data.stats.total_checked_in_participants);
        assert.strictEqual(syncFood.data.slots[1].target_food_count, 50);

        // Student s3 checks their Food Pass -> gets QR for Morning Breakfast
        const s3PassBefore = await api(`/student/food-pass?hackathon_id=${createdHackathonId}`, {}, s3.data.token);
        assert.strictEqual(s3PassBefore.status, 200);
        assert.strictEqual(s3PassBefore.data.enabled, true);
        assert.strictEqual(s3PassBefore.data.checked_in, true);
        assert.strictEqual(s3PassBefore.data.current_token.slot_name, 'Morning Breakfast');
        const breakfastQr = s3PassBefore.data.current_token.qr_token;
        assert.ok(breakfastQr && breakfastQr.startsWith('FD-'));

        // Create Food Distributor & log in
        const fdRes = await api('/admin/food-distributors', {
            method: 'POST',
            body: JSON.stringify({
                name: `Food Counter ${suffix}`,
                email: `food_${suffix}@test.com`,
                phone: '9876543211',
            }),
        }, adminToken);
        assert.strictEqual(fdRes.status, 201);
        assert.match(fdRes.data.distributor_code, /^FD\d{4}$/);
        createdDistributorId = fdRes.data.id;

        const fdLogin = await api('/auth/food-distributor-login', {
            method: 'POST',
            body: JSON.stringify({ email: `food_${suffix}@test.com`, distributor_code: fdRes.data.distributor_code }),
        });
        assert.strictEqual(fdLogin.status, 200);
        assert.strictEqual(fdLogin.data.user.role, 'food_distributor');
        const fdToken = fdLogin.data.token;

        // Redeem Morning Breakfast QR
        const redeemRes = await api('/food-distributor/redeem', {
            method: 'POST',
            body: JSON.stringify({ qr_token: breakfastQr }),
        }, fdToken);
        assert.strictEqual(redeemRes.status, 200);
        assert.strictEqual(redeemRes.data.redeemed.status, 'used');
        assert.strictEqual(redeemRes.data.next_slot.name, 'Afternoon Lunch');

        // Re-scanning expired QR must fail with 409
        const rescanRes = await api('/food-distributor/redeem', {
            method: 'POST',
            body: JSON.stringify({ qr_token: breakfastQr }),
        }, fdToken);
        assert.strictEqual(rescanRes.status, 409);

        // Student s3 Food Pass automatically advances to Afternoon Lunch
        const s3PassAfter = await api(`/student/food-pass?hackathon_id=${createdHackathonId}`, {}, s3.data.token);
        assert.strictEqual(s3PassAfter.status, 200);
        assert.strictEqual(s3PassAfter.data.slots[0].token_status, 'used');
        assert.strictEqual(s3PassAfter.data.slots[0].qr_token, null);
        assert.strictEqual(s3PassAfter.data.current_token.slot_name, 'Afternoon Lunch');
        log(`14. Partial Check-In (3 reg / 2 came / 1 pending) & Food Token QR Lifecycle (${fdRes.data.distributor_code}) OK`);

        // 15. Enhanced Domain-Wise Participant Bulk Upload (with Team ID & Password) & Bulk Jury Upload
        const teamCodeA = `TM${String(suffix).slice(-5)}A`;
        const teamCodeB = `TM${String(suffix).slice(-5)}B`;
        const bulkPartRes = await api('/admin/bulk-upload', {
            method: 'POST',
            body: JSON.stringify({
                hackathon_id: createdHackathonId,
                participants: [
                    {
                        team_id: teamCodeA,
                        password: 'TeamAlpha@123',
                        payment_date: '01/12/2026 10:00:00',
                        how_many_of_your_team: '3 Members',
                        team_lead_name: 'Bulk Lead One',
                        team_lead_email_id: `bulkp1_${suffix}@test.com`,
                        team_lead_mobile_number: '919876543210',
                        college_or_organization_name: 'PSCMR Engineering College',
                        selected_domain: 'AI & Automations',
                        team_name: 'NEXORA',
                        how_will_you_attend_the_hackathon: 'Offline (PSCMR College premises)',
                        gender: 'Female',
                        city: 'Vijayawada',
                        address: 'Kothapeta',
                        state_name: 'Andhra Pradesh',
                        referred_by: 'Faculty POC',
                    },
                    {
                        team_id: teamCodeB,
                        password: 'TeamBeta@456',
                        payment_date: '02/12/2026 11:00:00',
                        how_many_of_your_team: '2 Members',
                        team_lead_name: 'Bulk Lead Two',
                        team_lead_email_id: `bulkp2_${suffix}@test.com`,
                        team_lead_mobile_number: '919123456789',
                        college_or_organization_name: 'VIT-AP University',
                        selected_domain: 'Open Domain',
                        team_name: 'NEXORA',
                        how_will_you_attend_the_hackathon: 'Offline (PSCMR College premises)',
                        gender: 'Male',
                        city: 'Amaravati',
                        state_name: 'Andhra Pradesh',
                    },
                ],
            }),
        }, adminToken);
        assert.strictEqual(bulkPartRes.status, 200);
        assert.strictEqual(bulkPartRes.data.created, 2);
        assert.strictEqual(bulkPartRes.data.teams_created, 2); // Separate NEXORA teams across different leaders/team_ids
        assert.strictEqual(bulkPartRes.data.domain_breakdown['AI & Automations'].teams, 1);
        assert.strictEqual(bulkPartRes.data.domain_breakdown['Open Domain'].teams, 1);

        // Login with Team ID & Password from CSV
        const teamALoginBad = await api('/auth/login', {
            method: 'POST',
            body: JSON.stringify({ email: teamCodeA, password: 'WrongPassword' }),
        });
        assert.strictEqual(teamALoginBad.status, 401);

        const teamALogin = await api('/auth/login', {
            method: 'POST',
            body: JSON.stringify({ email: teamCodeA, password: 'TeamAlpha@123' }),
        });
        assert.strictEqual(teamALogin.status, 200);
        assert.strictEqual(teamALogin.data.user.role, 'student');
        assert.strictEqual(teamALogin.data.user.team_code, teamCodeA);

        const teamBEmailLogin = await api('/auth/login', {
            method: 'POST',
            body: JSON.stringify({ email: `bulkp2_${suffix}@test.com`, password: 'TeamBeta@456' }),
        });
        assert.strictEqual(teamBEmailLogin.status, 200);
        assert.strictEqual(teamBEmailLogin.data.user.team_code, teamCodeB);

        // Verify password update on re-upload of existing participant
        const reuploadRes = await api('/admin/bulk-upload', {
            method: 'POST',
            body: JSON.stringify({
                hackathon_id: createdHackathonId,
                participants: [
                    {
                        team_id: teamCodeA,
                        password: 'TeamAlphaUpdated@999',
                        team_lead_name: 'Bulk Lead One',
                        team_lead_email_id: `bulkp1_${suffix}@test.com`,
                        team_name: 'NEXORA',
                        selected_domain: 'AI & Automations',
                    },
                ],
            }),
        }, adminToken);
        assert.strictEqual(reuploadRes.status, 200);

        const teamALoginUpdated = await api('/auth/login', {
            method: 'POST',
            body: JSON.stringify({ email: teamCodeA, password: 'TeamAlphaUpdated@999' }),
        });
        assert.strictEqual(teamALoginUpdated.status, 200);

        const bulkUsersAfterP = await api('/admin/users', {}, adminToken);
        for (const em of [`bulkp1_${suffix}@test.com`, `bulkp2_${suffix}@test.com`]) {
            const found = bulkUsersAfterP.data.find((u) => u.email === em);
            if (found) createdUserIds.push(found.id);
        }

        const juryCode = `JURY${String(suffix).slice(-5)}`;
        const bulkJuryRes = await api('/admin/bulk-upload-jury', {
            method: 'POST',
            body: JSON.stringify({
                hackathon_id: createdHackathonId,
                jury_members: [
                    {
                        jury_id: juryCode,
                        name: 'Bulk Jury One',
                        email: `bulkjury_${suffix}@test.com`,
                        password: 'JuryPassword@99',
                        phone: '9876543219',
                        organization: 'IIT Hyderabad',
                        domain: 'AI & Automations',
                        expertise: 'Agentic AI',
                        approved: true,
                    },
                ],
            }),
        }, adminToken);
        assert.strictEqual(bulkJuryRes.status, 200);
        assert.strictEqual(bulkJuryRes.data.created, 1);
        assert.strictEqual(bulkJuryRes.data.domains_assigned, 1);

        const bulkJuryLogin = await api('/auth/login', {
            method: 'POST',
            body: JSON.stringify({ email: juryCode, password: 'JuryPassword@99' }),
        });
        assert.strictEqual(bulkJuryLogin.status, 200);
        assert.strictEqual(bulkJuryLogin.data.user.role, 'jury');
        assert.strictEqual(bulkJuryLogin.data.user.jury_code, juryCode);
        createdUserIds.push(bulkJuryLogin.data.user.id);
        log(`15. Domain-Wise Bulk Participant Upload & Bulk Jury Upload (${juryCode} login) OK`);

        // 16. Phase-Scoped & Criteria-Scoped Jury Evaluation (Jury 1a Round 1 Criteria 1&2 vs Jury 1b Round 2 Criteria 3,4,5)
        const scopedJury1a = await api('/auth/register', {
            method: 'POST',
            body: JSON.stringify({
                email: `jury1a_${suffix}@test.com`,
                password: 'Password123!',
                full_name: 'Audit Jury 1a',
                role: 'jury',
            }),
        });
        assert.strictEqual(scopedJury1a.status, 201);
        createdUserIds.push(scopedJury1a.data.user.id);
        await api(`/admin/users/${scopedJury1a.data.user.id}/approve`, { method: 'PUT', body: JSON.stringify({ approved: true }) }, adminToken);

        const scopedJury1b = await api('/auth/register', {
            method: 'POST',
            body: JSON.stringify({
                email: `jury1b_${suffix}@test.com`,
                password: 'Password123!',
                full_name: 'Audit Jury 1b',
                role: 'jury',
            }),
        });
        assert.strictEqual(scopedJury1b.status, 201);
        createdUserIds.push(scopedJury1b.data.user.id);
        await api(`/admin/users/${scopedJury1b.data.user.id}/approve`, { method: 'PUT', body: JSON.stringify({ approved: true }) }, adminToken);

        const wizardRound1 = wizardRes.data.phases[0];
        assert.ok(wizardRound1 && round2Phase);

        // Assign Jury 1a ONLY to Phase 1 with Criteria 0,1 and Jury 1b ONLY to Round 2 with Criteria 2,3
        const assign1a = await api('/team-jury-assignments', {
            method: 'POST',
            body: JSON.stringify({
                hackathon_id: createdHackathonId,
                jury_user_id: scopedJury1a.data.user.id,
                team_id: teamId,
                phase_ids: [wizardRound1.id],
                criteria_indices: [0, 1],
            }),
        }, adminToken);
        assert.strictEqual(assign1a.status, 200);

        const assign1b = await api('/team-jury-assignments', {
            method: 'POST',
            body: JSON.stringify({
                hackathon_id: createdHackathonId,
                jury_user_id: scopedJury1b.data.user.id,
                team_id: teamId,
                phase_ids: [round2Phase.id],
                criteria_indices: [2, 3],
            }),
        }, adminToken);
        assert.strictEqual(assign1b.status, 200);

        const teams1a = await api('/my-assigned-teams', {}, scopedJury1a.data.token);
        assert.strictEqual(teams1a.status, 200);
        assert.strictEqual(teams1a.data[0].phases.length, 1);
        assert.strictEqual(teams1a.data[0].phases[0].id, wizardRound1.id);
        assert.deepStrictEqual(teams1a.data[0].phases[0].allowed_criteria_indices, [0, 1]);

        const teams1b = await api('/my-assigned-teams', {}, scopedJury1b.data.token);
        assert.strictEqual(teams1b.status, 200);
        assert.strictEqual(teams1b.data[0].phases.length, 1);
        assert.strictEqual(teams1b.data[0].phases[0].id, round2Phase.id);
        assert.deepStrictEqual(teams1b.data[0].phases[0].allowed_criteria_indices, [2, 3]);

        // Cross-phase write attempts must be blocked with 403 & submissions query must only include assigned phases
        const subs1a = await api(`/submissions?team_id=${teamId}`, {}, scopedJury1a.data.token);
        assert.strictEqual(subs1a.status, 200);
        assert.ok(subs1a.data.every((s) => s.phase_id === wizardRound1.id));

        const batchAssign = await api('/team-jury-assignments/batch', {
            method: 'POST',
            body: JSON.stringify({
                hackathon_id: createdHackathonId,
                assignments: [
                    {
                        jury_user_id: scopedJury1a.data.user.id,
                        team_id: team3Id,
                        phase_ids: [wizardRound1.id],
                        criteria_indices: [0, 1],
                    },
                ],
                replace_for_juries: false,
            }),
        }, adminToken);
        assert.strictEqual(batchAssign.status, 200);
        assert.strictEqual(batchAssign.data.total, 1);

        const crossPhaseFail = await api('/evaluations', {
            method: 'POST',
            body: JSON.stringify({ team_id: teamId, phase_id: round2Phase.id, scores_json: {}, total_score: 25 }),
        }, scopedJury1a.data.token);
        assert.strictEqual(crossPhaseFail.status, 403);
        log('16. Phase-Scoped & Criteria-Scoped Jury Isolation + Batch Assignment OK');

        log('SUCCESS: All end-to-end backend tests passed!');
    } finally {
        // Clean up temporary test records
        try {
            const adminLogin = await api('/auth/admin-login', {
                method: 'POST',
                body: JSON.stringify({ email: 'it@brainovision.in', password: 'Admin@0987' }),
            });
            const adminToken = adminLogin.data?.token;
            if (adminToken) {
                if (createdDistributorId) await api(`/admin/food-distributors/${createdDistributorId}`, { method: 'DELETE' }, adminToken);
                if (createdOrganizerId) await api(`/admin/organizers/${createdOrganizerId}`, { method: 'DELETE' }, adminToken);
                if (createdInquiryId) await api(`/admin/college-inquiries/${createdInquiryId}`, { method: 'DELETE' }, adminToken);
                if (createdHackathonId) await api(`/hackathons/${createdHackathonId}`, { method: 'DELETE' }, adminToken);
                for (const uid of createdUserIds) {
                    await api(`/admin/users/${uid}`, { method: 'DELETE' }, adminToken);
                }
                log('10. Cleanup of temporary test data OK');
            }
        } catch (cleanupErr) {
            log(`Cleanup warning: ${cleanupErr.message}`);
        }
        fs.writeFileSync(logFile, logs.join('\n'), 'utf8');
    }
}

testBackend().catch((e) => {
    console.error('TEST FAILED:', e);
    process.exit(1);
});
