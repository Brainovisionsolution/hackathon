const express = require('express');
const crypto = require('crypto');
const db = require('../db');
const { authenticateToken, requireRole } = require('../middleware/authMiddleware');
const { syncFoodTokensForHackathon, replaceFoodSlotsForHackathon } = require('../services/foodTokenService');

const router = express.Router();

// Helper to build safe UPDATE statements with explicit column allowlists
const BOOLEAN_FIELDS = new Set([
    'is_active', 'leaderboard_published', 'results_locked', 'timer_enabled',
    'marks_visible', 'feedback_visible', 'phase_scores_visible', 'is_required',
    'food_tokens_enabled'
]);
const DATETIME_FIELDS = new Set([
    'start_date', 'end_date', 'registration_deadline'
]);
const JSON_FIELDS = new Set([
    'assigned_jury_ids', 'criteria_indices', 'task_schema'
]);

function buildSafeUpdate(body, allowedColumns) {
    const entries = Object.entries(body).filter(([k]) => allowedColumns.includes(k));
    if (entries.length === 0) return null;
    const setClauses = entries.map(([k]) => `${k} = ?`);
    const values = entries.map(([k, v]) => {
        if (BOOLEAN_FIELDS.has(k) && typeof v === 'boolean') return v ? 1 : 0;
        if (DATETIME_FIELDS.has(k)) return db.toMySqlDateTime(v);
        if (JSON_FIELDS.has(k) && v !== null && v !== undefined && typeof v !== 'string') {
            return JSON.stringify(v);
        }
        return v;
    });
    return { setClause: setClauses.join(', '), values };
}

