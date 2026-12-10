const express = require('express');
const crypto = require('crypto');
const db = require('../db');
const { authenticateToken, requireRole } = require('../middleware/authMiddleware');

const router = express.Router();

// Helper to build safe UPDATE statements with explicit column allowlists
const BOOLEAN_FIELDS = new Set([
    'is_active', 'leaderboard_published', 'results_locked', 'timer_enabled',
    'marks_visible', 'feedback_visible', 'phase_scores_visible', 'is_required'
]);
const DATETIME_FIELDS = new Set([
    'start_date', 'end_date', 'registration_deadline'
]);

function buildSafeUpdate(body, allowedColumns) {
    const entries = Object.entries(body).filter(([k]) => allowedColumns.includes(k));
    if (entries.length === 0) return null;
    const setClauses = entries.map(([k]) => `${k} = ?`);
    const values = entries.map(([k, v]) => {
        if (BOOLEAN_FIELDS.has(k) && typeof v === 'boolean') return v ? 1 : 0;
        if (DATETIME_FIELDS.has(k)) return db.toMySqlDateTime(v);
        return v;
    });
    return { setClause: setClauses.join(', '), values };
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
        const { name, description, start_date, end_date, winner_count, max_team_size, instructions, registration_deadline, communication_url, communication_label, resources_json, phases } = req.body;
        if (!name || !String(name).trim()) return res.status(400).json({ error: 'Hackathon name is required' });
        const resourcesStr = resources_json ? (typeof resources_json === 'string' ? resources_json : JSON.stringify(resources_json)) : null;
        await db.execute(
            'INSERT INTO hackathons (id, name, description, start_date, end_date, winner_count, max_team_size, instructions, registration_deadline, communication_url, communication_label, resources_json, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [id, String(name).trim(), description || null, db.toMySqlDateTime(start_date), db.toMySqlDateTime(end_date), winner_count || 3, max_team_size || 4, instructions || null, db.toMySqlDateTime(registration_deadline), communication_url || null, communication_label || 'Join Hackathon Discord', resourcesStr, req.user.id]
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

        res.json({ id, name, description, start_date, end_date });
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
            'communication_url', 'communication_label', 'resources_json'
        ];
        const parsed = buildSafeUpdate(req.body, allowed);
        if (!parsed) return res.status(400).json({ error: 'No valid fields to update' });
        await db.execute(`UPDATE hackathons SET ${parsed.setClause}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [...parsed.values, req.params.id]);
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
        const { name, description, hackathon_id, max_marks, start_date, end_date, timer_enabled, sort_order, slot_type, task_schema, assigned_jury_ids } = req.body;
        if (!name || !hackathon_id) return res.status(400).json({ error: 'name and hackathon_id are required' });
        const taskSchemaStr = task_schema ? (typeof task_schema === 'string' ? task_schema : JSON.stringify(task_schema)) : null;
        const juryIdsStr = assigned_jury_ids ? (typeof assigned_jury_ids === 'string' ? assigned_jury_ids : JSON.stringify(assigned_jury_ids)) : null;
        await db.execute(
            'INSERT INTO phases (id, name, description, hackathon_id, max_marks, start_date, end_date, timer_enabled, sort_order, slot_type, task_schema, assigned_jury_ids) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [id, name, description || null, hackathon_id, max_marks ?? 100, db.toMySqlDateTime(start_date), db.toMySqlDateTime(end_date), timer_enabled === false || timer_enabled === 0 ? 0 : 1, sort_order || 0, slot_type || 'submission_phase', taskSchemaStr, juryIdsStr]
        );
        res.json({ id, name, hackathon_id });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});
router.put('/phases/:id', requireRole('admin'), async (req, res) => {
    try {
        const allowed = ['name', 'description', 'max_marks', 'start_date', 'end_date', 'timer_enabled', 'is_active', 'sort_order', 'task_schema', 'slot_type', 'assigned_jury_ids'];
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
            profiles: {
                full_name: m.full_name,
                avatar_url: m.avatar_url
            }
        }));
        return {
            ...t,
            checkin_status: t.checkin_status || 'pending',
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
        const { checkin_status, checkin_notes } = req.body;
        if (!['checked_in', 'pending', 'absent'].includes(checkin_status)) {
            return res.status(400).json({ error: 'Invalid check-in status' });
        }
        const team = await db.getOne('SELECT id FROM teams WHERE id = ?', [req.params.id]);
        if (!team) return res.status(404).json({ error: 'Team not found' });

        const checkedInAt = checkin_status === 'checked_in' ? db.toMySqlDateTime(new Date()) : null;
        const checkedInBy = checkin_status === 'checked_in' ? req.user.id : null;

        await db.execute(
            'UPDATE teams SET checkin_status = ?, checked_in_at = ?, checked_in_by = ?, checkin_notes = ? WHERE id = ?',
            [checkin_status, checkedInAt, checkedInBy, checkin_notes || null, req.params.id]
        );
        res.json({ success: true, checkin_status, checked_in_at: checkedInAt });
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
        const { name, hackathon_id, domain_id, leader_name, leader_email, leader_phone, college_name, department } = req.body;
        if (!name || !String(name).trim() || !hackathon_id) {
            return res.status(400).json({ error: 'Team name and hackathon_id are required' });
        }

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
            let leaderUser = await db.getOne('SELECT id FROM users WHERE LOWER(email) = LOWER(?)', [cleanLeaderEmail]);
            if (!leaderUser) {
                const bcrypt = require('bcrypt');
                const uid = crypto.randomUUID();
                const defaultHash = await bcrypt.hash('BrainoHack@2024', 10);
                await db.execute('INSERT INTO users (id, email, password_hash) VALUES (?, ?, ?)', [uid, cleanLeaderEmail, defaultHash]);
                await db.execute('INSERT INTO profiles (id, user_id, full_name) VALUES (?, ?, ?)', [crypto.randomUUID(), uid, leader_name ? String(leader_name).trim() : cleanLeaderEmail.split('@')[0]]);
                await db.execute('INSERT INTO user_roles (id, user_id, role, approved) VALUES (?, ?, ?, 1)', [crypto.randomUUID(), uid, 'student']);
                leaderUser = { id: uid };
            }
            const existingReq = await db.getOne('SELECT id FROM hackathon_join_requests WHERE hackathon_id = ? AND user_id = ?', [hackathon_id, leaderUser.id]);
            if (!existingReq) {
                await db.execute('INSERT INTO hackathon_join_requests (id, hackathon_id, user_id, status) VALUES (?, ?, ?, ?)', [crypto.randomUUID(), hackathon_id, leaderUser.id, 'approved']);
            }
            leaderUserId = leaderUser.id;
            createdBy = leaderUser.id;
        }

        await db.execute(
            'INSERT INTO teams (id, name, hackathon_id, domain_id, created_by) VALUES (?, ?, ?, ?, ?)',
            [teamId, String(name).trim(), hackathon_id, domain_id || null, createdBy]
        );

        if (leaderUserId) {
            const memberId = crypto.randomUUID();
            await db.execute(
                'INSERT INTO team_members (id, team_id, user_id, is_leader, college_name, phone, department, email) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
                [memberId, teamId, leaderUserId, 1, college_name || null, leader_phone || null, department || null, leader_email ? String(leader_email).trim().toLowerCase() : null]
            );
        }

        res.status(201).json({ id: teamId, name: String(name).trim() });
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
            const assigned = await db.getOne('SELECT id FROM team_jury_assignments WHERE team_id = ? AND jury_user_id = ?', [team_id, req.user.id]);
            if (!assigned) return res.status(403).json({ error: 'Not assigned to this team.' });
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
            SELECT r.user_id, p.full_name, u.email 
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

        const assigned = await db.getOne(
            'SELECT id FROM team_jury_assignments WHERE jury_user_id = ? AND team_id = ?',
            [req.user.id, submission.team_id]
        );
        if (!assigned) {
            return res.status(403).json({ error: 'You are not assigned to evaluate this team.' });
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
                [phase_id, JSON.stringify(scores_json || {}), total_score || 0, finalFeedback, existing.id]
            );
            return res.json({ id: existing.id, submission_id: targetSubmissionId, updated: true });
        }
        const id = crypto.randomUUID();
        await db.execute(
            'INSERT INTO evaluations (id, submission_id, jury_user_id, phase_id, scores_json, total_score, feedback) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [id, targetSubmissionId, req.user.id, phase_id, JSON.stringify(scores_json || {}), total_score || 0, finalFeedback]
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
            if (submission_id) {
                return res.json(await db.query('SELECT * FROM evaluations WHERE submission_id = ? AND jury_user_id = ? ORDER BY created_at DESC', [submission_id, req.user.id]));
            }
            return res.json(await db.query('SELECT * FROM evaluations WHERE jury_user_id = ? ORDER BY created_at DESC', [req.user.id]));
        }

        let sql = 'SELECT * FROM evaluations ORDER BY created_at DESC', params = [];
        if (submission_id) { sql = 'SELECT * FROM evaluations WHERE submission_id = ? ORDER BY created_at DESC'; params = [submission_id]; }
        res.json(await db.query(sql, params));
    } catch (e) { res.status(500).json({ error: e.message }); }
});

// ====== LEADERBOARD (Multi-Round + Multi-Jury Integrated Marks + Admin Overrides) ======
async function computeHackathonLeaderboard(hackathonId) {
    const teams = await db.query(
        `SELECT t.id, t.name, t.domain_id, d.name as domain_name,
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

    const enriched = teams.map((t) => {
        const teamPhaseScores = phaseRows
            .filter((ps) => ps.team_id === t.id)
            .map((ps) => ({
                phase_id: ps.phase_id,
                phase_name: ps.phase_name,
                score: Number(ps.score || 0),
                eval_count: Number(ps.eval_count || 0),
            }));
        const calculatedScore = Number(
            teamPhaseScores.reduce((sum, ps) => sum + Number(ps.score || 0), 0).toFixed(2)
        );
        const totalEvalCount = teamPhaseScores.reduce((sum, ps) => sum + ps.eval_count, 0);
        const hasManualScore = t.manual_score !== null && t.manual_score !== undefined;
        const effectiveScore = hasManualScore ? Number(t.manual_score) : calculatedScore;

        return {
            id: t.id,
            name: t.name,
            domain_id: t.domain_id,
            domain_name: t.domain_name,
            domains: { name: t.domain_name },
            calculated_score: calculatedScore,
            manual_score: hasManualScore ? Number(t.manual_score) : null,
            manual_rank: t.manual_rank !== null && t.manual_rank !== undefined ? Number(t.manual_rank) : null,
            admin_adjustment_note: t.admin_adjustment_note || null,
            is_overridden: hasManualScore || (t.manual_rank !== null && t.manual_rank !== undefined),
            avg_score: effectiveScore,
            eval_count: totalEvalCount,
            phase_scores: teamPhaseScores,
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

    return slots.map((t, idx) => ({ ...t, rank: idx + 1 }));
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
            phase_scores: showPhaseScores ? t.phase_scores : []
        })));
    } catch (e) { res.status(500).json({ error: e.message }); }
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