function parseJsonArrayField(val) {
    if (!val) return [];
    if (Array.isArray(val)) return val;
    try {
        const parsed = JSON.parse(val);
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
}

function parseCriteriaIndicesField(val) {
    const arr = parseJsonArrayField(val)
        .map((n) => Number(n))
        .filter((n) => Number.isInteger(n) && n >= 0);
    return arr.length > 0 ? arr : null;
}

function resolveJuryPhaseAccess(userId, phase, teamAssign, domainAssign) {
    if (!phase) return { allowed: false, criteriaIndices: null };
    const isEvaluable =
        !phase.slot_type ||
        phase.slot_type === 'submission_phase' ||
        phase.slot_type === 'evaluation' ||
        Number(phase.max_marks || 0) > 0;
    if (!isEvaluable) return { allowed: false, criteriaIndices: null };

    const phaseJuryIds = parseJsonArrayField(phase.assigned_jury_ids).map(String);
    if (phaseJuryIds.length > 0 && !phaseJuryIds.includes(String(userId))) {
        return { allowed: false, criteriaIndices: null };
    }

    const teamPhaseIds = teamAssign ? parseJsonArrayField(teamAssign.phase_ids).map(String) : [];
    const domainPhaseIds = domainAssign ? parseJsonArrayField(domainAssign.phase_ids).map(String) : [];

    if (teamAssign) {
        if (teamPhaseIds.length > 0 && !teamPhaseIds.includes(String(phase.id))) {
            return { allowed: false, criteriaIndices: null };
        }
    } else if (domainAssign) {
        if (domainPhaseIds.length > 0 && !domainPhaseIds.includes(String(phase.id))) {
            return { allowed: false, criteriaIndices: null };
        }
    } else {
        return { allowed: false, criteriaIndices: null };
    }

    const assignCriteria =
        (teamAssign && parseCriteriaIndicesField(teamAssign.criteria_indices)) ||
        (domainAssign && parseCriteriaIndicesField(domainAssign.criteria_indices)) ||
        null;
    const phaseCriteria = parseCriteriaIndicesField(phase.criteria_indices);

    let criteriaIndices = assignCriteria || phaseCriteria || null;
    if (assignCriteria && phaseCriteria) {
        const intersected = assignCriteria.filter((i) => phaseCriteria.includes(i));
        criteriaIndices = intersected.length > 0 ? intersected : assignCriteria;
    }

    return { allowed: true, criteriaIndices };
}

// Public routes (no auth required)
router.get('/public/timer', async (req, res) => {
    try {
        const hackathon = await db.getOne(
            'SELECT id, name, start_date, end_date, timer_enabled, is_active FROM hackathons WHERE is_active = 1 ORDER BY created_at DESC LIMIT 1'
        );
        if (!hackathon) return res.json({ hackathon: null, phase: null, phases: [] });
        const phases = await db.query(
            'SELECT id, name, description, start_date, end_date, timer_enabled, is_active, sort_order, slot_type, max_marks FROM phases WHERE hackathon_id = ? ORDER BY sort_order, start_date',
            [hackathon.id]
        );
        const now = Date.now();
        const activePhase =
            phases.find((p) => p.is_active === 1) ||
            phases.find((p) => p.start_date && p.end_date && new Date(p.start_date).getTime() <= now && new Date(p.end_date).getTime() >= now) ||
            null;
        res.json({ hackathon, phase: activePhase, phases });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

router.get('/public/landing', async (req, res) => {
    try {
        const hackathons = await db.query(
            `SELECT h.id, h.name, h.description, h.instructions, h.start_date, h.end_date,
                    h.registration_deadline, h.is_active, h.max_team_size, h.winner_count,
                    h.timer_enabled, h.leaderboard_published,
                    (SELECT COUNT(*) FROM teams t WHERE t.hackathon_id = h.id) as team_count,
                    (SELECT COUNT(*) FROM phases p WHERE p.hackathon_id = h.id) as phase_count
             FROM hackathons h
             ORDER BY h.is_active DESC, h.created_at DESC`
        );
        const domains = await db.query('SELECT id, hackathon_id, name FROM domains ORDER BY name');
        const stats = await db.getOne(
            `SELECT
                (SELECT COUNT(*) FROM hackathons) as total_hackathons,
                (SELECT COUNT(*) FROM hackathons WHERE is_active = 1) as active_hackathons,
                (SELECT COUNT(*) FROM teams) as total_teams,
                (SELECT COUNT(*) FROM user_roles WHERE role = 'student') as total_students`
        );

        res.json({
            hackathons: hackathons.map((h) => ({
                ...h,
                domains: domains.filter((d) => d.hackathon_id === h.id).map((d) => d.name),
            })),
            stats: stats || { total_hackathons: 0, active_hackathons: 0, total_teams: 0, total_students: 0 },
        });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

router.post('/public/college-inquiry', async (req, res) => {
    try {
        const {
            college_name,
            contact_name,
            email,
            phone,
            proposed_title,
            preferred_date,
            expected_participants,
            domains_interest,
            message,
        } = req.body;

        if (!college_name || !contact_name || !email || !proposed_title) {
            return res.status(400).json({ error: 'College name, contact name, email, and hackathon title are required.' });
        }

        const id = crypto.randomUUID();
        await db.execute(
            `INSERT INTO college_hackathon_requests (
                id, college_name, contact_name, email, phone, proposed_title,
                preferred_date, expected_participants, domains_interest, message, status
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
            [
                id,
                String(college_name).trim(),
                String(contact_name).trim(),
                String(email).trim().toLowerCase(),
                phone ? String(phone).trim() : null,
                String(proposed_title).trim(),
                preferred_date ? db.toMySqlDateTime(preferred_date) : null,
                Number(expected_participants) || 100,
                domains_interest ? String(domains_interest).trim() : null,
                message ? String(message).trim() : null,
            ]
        );

        // Notify all admins
        try {
            const admins = await db.query("SELECT user_id FROM user_roles WHERE role = 'admin' AND approved = 1");
            for (const adm of admins) {
                await db.execute(
                    'INSERT INTO notifications (id, user_id, title, message, type) VALUES (?, ?, ?, ?, ?)',
                    [
                        crypto.randomUUID(),
                        adm.user_id,
                        '🏫 New College Hackathon Request',
                        `${college_name} wants to conduct "${proposed_title}" (${expected_participants || 100} participants).`,
                        'info',
                    ]
                );
            }
        } catch (_) { /* non-fatal */ }

        res.status(201).json({ id, success: true });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

router.get('/team-invites/:token', async (req, res) => {
    try {
        const { token } = req.params;
        const sql = `SELECT i.*, t.name as team_name, t.hackathon_id, d.name as domain_name, h.max_team_size,
                     (SELECT COUNT(*) FROM team_members WHERE team_id = i.team_id) as member_count
                     FROM team_invites i 
                     JOIN teams t ON i.team_id = t.id 
                     LEFT JOIN domains d ON t.domain_id = d.id
                     JOIN hackathons h ON t.hackathon_id = h.id
                     WHERE i.code = ?`;
        const invite = await db.getOne(sql, [token]);
        if (!invite) return res.status(404).json({ error: 'Invite not found' });
        if (invite.expires_at && new Date(invite.expires_at).getTime() < Date.now()) {
            return res.status(410).json({ error: 'Invite expired' });
        }
        if (invite.max_uses && invite.uses >= invite.max_uses) {
            return res.status(410).json({ error: 'Invite expired' });
        }
        res.json(invite);
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

router.use(authenticateToken);

// Helper to execute simple CRUD
const getAll = (table) => async (req, res) => {
    try {
        const rows = await db.query(`SELECT * FROM ${table} ORDER BY created_at DESC`);
        res.json(rows);
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
};

// Hackathons
router.get('/hackathons', getAll('hackathons'));
router.post('/hackathons', requireRole('admin'), async (req, res) => {
    try {
        const id = crypto.randomUUID();
        const {
            name, description, start_date, end_date, winner_count, max_team_size,
            instructions, registration_deadline, communication_url, communication_label,
            resources_json, phases, food_tokens_enabled, food_slots
        } = req.body;
        if (!name || !String(name).trim()) return res.status(400).json({ error: 'Hackathon name is required' });
        const resourcesStr = resources_json ? (typeof resources_json === 'string' ? resources_json : JSON.stringify(resources_json)) : null;
        await db.execute(
            'INSERT INTO hackathons (id, name, description, start_date, end_date, winner_count, max_team_size, instructions, registration_deadline, communication_url, communication_label, resources_json, food_tokens_enabled, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [id, String(name).trim(), description || null, db.toMySqlDateTime(start_date), db.toMySqlDateTime(end_date), winner_count || 3, max_team_size || 4, instructions || null, db.toMySqlDateTime(registration_deadline), communication_url || null, communication_label || 'Join Hackathon Discord', resourcesStr, food_tokens_enabled ? 1 : 0, req.user.id]
        );

        if (Array.isArray(phases) && phases.length > 0) {
            for (let i = 0; i < phases.length; i++) {
                const p = phases[i];
                const phaseId = crypto.randomUUID();
                await db.execute(
                    'INSERT INTO phases (id, name, description, hackathon_id, max_marks, start_date, end_date, timer_enabled, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
                    [phaseId, p.name, p.description || '', id, p.max_marks ?? 100, db.toMySqlDateTime(p.start_date), db.toMySqlDateTime(p.end_date), p.timer_enabled === false ? 0 : 1, i + 1]
                );
            }
        }

        if (Array.isArray(food_slots) && food_slots.length > 0) {
            await replaceFoodSlotsForHackathon(id, food_slots);
        }

        res.json({ id, name, description, start_date, end_date, food_tokens_enabled: food_tokens_enabled ? 1 : 0 });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});
router.get('/hackathons/:id', async (req, res) => {
    try {
        const row = await db.getOne('SELECT * FROM hackathons WHERE id = ?', [req.params.id]);
        if (!row) return res.status(404).json({ error: 'Hackathon not found' });
        res.json(row);
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});
router.put('/hackathons/:id', requireRole('admin'), async (req, res) => {
    try {
        const allowed = [
            'name', 'description', 'start_date', 'end_date', 'is_active',
            'winner_count', 'leaderboard_published', 'results_locked', 'timer_enabled',
            'max_team_size', 'instructions', 'registration_deadline',
            'marks_visible', 'feedback_visible', 'phase_scores_visible',
            'communication_url', 'communication_label', 'resources_json',
            'food_tokens_enabled'
        ];
        const parsed = buildSafeUpdate(req.body, allowed);
        if (!parsed) return res.status(400).json({ error: 'No valid fields to update' });
        await db.execute(`UPDATE hackathons SET ${parsed.setClause}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [...parsed.values, req.params.id]);
        if (req.body.food_tokens_enabled) {
            await syncFoodTokensForHackathon(req.params.id);
        }
        res.json({ success: true });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});
router.delete('/hackathons/:id', requireRole('admin'), async (req, res) => {
    try {
        await db.execute('DELETE FROM hackathons WHERE id = ?', [req.params.id]);
        res.json({ success: true });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// Domains
router.get('/domains', async (req, res) => {
    try {
        const { hackathon_id } = req.query;
        let sql = 'SELECT * FROM domains ORDER BY name';
        let params = [];
        if (hackathon_id) { sql = 'SELECT * FROM domains WHERE hackathon_id = ? ORDER BY name'; params = [hackathon_id]; }
        res.json(await db.query(sql, params));
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});
router.post('/domains', requireRole('admin'), async (req, res) => {
    try {
        const id = crypto.randomUUID();
        const { name, description, hackathon_id } = req.body;
        if (!name || !hackathon_id) return res.status(400).json({ error: 'name and hackathon_id are required' });
        await db.execute('INSERT INTO domains (id, name, description, hackathon_id) VALUES (?, ?, ?, ?)', [id, name, description || null, hackathon_id]);
        res.json({ id, name, description, hackathon_id });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});
router.delete('/domains/:id', requireRole('admin'), async (req, res) => {
    try {
        await db.execute('DELETE FROM domains WHERE id = ?', [req.params.id]);
        res.json({ success: true });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});
router.put('/domains/:id', requireRole('admin'), async (req, res) => {
    try {
        const allowed = ['name', 'description', 'evaluation_schema', 'hackathon_id'];
        const parsed = buildSafeUpdate(req.body, allowed);
        if (!parsed) return res.status(400).json({ error: 'No valid fields to update' });
        await db.execute(`UPDATE domains SET ${parsed.setClause} WHERE id = ?`, [...parsed.values, req.params.id]);
        res.json({ success: true });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// Phases
router.get('/phases', async (req, res) => {
    try {
        const { hackathon_id } = req.query;
        let sql = 'SELECT p.*, h.name as hackathon_name FROM phases p LEFT JOIN hackathons h ON p.hackathon_id = h.id ORDER BY p.sort_order';
        let params = [];
        if (hackathon_id) {
            sql = 'SELECT p.*, h.name as hackathon_name FROM phases p LEFT JOIN hackathons h ON p.hackathon_id = h.id WHERE p.hackathon_id = ? ORDER BY p.sort_order';
            params = [hackathon_id];
        }
        res.json(await db.query(sql, params));
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});
router.post('/phases', requireRole('admin'), async (req, res) => {
    try {
        const id = crypto.randomUUID();
        const { name, description, hackathon_id, max_marks, start_date, end_date, timer_enabled, sort_order, slot_type, task_schema, assigned_jury_ids, criteria_indices } = req.body;
        if (!name || !hackathon_id) return res.status(400).json({ error: 'name and hackathon_id are required' });
        const taskSchemaStr = task_schema ? (typeof task_schema === 'string' ? task_schema : JSON.stringify(task_schema)) : null;
        const juryIdsStr = assigned_jury_ids ? (typeof assigned_jury_ids === 'string' ? assigned_jury_ids : JSON.stringify(assigned_jury_ids)) : null;
        const criteriaStr = criteria_indices ? (typeof criteria_indices === 'string' ? criteria_indices : JSON.stringify(criteria_indices)) : null;
        await db.execute(
            'INSERT INTO phases (id, name, description, hackathon_id, max_marks, start_date, end_date, timer_enabled, sort_order, slot_type, task_schema, assigned_jury_ids, criteria_indices) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [id, name, description || null, hackathon_id, max_marks ?? 100, db.toMySqlDateTime(start_date), db.toMySqlDateTime(end_date), timer_enabled === false || timer_enabled === 0 ? 0 : 1, sort_order || 0, slot_type || 'submission_phase', taskSchemaStr, juryIdsStr, criteriaStr]
        );
        res.json({ id, name, hackathon_id });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});
router.put('/phases/:id', requireRole('admin'), async (req, res) => {
    try {
        const allowed = ['name', 'description', 'max_marks', 'start_date', 'end_date', 'timer_enabled', 'is_active', 'sort_order', 'task_schema', 'slot_type', 'assigned_jury_ids', 'criteria_indices'];
        const parsed = buildSafeUpdate(req.body, allowed);
        if (!parsed) return res.status(400).json({ error: 'No valid fields to update' });
        await db.execute(`UPDATE phases SET ${parsed.setClause} WHERE id = ?`, [...parsed.values, req.params.id]);
        res.json({ success: true });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});
router.delete('/phases/:id', requireRole('admin'), async (req, res) => {
    try {
        await db.execute('DELETE FROM phases WHERE id = ?', [req.params.id]);
        res.json({ success: true });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// Shared helper to fetch teams with members and check-in metadata
async function fetchFormattedTeams(hackathonId) {
    const whereClause = hackathonId ? 'WHERE t.hackathon_id = ?' : '';
    const params = hackathonId ? [hackathonId] : [];
    const sql = `
        SELECT t.*, h.name as hackathon_name, d.name as domain_name,
               p.full_name as leader_name, u.email as leader_email,
               oc.name as checked_in_by_org_name, oc.organizer_code as checked_in_by_code,
               pc.full_name as checked_in_by_profile_name
        FROM teams t
        LEFT JOIN hackathons h ON t.hackathon_id = h.id
        LEFT JOIN domains d ON t.domain_id = d.id
        LEFT JOIN profiles p ON t.created_by = p.user_id
        LEFT JOIN users u ON t.created_by = u.id
        LEFT JOIN organizers oc ON t.checked_in_by = oc.user_id
        LEFT JOIN profiles pc ON t.checked_in_by = pc.user_id
        ${whereClause}
        ORDER BY t.created_at DESC
    `;
    const teams = await db.query(sql, params);

    const memberSql = `
        SELECT tm.*, p.full_name, p.avatar_url, u.email as profile_email
        FROM team_members tm
        LEFT JOIN profiles p ON tm.user_id = p.user_id
        LEFT JOIN users u ON tm.user_id = u.id
    `;
    const allMembers = await db.query(memberSql);

    return teams.map(t => {
        const members = allMembers.filter(m => m.team_id === t.id).map(m => ({
            id: m.id,
            user_id: m.user_id,
            is_leader: m.is_leader === 1,
            college_name: m.college_name,
            phone: m.phone,
            department: m.department,
            email: m.email || m.profile_email,
            country_code: m.country_code,
            city: m.city || null,
            address: m.address || null,
            state_name: m.state_name || null,
            gender: m.gender || null,
            attendance_mode: m.attendance_mode || null,
            referred_by: m.referred_by || null,
            payment_date: m.payment_date || null,
            checkin_status: m.checkin_status || 'pending',
            checked_in_at: m.checked_in_at || null,
            profiles: {
                full_name: m.full_name,
                avatar_url: m.avatar_url
            }
        }));
        const registeredCount = Math.max(Number(t.registered_count || 0), members.length);
        const checkedMembersCount = members.filter(m => m.checkin_status === 'checked_in').length;
        let checkedInCount = Math.max(Number(t.checked_in_count || 0), checkedMembersCount);
        if (checkedInCount === 0 && t.checkin_status === 'checked_in') {
            checkedInCount = Math.max(registeredCount, 1);
        }
        if (registeredCount > 0 && checkedInCount > registeredCount) {
            checkedInCount = registeredCount;
        }
        const pendingCheckinCount = Math.max(0, registeredCount - checkedInCount);
        let derivedStatus = t.checkin_status || 'pending';
        if (derivedStatus !== 'absent') {
            if (checkedInCount <= 0) derivedStatus = 'pending';
            else if (registeredCount > 0 && checkedInCount < registeredCount) derivedStatus = 'partial';
            else derivedStatus = 'checked_in';
        }
        return {
            ...t,
            checkin_status: derivedStatus,
            registered_count: registeredCount,
            checked_in_count: checkedInCount,
            pending_checkin_count: pendingCheckinCount,
            checked_in_by_name: t.checked_in_by_org_name || t.checked_in_by_profile_name || null,
            checked_in_by_code: t.checked_in_by_code || null,
            hackathons: { name: t.hackathon_name },
            domains: { name: t.domain_name },
            members
        };
    });
}

// Admin Teams Management
router.get('/admin/teams', requireRole('admin'), async (req, res) => {
    try {
        const formatted = await fetchFormattedTeams(req.query.hackathon_id);
        res.json(formatted);
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// Organizer Teams & Check-In Management
router.get('/organizer/teams', requireRole('organizer', 'admin'), async (req, res) => {
    try {
        const formatted = await fetchFormattedTeams(req.query.hackathon_id);
        res.json(formatted);
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

router.put('/organizer/teams/:id/checkin', requireRole('organizer', 'admin'), async (req, res) => {
    try {
        const {
            checkin_status,
            checkin_notes,
            checked_in_count,
            registered_count,
            checked_in_member_ids,
        } = req.body;

        const team = await db.getOne('SELECT * FROM teams WHERE id = ?', [req.params.id]);
        if (!team) return res.status(404).json({ error: 'Team not found' });

        const members = await db.query(
            'SELECT id, user_id, is_leader FROM team_members WHERE team_id = ? ORDER BY is_leader DESC, joined_at ASC',
            [req.params.id]
        );

        const regCount =
            registered_count !== undefined && registered_count !== null && registered_count !== ''
                ? Math.max(members.length, Math.max(0, Number(registered_count) || 0))
                : Math.max(Number(team.registered_count || 0), members.length);

        let finalCheckedInCount = 0;
        let checkedMemberIdsSet = new Set();

        if (checkin_status === 'absent') {
            finalCheckedInCount = 0;
        } else if (Array.isArray(checked_in_member_ids)) {
            const validMemberIds = new Set(members.map((m) => m.id));
            for (const mid of checked_in_member_ids) {
                if (validMemberIds.has(mid)) checkedMemberIdsSet.add(mid);
            }
            if (checked_in_count !== undefined && checked_in_count !== null && checked_in_count !== '') {
                const parsedCount = Math.max(0, Number(checked_in_count) || 0);
                if (regCount > 0 && parsedCount > regCount) {
                    return res.status(400).json({ error: `Checked-in count cannot exceed registered members (${regCount}).` });
                }
                finalCheckedInCount = Math.max(parsedCount, checkedMemberIdsSet.size);
                if (regCount > 0 && finalCheckedInCount > regCount) {
                    finalCheckedInCount = regCount;
                }
            } else {
                finalCheckedInCount = checkedMemberIdsSet.size;
            }
        } else if (checked_in_count !== undefined && checked_in_count !== null && checked_in_count !== '') {
            finalCheckedInCount = Math.max(0, Number(checked_in_count) || 0);
            if (regCount > 0 && finalCheckedInCount > regCount) {
                return res.status(400).json({ error: `Checked-in count (${finalCheckedInCount}) cannot exceed registered members (${regCount}).` });
            }
            for (let i = 0; i < Math.min(finalCheckedInCount, members.length); i++) {
                checkedMemberIdsSet.add(members[i].id);
            }
        } else {
            if (!['checked_in', 'pending', 'absent', 'partial'].includes(checkin_status)) {
                return res.status(400).json({ error: 'Invalid check-in status' });
            }
            if (checkin_status === 'checked_in') {
                finalCheckedInCount = Math.max(regCount, 1);
                members.forEach((m) => checkedMemberIdsSet.add(m.id));
            } else {
                finalCheckedInCount = 0;
            }
        }

        let nextStatus = 'pending';
        if (checkin_status === 'absent') {
            nextStatus = 'absent';
        } else if (finalCheckedInCount <= 0) {
            nextStatus = 'pending';
        } else if (regCount > 0 && finalCheckedInCount < regCount) {
            nextStatus = 'partial';
        } else {
            nextStatus = 'checked_in';
        }

        const checkedInAt = finalCheckedInCount > 0 ? db.toMySqlDateTime(new Date()) : null;
        const checkedInBy = finalCheckedInCount > 0 ? req.user.id : null;

        await db.execute(
            `UPDATE teams
             SET checkin_status = ?, registered_count = ?, checked_in_count = ?,
                 checked_in_at = ?, checked_in_by = ?, checkin_notes = ?
             WHERE id = ?`,
            [nextStatus, regCount, finalCheckedInCount, checkedInAt, checkedInBy, checkin_notes || null, req.params.id]
        );

        for (const m of members) {
            const isMemberChecked = checkedMemberIdsSet.has(m.id);
            await db.execute(
                'UPDATE team_members SET checkin_status = ?, checked_in_at = ?, checked_in_by = ? WHERE id = ?',
                [isMemberChecked ? 'checked_in' : 'pending', isMemberChecked ? checkedInAt : null, isMemberChecked ? checkedInBy : null, m.id]
            );
        }

        await syncFoodTokensForHackathon(team.hackathon_id);

        res.json({
            success: true,
            checkin_status: nextStatus,
            registered_count: regCount,
            checked_in_count: finalCheckedInCount,
            pending_count: Math.max(0, regCount - finalCheckedInCount),
            checked_in_at: checkedInAt,
        });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// Admin Organizers Management
async function generateNextOrganizerCode() {
    const rows = await db.query("SELECT organizer_code FROM organizers WHERE organizer_code LIKE 'MS%'");
    let maxNum = 0;
    for (const row of rows) {
        const match = /^MS(\d+)$/i.exec(row.organizer_code || '');
        if (match) {
            const num = parseInt(match[1], 10);
            if (num > maxNum) maxNum = num;
        }
    }
    return `MS${String(maxNum + 1).padStart(4, '0')}`;
}

router.get('/admin/organizers', requireRole('admin'), async (req, res) => {
    try {
        const rows = await db.query(
            'SELECT id, user_id, organizer_code, name, email, phone, is_active, created_at FROM organizers ORDER BY created_at DESC'
        );
        res.json(rows);
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

router.post('/admin/organizers', requireRole('admin'), async (req, res) => {
    try {
        const { name, email, phone } = req.body;
        if (!name || !String(name).trim() || !email || !String(email).trim() || !phone || !String(phone).trim()) {
            return res.status(400).json({ error: 'Name, email, and phone number are required.' });
        }

        const cleanName = String(name).trim();
        const cleanEmail = String(email).trim().toLowerCase();
        const cleanPhone = String(phone).trim();

        const existingUser = await db.getOne('SELECT id FROM users WHERE LOWER(email) = LOWER(?)', [cleanEmail]);
        if (existingUser) {
            return res.status(400).json({ error: 'An account with this email already exists.' });
        }

        const bcrypt = require('bcrypt');
        const userId = crypto.randomUUID();
        const organizerId = crypto.randomUUID();
        const organizerCode = await generateNextOrganizerCode();
        const randomHash = await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 10);

        await db.execute(
            'INSERT INTO users (id, email, password_hash) VALUES (?, ?, ?)',
            [userId, cleanEmail, randomHash]
        );
        await db.execute(
            'INSERT INTO profiles (id, user_id, full_name) VALUES (?, ?, ?)',
            [crypto.randomUUID(), userId, cleanName]
        );
        await db.execute(
            'INSERT INTO user_roles (id, user_id, role, approved) VALUES (?, ?, ?, 1)',
            [crypto.randomUUID(), userId, 'organizer']
        );
        await db.execute(
            'INSERT INTO organizers (id, user_id, organizer_code, name, email, phone, is_active, created_by) VALUES (?, ?, ?, ?, ?, ?, 1, ?)',
            [organizerId, userId, organizerCode, cleanName, cleanEmail, cleanPhone, req.user.id]
        );

        res.status(201).json({
            id: organizerId,
            user_id: userId,
            organizer_code: organizerCode,
            name: cleanName,
            email: cleanEmail,
            phone: cleanPhone,
            is_active: 1
        });
    } catch (e) {
        if (e.code === 'ER_DUP_ENTRY' || e.errno === 1062) {
            return res.status(400).json({ error: 'Organizer with this email or code already exists.' });
        }
        res.status(500).json({ error: e.message });
    }
});

router.delete('/admin/organizers/:id', requireRole('admin'), async (req, res) => {
    try {
        const org = await db.getOne('SELECT id, user_id FROM organizers WHERE id = ?', [req.params.id]);
        if (!org) return res.status(404).json({ error: 'Organizer not found' });
        await db.execute('DELETE FROM users WHERE id = ?', [org.user_id]);
        res.json({ success: true });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

router.delete('/admin/teams/:id', requireRole('admin'), async (req, res) => {
    try {
        await db.execute('DELETE FROM teams WHERE id = ?', [req.params.id]);
        res.json({ success: true });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// Teams
router.get('/teams', async (req, res) => {
    try {
        const { hackathon_id } = req.query;
        let sql = 'SELECT t.*, d.name as domain_name FROM teams t LEFT JOIN domains d ON t.domain_id = d.id ORDER BY t.created_at DESC';
        let params = [];
        if (hackathon_id) { sql = 'SELECT t.*, d.name as domain_name FROM teams t LEFT JOIN domains d ON t.domain_id = d.id WHERE t.hackathon_id = ? ORDER BY t.created_at DESC'; params = [hackathon_id]; }
        res.json(await db.query(sql, params));
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});
router.post('/teams', requireRole('student', 'admin'), async (req, res) => {
    try {
        const { name, hackathon_id, domain_id, team_code, team_id, leader_name, leader_email, leader_password, leader_phone, college_name, department } = req.body;
        if (!name || !String(name).trim() || !hackathon_id) {
            return res.status(400).json({ error: 'Team name and hackathon_id are required' });
        }

        const normalizedTeamCode = (team_code || team_id) ? String(team_code || team_id).trim().toUpperCase() : null;

        if (req.user.role === 'student') {
            const joinReq = await db.getOne(
                'SELECT status FROM hackathon_join_requests WHERE hackathon_id = ? AND user_id = ?',
                [hackathon_id, req.user.id]
            );
            if (!joinReq || joinReq.status !== 'approved') {
                return res.status(403).json({ error: 'Your hackathon join request must be approved before creating a team.' });
            }
            const existingMembership = await db.getOne(
                'SELECT tm.id FROM team_members tm JOIN teams t ON tm.team_id = t.id WHERE t.hackathon_id = ? AND tm.user_id = ?',
                [hackathon_id, req.user.id]
            );
            if (existingMembership) {
                return res.status(400).json({ error: 'You are already in a team for this hackathon.' });
            }
        }

        const teamId = crypto.randomUUID();
        let createdBy = req.user.id;
        let leaderUserId = req.user.role === 'student' ? req.user.id : null;

        if (req.user.role === 'admin' && leader_email && String(leader_email).trim()) {
            const cleanLeaderEmail = String(leader_email).trim().toLowerCase();
            const bcrypt = require('bcrypt');
            const explicitPwd = leader_password ? String(leader_password) : null;
            let leaderUser = await db.getOne('SELECT id FROM users WHERE LOWER(email) = LOWER(?)', [cleanLeaderEmail]);
            if (!leaderUser) {
                const uid = crypto.randomUUID();
                const pwdHash = await bcrypt.hash(explicitPwd || 'BrainoHack@2024', 10);
                await db.execute('INSERT INTO users (id, email, password_hash) VALUES (?, ?, ?)', [uid, cleanLeaderEmail, pwdHash]);
                await db.execute('INSERT INTO profiles (id, user_id, full_name) VALUES (?, ?, ?)', [crypto.randomUUID(), uid, leader_name ? String(leader_name).trim() : cleanLeaderEmail.split('@')[0]]);
                await db.execute('INSERT INTO user_roles (id, user_id, role, approved) VALUES (?, ?, ?, 1)', [crypto.randomUUID(), uid, 'student']);
                leaderUser = { id: uid };
            } else if (explicitPwd) {
                const pwdHash = await bcrypt.hash(explicitPwd, 10);
                await db.execute('UPDATE users SET password_hash = ? WHERE id = ?', [pwdHash, leaderUser.id]);
            }
            const existingReq = await db.getOne('SELECT id FROM hackathon_join_requests WHERE hackathon_id = ? AND user_id = ?', [hackathon_id, leaderUser.id]);
            if (!existingReq) {
                await db.execute('INSERT INTO hackathon_join_requests (id, hackathon_id, user_id, status) VALUES (?, ?, ?, ?)', [crypto.randomUUID(), hackathon_id, leaderUser.id, 'approved']);
            }
            leaderUserId = leaderUser.id;
            createdBy = leaderUser.id;
        }

        await db.execute(
            'INSERT INTO teams (id, name, team_code, hackathon_id, domain_id, registered_count, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [teamId, String(name).trim(), normalizedTeamCode, hackathon_id, domain_id || null, leaderUserId ? 1 : 0, createdBy]
        );

        if (leaderUserId) {
            const memberId = crypto.randomUUID();
            await db.execute(
                'INSERT INTO team_members (id, team_id, user_id, is_leader, college_name, phone, department, email) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
                [memberId, teamId, leaderUserId, 1, college_name || null, leader_phone || null, department || null, leader_email ? String(leader_email).trim().toLowerCase() : null]
            );
        }

        res.status(201).json({ id: teamId, name: String(name).trim(), team_code: normalizedTeamCode });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});
router.get('/my-team', async (req, res) => {
    try {
        const { hackathon_id } = req.query;
        const sql = `SELECT tm.team_id, tm.is_leader, t.*, d.name as domain_name, h.name as hackathon_name 
                     FROM team_members tm 
                     JOIN teams t ON tm.team_id = t.id 
                     LEFT JOIN domains d ON t.domain_id = d.id
                     LEFT JOIN hackathons h ON t.hackathon_id = h.id
                     WHERE tm.user_id = ?`;
        const memberships = await db.query(sql, [req.user.id]);

        const formatted = memberships.map(m => ({
            id: m.team_id,
            team_id: m.team_id,
            is_leader: m.is_leader === 1,
            user_id: req.user.id,
            teams: {
                id: m.id,
                name: m.name,
                hackathon_id: m.hackathon_id,
                domain_id: m.domain_id,
                created_by: m.created_by,
                domain_name: m.domain_name,
                hackathon_name: m.hackathon_name
            }
        }));

        let filtered = formatted;
        if (hackathon_id) {
            filtered = formatted.filter(m => m.teams.hackathon_id === hackathon_id);
        }
        if (filtered.length === 0) return res.json(null);
        const primary = filtered[0];

        const members = await db.query(`
            SELECT tm.id, tm.user_id, tm.is_leader, tm.joined_at, tm.college_name, tm.department, p.full_name, p.avatar_url 
            FROM team_members tm 
            LEFT JOIN profiles p ON tm.user_id = p.user_id 
            WHERE tm.team_id = ?`, [primary.team_id]);

        const formattedMembers = members.map(mem => ({
            ...mem,
            is_leader: mem.is_leader === 1,
            profiles: {
                full_name: mem.full_name,
                avatar_url: mem.avatar_url
            }
        }));

        res.json({ ...primary, members: formattedMembers, allTeams: formatted });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});
router.post('/team-members', async (req, res) => {
    try {
        const { team_id, user_id, is_leader } = req.body;
        if (!team_id || !user_id) return res.status(400).json({ error: 'team_id and user_id are required' });

        const team = await db.getOne('SELECT t.*, h.max_team_size FROM teams t JOIN hackathons h ON t.hackathon_id = h.id WHERE t.id = ?', [team_id]);
        if (!team) return res.status(404).json({ error: 'Team not found' });

        if (req.user.role !== 'admin') {
            const leader = await db.getOne('SELECT id FROM team_members WHERE team_id = ? AND user_id = ? AND is_leader = 1', [team_id, req.user.id]);
            if (!leader) return res.status(403).json({ error: 'Only the team leader or admin can add members.' });
        }

        const countRow = await db.getOne('SELECT COUNT(*) as cnt FROM team_members WHERE team_id = ?', [team_id]);
        if (countRow.cnt >= (team.max_team_size || 4)) {
            return res.status(400).json({ error: `Team is full (max ${team.max_team_size || 4} members).` });
        }

        const alreadyInHackathon = await db.getOne(
            'SELECT tm.id FROM team_members tm JOIN teams t ON tm.team_id = t.id WHERE t.hackathon_id = ? AND tm.user_id = ?',
            [team.hackathon_id, user_id]
        );
        if (alreadyInHackathon) {
            return res.status(400).json({ error: 'User is already in a team for this hackathon.' });
        }

        const id = crypto.randomUUID();
        await db.execute('INSERT INTO team_members (id, team_id, user_id, is_leader) VALUES (?, ?, ?, ?)', [id, team_id, user_id, is_leader ? 1 : 0]);
        res.json({ success: true, id });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});
router.delete('/team-members/:id', async (req, res) => {
    try {
        const member = await db.getOne('SELECT * FROM team_members WHERE id = ?', [req.params.id]);
        if (!member) return res.status(404).json({ error: 'Team member not found' });

        if (req.user.role !== 'admin') {
            const isSelf = member.user_id === req.user.id;
            const isLeader = await db.getOne('SELECT id FROM team_members WHERE team_id = ? AND user_id = ? AND is_leader = 1', [member.team_id, req.user.id]);
            if (!isSelf && !isLeader) {
                return res.status(403).json({ error: 'Not authorized to remove this team member.' });
            }
        }

        await db.execute('DELETE FROM team_members WHERE id = ?', [req.params.id]);
        res.json({ success: true });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});
router.post('/team-invites', async (req, res) => {
    try {
        const { team_id } = req.body;
        if (!team_id) return res.status(400).json({ error: 'team_id is required' });

        if (req.user.role !== 'admin') {
            const leader = await db.getOne('SELECT id FROM team_members WHERE team_id = ? AND user_id = ? AND is_leader = 1', [team_id, req.user.id]);
            if (!leader) return res.status(403).json({ error: 'Only the team leader can generate invite links.' });
        }

        const team = await db.getOne('SELECT h.max_team_size FROM teams t JOIN hackathons h ON t.hackathon_id = h.id WHERE t.id = ?', [team_id]);
        const maxUses = Math.max(team?.max_team_size || 4, 10);
        const token = crypto.randomBytes(16).toString('hex');
        const id = crypto.randomUUID();
        const expiresAtDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
        const expiresAt = db.toMySqlDateTime(expiresAtDate);

        await db.execute(
            'INSERT INTO team_invites (id, team_id, code, max_uses, uses, expires_at, created_by) VALUES (?, ?, ?, ?, 0, ?, ?)',
            [id, team_id, token, maxUses, expiresAt, req.user.id]
        );
        res.json({ token, expires_at: expiresAtDate.toISOString() });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});
router.delete('/team-invites/team/:teamId', async (req, res) => {
    try {
        if (req.user.role !== 'admin') {
            const leader = await db.getOne('SELECT id FROM team_members WHERE team_id = ? AND user_id = ? AND is_leader = 1', [req.params.teamId, req.user.id]);
            if (!leader) return res.status(403).json({ error: 'Only the team leader can deactivate invites.' });
        }
        await db.execute('DELETE FROM team_invites WHERE team_id = ?', [req.params.teamId]);
        res.json({ success: true });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});
router.get('/profiles/search', async (req, res) => {
    try {
        const { query } = req.query;
        if (!query) return res.json([]);
        const rows = await db.query(
            `SELECT p.user_id, p.full_name 
             FROM profiles p 
             JOIN user_roles r ON p.user_id = r.user_id 
             WHERE r.role = 'student' AND p.full_name LIKE ? 
             LIMIT 10`,
            [`%${query}%`]
        );
        res.json(rows);
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});
router.post('/teams/join', requireRole('student'), async (req, res) => {
    try {
        const { team_id, invite_token, college_name, phone, department, email, country_code } = req.body;
        if (!team_id) return res.status(400).json({ error: 'team_id is required' });

        if (invite_token) {
            const invite = await db.getOne('SELECT * FROM team_invites WHERE code = ? AND team_id = ?', [invite_token, team_id]);
            if (!invite) return res.status(404).json({ error: 'Invite not found or deactivated.' });
            if (invite.expires_at && new Date(invite.expires_at).getTime() < Date.now()) {
                return res.status(410).json({ error: 'This invite has expired.' });
            }
            if (invite.max_uses && invite.uses >= invite.max_uses) {
                return res.status(410).json({ error: 'This invite has reached its usage limit.' });
            }
        }

        const team = await db.getOne('SELECT t.*, h.max_team_size FROM teams t JOIN hackathons h ON t.hackathon_id = h.id WHERE t.id = ?', [team_id]);
        if (!team) return res.status(404).json({ error: 'Team not found' });

        const alreadySameTeam = await db.getOne('SELECT id FROM team_members WHERE team_id = ? AND user_id = ?', [team_id, req.user.id]);
        if (alreadySameTeam) return res.status(409).json({ error: 'You are already a member of this team.' });

        const alreadyInHackathon = await db.getOne(
            'SELECT tm.id FROM team_members tm JOIN teams t ON tm.team_id = t.id WHERE t.hackathon_id = ? AND tm.user_id = ?',
            [team.hackathon_id, req.user.id]
        );
        if (alreadyInHackathon) return res.status(409).json({ error: 'You are already in another team for this hackathon.' });

        const countRow = await db.getOne('SELECT COUNT(*) as cnt FROM team_members WHERE team_id = ?', [team_id]);
        if (countRow.cnt >= (team.max_team_size || 4)) {
            return res.status(400).json({ error: 'This team is full.' });
        }

        const id = crypto.randomUUID();
        await db.execute(
            'INSERT INTO team_members (id, team_id, user_id, is_leader, college_name, phone, department, email, country_code) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [id, team_id, req.user.id, 0, college_name, phone, department, email, country_code]
        );
        await db.execute(
            'UPDATE teams SET registered_count = GREATEST(registered_count, (SELECT COUNT(*) FROM team_members WHERE team_id = ?)) WHERE id = ?',
            [team_id, team_id]
        );

        if (invite_token) {
            await db.execute('UPDATE team_invites SET uses = uses + 1 WHERE code = ?', [invite_token]);
        }

        res.json({ success: true });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// Submissions
router.get('/submissions', async (req, res) => {
    try {
        const { team_id } = req.query;
        if (!team_id) return res.json([]);
        if (req.user.role === 'student') {
            const member = await db.getOne('SELECT id FROM team_members WHERE team_id = ? AND user_id = ?', [team_id, req.user.id]);
            if (!member) return res.status(403).json({ error: 'Not authorized to view this team\'s submissions.' });
        } else if (req.user.role === 'jury') {
            if (!req.user.approved) return res.status(403).json({ error: 'Jury approval pending.' });
            const teamMeta = await db.getOne('SELECT id, hackathon_id, domain_id FROM teams WHERE id = ?', [team_id]);
            if (!teamMeta) return res.status(404).json({ error: 'Team not found.' });
            const teamAssign = await db.getOne('SELECT * FROM team_jury_assignments WHERE team_id = ? AND jury_user_id = ?', [team_id, req.user.id]);
            const domainAssign = teamMeta.domain_id
                ? await db.getOne('SELECT * FROM jury_assignments WHERE user_id = ? AND domain_id = ? AND hackathon_id = ?', [req.user.id, teamMeta.domain_id, teamMeta.hackathon_id])
                : null;
            if (!teamAssign && !domainAssign) return res.status(403).json({ error: 'Not assigned to this team.' });

            const rows = await db.query(
                `SELECT s.*, p.name as phase_name, p.max_marks, p.slot_type, p.assigned_jury_ids, p.criteria_indices
                 FROM submissions s LEFT JOIN phases p ON s.phase_id = p.id
                 WHERE s.team_id = ? ORDER BY s.created_at`,
                [team_id]
            );
            const filtered = rows.filter((row) =>
                resolveJuryPhaseAccess(
                    req.user.id,
                    { id: row.phase_id, slot_type: row.slot_type, max_marks: row.max_marks, assigned_jury_ids: row.assigned_jury_ids, criteria_indices: row.criteria_indices },
                    teamAssign,
                    domainAssign
                ).allowed
            );
            return res.json(filtered);
        }
        const rows = await db.query(
            'SELECT s.*, p.name as phase_name, p.max_marks FROM submissions s LEFT JOIN phases p ON s.phase_id = p.id WHERE s.team_id = ? ORDER BY s.created_at',
            [team_id]
        );
        res.json(rows);
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});
router.post('/submissions', requireRole('student', 'admin'), async (req, res) => {
    try {
        const { team_id, phase_id, submission_data } = req.body;
        if (!team_id || !phase_id) return res.status(400).json({ error: 'team_id and phase_id are required' });

        if (req.user.role === 'student') {
            const member = await db.getOne('SELECT id FROM team_members WHERE team_id = ? AND user_id = ?', [team_id, req.user.id]);
            if (!member) return res.status(403).json({ error: 'You are not a member of this team.' });
        }

        const phase = await db.getOne('SELECT * FROM phases WHERE id = ?', [phase_id]);
        if (!phase) return res.status(404).json({ error: 'Phase not found' });
        if (phase.end_date && new Date(phase.end_date).getTime() < Date.now()) {
            return res.status(400).json({ error: 'This phase deadline has passed.' });
        }

        const jsonStr = typeof submission_data === 'string' ? submission_data : JSON.stringify(submission_data);
        const existing = await db.getOne('SELECT id, status FROM submissions WHERE team_id = ? AND phase_id = ?', [team_id, phase_id]);

        if (req.user.role === 'student' && !phase.is_active && existing?.status !== 'rejected') {
            return res.status(400).json({ error: 'This phase is not active.' });
        }

        if (existing) {
            await db.execute(
                'UPDATE submissions SET submission_data = ?, status = ?, submitted_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
                [jsonStr, 'submitted', existing.id]
            );
            return res.json({ id: existing.id, updated: true });
        }
        const id = crypto.randomUUID();
        await db.execute(
            'INSERT INTO submissions (id, team_id, phase_id, submission_data, status, submitted_at) VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)',
            [id, team_id, phase_id, jsonStr, 'submitted']
        );
        res.json({ id });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// Admin Users Management
router.get('/admin/users', requireRole('admin'), async (req, res) => {
    try {
        const users = await db.query(`
            SELECT u.id, u.email, u.created_at, p.full_name, p.avatar_url,
                   p.jury_code, p.phone, p.organization, p.expertise,
                   r.role, r.approved, r.id as role_id
            FROM users u
            LEFT JOIN profiles p ON u.id = p.user_id
            LEFT JOIN user_roles r ON u.id = r.user_id
            ORDER BY u.created_at DESC
        `);
        res.json(users);
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

router.post('/admin/users', requireRole('admin'), async (req, res) => {
    try {
        const bcrypt = require('bcrypt');
        const { email, password, full_name, role, approved } = req.body;
        if (!email) return res.status(400).json({ error: 'Email is required' });
        const normalizedEmail = String(email).trim().toLowerCase();
        const existing = await db.getOne('SELECT id FROM users WHERE LOWER(email) = LOWER(?)', [normalizedEmail]);
        if (existing) return res.status(400).json({ error: 'User already exists' });
        const id = crypto.randomUUID();
        const hash = await bcrypt.hash(password || 'BrainoHack@2024', 10);
        await db.execute('INSERT INTO users (id, email, password_hash) VALUES (?, ?, ?)', [id, normalizedEmail, hash]);
        await db.execute('INSERT INTO profiles (id, user_id, full_name) VALUES (?, ?, ?)', [crypto.randomUUID(), id, full_name || normalizedEmail.split('@')[0]]);

        const isApproved = approved !== undefined ? (approved ? 1 : 0) : 1;
        await db.execute('INSERT INTO user_roles (id, user_id, role, approved) VALUES (?, ?, ?, ?)', [crypto.randomUUID(), id, role || 'student', isApproved]);
        res.json({ id });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

router.put('/admin/users/:id', requireRole('admin'), async (req, res) => {
    try {
        const { full_name, role, approved } = req.body;
        if (full_name !== undefined) await db.execute('UPDATE profiles SET full_name = ? WHERE user_id = ?', [full_name, req.params.id]);
        if (role !== undefined || approved !== undefined) {
            const existing = await db.getOne('SELECT id, role, approved FROM user_roles WHERE user_id = ?', [req.params.id]);
            const targetRole = role !== undefined ? role : (existing ? existing.role : 'student');
            let targetApproved;
            if (approved !== undefined) {
                targetApproved = approved ? 1 : 0;
            } else if (existing) {
                targetApproved = existing.approved;
            } else {
                targetApproved = (targetRole === 'admin' || targetRole === 'student') ? 1 : 0;
            }

            if (existing) {
                await db.execute('UPDATE user_roles SET role = ?, approved = ? WHERE user_id = ?', [targetRole, targetApproved, req.params.id]);
            } else {
                await db.execute('INSERT INTO user_roles (id, user_id, role, approved) VALUES (?, ?, ?, ?)', [crypto.randomUUID(), req.params.id, targetRole, targetApproved]);
            }
        }
        res.json({ success: true });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

router.put('/admin/users/:id/approve', requireRole('admin'), async (req, res) => {
    try {
        await db.execute('UPDATE user_roles SET approved = 1 WHERE user_id = ?', [req.params.id]);
        res.json({ success: true });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

router.put('/admin/users/:id/revoke', requireRole('admin'), async (req, res) => {
    try {
        await db.execute('UPDATE user_roles SET approved = 0 WHERE user_id = ?', [req.params.id]);
        res.json({ success: true });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

router.delete('/admin/users/:id', requireRole('admin'), async (req, res) => {
    try {
        await db.execute('DELETE FROM users WHERE id = ?', [req.params.id]);
        res.json({ success: true });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// Users Roles
router.get('/users/roles', requireRole('admin'), async (req, res) => {
    try {
        const roles = await db.query(`
            SELECT r.*, p.full_name, p.avatar_url, u.email 
            FROM user_roles r 
            LEFT JOIN profiles p ON r.user_id = p.user_id 
            LEFT JOIN users u ON r.user_id = u.id 
            ORDER BY r.created_at DESC
        `);
        res.json(roles);
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});
router.get('/users/jury/approved', requireRole('admin'), async (req, res) => {
    try {
        const juryUsers = await db.query(`
            SELECT r.user_id, p.full_name, p.jury_code, p.phone, p.organization, p.expertise, u.email 
            FROM user_roles r 
            LEFT JOIN profiles p ON r.user_id = p.user_id 
            LEFT JOIN users u ON r.user_id = u.id 
            WHERE r.role = 'jury' AND r.approved = 1
        `);
        res.json(juryUsers);
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});
router.put('/users/roles/:id/approve', requireRole('admin'), async (req, res) => {
    try {
        await db.execute('UPDATE user_roles SET approved = 1 WHERE id = ?', [req.params.id]);
        res.json({ success: true });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});
router.delete('/users/roles/:id', requireRole('admin'), async (req, res) => {
    try {
        await db.execute('DELETE FROM user_roles WHERE id = ?', [req.params.id]);
        res.json({ success: true });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// Join Requests
router.get('/join-requests', requireRole('admin'), async (req, res) => {
    try {
        const { hackathon_id } = req.query;
        let sql = `SELECT r.*, h.name as hackathon_name, p.full_name, p.avatar_url, u.email,
                   (SELECT name FROM teams WHERE hackathon_id = r.hackathon_id AND created_by = r.user_id LIMIT 1) as team_name
                   FROM hackathon_join_requests r 
                   LEFT JOIN hackathons h ON r.hackathon_id = h.id 
                   LEFT JOIN profiles p ON r.user_id = p.user_id 
                   LEFT JOIN users u ON r.user_id = u.id
                   ORDER BY r.created_at DESC`;
        let params = [];
        if (hackathon_id) {
            sql = `SELECT r.*, h.name as hackathon_name, p.full_name, p.avatar_url, u.email,
                   (SELECT name FROM teams WHERE hackathon_id = r.hackathon_id AND created_by = r.user_id LIMIT 1) as team_name
                   FROM hackathon_join_requests r 
                   LEFT JOIN hackathons h ON r.hackathon_id = h.id 
                   LEFT JOIN profiles p ON r.user_id = p.user_id 
                   LEFT JOIN users u ON r.user_id = u.id
                   WHERE r.hackathon_id = ? 
                   ORDER BY r.created_at DESC`;
            params = [hackathon_id];
        }
        res.json(await db.query(sql, params));
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});
router.get('/my-join-requests', async (req, res) => {
    try {
        const sql = 'SELECT r.*, h.name, h.description, h.start_date, h.end_date, h.is_active FROM hackathon_join_requests r LEFT JOIN hackathons h ON r.hackathon_id = h.id WHERE r.user_id = ?';
        res.json(await db.query(sql, [req.user.id]));
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});
router.post('/join-requests', requireRole('student'), async (req, res) => {
    try {
        const { hackathon_id } = req.body;
        if (!hackathon_id) return res.status(400).json({ error: 'hackathon_id is required' });
        const hack = await db.getOne('SELECT id, is_active FROM hackathons WHERE id = ?', [hackathon_id]);
        if (!hack || !hack.is_active) return res.status(400).json({ error: 'Hackathon is not active.' });
        const id = crypto.randomUUID();
        await db.execute('INSERT INTO hackathon_join_requests (id, hackathon_id, user_id) VALUES (?, ?, ?)', [id, hackathon_id, req.user.id]);
        res.json({ id });
    } catch (e) {
        if (e.code === 'ER_DUP_ENTRY' || e.errno === 1062) {
            return res.status(400).json({ error: 'duplicate join request' });
        }
        res.status(500).json({ error: e.message });
    }
});
router.delete('/join-requests/:id', async (req, res) => {
    try {
        const existing = await db.getOne('SELECT user_id FROM hackathon_join_requests WHERE id = ?', [req.params.id]);
        if (!existing) return res.status(404).json({ error: 'Join request not found' });
        if (req.user.role !== 'admin' && existing.user_id !== req.user.id) {
            return res.status(403).json({ error: 'Not authorized to cancel this request.' });
        }
        await db.execute('DELETE FROM hackathon_join_requests WHERE id = ?', [req.params.id]);
        res.json({ success: true });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});
router.put('/join-requests/:id', requireRole('admin'), async (req, res) => {
    try {
        const { status, rejection_reason } = req.body;
        if (!['approved', 'rejected', 'pending'].includes(status)) {
            return res.status(400).json({ error: 'Invalid status' });
        }
        await db.execute('UPDATE hackathon_join_requests SET status = ?, rejection_reason = ? WHERE id = ?', [status, rejection_reason || null, req.params.id]);
        try {
            const req_row = await db.getOne('SELECT r.user_id, h.name as hackathon_name FROM hackathon_join_requests r LEFT JOIN hackathons h ON r.hackathon_id = h.id WHERE r.id = ?', [req.params.id]);
            if (req_row) {
                const notifId = crypto.randomUUID();
                const isApproved = status === 'approved';
                await db.execute('INSERT INTO notifications (id, user_id, title, message, type) VALUES (?, ?, ?, ?, ?)', [
                    notifId, req_row.user_id,
                    isApproved ? '🎉 Application Approved!' : '❌ Application Update',
                    isApproved ? `Your request to join "${req_row.hackathon_name}" has been approved. You can now create or join a team!`
                        : `Your request for "${req_row.hackathon_name}" was not approved.${rejection_reason ? ' Reason: ' + rejection_reason : ''}`,
                    isApproved ? 'success' : 'warning'
                ]);
            }
        } catch (_) { }
        res.json({ success: true });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// Jury Assignments (legacy)
router.get('/jury-assignments', requireRole('admin'), async (req, res) => {
    try {
        const { hackathon_id } = req.query;
        let sql = 'SELECT a.*, d.name as domain_name, h.name as hackathon_name, p.full_name as profile_name FROM jury_assignments a LEFT JOIN domains d ON a.domain_id = d.id LEFT JOIN hackathons h ON a.hackathon_id = h.id LEFT JOIN profiles p ON a.user_id = p.user_id ORDER BY a.created_at DESC';
        let params = [];
        if (hackathon_id) { sql = 'SELECT a.*, d.name as domain_name, h.name as hackathon_name, p.full_name as profile_name FROM jury_assignments a LEFT JOIN domains d ON a.domain_id = d.id LEFT JOIN hackathons h ON a.hackathon_id = h.id LEFT JOIN profiles p ON a.user_id = p.user_id WHERE a.hackathon_id = ? ORDER BY a.created_at DESC'; params = [hackathon_id]; }
        res.json(await db.query(sql, params));
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});
router.post('/jury-assignments', requireRole('admin'), async (req, res) => {
    try {
        const id = crypto.randomUUID();
        const { hackathon_id, user_id, domain_id, team_start_range, team_end_range } = req.body;
        await db.execute('INSERT INTO jury_assignments (id, hackathon_id, user_id, domain_id, team_start_range, team_end_range) VALUES (?, ?, ?, ?, ?, ?)',
            [id, hackathon_id, user_id, domain_id, team_start_range || null, team_end_range || null]);
        res.json({ id });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});
router.delete('/jury-assignments/:id', requireRole('admin'), async (req, res) => {
    try {
        await db.execute('DELETE FROM jury_assignments WHERE id = ?', [req.params.id]);
        res.json({ success: true });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

router.get('/my-jury-assignments', requireRole('jury'), async (req, res) => {
    try {
        const sql = 'SELECT a.*, d.name as domain_name, h.name as hackathon_name FROM jury_assignments a LEFT JOIN domains d ON a.domain_id = d.id LEFT JOIN hackathons h ON a.hackathon_id = h.id WHERE a.user_id = ? ORDER BY a.created_at DESC';
        const assignments = await db.query(sql, [req.user.id]);
        res.json(assignments);
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// Evaluations (supports both online submission_id AND direct visit team_id + phase_id)
router.post('/evaluations', requireRole('jury'), async (req, res) => {
    try {
        const { submission_id, team_id, phase_id, scores_json, total_score, feedback, submission_status } = req.body;
        if (!phase_id || (!submission_id && !team_id)) {
            return res.status(400).json({ error: 'phase_id and either submission_id or team_id are required' });
        }

        let targetSubmissionId = submission_id;
        let submission = null;

        if (targetSubmissionId) {
            submission = await db.getOne(
                `SELECT s.*, t.hackathon_id, h.results_locked 
                 FROM submissions s 
                 JOIN teams t ON s.team_id = t.id 
                 JOIN hackathons h ON t.hackathon_id = h.id 
                 WHERE s.id = ?`,
                [targetSubmissionId]
            );
            if (!submission) return res.status(404).json({ error: 'Submission not found' });
        } else {
            const teamRow = await db.getOne(
                'SELECT t.id, t.hackathon_id, h.results_locked FROM teams t JOIN hackathons h ON t.hackathon_id = h.id WHERE t.id = ?',
                [team_id]
            );
            if (!teamRow) return res.status(404).json({ error: 'Team not found' });

            const existingSub = await db.getOne(
                'SELECT * FROM submissions WHERE team_id = ? AND phase_id = ?',
                [team_id, phase_id]
            );
            if (existingSub) {
                targetSubmissionId = existingSub.id;
                submission = { ...existingSub, hackathon_id: teamRow.hackathon_id, results_locked: teamRow.results_locked };
            } else {
                targetSubmissionId = crypto.randomUUID();
                const onsitePayload = JSON.stringify({ _evaluation_mode: 'direct_visit', note: 'Evaluated directly by jury visit (no online submission uploaded).' });
                const initialStatus = submission_status === 'rejected' ? 'rejected' : 'onsite';
                await db.execute(
                    'INSERT INTO submissions (id, team_id, phase_id, submission_data, status, submitted_at) VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)',
                    [targetSubmissionId, team_id, phase_id, onsitePayload, initialStatus]
                );
                submission = {
                    id: targetSubmissionId,
                    team_id,
                    phase_id,
                    status: initialStatus,
                    hackathon_id: teamRow.hackathon_id,
                    results_locked: teamRow.results_locked,
                };
            }
        }

        if (submission.results_locked) {
            return res.status(403).json({ error: 'Results are locked for this hackathon. Evaluations are disabled.' });
        }

        const teamMeta = await db.getOne(
            'SELECT t.id, t.hackathon_id, t.domain_id, d.evaluation_schema FROM teams t LEFT JOIN domains d ON t.domain_id = d.id WHERE t.id = ?',
            [submission.team_id]
        );
        const phaseMeta = await db.getOne('SELECT * FROM phases WHERE id = ?', [phase_id]);
        if (!phaseMeta) {
            return res.status(404).json({ error: 'Phase not found.' });
        }

        const teamAssign = await db.getOne(
            'SELECT * FROM team_jury_assignments WHERE jury_user_id = ? AND team_id = ?',
            [req.user.id, submission.team_id]
        );
        const domainAssign = teamMeta?.domain_id
            ? await db.getOne(
                'SELECT * FROM jury_assignments WHERE user_id = ? AND domain_id = ? AND hackathon_id = ?',
                [req.user.id, teamMeta.domain_id, teamMeta.hackathon_id]
            )
            : null;

        if (!teamAssign && !domainAssign) {
            return res.status(403).json({ error: 'You are not assigned to evaluate this team.' });
        }

        const access = resolveJuryPhaseAccess(req.user.id, phaseMeta, teamAssign, domainAssign);
        if (!access.allowed) {
            return res.status(403).json({ error: 'You are not assigned to evaluate this phase/round.' });
        }

        // Enforce criteria scoping when criteriaIndices are configured for this phase/assignment
        let finalScoresObj = scores_json && typeof scores_json === 'object' ? { ...scores_json } : {};
        let finalTotalScore = Number(total_score || 0);
        if (access.criteriaIndices && access.criteriaIndices.length > 0 && teamMeta?.evaluation_schema) {
            try {
                const domainCriteria = JSON.parse(teamMeta.evaluation_schema);
                if (Array.isArray(domainCriteria) && domainCriteria.length > 0) {
                    const allowedCriteria = domainCriteria.filter((_, idx) => access.criteriaIndices.includes(idx));
                    if (allowedCriteria.length > 0) {
                        const filteredScores = {};
                        let recomputedTotal = 0;
                        for (const c of allowedCriteria) {
                            const key = String(c.name || '').toLowerCase().replace(/[^a-z0-9]/g, '_');
                            const max = Math.max(0, parseInt(c.max_score, 10) || 10);
                            const rawVal = Number(finalScoresObj[key] ?? 0);
                            const clamped = isNaN(rawVal) ? 0 : Math.max(0, Math.min(max, rawVal));
                            filteredScores[key] = clamped;
                            recomputedTotal += clamped;
                        }
                        finalScoresObj = filteredScores;
                        if (submission_status !== 'rejected') {
                            finalTotalScore = recomputedTotal;
                        }
                    }
                }
            } catch (_) { }
        }

        const finalFeedback = submission_status === 'rejected' && feedback && !/^\[REJECTED\]/i.test(feedback)
            ? `[REJECTED] ${feedback}`
            : (feedback || null);

        if (submission_status === 'rejected') {
            await db.execute('UPDATE submissions SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', ['rejected', targetSubmissionId]);
        } else if (submission.status === 'rejected' && submission_status === 'submitted') {
            await db.execute('UPDATE submissions SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', ['submitted', targetSubmissionId]);
        }

        const existing = await db.getOne('SELECT id FROM evaluations WHERE submission_id = ? AND jury_user_id = ?', [targetSubmissionId, req.user.id]);
        if (existing) {
            await db.execute(
                'UPDATE evaluations SET phase_id = ?, scores_json = ?, total_score = ?, feedback = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
                [phase_id, JSON.stringify(finalScoresObj), finalTotalScore, finalFeedback, existing.id]
            );
            return res.json({ id: existing.id, submission_id: targetSubmissionId, updated: true });
        }
        const id = crypto.randomUUID();
        await db.execute(
            'INSERT INTO evaluations (id, submission_id, jury_user_id, phase_id, scores_json, total_score, feedback) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [id, targetSubmissionId, req.user.id, phase_id, JSON.stringify(finalScoresObj), finalTotalScore, finalFeedback]
        );
        res.json({ id, submission_id: targetSubmissionId });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// ====== SUBMISSIONS UPDATE ======
router.put('/submissions/:id', requireRole('student', 'admin'), async (req, res) => {
    try {
        const sub = await db.getOne('SELECT s.*, p.end_date FROM submissions s LEFT JOIN phases p ON s.phase_id = p.id WHERE s.id = ?', [req.params.id]);
        if (!sub) return res.status(404).json({ error: 'Submission not found' });

        if (req.user.role === 'student') {
            const member = await db.getOne('SELECT id FROM team_members WHERE team_id = ? AND user_id = ?', [sub.team_id, req.user.id]);
            if (!member) return res.status(403).json({ error: 'You are not a member of this team.' });
            if (sub.end_date && new Date(sub.end_date).getTime() < Date.now()) {
                return res.status(400).json({ error: 'This phase deadline has passed.' });
            }
        }

        const { submission_data, status } = req.body;
        const updates = [], vals = [];
        if (submission_data !== undefined) {
            updates.push('submission_data = ?');
            vals.push(typeof submission_data === 'string' ? submission_data : JSON.stringify(submission_data));
        }
        if (status !== undefined) {
            if (req.user.role === 'student' && !['draft', 'submitted'].includes(status)) {
                return res.status(403).json({ error: 'Invalid status update' });
            }
            updates.push('status = ?');
            vals.push(status);
        }
        updates.push('submitted_at = CURRENT_TIMESTAMP', 'updated_at = CURRENT_TIMESTAMP');
        await db.execute(`UPDATE submissions SET ${updates.join(', ')} WHERE id = ?`, [...vals, req.params.id]);
        res.json({ success: true });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

// ====== TEAM MEMBERS QUERY ======
router.get('/team-members', async (req, res) => {
    try {
        const { team_id } = req.query;
        if (!team_id) return res.json([]);
        const members = await db.query(
            `SELECT tm.id, tm.user_id, tm.is_leader, tm.joined_at, p.full_name, p.avatar_url 
             FROM team_members tm LEFT JOIN profiles p ON tm.user_id = p.user_id WHERE tm.team_id = ?`,
            [team_id]
        );
        res.json(members.map(m => ({ ...m, is_leader: m.is_leader === 1 })));
    } catch (e) { res.status(500).json({ error: e.message }); }
});

// ====== EVALUATIONS QUERY ======
router.get('/evaluations', async (req, res) => {
    try {
        const { submission_id } = req.query;
        if (req.user.role === 'student') {
            if (!submission_id) return res.json([]);
            const sub = await db.getOne(
                'SELECT s.team_id, h.feedback_visible FROM submissions s JOIN teams t ON s.team_id = t.id JOIN hackathons h ON t.hackathon_id = h.id WHERE s.id = ?',
                [submission_id]
            );
            if (!sub) return res.json([]);
            const member = await db.getOne('SELECT id FROM team_members WHERE team_id = ? AND user_id = ?', [sub.team_id, req.user.id]);
            if (!member) return res.status(403).json({ error: 'Not authorized' });
            if (sub.feedback_visible === 0) return res.json([]);
            return res.json(await db.query('SELECT id, submission_id, phase_id, feedback, created_at FROM evaluations WHERE submission_id = ? ORDER BY created_at DESC', [submission_id]));
        }

        if (req.user.role === 'jury') {
            if (!req.user.approved) return res.status(403).json({ error: 'Jury approval pending.' });
            const rawRows = submission_id
                ? await db.query(
                    `SELECT e.*, s.team_id, t.hackathon_id, t.domain_id, p.slot_type, p.max_marks, p.assigned_jury_ids, p.criteria_indices
                     FROM evaluations e
                     JOIN submissions s ON e.submission_id = s.id
                     JOIN teams t ON s.team_id = t.id
                     JOIN phases p ON e.phase_id = p.id
                     WHERE e.submission_id = ? AND e.jury_user_id = ?
                     ORDER BY e.created_at DESC`,
                    [submission_id, req.user.id]
                )
                : await db.query(
                    `SELECT e.*, s.team_id, t.hackathon_id, t.domain_id, p.slot_type, p.max_marks, p.assigned_jury_ids, p.criteria_indices
                     FROM evaluations e
                     JOIN submissions s ON e.submission_id = s.id
                     JOIN teams t ON s.team_id = t.id
                     JOIN phases p ON e.phase_id = p.id
                     WHERE e.jury_user_id = ?
                     ORDER BY e.created_at DESC`,
                    [req.user.id]
                );
            const tjaList = await db.query('SELECT * FROM team_jury_assignments WHERE jury_user_id = ?', [req.user.id]);
            const jaList = await db.query('SELECT * FROM jury_assignments WHERE user_id = ?', [req.user.id]);
            const tjaMap = new Map(tjaList.map((r) => [r.team_id, r]));
            const jaMap = new Map(jaList.map((r) => [`${r.hackathon_id}:${r.domain_id}`, r]));

            const scoped = rawRows.filter((row) =>
                resolveJuryPhaseAccess(
                    req.user.id,
                    { id: row.phase_id, slot_type: row.slot_type, max_marks: row.max_marks, assigned_jury_ids: row.assigned_jury_ids, criteria_indices: row.criteria_indices },
                    tjaMap.get(row.team_id) || null,
                    row.domain_id ? (jaMap.get(`${row.hackathon_id}:${row.domain_id}`) || null) : null
                ).allowed
            );
            return res.json(scoped);
        }

        let sql = 'SELECT * FROM evaluations ORDER BY created_at DESC', params = [];
        if (submission_id) { sql = 'SELECT * FROM evaluations WHERE submission_id = ? ORDER BY created_at DESC'; params = [submission_id]; }
        res.json(await db.query(sql, params));
    } catch (e) { res.status(500).json({ error: e.message }); }
});

// ====== LEADERBOARD (Multi-Round + Multi-Jury Integrated Marks + Admin Overrides) ======
async function computeHackathonLeaderboard(hackathonId) {
    const teams = await db.query(
        `SELECT t.id, t.team_code, t.name, t.domain_id, d.name as domain_name,
                t.registered_count, t.checked_in_count, t.checkin_status,
                t.manual_score, t.manual_rank, t.admin_adjustment_note
         FROM teams t
         LEFT JOIN domains d ON t.domain_id = d.id
         WHERE t.hackathon_id = ?`,
        [hackathonId]
    );
    if (teams.length === 0) return [];

    const phaseRows = await db.query(
        `SELECT s.team_id, p.id as phase_id, p.name as phase_name, p.sort_order,
                ROUND(AVG(CAST(e.total_score AS DECIMAL(10, 2))), 2) as score,
                COUNT(DISTINCT e.id) as eval_count
         FROM submissions s
         JOIN phases p ON s.phase_id = p.id
         JOIN evaluations e ON e.submission_id = s.id
         WHERE p.hackathon_id = ?
         GROUP BY s.team_id, p.id, p.name, p.sort_order
         ORDER BY p.sort_order`,
        [hackathonId]
    );

    const evalRows = await db.query(
        `SELECT e.id as evaluation_id, e.phase_id, e.jury_user_id, e.total_score, e.feedback,
                s.team_id, ph.name as phase_name, ph.sort_order,
                pj.full_name as jury_name, pj.jury_code, uj.email as jury_email
         FROM evaluations e
         JOIN submissions s ON e.submission_id = s.id
         JOIN phases ph ON e.phase_id = ph.id
         LEFT JOIN profiles pj ON e.jury_user_id = pj.user_id
         LEFT JOIN users uj ON e.jury_user_id = uj.id
         WHERE ph.hackathon_id = ?
         ORDER BY ph.sort_order ASC, e.updated_at DESC`,
        [hackathonId]
    );

    const memberRows = await db.query(
        `SELECT tm.team_id, tm.is_leader, tm.college_name, tm.city, tm.state_name, tm.email,
                p.full_name, p.organization, u.email as user_email
         FROM team_members tm
         JOIN teams t ON tm.team_id = t.id
         LEFT JOIN profiles p ON tm.user_id = p.user_id
         LEFT JOIN users u ON tm.user_id = u.id
         WHERE t.hackathon_id = ?
         ORDER BY tm.is_leader DESC, tm.joined_at ASC`,
        [hackathonId]
    );

    const enriched = teams.map((t) => {
        const teamPhaseScores = phaseRows
            .filter((ps) => ps.team_id === t.id)
            .map((ps) => ({
                phase_id: ps.phase_id,
                phase_name: ps.phase_name,
                score: Number(ps.score || 0),
                eval_count: Number(ps.eval_count || 0),
            }));
        const teamJuryScores = evalRows
            .filter((ev) => ev.team_id === t.id)
            .map((ev) => ({
                evaluation_id: ev.evaluation_id,
                phase_id: ev.phase_id,
                phase_name: ev.phase_name,
                jury_user_id: ev.jury_user_id,
                jury_name: ev.jury_name || ev.jury_email || 'Jury',
                jury_code: ev.jury_code || null,
                jury_email: ev.jury_email || null,
                total_score: Number(ev.total_score || 0),
                feedback: ev.feedback || null,
            }));
        const teamMembers = memberRows.filter((m) => m.team_id === t.id);
        const leader = teamMembers.find((m) => m.is_leader === 1) || teamMembers[0] || null;
        const colleges = Array.from(
            new Set(
                teamMembers
                    .map((m) => String(m.college_name || m.organization || '').trim())
                    .filter(Boolean)
            )
        );
        const primaryCollege =
            String(leader?.college_name || leader?.organization || '').trim() ||
            colleges[0] ||
            null;
        const primaryCity =
            String(leader?.city || teamMembers.find((m) => m.city)?.city || '').trim() || null;
        const primaryState =
            String(leader?.state_name || teamMembers.find((m) => m.state_name)?.state_name || '').trim() || null;

        const calculatedScore = Number(
            teamPhaseScores.reduce((sum, ps) => sum + Number(ps.score || 0), 0).toFixed(2)
        );
        const totalEvalCount = teamPhaseScores.reduce((sum, ps) => sum + ps.eval_count, 0);
        const hasManualScore = t.manual_score !== null && t.manual_score !== undefined;
        const effectiveScore = hasManualScore ? Number(t.manual_score) : calculatedScore;

        return {
            id: t.id,
            team_code: t.team_code || null,
            name: t.name,
            domain_id: t.domain_id,
            domain_name: t.domain_name,
            domains: { name: t.domain_name },
            college_name: primaryCollege,
            colleges,
            city: primaryCity,
            state_name: primaryState,
            leader_name: leader?.full_name || null,
            leader_email: leader?.email || leader?.user_email || null,
            registered_count: Math.max(Number(t.registered_count || 0), teamMembers.length),
            checked_in_count: Number(t.checked_in_count || 0),
            checkin_status: t.checkin_status || 'pending',
            members: teamMembers.map((m) => ({
                full_name: m.full_name || m.user_email || 'Participant',
                email: m.email || m.user_email || null,
                college_name: m.college_name || m.organization || null,
                is_leader: m.is_leader === 1,
            })),
            calculated_score: calculatedScore,
            manual_score: hasManualScore ? Number(t.manual_score) : null,
            manual_rank: t.manual_rank !== null && t.manual_rank !== undefined ? Number(t.manual_rank) : null,
            admin_adjustment_note: t.admin_adjustment_note || null,
            is_overridden: hasManualScore || (t.manual_rank !== null && t.manual_rank !== undefined),
            avg_score: effectiveScore,
            eval_count: totalEvalCount,
            phase_scores: teamPhaseScores,
            jury_scores: teamJuryScores,
        };
    });

    const slots = new Array(enriched.length).fill(null);
    const pinned = enriched
        .filter((t) => t.manual_rank !== null)
        .sort((a, b) => a.manual_rank - b.manual_rank || b.avg_score - a.avg_score);
    const unpinned = enriched
        .filter((t) => t.manual_rank === null)
        .sort((a, b) => {
            if (b.avg_score !== a.avg_score) return b.avg_score - a.avg_score;
            const aActive = a.eval_count > 0 || a.manual_score !== null ? 1 : 0;
            const bActive = b.eval_count > 0 || b.manual_score !== null ? 1 : 0;
            if (bActive !== aActive) return bActive - aActive;
            return a.name.localeCompare(b.name);
        });

    for (const p of pinned) {
        let targetIdx = Math.max(0, Math.min(enriched.length - 1, p.manual_rank - 1));
        while (targetIdx < slots.length && slots[targetIdx] !== null) targetIdx++;
        if (targetIdx >= slots.length) {
            targetIdx = slots.findIndex((s) => s === null);
        }
        if (targetIdx !== -1) slots[targetIdx] = p;
    }

    let uIdx = 0;
    for (let i = 0; i < slots.length; i++) {
        if (slots[i] === null && uIdx < unpinned.length) {
            slots[i] = unpinned[uIdx++];
        }
    }

    const domainCounters = {};
    return slots.map((t, idx) => {
        const dKey = t.domain_name || 'Unassigned';
        domainCounters[dKey] = (domainCounters[dKey] || 0) + 1;
        return {
            ...t,
            rank: idx + 1,
            domain_rank: domainCounters[dKey],
        };
    });
}

router.get('/leaderboard', async (req, res) => {
    try {
        const { hackathon_id } = req.query;
        if (!hackathon_id) return res.json([]);

        const hackathon = await db.getOne('SELECT * FROM hackathons WHERE id = ?', [hackathon_id]);
        if (!hackathon) return res.json([]);

        const isStudent = req.user.role === 'student';
        if (isStudent && !hackathon.leaderboard_published) {
            return res.json([]);
        }

        const ranked = await computeHackathonLeaderboard(hackathon_id);
        const hideScores = isStudent && !hackathon.marks_visible;
        const showPhaseScores = !hideScores && (!isStudent || !!hackathon.phase_scores_visible);

        res.json(ranked.map(t => ({
            ...t,
            avg_score: hideScores ? null : t.avg_score,
            calculated_score: hideScores ? null : t.calculated_score,
            manual_score: hideScores ? null : t.manual_score,
            phase_scores: showPhaseScores ? t.phase_scores : [],
            jury_scores: isStudent ? [] : t.jury_scores,
            members: isStudent ? [] : t.members,
            leader_email: isStudent ? null : t.leader_email,
        })));
    } catch (e) { res.status(500).json({ error: e.message }); }
});

router.put('/admin/leaderboard/bulk-override', requireRole('admin'), async (req, res) => {
    try {
        const { hackathon_id, overrides } = req.body;
        if (!Array.isArray(overrides) || overrides.length === 0) {
            return res.status(400).json({ error: 'overrides array is required' });
        }

        let updated = 0;
        const errors = [];
        for (let idx = 0; idx < overrides.length; idx++) {
            const item = overrides[idx];
            const rawTeamId = item.team_id || item.id ? String(item.team_id || item.id).trim() : '';
            const rawTeamCode = item.team_code ? String(item.team_code).trim().toUpperCase() : '';
            const rawTeamName = item.team_name || item.name ? String(item.team_name || item.name).trim() : '';

            let team = null;
            if (rawTeamId) {
                team = hackathon_id
                    ? await db.getOne('SELECT id FROM teams WHERE id = ? AND hackathon_id = ?', [rawTeamId, hackathon_id])
                    : await db.getOne('SELECT id FROM teams WHERE id = ?', [rawTeamId]);
            }
            if (!team && rawTeamCode && hackathon_id) {
                team = await db.getOne('SELECT id FROM teams WHERE hackathon_id = ? AND UPPER(team_code) = UPPER(?)', [hackathon_id, rawTeamCode]);
            } else if (!team && rawTeamCode) {
                team = await db.getOne('SELECT id FROM teams WHERE UPPER(team_code) = UPPER(?)', [rawTeamCode]);
            }
            if (!team && rawTeamName && hackathon_id) {
                team = await db.getOne('SELECT id FROM teams WHERE hackathon_id = ? AND LOWER(name) = LOWER(?)', [hackathon_id, rawTeamName]);
            }

            if (!team) {
                errors.push({ row: idx + 1, team: rawTeamCode || rawTeamName || rawTeamId || 'Unknown', error: 'Matching team not found' });
                continue;
            }

            if (item.reset) {
                await db.execute(
                    'UPDATE teams SET manual_score = NULL, manual_rank = NULL, admin_adjustment_note = NULL WHERE id = ?',
                    [team.id]
                );
                updated++;
                continue;
            }

            const scoreVal = item.manual_score === '' || item.manual_score === null || item.manual_score === undefined
                ? null
                : Number(item.manual_score);
            const rankVal = item.manual_rank === '' || item.manual_rank === null || item.manual_rank === undefined
                ? null
                : parseInt(item.manual_rank, 10);

            if (scoreVal !== null && isNaN(scoreVal)) {
                return res.status(400).json({ error: `Invalid manual_score for row ${idx + 1}` });
            }
            if (rankVal !== null && (isNaN(rankVal) || rankVal < 1)) {
                return res.status(400).json({ error: `manual_rank must be >= 1 for row ${idx + 1}` });
            }

            await db.execute(
                'UPDATE teams SET manual_score = ?, manual_rank = ?, admin_adjustment_note = ? WHERE id = ?',
                [scoreVal, rankVal, item.admin_adjustment_note || null, team.id]
            );
            updated++;
        }

        res.json({ success: true, updated, errors });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

router.put('/admin/leaderboard/:teamId/override', requireRole('admin'), async (req, res) => {
    try {
        const { manual_score, manual_rank, admin_adjustment_note, reset } = req.body;
        const team = await db.getOne('SELECT id FROM teams WHERE id = ?', [req.params.teamId]);
        if (!team) return res.status(404).json({ error: 'Team not found' });

        if (reset) {
            await db.execute(
                'UPDATE teams SET manual_score = NULL, manual_rank = NULL, admin_adjustment_note = NULL WHERE id = ?',
                [req.params.teamId]
            );
            return res.json({ success: true, reset: true });
        }

        const scoreVal = manual_score === '' || manual_score === null || manual_score === undefined ? null : Number(manual_score);
        const rankVal = manual_rank === '' || manual_rank === null || manual_rank === undefined ? null : parseInt(manual_rank, 10);
        if (scoreVal !== null && isNaN(scoreVal)) return res.status(400).json({ error: 'Invalid manual_score' });
        if (rankVal !== null && (isNaN(rankVal) || rankVal < 1)) return res.status(400).json({ error: 'manual_rank must be >= 1' });

        await db.execute(
            'UPDATE teams SET manual_score = ?, manual_rank = ?, admin_adjustment_note = ? WHERE id = ?',
            [scoreVal, rankVal, admin_adjustment_note || null, req.params.teamId]
        );
        res.json({ success: true });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

// ====== ADMIN MASTER DATA EXPORT ======
router.get('/admin/master-export', requireRole('admin'), async (req, res) => {
    try {
        const { hackathon_id } = req.query;
        const hackFilter = hackathon_id ? 'WHERE h.id = ?' : '';
        const params = hackathon_id ? [hackathon_id] : [];

        const hackathons = await db.query(`SELECT * FROM hackathons h ${hackFilter} ORDER BY h.created_at DESC`, params);
        const rankMap = new Map();
        const teamScoreMap = new Map();
        for (const h of hackathons) {
            const lb = await computeHackathonLeaderboard(h.id);
            lb.forEach((entry) => {
                rankMap.set(entry.id, entry);
                teamScoreMap.set(entry.id, entry);
            });
        }

        const teamWhere = hackathon_id ? 'WHERE t.hackathon_id = ?' : '';
        const teams = await db.query(
            `SELECT t.*, h.name as hackathon_name, h.is_active as hackathon_active,
                    d.name as domain_name, p.full_name as leader_name, u.email as leader_email
             FROM teams t
             LEFT JOIN hackathons h ON t.hackathon_id = h.id
             LEFT JOIN domains d ON t.domain_id = d.id
             LEFT JOIN profiles p ON t.created_by = p.user_id
             LEFT JOIN users u ON t.created_by = u.id
             ${teamWhere}
             ORDER BY h.name, t.name`,
            params
        );

        const members = await db.query(
            `SELECT tm.*, p.full_name, u.email as account_email,
                    t.name as team_name, t.hackathon_id, h.name as hackathon_name, h.is_active as hackathon_active,
                    d.name as domain_name,
                    jr.status as join_request_status
             FROM team_members tm
             JOIN teams t ON tm.team_id = t.id
             LEFT JOIN hackathons h ON t.hackathon_id = h.id
             LEFT JOIN domains d ON t.domain_id = d.id
             LEFT JOIN profiles p ON tm.user_id = p.user_id
             LEFT JOIN users u ON tm.user_id = u.id
             LEFT JOIN hackathon_join_requests jr ON jr.hackathon_id = t.hackathon_id AND jr.user_id = tm.user_id
             ${hackathon_id ? 'WHERE t.hackathon_id = ?' : ''}
             ORDER BY h.name, t.name, tm.is_leader DESC, p.full_name`,
            params
        );

        const submissions = await db.query(
            `SELECT s.*, ph.name as phase_name
             FROM submissions s
             JOIN teams t ON s.team_id = t.id
             LEFT JOIN phases ph ON s.phase_id = ph.id
             ${hackathon_id ? 'WHERE t.hackathon_id = ?' : ''}`,
            params
        );

        const evaluations = await db.query(
            `SELECT e.*, s.team_id, s.status as submission_status,
                    t.name as team_name, h.name as hackathon_name, d.name as domain_name,
                    ph.name as phase_name, pj.full_name as jury_name, uj.email as jury_email
             FROM evaluations e
             JOIN submissions s ON e.submission_id = s.id
             JOIN teams t ON s.team_id = t.id
             LEFT JOIN hackathons h ON t.hackathon_id = h.id
             LEFT JOIN domains d ON t.domain_id = d.id
             LEFT JOIN phases ph ON e.phase_id = ph.id
             LEFT JOIN profiles pj ON e.jury_user_id = pj.user_id
             LEFT JOIN users uj ON e.jury_user_id = uj.id
             ${hackathon_id ? 'WHERE t.hackathon_id = ?' : ''}
             ORDER BY h.name, t.name, ph.sort_order`,
            params
        );

        const formattedParticipants = members.map((m) => {
            const teamSubs = submissions.filter((s) => s.team_id === m.team_id);
            const lbEntry = teamScoreMap.get(m.team_id);
            return {
                hackathon_name: m.hackathon_name || 'Unknown',
                hackathon_status: m.hackathon_active ? 'Active' : 'Inactive',
                team_id: m.team_id,
                team_name: m.team_name,
                domain_name: m.domain_name || 'Unassigned',
                participant_name: m.full_name || 'Unknown',
                team_role: m.is_leader ? 'Leader' : 'Member',
                account_email: m.account_email || '',
                contact_email: m.email || m.account_email || '',
                country_code: m.country_code || '',
                phone: m.phone || '',
                college_name: m.college_name || '',
                department: m.department || '',
                city: m.city || '',
                address: m.address || '',
                state_name: m.state_name || '',
                gender: m.gender || '',
                attendance_mode: m.attendance_mode || '',
                referred_by: m.referred_by || '',
                payment_date: m.payment_date || '',
                checkin_status: m.checkin_status || 'pending',
                join_request_status: m.join_request_status || 'approved',
                joined_at: m.joined_at || '',
                submissions_count: teamSubs.length,
                phases_submitted: teamSubs.map((s) => `${s.phase_name || 'Phase'} (${s.status})`).join(', '),
                phase_scores_summary: (lbEntry?.phase_scores || []).map((ps) => `${ps.phase_name}: ${ps.score}`).join(' | '),
                integrated_score: lbEntry?.calculated_score ?? 0,
                final_score: lbEntry?.avg_score ?? 0,
                final_rank: lbEntry?.rank ?? '',
            };
        });

        const formattedTeams = teams.map((t) => {
            const teamMembers = members.filter((m) => m.team_id === t.id);
            const teamSubs = submissions.filter((s) => s.team_id === t.id);
            const lbEntry = teamScoreMap.get(t.id);
            return {
                hackathon_name: t.hackathon_name || 'Unknown',
                team_id: t.id,
                team_name: t.name,
                domain_name: t.domain_name || 'Unassigned',
                member_count: teamMembers.length,
                registered_count: t.registered_count || teamMembers.length,
                checked_in_count: t.checked_in_count || 0,
                checkin_status: t.checkin_status || 'pending',
                leader_name: t.leader_name || '',
                leader_email: t.leader_email || '',
                members_list: teamMembers.map((m) => `${m.full_name || m.account_email}${m.is_leader ? ' (Leader)' : ''}`).join(', '),
                submissions_summary: teamSubs.map((s) => `${s.phase_name || 'Phase'}: ${s.status}`).join(' | '),
                phase_scores_summary: (lbEntry?.phase_scores || []).map((ps) => `${ps.phase_name}: ${ps.score}`).join(' | '),
                calculated_score: lbEntry?.calculated_score ?? 0,
                manual_score: lbEntry?.manual_score ?? '',
                manual_rank: lbEntry?.manual_rank ?? '',
                final_score: lbEntry?.avg_score ?? 0,
                final_rank: lbEntry?.rank ?? '',
                eval_count: lbEntry?.eval_count ?? 0,
                admin_adjustment_note: t.admin_adjustment_note || '',
            };
        });

        const formattedEvaluations = evaluations.map((e) => ({
            hackathon_name: e.hackathon_name || 'Unknown',
            team_name: e.team_name,
            domain_name: e.domain_name || 'Unassigned',
            phase_name: e.phase_name || 'Phase',
            jury_name: e.jury_name || e.jury_email || e.jury_user_id,
            jury_email: e.jury_email || '',
            submission_status: e.submission_status,
            total_score: e.total_score,
            scores_json: e.scores_json || '',
            feedback: e.feedback || '',
            evaluated_at: e.updated_at || e.created_at,
        }));

        res.json({
            participants: formattedParticipants,
            teams: formattedTeams,
            evaluations: formattedEvaluations,
        });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// ====== COLLEGE HACKATHON INQUIRIES (Admin) ======
router.get('/admin/college-inquiries', requireRole('admin'), async (req, res) => {
    try {
        const rows = await db.query('SELECT * FROM college_hackathon_requests ORDER BY created_at DESC');
        res.json(rows);
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

router.put('/admin/college-inquiries/:id', requireRole('admin'), async (req, res) => {
    try {
        const { status } = req.body;
        if (!['pending', 'approved', 'contacted', 'rejected'].includes(status)) {
            return res.status(400).json({ error: 'Invalid status' });
        }
        await db.execute('UPDATE college_hackathon_requests SET status = ? WHERE id = ?', [status, req.params.id]);
        res.json({ success: true });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

router.delete('/admin/college-inquiries/:id', requireRole('admin'), async (req, res) => {
    try {
        await db.execute('DELETE FROM college_hackathon_requests WHERE id = ?', [req.params.id]);
        res.json({ success: true });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// ====== NOTIFICATIONS ======
router.get('/notifications', async (req, res) => {
    try {
        res.json(await db.query('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50', [req.user.id]));
    } catch (e) { res.status(500).json({ error: e.message }); }
});
router.put('/notifications/read-all', async (req, res) => {
    try {
        await db.execute('UPDATE notifications SET is_read = 1 WHERE user_id = ?', [req.user.id]);
        res.json({ success: true });
    } catch (e) { res.status(500).json({ error: e.message }); }
});
router.put('/notifications/:id/read', async (req, res) => {
    try {
        await db.execute('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]);
        res.json({ success: true });
    } catch (e) { res.status(500).json({ error: e.message }); }
});
router.post('/notifications', requireRole('admin'), async (req, res) => {
    try {
        const { user_id, title, message, type } = req.body;
        const id = crypto.randomUUID();
        await db.execute('INSERT INTO notifications (id, user_id, title, message, type) VALUES (?, ?, ?, ?, ?)', [id, user_id, title, message, type || 'info']);
        res.json({ id });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

// ====== BULK UPLOAD PARTICIPANTS (Domain-wise + Full Details) ======
function parseTeamMemberCount(val) {
    if (val === null || val === undefined || val === '') return 0;
    if (typeof val === 'number') return Math.max(0, Math.floor(val));
    const match = String(val).match(/\d+/);
    return match ? Math.max(0, parseInt(match[0], 10)) : 0;
}

const DEFAULT_BULK_EVAL_SCHEMA = JSON.stringify([
    { name: '1. Problem Understanding & Solution Ideation', max_score: 10 },
    { name: '2. Solution Planning & Feasibility', max_score: 10 },
    { name: '3. Technical Architecture & Implementation', max_score: 10 },
    { name: '4. Functionality, Performance & Reliability', max_score: 10 },
    { name: '5. Final Demonstration & Technical Communication', max_score: 10 },
]);

router.post('/admin/bulk-upload', requireRole('admin'), async (req, res) => {
    try {
        const { hackathon_id, participants } = req.body;
        if (!hackathon_id || !Array.isArray(participants)) return res.status(400).json({ error: 'Missing fields' });
        const bcrypt = require('bcrypt');
        const defaultHash = await bcrypt.hash('BrainoHack@2024', 10);

        let created = 0;
        let teamsCreated = 0;
        let domainsCreated = 0;
        const domainBreakdown = {};
        const domainTeamIds = {};
        const errors = [];

        for (const p of participants) {
            try {
                const name = String(p.name || p.team_lead_name || p.full_name || '').trim();
                const email = String(p.email || p.team_lead_email_id || '').trim().toLowerCase();
                if (!email) continue;

                const teamCode = (p.team_id || p.team_code || p.teamid) ? String(p.team_id || p.team_code || p.teamid).trim().toUpperCase() : null;
                const rawPassword = p.password || p.team_password || p.pass;
                const hasExplicitPassword = rawPassword !== undefined && rawPassword !== null && String(rawPassword).trim() !== '';
                const explicitPasswordStr = hasExplicitPassword ? String(rawPassword).trim() : null;
                const teamName = String(p.team || p.team_name || '').trim() || `${name || email.split('@')[0]} Team`;
                const domainName = String(p.domain || p.selected_domain || '').trim();
                const phone = p.phone || p.team_lead_mobile_number || p.mobile ? String(p.phone || p.team_lead_mobile_number || p.mobile).trim() : null;
                const collegeName = p.college_name || p.college_or_organization_name ? String(p.college_name || p.college_or_organization_name).trim() : null;
                const department = p.department ? String(p.department).trim() : null;
                const city = p.city ? String(p.city).trim() : null;
                const address = p.address ? String(p.address).trim() : null;
                const stateName = p.state_name || p.state ? String(p.state_name || p.state).trim() : null;
                const gender = p.gender ? String(p.gender).trim() : null;
                const attendanceMode = p.attendance_mode || p.how_will_you_attend_the_hackathon ? String(p.attendance_mode || p.how_will_you_attend_the_hackathon).trim() : null;
                const referredBy = p.referred_by ? String(p.referred_by).trim() : null;
                const paymentDate = p.payment_date ? String(p.payment_date).trim() : null;
                const parsedSize = parseTeamMemberCount(p.team_size ?? p.how_many_of_your_team);
                const parsedCheckinCount = parseTeamMemberCount(p.checked_in_count ?? p.count);
                const checkinFlag = String(p.checkin_status || p.checkin || '').trim().toLowerCase();
                const remarks = p.remarks || p.checkin_notes ? String(p.remarks || p.checkin_notes).trim() : null;

                const rowPasswordHash = explicitPasswordStr ? await bcrypt.hash(explicitPasswordStr, 10) : defaultHash;

                let user = await db.getOne('SELECT id FROM users WHERE LOWER(email) = LOWER(?)', [email]);
                if (!user) {
                    const uid = crypto.randomUUID();
                    await db.execute('INSERT INTO users (id, email, password_hash) VALUES (?, ?, ?)', [uid, email, rowPasswordHash]);
                    await db.execute(
                        'INSERT INTO profiles (id, user_id, full_name, phone, organization) VALUES (?, ?, ?, ?, ?)',
                        [crypto.randomUUID(), uid, name || email.split('@')[0], phone, collegeName]
                    );
                    await db.execute('INSERT INTO user_roles (id, user_id, role, approved) VALUES (?, ?, ?, 1)', [crypto.randomUUID(), uid, 'student']);
                    user = { id: uid };
                } else {
                    if (hasExplicitPassword) {
                        await db.execute('UPDATE users SET password_hash = ? WHERE id = ?', [rowPasswordHash, user.id]);
                    }
                    await db.execute(
                        'UPDATE profiles SET full_name = COALESCE(NULLIF(full_name, ""), ?), phone = COALESCE(phone, ?), organization = COALESCE(organization, ?) WHERE user_id = ?',
                        [name || email.split('@')[0], phone, collegeName, user.id]
                    );
                }

                const existingReq = await db.getOne('SELECT id FROM hackathon_join_requests WHERE hackathon_id = ? AND user_id = ?', [hackathon_id, user.id]);
                if (!existingReq) {
                    await db.execute('INSERT INTO hackathon_join_requests (id, hackathon_id, user_id, status) VALUES (?, ?, ?, ?)', [crypto.randomUUID(), hackathon_id, user.id, 'approved']);
                } else {
                    await db.execute('UPDATE hackathon_join_requests SET status = ? WHERE id = ?', ['approved', existingReq.id]);
                }

                let domain = null;
                const domainKey = domainName || 'Unassigned';
                if (domainName) {
                    domain = await db.getOne('SELECT id, name FROM domains WHERE hackathon_id = ? AND LOWER(name) = LOWER(?)', [hackathon_id, domainName]);
                    if (!domain) {
                        const did = crypto.randomUUID();
                        await db.execute(
                            'INSERT INTO domains (id, hackathon_id, name, evaluation_schema) VALUES (?, ?, ?, ?)',
                            [did, hackathon_id, domainName, DEFAULT_BULK_EVAL_SCHEMA]
                        );
                        domain = { id: did, name: domainName };
                        domainsCreated++;
                    }
                }

                // Match existing team by explicit team_code first, otherwise by (hackathon_id, LOWER(name), created_by)
                // when parsedSize > 0 or by (hackathon_id, LOWER(name)) when merging individual member rows.
                let team = null;
                let isNewTeam = false;
                if (teamCode) {
                    team = await db.getOne(
                        'SELECT * FROM teams WHERE hackathon_id = ? AND UPPER(team_code) = UPPER(?)',
                        [hackathon_id, teamCode]
                    );
                }
                if (!team && parsedSize > 0) {
                    team = await db.getOne(
                        'SELECT * FROM teams WHERE hackathon_id = ? AND LOWER(name) = LOWER(?) AND created_by = ?',
                        [hackathon_id, teamName, user.id]
                    );
                } else if (!team && !teamCode) {
                    team = await db.getOne(
                        'SELECT * FROM teams WHERE hackathon_id = ? AND LOWER(name) = LOWER(?)',
                        [hackathon_id, teamName]
                    );
                }

                if (!team) {
                    const tid = crypto.randomUUID();
                    const initialReg = Math.max(parsedSize, 1);
                    let initialCame = parsedCheckinCount;
                    if (initialCame === 0 && ['yes', 'y', '1', 'true', 'checked_in', 'done'].includes(checkinFlag)) {
                        initialCame = initialReg;
                    }
                    if (initialCame > initialReg) initialCame = initialReg;
                    const initialStatus = initialCame <= 0 ? 'pending' : initialCame < initialReg ? 'partial' : 'checked_in';
                    const checkedInAt = initialCame > 0 ? db.toMySqlDateTime(new Date()) : null;
                    const checkedInBy = initialCame > 0 ? req.user.id : null;

                    await db.execute(
                        `INSERT INTO teams (
                            id, name, team_code, hackathon_id, domain_id, registered_count, checked_in_count,
                            checkin_status, checked_in_at, checked_in_by, checkin_notes, created_by
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                        [tid, teamName, teamCode, hackathon_id, domain?.id || null, initialReg, initialCame, initialStatus, checkedInAt, checkedInBy, remarks, user.id]
                    );
                    team = { id: tid, registered_count: initialReg, checked_in_count: initialCame, team_code: teamCode };
                    isNewTeam = true;
                    teamsCreated++;
                } else {
                    await db.execute(
                        'UPDATE teams SET name = COALESCE(NULLIF(?, ""), name), team_code = COALESCE(?, team_code), domain_id = COALESCE(?, domain_id), registered_count = GREATEST(registered_count, ?), checkin_notes = COALESCE(?, checkin_notes) WHERE id = ?',
                        [teamName, teamCode, domain?.id || null, Math.max(parsedSize, 1), remarks, team.id]
                    );
                }

                const memberChecked = (parsedCheckinCount > 0 || ['yes', 'y', '1', 'true', 'checked_in', 'done'].includes(checkinFlag)) ? 'checked_in' : 'pending';
                const existingMember = await db.getOne('SELECT id FROM team_members WHERE team_id = ? AND user_id = ?', [team.id, user.id]);
                if (!existingMember) {
                    await db.execute(
                        `INSERT INTO team_members (
                            id, team_id, user_id, is_leader, college_name, phone, department, email,
                            city, address, state_name, gender, attendance_mode, referred_by, payment_date, checkin_status
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                        [
                            crypto.randomUUID(), team.id, user.id, isNewTeam ? 1 : 0,
                            collegeName, phone, department, email,
                            city, address, stateName, gender, attendanceMode, referredBy, paymentDate, memberChecked
                        ]
                    );
                } else {
                    await db.execute(
                        `UPDATE team_members SET
                            college_name = COALESCE(?, college_name),
                            phone = COALESCE(?, phone),
                            department = COALESCE(?, department),
                            city = COALESCE(?, city),
                            address = COALESCE(?, address),
                            state_name = COALESCE(?, state_name),
                            gender = COALESCE(?, gender),
                            attendance_mode = COALESCE(?, attendance_mode),
                            referred_by = COALESCE(?, referred_by),
                            payment_date = COALESCE(?, payment_date)
                         WHERE id = ?`,
                        [collegeName, phone, department, city, address, stateName, gender, attendanceMode, referredBy, paymentDate, existingMember.id]
                    );
                }

                await db.execute(
                    'UPDATE teams SET registered_count = GREATEST(registered_count, (SELECT COUNT(*) FROM team_members WHERE team_id = ?)) WHERE id = ?',
                    [team.id, team.id]
                );

                const resolvedDomainLabel = domain?.name || domainKey;
                if (!domainBreakdown[resolvedDomainLabel]) {
                    domainBreakdown[resolvedDomainLabel] = { teams: 0, participants: 0, registered_members: 0 };
                    domainTeamIds[resolvedDomainLabel] = new Set();
                }
                if (!domainTeamIds[resolvedDomainLabel].has(team.id)) {
                    domainTeamIds[resolvedDomainLabel].add(team.id);
                    domainBreakdown[resolvedDomainLabel].teams++;
                    domainBreakdown[resolvedDomainLabel].registered_members += Math.max(parsedSize, 1);
                }
                domainBreakdown[resolvedDomainLabel].participants++;

                created++;
            } catch (err) { errors.push({ email: p.email || p.team_lead_email_id, error: err.message }); }
        }

        await syncFoodTokensForHackathon(hackathon_id);
        res.json({ created, teams_created: teamsCreated, domains_created: domainsCreated, domain_breakdown: domainBreakdown, errors });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

// ====== BULK UPLOAD JURY (With Jury ID, Password & Auto Domain Assignment) ======
router.post('/admin/bulk-upload-jury', requireRole('admin'), async (req, res) => {
    try {
        const { hackathon_id, jury_members } = req.body;
        if (!Array.isArray(jury_members) || jury_members.length === 0) {
            return res.status(400).json({ error: 'jury_members array is required.' });
        }

        const bcrypt = require('bcrypt');
        let created = 0;
        let updated = 0;
        let domainsAssigned = 0;
        const domainBreakdown = {};
        const errors = [];

        for (let idx = 0; idx < jury_members.length; idx++) {
            const j = jury_members[idx];
            try {
                const email = String(j.email || '').trim().toLowerCase();
                if (!email) {
                    errors.push({ row: idx + 1, error: 'Missing email' });
                    continue;
                }
                const fullName = String(j.name || j.full_name || email.split('@')[0]).trim();
                const juryCode = j.jury_id || j.jury_code ? String(j.jury_id || j.jury_code).trim().toUpperCase() : `JURY${String(idx + 1).padStart(3, '0')}`;
                const rawPassword = j.password ? String(j.password) : 'Jury@2026';
                const phone = j.phone || j.mobile ? String(j.phone || j.mobile).trim() : null;
                const organization = j.organization || j.college || j.company ? String(j.organization || j.college || j.company).trim() : null;
                const expertise = j.expertise || j.designation ? String(j.expertise || j.designation).trim() : null;
                const domainName = j.domain || j.assigned_domain ? String(j.domain || j.assigned_domain).trim() : null;
                const approvedFlag = j.approved === undefined || j.approved === '' ? true : !['no', 'false', '0', 'n'].includes(String(j.approved).trim().toLowerCase());

                const passwordHash = await bcrypt.hash(rawPassword, 10);
                let user = await db.getOne('SELECT id FROM users WHERE LOWER(email) = LOWER(?)', [email]);
                let userId;

                if (!user) {
                    userId = crypto.randomUUID();
                    await db.execute('INSERT INTO users (id, email, password_hash) VALUES (?, ?, ?)', [userId, email, passwordHash]);
                    await db.execute(
                        'INSERT INTO profiles (id, user_id, full_name, jury_code, phone, organization, expertise) VALUES (?, ?, ?, ?, ?, ?, ?)',
                        [crypto.randomUUID(), userId, fullName, juryCode, phone, organization, expertise]
                    );
                    await db.execute(
                        'INSERT INTO user_roles (id, user_id, role, approved) VALUES (?, ?, ?, ?)',
                        [crypto.randomUUID(), userId, 'jury', approvedFlag ? 1 : 0]
                    );
                    created++;
                } else {
                    userId = user.id;
                    if (j.password) {
                        await db.execute('UPDATE users SET password_hash = ? WHERE id = ?', [passwordHash, userId]);
                    }
                    const existingProf = await db.getOne('SELECT id FROM profiles WHERE user_id = ?', [userId]);
                    if (existingProf) {
                        await db.execute(
                            'UPDATE profiles SET full_name = ?, jury_code = COALESCE(?, jury_code), phone = COALESCE(?, phone), organization = COALESCE(?, organization), expertise = COALESCE(?, expertise) WHERE user_id = ?',
                            [fullName, juryCode, phone, organization, expertise, userId]
                        );
                    } else {
                        await db.execute(
                            'INSERT INTO profiles (id, user_id, full_name, jury_code, phone, organization, expertise) VALUES (?, ?, ?, ?, ?, ?, ?)',
                            [crypto.randomUUID(), userId, fullName, juryCode, phone, organization, expertise]
                        );
                    }
                    const existingRole = await db.getOne('SELECT id FROM user_roles WHERE user_id = ?', [userId]);
                    if (existingRole) {
                        await db.execute('UPDATE user_roles SET role = ?, approved = ? WHERE user_id = ?', ['jury', approvedFlag ? 1 : 0, userId]);
                    } else {
                        await db.execute('INSERT INTO user_roles (id, user_id, role, approved) VALUES (?, ?, ?, ?)', [crypto.randomUUID(), userId, 'jury', approvedFlag ? 1 : 0]);
                    }
                    updated++;
                }

                if (hackathon_id && domainName) {
                    let domain = await db.getOne('SELECT id, name FROM domains WHERE hackathon_id = ? AND LOWER(name) = LOWER(?)', [hackathon_id, domainName]);
                    if (!domain) {
                        const did = crypto.randomUUID();
                        await db.execute(
                            'INSERT INTO domains (id, hackathon_id, name, evaluation_schema) VALUES (?, ?, ?, ?)',
                            [did, hackathon_id, domainName, DEFAULT_BULK_EVAL_SCHEMA]
                        );
                        domain = { id: did, name: domainName };
                    }
                    const existingAssign = await db.getOne(
                        'SELECT id FROM jury_assignments WHERE user_id = ? AND domain_id = ?',
                        [userId, domain.id]
                    );
                    if (!existingAssign) {
                        await db.execute(
                            'INSERT INTO jury_assignments (id, hackathon_id, user_id, domain_id) VALUES (?, ?, ?, ?)',
                            [crypto.randomUUID(), hackathon_id, userId, domain.id]
                        );
                    }
                    domainsAssigned++;
                    domainBreakdown[domain.name] = (domainBreakdown[domain.name] || 0) + 1;
                }
            } catch (err) {
                errors.push({ email: j.email, error: err.message });
            }
        }

        res.json({ created, updated, domains_assigned: domainsAssigned, domain_breakdown: domainBreakdown, errors });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// ====== REASSIGN PARTICIPANTS ======
router.post('/admin/reassign-participants', requireRole('admin'), async (req, res) => {
    try {
        const { source_hackathon_id, target_hackathon_id } = req.body;
        const sourceTeams = await db.query('SELECT * FROM teams WHERE hackathon_id = ?', [source_hackathon_id]);
        if (!sourceTeams.length) return res.status(404).json({ error: 'No teams in source hackathon' });
        let copiedTeams = 0, copiedMembers = 0;
        for (const team of sourceTeams) {
            const tid = crypto.randomUUID();
            await db.execute('INSERT INTO teams (id, name, hackathon_id, domain_id, created_by) VALUES (?, ?, ?, ?, ?)', [tid, team.name, target_hackathon_id, team.domain_id, team.created_by]);
            copiedTeams++;
            const members = await db.query('SELECT * FROM team_members WHERE team_id = ?', [team.id]);
            for (const m of members) {
                try {
                    await db.execute(
                        'INSERT INTO team_members (id, team_id, user_id, is_leader, college_name, phone, department, email, country_code) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
                        [crypto.randomUUID(), tid, m.user_id, m.is_leader, m.college_name, m.phone, m.department, m.email, m.country_code]
                    );
                    copiedMembers++;
                } catch (_) { }
            }
        }
        res.json({ copiedTeams, copiedMembers });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

// ====== TEAM JURY ASSIGNMENTS (Direct) ======
router.get('/team-jury-assignments', requireRole('admin'), async (req, res) => {
    try {
        const { hackathon_id } = req.query;
        const where = hackathon_id ? 'WHERE tja.hackathon_id = ?' : '';
        const params = hackathon_id ? [hackathon_id] : [];
        const rows = await db.query(`
            SELECT tja.id, tja.hackathon_id, tja.jury_user_id, tja.team_id, tja.phase_ids, tja.criteria_indices, tja.created_at,
                   pj.full_name as jury_name, pj.jury_code, t.name as team_name, t.team_code,
                   d.name as domain_name, h.name as hackathon_name
            FROM team_jury_assignments tja
            LEFT JOIN profiles pj ON tja.jury_user_id = pj.user_id
            LEFT JOIN teams t ON tja.team_id = t.id
            LEFT JOIN domains d ON t.domain_id = d.id
            LEFT JOIN hackathons h ON tja.hackathon_id = h.id
            ${where} ORDER BY pj.full_name, t.name`, params);

        const phases = hackathon_id
            ? await db.query('SELECT id, name FROM phases WHERE hackathon_id = ?', [hackathon_id])
            : await db.query('SELECT id, name FROM phases');
        const phaseNameMap = new Map(phases.map((p) => [p.id, p.name]));

        res.json(rows.map((r) => {
            const pIds = parseJsonArrayField(r.phase_ids).map(String);
            const cIndices = parseCriteriaIndicesField(r.criteria_indices);
            return {
                ...r,
                phase_ids: pIds,
                phase_names: pIds.map((pid) => phaseNameMap.get(pid)).filter(Boolean),
                criteria_indices: cIndices,
            };
        }));
    } catch (e) { res.status(500).json({ error: e.message }); }
});

router.post('/team-jury-assignments', requireRole('admin'), async (req, res) => {
    try {
        const { hackathon_id, jury_user_id, team_id, phase_ids, criteria_indices } = req.body;
        if (!hackathon_id || !jury_user_id || !team_id)
            return res.status(400).json({ error: 'hackathon_id, jury_user_id and team_id are required' });

        const cleanPhaseIds = Array.isArray(phase_ids) && phase_ids.length > 0 ? phase_ids : null;
        const cleanCriteria = Array.isArray(criteria_indices) && criteria_indices.length > 0 ? criteria_indices.map(Number) : null;
        const phaseIdsJson = cleanPhaseIds ? JSON.stringify(cleanPhaseIds) : null;
        const criteriaJson = cleanCriteria ? JSON.stringify(cleanCriteria) : null;

        const existing = await db.getOne(
            'SELECT * FROM team_jury_assignments WHERE jury_user_id = ? AND team_id = ?', [jury_user_id, team_id]);
        if (existing) {
            if (cleanPhaseIds !== null || cleanCriteria !== null) {
                await db.execute(
                    'UPDATE team_jury_assignments SET phase_ids = ?, criteria_indices = ? WHERE id = ?',
                    [phaseIdsJson, criteriaJson, existing.id]
                );
                return res.json({ id: existing.id, updated: true });
            }
            return res.status(409).json({ error: 'Team already assigned to this jury member' });
        }

        const id = crypto.randomUUID();
        await db.execute(
            'INSERT INTO team_jury_assignments (id, hackathon_id, jury_user_id, team_id, phase_ids, criteria_indices) VALUES (?, ?, ?, ?, ?, ?)',
            [id, hackathon_id, jury_user_id, team_id, phaseIdsJson, criteriaJson]);
        res.json({ id });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

router.put('/team-jury-assignments/:id', requireRole('admin'), async (req, res) => {
    try {
        const { phase_ids, criteria_indices } = req.body;
        const cleanPhaseIds = Array.isArray(phase_ids) && phase_ids.length > 0 ? JSON.stringify(phase_ids) : null;
        const cleanCriteria = Array.isArray(criteria_indices) && criteria_indices.length > 0 ? JSON.stringify(criteria_indices.map(Number)) : null;
        await db.execute(
            'UPDATE team_jury_assignments SET phase_ids = ?, criteria_indices = ? WHERE id = ?',
            [cleanPhaseIds, cleanCriteria, req.params.id]
        );
        res.json({ success: true });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

router.post('/team-jury-assignments/batch', requireRole('admin'), async (req, res) => {
    try {
        const { hackathon_id, assignments, replace_for_juries = false } = req.body;
        if (!hackathon_id || !Array.isArray(assignments)) {
            return res.status(400).json({ error: 'hackathon_id and assignments array are required' });
        }

        if (replace_for_juries) {
            const juryIds = Array.from(new Set(assignments.map((a) => a.jury_user_id).filter(Boolean)));
            for (const jid of juryIds) {
                await db.execute(
                    'DELETE FROM team_jury_assignments WHERE hackathon_id = ? AND jury_user_id = ?',
                    [hackathon_id, jid]
                );
            }
        }

        let created = 0;
        let updated = 0;
        for (const item of assignments) {
            if (!item.jury_user_id || !item.team_id) continue;
            const pJson = Array.isArray(item.phase_ids) && item.phase_ids.length > 0 ? JSON.stringify(item.phase_ids) : null;
            const cJson = Array.isArray(item.criteria_indices) && item.criteria_indices.length > 0
                ? JSON.stringify(item.criteria_indices.map(Number))
                : null;

            const existing = await db.getOne(
                'SELECT id FROM team_jury_assignments WHERE jury_user_id = ? AND team_id = ?',
                [item.jury_user_id, item.team_id]
            );
            if (existing) {
                await db.execute(
                    'UPDATE team_jury_assignments SET phase_ids = ?, criteria_indices = ? WHERE id = ?',
                    [pJson, cJson, existing.id]
                );
                updated++;
            } else {
                await db.execute(
                    'INSERT INTO team_jury_assignments (id, hackathon_id, jury_user_id, team_id, phase_ids, criteria_indices) VALUES (?, ?, ?, ?, ?, ?)',
                    [crypto.randomUUID(), hackathon_id, item.jury_user_id, item.team_id, pJson, cJson]
                );
                created++;
            }
        }

        res.json({ success: true, created, updated, total: created + updated });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

router.delete('/team-jury-assignments/:id', requireRole('admin'), async (req, res) => {
    try {
        await db.execute('DELETE FROM team_jury_assignments WHERE id = ?', [req.params.id]);
        res.json({ success: true });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

// Jury sees their assigned teams with ONLY their assigned phases + allowed criteria + their evaluations
router.get('/my-assigned-teams', requireRole('jury'), async (req, res) => {
    try {
        const userId = req.user.id;
        const teams = await db.query(`
            SELECT DISTINCT t.id as team_id, t.team_code, t.name as team_name, t.hackathon_id, t.domain_id,
                   d.name as domain_name, d.evaluation_schema, h.name as hackathon_name,
                   h.results_locked, h.communication_url, h.communication_label, h.resources_json
            FROM teams t
            LEFT JOIN domains d ON t.domain_id = d.id
            LEFT JOIN hackathons h ON t.hackathon_id = h.id
            WHERE EXISTS (
                SELECT 1 FROM team_jury_assignments tja
                WHERE tja.team_id = t.id AND tja.jury_user_id = ?
            )
            OR EXISTS (
                SELECT 1 FROM jury_assignments ja
                WHERE ja.domain_id = t.domain_id AND ja.hackathon_id = t.hackathon_id AND ja.user_id = ?
            )
            ORDER BY t.name`, [userId, userId]);

        const teamAssignRows = await db.query(
            'SELECT * FROM team_jury_assignments WHERE jury_user_id = ?',
            [userId]
        );
        const domainAssignRows = await db.query(
            'SELECT * FROM jury_assignments WHERE user_id = ?',
            [userId]
        );
        const teamAssignMap = new Map(teamAssignRows.map((r) => [r.team_id, r]));
        const domainAssignMap = new Map(domainAssignRows.map((r) => [`${r.hackathon_id}:${r.domain_id}`, r]));

        const result = [];
        for (const team of teams) {
            const phases = await db.query(
                'SELECT * FROM phases WHERE hackathon_id = ? ORDER BY sort_order', [team.hackathon_id]);
            const members = await db.query(`
                SELECT tm.user_id, tm.is_leader, p.full_name
                FROM team_members tm LEFT JOIN profiles p ON tm.user_id = p.user_id
                WHERE tm.team_id = ?`, [team.team_id]);

            const teamAssign = teamAssignMap.get(team.team_id) || null;
            const domainAssign = team.domain_id
                ? (domainAssignMap.get(`${team.hackathon_id}:${team.domain_id}`) || null)
                : null;

            const phaseData = [];
            for (const phase of phases) {
                const access = resolveJuryPhaseAccess(userId, phase, teamAssign, domainAssign);
                if (!access.allowed) continue;

                const submission = await db.getOne(
                    'SELECT * FROM submissions WHERE team_id = ? AND phase_id = ?', [team.team_id, phase.id]);
                let evaluation = null;
                if (submission) {
                    evaluation = await db.getOne(
                        'SELECT * FROM evaluations WHERE submission_id = ? AND jury_user_id = ?', [submission.id, userId]);
                }
                let parsedScores = {};
                if (evaluation && evaluation.scores_json) {
                    try { parsedScores = JSON.parse(evaluation.scores_json); } catch (_) { }
                }
                phaseData.push({
                    ...phase,
                    allowed_criteria_indices: access.criteriaIndices,
                    submission: submission || null,
                    evaluation: evaluation || null,
                    scores_json: parsedScores
                });
            }

            if (phaseData.length === 0) continue;

            result.push({
                team_id: team.team_id, team_code: team.team_code || null, team_name: team.team_name,
                hackathon_id: team.hackathon_id, hackathon_name: team.hackathon_name,
                results_locked: team.results_locked === 1,
                communication_url: team.communication_url || null,
                communication_label: team.communication_label || 'Join Hackathon Discord',
                resources_json: team.resources_json || null,
                domain_name: team.domain_name, evaluation_schema: team.evaluation_schema,
                members: members.map(m => ({ ...m, is_leader: m.is_leader === 1 })),
                phases: phaseData
            });
        }
        res.json(result);
    } catch (e) { res.status(500).json({ error: e.message }); }
});

// ====== PHASE TASKS ======
router.get('/phase-tasks', async (req, res) => {
    try {
        const { phase_id } = req.query;
        let sql = 'SELECT * FROM phase_tasks ORDER BY sort_order, created_at';
        let params = [];
        if (phase_id) {
            sql = 'SELECT * FROM phase_tasks WHERE phase_id = ? ORDER BY sort_order, created_at';
            params = [phase_id];
        }
        res.json(await db.query(sql, params));
    } catch (e) { res.status(500).json({ error: e.message }); }
});

router.post('/phase-tasks', requireRole('admin'), async (req, res) => {
    try {
        const id = crypto.randomUUID();
        const { phase_id, title, description, task_type, is_required, sort_order } = req.body;
        await db.execute(
            'INSERT INTO phase_tasks (id, phase_id, title, description, task_type, is_required, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [id, phase_id, title, description || '', task_type || 'document', is_required === false ? 0 : 1, sort_order || 0]
        );
        res.json({ id, phase_id, title });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

router.delete('/phase-tasks/:id', requireRole('admin'), async (req, res) => {
    try {
        await db.execute('DELETE FROM phase_tasks WHERE id = ?', [req.params.id]);
        res.json({ success: true });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

// ====== TASK SUBMISSIONS ======
router.get('/task-submissions', async (req, res) => {
    try {
        const { team_id, task_id } = req.query;
        let sql = 'SELECT * FROM task_submissions ORDER BY submitted_at DESC';
        let params = [];
        if (team_id && task_id) {
            sql = 'SELECT * FROM task_submissions WHERE team_id = ? AND task_id = ?';
            params = [team_id, task_id];
        } else if (team_id) {
            sql = 'SELECT * FROM task_submissions WHERE team_id = ?';
            params = [team_id];
        }
        res.json(await db.query(sql, params));
    } catch (e) { res.status(500).json({ error: e.message }); }
});

router.post('/task-submissions', requireRole('student', 'admin'), async (req, res) => {
    try {
        const id = crypto.randomUUID();
        const { task_id, team_id, content_url, content_text, status } = req.body;
        if (req.user.role === 'student') {
            const member = await db.getOne('SELECT id FROM team_members WHERE team_id = ? AND user_id = ?', [team_id, req.user.id]);
            if (!member) return res.status(403).json({ error: 'Not authorized' });
        }
        const existing = await db.getOne('SELECT id FROM task_submissions WHERE task_id = ? AND team_id = ?', [task_id, team_id]);
        if (existing) {
            await db.execute(
                'UPDATE task_submissions SET content_url = ?, content_text = ?, status = ?, submitted_at = CURRENT_TIMESTAMP WHERE id = ?',
                [content_url || null, content_text || null, status || 'submitted', existing.id]
            );
            res.json({ id: existing.id, updated: true });
        } else {
            await db.execute(
                'INSERT INTO task_submissions (id, task_id, team_id, content_url, content_text, status) VALUES (?, ?, ?, ?, ?, ?)',
                [id, task_id, team_id, content_url || null, content_text || null, status || 'submitted']
            );
            res.json({ id, created: true });
        }
    } catch (e) { res.status(500).json({ error: e.message }); }
});

// ====== SCHEDULE SYNC & FULL WIZARD SETUP ======
const VALID_SLOT_TYPES = new Set(['ceremony', 'submission_phase', 'mentoring', 'evaluation', 'break']);

async function syncHackathonSchedule(hackathonId, slots, { replaceExisting = true, syncHackathonDates = true } = {}) {
    const existingPhases = await db.query('SELECT * FROM phases WHERE hackathon_id = ? ORDER BY sort_order', [hackathonId]);
    const matchedPhaseIds = new Set();

    for (let i = 0; i < slots.length; i++) {
        const slot = slots[i];
        const slotName = String(slot.name || '').trim();
        if (!slotName) continue;

        const slotType = VALID_SLOT_TYPES.has(slot.slot_type) ? slot.slot_type : 'submission_phase';
        const maxMarks = slot.max_marks !== undefined && slot.max_marks !== null && slot.max_marks !== '' ? Number(slot.max_marks) : (slotType === 'submission_phase' || slotType === 'evaluation' ? 100 : 0);
        const timerEnabled = slot.timer_enabled === false || slot.timer_enabled === 0 ? 0 : 1;
        const isActive = slot.is_active === true || slot.is_active === 1 ? 1 : 0;
        const sortOrder = slot.sort_order !== undefined && slot.sort_order !== null ? Number(slot.sort_order) : i + 1;
        const taskSchemaStr = slot.task_schema
            ? (typeof slot.task_schema === 'string' ? slot.task_schema : JSON.stringify(slot.task_schema))
            : null;
        const juryIdsStr = slot.assigned_jury_ids
            ? (typeof slot.assigned_jury_ids === 'string' ? slot.assigned_jury_ids : JSON.stringify(slot.assigned_jury_ids))
            : null;
        const criteriaStr = slot.criteria_indices
            ? (typeof slot.criteria_indices === 'string' ? slot.criteria_indices : JSON.stringify(slot.criteria_indices))
            : null;

        let match = slot.id ? existingPhases.find((p) => p.id === slot.id && !matchedPhaseIds.has(p.id)) : null;
        if (!match) {
            match = existingPhases.find((p) => p.name.trim().toLowerCase() === slotName.toLowerCase() && !matchedPhaseIds.has(p.id));
        }

        if (match) {
            matchedPhaseIds.add(match.id);
            await db.execute(
                `UPDATE phases
                 SET name = ?, description = ?, max_marks = ?, start_date = ?, end_date = ?,
                     timer_enabled = ?, is_active = ?, sort_order = ?, slot_type = ?,
                     task_schema = COALESCE(?, task_schema), assigned_jury_ids = ?,
                     criteria_indices = COALESCE(?, criteria_indices)
                 WHERE id = ?`,
                [
                    slotName,
                    slot.description ?? match.description ?? '',
                    maxMarks,
                    db.toMySqlDateTime(slot.start_date),
                    db.toMySqlDateTime(slot.end_date),
                    timerEnabled,
                    isActive,
                    sortOrder,
                    slotType,
                    taskSchemaStr,
                    juryIdsStr,
                    criteriaStr,
                    match.id
                ]
            );
        } else {
            const newId = crypto.randomUUID();
            matchedPhaseIds.add(newId);
            await db.execute(
                `INSERT INTO phases (id, hackathon_id, name, description, max_marks, start_date, end_date, timer_enabled, is_active, sort_order, slot_type, task_schema, assigned_jury_ids, criteria_indices)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    newId,
                    hackathonId,
                    slotName,
                    slot.description || '',
                    maxMarks,
                    db.toMySqlDateTime(slot.start_date),
                    db.toMySqlDateTime(slot.end_date),
                    timerEnabled,
                    isActive,
                    sortOrder,
                    slotType,
                    taskSchemaStr,
                    juryIdsStr,
                    criteriaStr
                ]
            );
        }
    }

    if (replaceExisting) {
        for (const existing of existingPhases) {
            if (!matchedPhaseIds.has(existing.id)) {
                await db.execute('DELETE FROM phases WHERE id = ?', [existing.id]);
            }
        }
    }

    if (syncHackathonDates && slots.length > 0) {
        const startTimes = slots.map((s) => s.start_date ? new Date(s.start_date).getTime() : NaN).filter((t) => !isNaN(t));
        const endTimes = slots.map((s) => s.end_date ? new Date(s.end_date).getTime() : NaN).filter((t) => !isNaN(t));
        if (startTimes.length > 0 || endTimes.length > 0) {
            const minStart = startTimes.length > 0 ? db.toMySqlDateTime(new Date(Math.min(...startTimes))) : null;
            const maxEnd = endTimes.length > 0 ? db.toMySqlDateTime(new Date(Math.max(...endTimes))) : null;
            if (minStart && maxEnd) {
                await db.execute(
                    'UPDATE hackathons SET start_date = ?, end_date = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
                    [minStart, maxEnd, hackathonId]
                );
            } else if (minStart) {
                await db.execute('UPDATE hackathons SET start_date = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [minStart, hackathonId]);
            } else if (maxEnd) {
                await db.execute('UPDATE hackathons SET end_date = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [maxEnd, hackathonId]);
            }
        }
    }

    return db.query('SELECT * FROM phases WHERE hackathon_id = ? ORDER BY sort_order, start_date', [hackathonId]);
}

router.post('/admin/hackathons/:id/apply-schedule', requireRole('admin'), async (req, res) => {
    try {
        const hackathon = await db.getOne('SELECT * FROM hackathons WHERE id = ?', [req.params.id]);
        if (!hackathon) return res.status(404).json({ error: 'Hackathon not found' });

        const { slots, replace_existing = true, sync_hackathon_dates = true } = req.body;
        if (!Array.isArray(slots) || slots.length === 0) {
            return res.status(400).json({ error: 'At least one schedule slot is required.' });
        }

        const phases = await syncHackathonSchedule(req.params.id, slots, {
            replaceExisting: !!replace_existing,
            syncHackathonDates: !!sync_hackathon_dates,
        });
        const updatedHackathon = await db.getOne('SELECT * FROM hackathons WHERE id = ?', [req.params.id]);
        res.json({ success: true, hackathon: updatedHackathon, phases });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

router.post('/admin/hackathon-setup', requireRole('admin'), async (req, res) => {
    try {
        const {
            hackathon: hackInput,
            domains: domainInputs = [],
            replace_domains = false,
            slots = [],
            replace_slots = true,
            sync_hackathon_dates = false,
            team_jury_assignments = [],
            replace_assignments = false,
            food_slots = null,
        } = req.body;

        if (!hackInput || !String(hackInput.name || '').trim()) {
            return res.status(400).json({ error: 'Hackathon name is required' });
        }

        let hackathonId = hackInput.id || null;
        const resourcesStr = hackInput.resources_json
            ? (typeof hackInput.resources_json === 'string' ? hackInput.resources_json : JSON.stringify(hackInput.resources_json))
            : null;
        if (hackathonId) {
            const existing = await db.getOne('SELECT id FROM hackathons WHERE id = ?', [hackathonId]);
            if (!existing) return res.status(404).json({ error: 'Selected hackathon not found' });
            await db.execute(
                `UPDATE hackathons
                 SET name = ?, description = ?, instructions = ?, start_date = ?, end_date = ?,
                     registration_deadline = ?, winner_count = ?, max_team_size = ?,
                     is_active = ?, timer_enabled = ?, leaderboard_published = ?,
                     marks_visible = ?, feedback_visible = ?, phase_scores_visible = ?,
                     results_locked = ?, communication_url = COALESCE(?, communication_url),
                     communication_label = COALESCE(?, communication_label),
                     resources_json = COALESCE(?, resources_json),
                     food_tokens_enabled = ?,
                     updated_at = CURRENT_TIMESTAMP
                 WHERE id = ?`,
                [
                    String(hackInput.name).trim(),
                    hackInput.description || null,
                    hackInput.instructions || null,
                    db.toMySqlDateTime(hackInput.start_date),
                    db.toMySqlDateTime(hackInput.end_date),
                    db.toMySqlDateTime(hackInput.registration_deadline),
                    Number(hackInput.winner_count) || 3,
                    Number(hackInput.max_team_size) || 4,
                    hackInput.is_active === false || hackInput.is_active === 0 ? 0 : 1,
                    hackInput.timer_enabled === false || hackInput.timer_enabled === 0 ? 0 : 1,
                    hackInput.leaderboard_published ? 1 : 0,
                    hackInput.marks_visible ? 1 : 0,
                    hackInput.feedback_visible === false || hackInput.feedback_visible === 0 ? 0 : 1,
                    hackInput.phase_scores_visible ? 1 : 0,
                    hackInput.results_locked ? 1 : 0,
                    hackInput.communication_url ?? null,
                    hackInput.communication_label ?? null,
                    resourcesStr,
                    hackInput.food_tokens_enabled ? 1 : 0,
                    hackathonId,
                ]
            );
        } else {
            hackathonId = crypto.randomUUID();
            await db.execute(
                `INSERT INTO hackathons (
                    id, name, description, instructions, start_date, end_date,
                    registration_deadline, winner_count, max_team_size, is_active,
                    timer_enabled, leaderboard_published, marks_visible, feedback_visible,
                    phase_scores_visible, results_locked, communication_url, communication_label,
                    resources_json, food_tokens_enabled, created_by
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    hackathonId,
                    String(hackInput.name).trim(),
                    hackInput.description || null,
                    hackInput.instructions || null,
                    db.toMySqlDateTime(hackInput.start_date),
                    db.toMySqlDateTime(hackInput.end_date),
                    db.toMySqlDateTime(hackInput.registration_deadline),
                    Number(hackInput.winner_count) || 3,
                    Number(hackInput.max_team_size) || 4,
                    hackInput.is_active === false || hackInput.is_active === 0 ? 0 : 1,
                    hackInput.timer_enabled === false || hackInput.timer_enabled === 0 ? 0 : 1,
                    hackInput.leaderboard_published ? 1 : 0,
                    hackInput.marks_visible ? 1 : 0,
                    hackInput.feedback_visible === false || hackInput.feedback_visible === 0 ? 0 : 1,
                    hackInput.phase_scores_visible ? 1 : 0,
                    hackInput.results_locked ? 1 : 0,
                    hackInput.communication_url || null,
                    hackInput.communication_label || 'Join Hackathon Discord',
                    resourcesStr,
                    hackInput.food_tokens_enabled ? 1 : 0,
                    req.user.id,
                ]
            );
        }

        // Sync Domains
        const existingDomains = await db.query('SELECT * FROM domains WHERE hackathon_id = ?', [hackathonId]);
        const matchedDomainIds = new Set();
        for (const d of (Array.isArray(domainInputs) ? domainInputs : [])) {
            const dName = String(d.name || '').trim();
            if (!dName) continue;
            const evalSchemaStr = d.evaluation_schema
                ? (typeof d.evaluation_schema === 'string' ? d.evaluation_schema : JSON.stringify(d.evaluation_schema))
                : null;
            let match = d.id ? existingDomains.find((ed) => ed.id === d.id && !matchedDomainIds.has(ed.id)) : null;
            if (!match) {
                match = existingDomains.find((ed) => ed.name.trim().toLowerCase() === dName.toLowerCase() && !matchedDomainIds.has(ed.id));
            }
            if (match) {
                matchedDomainIds.add(match.id);
                await db.execute(
                    'UPDATE domains SET name = ?, description = ?, evaluation_schema = COALESCE(?, evaluation_schema) WHERE id = ?',
                    [dName, d.description || null, evalSchemaStr, match.id]
                );
            } else {
                const did = crypto.randomUUID();
                matchedDomainIds.add(did);
                await db.execute(
                    'INSERT INTO domains (id, hackathon_id, name, description, evaluation_schema) VALUES (?, ?, ?, ?, ?)',
                    [did, hackathonId, dName, d.description || null, evalSchemaStr]
                );
            }
        }
        if (replace_domains) {
            for (const ed of existingDomains) {
                if (!matchedDomainIds.has(ed.id)) {
                    await db.execute('DELETE FROM domains WHERE id = ?', [ed.id]);
                }
            }
        }

        // Sync Schedule Slots / Phases
        const phases = Array.isArray(slots) && slots.length > 0
            ? await syncHackathonSchedule(hackathonId, slots, {
                replaceExisting: !!replace_slots,
                syncHackathonDates: !!sync_hackathon_dates,
            })
            : await db.query('SELECT * FROM phases WHERE hackathon_id = ? ORDER BY sort_order', [hackathonId]);

        // Sync Team-Jury Assignments
        if (replace_assignments) {
            await db.execute('DELETE FROM team_jury_assignments WHERE hackathon_id = ?', [hackathonId]);
        }
        if (Array.isArray(team_jury_assignments)) {
            for (const a of team_jury_assignments) {
                if (!a.jury_user_id || !a.team_id) continue;
                const pIdsStr = a.phase_ids && Array.isArray(a.phase_ids) && a.phase_ids.length > 0 ? JSON.stringify(a.phase_ids) : null;
                const cIdxStr = a.criteria_indices && Array.isArray(a.criteria_indices) && a.criteria_indices.length > 0 ? JSON.stringify(a.criteria_indices.map(Number)) : null;
                const exists = await db.getOne(
                    'SELECT id FROM team_jury_assignments WHERE jury_user_id = ? AND team_id = ?',
                    [a.jury_user_id, a.team_id]
                );
                if (!exists) {
                    await db.execute(
                        'INSERT INTO team_jury_assignments (id, hackathon_id, jury_user_id, team_id, phase_ids, criteria_indices) VALUES (?, ?, ?, ?, ?, ?)',
                        [crypto.randomUUID(), hackathonId, a.jury_user_id, a.team_id, pIdsStr, cIdxStr]
                    );
                } else if (pIdsStr !== null || cIdxStr !== null) {
                    await db.execute(
                        'UPDATE team_jury_assignments SET phase_ids = COALESCE(?, phase_ids), criteria_indices = COALESCE(?, criteria_indices) WHERE id = ?',
                        [pIdsStr, cIdxStr, exists.id]
                    );
                }
            }
        }

        if (Array.isArray(food_slots)) {
            await replaceFoodSlotsForHackathon(hackathonId, food_slots);
        } else if (hackInput.food_tokens_enabled) {
            await syncFoodTokensForHackathon(hackathonId);
        }

        const updatedHackathon = await db.getOne('SELECT * FROM hackathons WHERE id = ?', [hackathonId]);
        const updatedDomains = await db.query('SELECT * FROM domains WHERE hackathon_id = ? ORDER BY name', [hackathonId]);
        const updatedAssignments = await db.query('SELECT * FROM team_jury_assignments WHERE hackathon_id = ?', [hackathonId]);
        const updatedFoodSlots = await db.query('SELECT * FROM food_slots WHERE hackathon_id = ? ORDER BY sort_order, start_time', [hackathonId]);

        res.json({
            success: true,
            hackathon_id: hackathonId,
            hackathon: updatedHackathon,
            domains: updatedDomains,
            phases,
            assignments: updatedAssignments,
            food_slots: updatedFoodSlots,
        });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

module.exports = router;