// ====== BULK UPLOAD ======
router.post('/admin/bulk-upload', requireRole('admin'), async (req, res) => {
    try {
        const { hackathon_id, participants } = req.body;
        if (!hackathon_id || !Array.isArray(participants)) return res.status(400).json({ error: 'Missing fields' });
        const bcrypt = require('bcrypt');
        const defaultHash = await bcrypt.hash('BrainoHack@2024', 10);
        let created = 0; const errors = [];
        for (const p of participants) {
            try {
                const { name, email: rawEmail, team: teamName, domain: domainName } = p;
                const email = String(rawEmail || '').trim().toLowerCase();
                if (!email) continue;
                let user = await db.getOne('SELECT id FROM users WHERE LOWER(email) = LOWER(?)', [email]);
                if (!user) {
                    const uid = crypto.randomUUID();
                    await db.execute('INSERT INTO users (id, email, password_hash) VALUES (?, ?, ?)', [uid, email, defaultHash]);
                    await db.execute('INSERT INTO profiles (id, user_id, full_name) VALUES (?, ?, ?)', [crypto.randomUUID(), uid, name || email.split('@')[0]]);
                    await db.execute('INSERT INTO user_roles (id, user_id, role, approved) VALUES (?, ?, ?, 1)', [crypto.randomUUID(), uid, 'student']);
                    user = { id: uid };
                }
                const existingReq = await db.getOne('SELECT id FROM hackathon_join_requests WHERE hackathon_id = ? AND user_id = ?', [hackathon_id, user.id]);
                if (!existingReq) {
                    await db.execute('INSERT INTO hackathon_join_requests (id, hackathon_id, user_id, status) VALUES (?, ?, ?, ?)', [crypto.randomUUID(), hackathon_id, user.id, 'approved']);
                } else {
                    await db.execute('UPDATE hackathon_join_requests SET status = ? WHERE id = ?', ['approved', existingReq.id]);
                }
                let domain = null;
                if (domainName) {
                    domain = await db.getOne('SELECT id FROM domains WHERE hackathon_id = ? AND LOWER(name) = LOWER(?)', [hackathon_id, domainName]);
                    if (!domain) {
                        const did = crypto.randomUUID();
                        await db.execute('INSERT INTO domains (id, hackathon_id, name) VALUES (?, ?, ?)', [did, hackathon_id, domainName]);
                        domain = { id: did };
                    }
                }
                let team = null;
                let isNewTeam = false;
                if (teamName) {
                    team = await db.getOne('SELECT id FROM teams WHERE hackathon_id = ? AND LOWER(name) = LOWER(?)', [hackathon_id, teamName]);
                    if (!team) {
                        const tid = crypto.randomUUID();
                        await db.execute('INSERT INTO teams (id, name, hackathon_id, domain_id, created_by) VALUES (?, ?, ?, ?, ?)', [tid, teamName, hackathon_id, domain?.id || null, user.id]);
                        team = { id: tid };
                        isNewTeam = true;
                    }
                }
                if (team) {
                    const isMember = await db.getOne('SELECT id FROM team_members WHERE team_id = ? AND user_id = ?', [team.id, user.id]);
                    if (!isMember) {
                        await db.execute(
                            'INSERT INTO team_members (id, team_id, user_id, is_leader, email) VALUES (?, ?, ?, ?, ?)',
                            [crypto.randomUUID(), team.id, user.id, isNewTeam ? 1 : 0, email]
                        );
                    }
                }
                created++;
            } catch (err) { errors.push({ email: p.email, error: err.message }); }
        }
        res.json({ created, errors });
    } catch (e) { res.status(500).json({ error: e.message }); }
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
            SELECT tja.id, tja.hackathon_id, tja.jury_user_id, tja.team_id, tja.created_at,
                   pj.full_name as jury_name, t.name as team_name,
                   d.name as domain_name, h.name as hackathon_name
            FROM team_jury_assignments tja
            LEFT JOIN profiles pj ON tja.jury_user_id = pj.user_id
            LEFT JOIN teams t ON tja.team_id = t.id
            LEFT JOIN domains d ON t.domain_id = d.id
            LEFT JOIN hackathons h ON tja.hackathon_id = h.id
            ${where} ORDER BY pj.full_name, t.name`, params);
        res.json(rows);
    } catch (e) { res.status(500).json({ error: e.message }); }
});

router.post('/team-jury-assignments', requireRole('admin'), async (req, res) => {
    try {
        const { hackathon_id, jury_user_id, team_id } = req.body;
        if (!hackathon_id || !jury_user_id || !team_id)
            return res.status(400).json({ error: 'hackathon_id, jury_user_id and team_id are required' });
        const existing = await db.getOne(
            'SELECT id FROM team_jury_assignments WHERE jury_user_id = ? AND team_id = ?', [jury_user_id, team_id]);
        if (existing) return res.status(409).json({ error: 'Team already assigned to this jury member' });
        const id = crypto.randomUUID();
        await db.execute(
            'INSERT INTO team_jury_assignments (id, hackathon_id, jury_user_id, team_id) VALUES (?, ?, ?, ?)',
            [id, hackathon_id, jury_user_id, team_id]);
        res.json({ id });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

router.delete('/team-jury-assignments/:id', requireRole('admin'), async (req, res) => {
    try {
        await db.execute('DELETE FROM team_jury_assignments WHERE id = ?', [req.params.id]);
        res.json({ success: true });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

// Jury sees their assigned teams with phases + submissions + evaluations
router.get('/my-assigned-teams', requireRole('jury'), async (req, res) => {
    try {
        const userId = req.user.id;
        const teams = await db.query(`
            SELECT t.id as team_id, t.name as team_name, t.hackathon_id,
                   d.name as domain_name, d.evaluation_schema, h.name as hackathon_name,
                   h.results_locked, h.communication_url, h.communication_label, h.resources_json
            FROM team_jury_assignments tja
            JOIN teams t ON tja.team_id = t.id
            LEFT JOIN domains d ON t.domain_id = d.id
            LEFT JOIN hackathons h ON t.hackathon_id = h.id
            WHERE tja.jury_user_id = ? ORDER BY t.name`, [userId]);

        const result = [];
        for (const team of teams) {
            const phases = await db.query(
                'SELECT * FROM phases WHERE hackathon_id = ? ORDER BY sort_order', [team.hackathon_id]);
            const members = await db.query(`
                SELECT tm.user_id, tm.is_leader, p.full_name
                FROM team_members tm LEFT JOIN profiles p ON tm.user_id = p.user_id
                WHERE tm.team_id = ?`, [team.team_id]);
            const phaseData = [];
            for (const phase of phases) {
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
                phaseData.push({ ...phase, submission: submission || null, evaluation: evaluation || null, scores_json: parsedScores });
            }
            result.push({
                team_id: team.team_id, team_name: team.team_name,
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
                     task_schema = COALESCE(?, task_schema), assigned_jury_ids = ?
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
                    match.id
                ]
            );
        } else {
            const newId = crypto.randomUUID();
            matchedPhaseIds.add(newId);
            await db.execute(
                `INSERT INTO phases (id, hackathon_id, name, description, max_marks, start_date, end_date, timer_enabled, is_active, sort_order, slot_type, task_schema, assigned_jury_ids)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
                    juryIdsStr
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
                    resources_json, created_by
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
                const exists = await db.getOne(
                    'SELECT id FROM team_jury_assignments WHERE jury_user_id = ? AND team_id = ?',
                    [a.jury_user_id, a.team_id]
                );
                if (!exists) {
                    await db.execute(
                        'INSERT INTO team_jury_assignments (id, hackathon_id, jury_user_id, team_id) VALUES (?, ?, ?, ?)',
                        [crypto.randomUUID(), hackathonId, a.jury_user_id, a.team_id]
                    );
                }
            }
        }

        const updatedHackathon = await db.getOne('SELECT * FROM hackathons WHERE id = ?', [hackathonId]);
        const updatedDomains = await db.query('SELECT * FROM domains WHERE hackathon_id = ? ORDER BY name', [hackathonId]);
        const updatedAssignments = await db.query('SELECT * FROM team_jury_assignments WHERE hackathon_id = ?', [hackathonId]);

        res.json({
            success: true,
            hackathon_id: hackathonId,
            hackathon: updatedHackathon,
            domains: updatedDomains,
            phases,
            assignments: updatedAssignments,
        });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

module.exports = router;
