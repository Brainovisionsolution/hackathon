const express = require('express');
const crypto = require('crypto');
const db = require('../db');
const { authenticateToken, requireRole } = require('../middleware/authMiddleware');
const {
    expirePastDueFoodTokens,
    syncFoodTokensForHackathon,
    replaceFoodSlotsForHackathon,
    getFoodSummaryForHackathon,
    getSlotWindowStatus,
} = require('../services/foodTokenService');

const router = express.Router();

async function generateNextDistributorCode() {
    const rows = await db.query("SELECT distributor_code FROM food_distributors WHERE distributor_code LIKE 'FD%'");
    let maxNum = 0;
    for (const row of rows) {
        const match = /^FD(\d+)$/i.exec(row.distributor_code || '');
        if (match) {
            const num = parseInt(match[1], 10);
            if (num > maxNum) maxNum = num;
        }
    }
    return `FD${String(maxNum + 1).padStart(4, '0')}`;
}

// ====== ADMIN: FOOD DISTRIBUTORS MANAGEMENT ======
router.get('/admin/food-distributors', authenticateToken, requireRole('admin'), async (req, res) => {
    try {
        const rows = await db.query(
            'SELECT id, user_id, distributor_code, name, email, phone, is_active, created_at FROM food_distributors ORDER BY created_at DESC'
        );
        res.json(rows);
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

router.post('/admin/food-distributors', authenticateToken, requireRole('admin'), async (req, res) => {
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
        const distributorId = crypto.randomUUID();
        const distributorCode = await generateNextDistributorCode();
        const randomHash = await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 10);

        await db.execute('INSERT INTO users (id, email, password_hash) VALUES (?, ?, ?)', [userId, cleanEmail, randomHash]);
        await db.execute('INSERT INTO profiles (id, user_id, full_name) VALUES (?, ?, ?)', [crypto.randomUUID(), userId, cleanName]);
        await db.execute('INSERT INTO user_roles (id, user_id, role, approved) VALUES (?, ?, ?, 1)', [crypto.randomUUID(), userId, 'food_distributor']);
        await db.execute(
            'INSERT INTO food_distributors (id, user_id, distributor_code, name, email, phone, is_active, created_by) VALUES (?, ?, ?, ?, ?, ?, 1, ?)',
            [distributorId, userId, distributorCode, cleanName, cleanEmail, cleanPhone, req.user.id]
        );

        res.status(201).json({
            id: distributorId,
            user_id: userId,
            distributor_code: distributorCode,
            name: cleanName,
            email: cleanEmail,
            phone: cleanPhone,
            is_active: 1,
        });
    } catch (e) {
        if (e.code === 'ER_DUP_ENTRY' || e.errno === 1062) {
            return res.status(400).json({ error: 'Food distributor with this email or code already exists.' });
        }
        res.status(500).json({ error: e.message });
    }
});

router.delete('/admin/food-distributors/:id', authenticateToken, requireRole('admin'), async (req, res) => {
    try {
        const dist = await db.getOne('SELECT id, user_id FROM food_distributors WHERE id = ?', [req.params.id]);
        if (!dist) return res.status(404).json({ error: 'Food distributor not found' });
        await db.execute('DELETE FROM users WHERE id = ?', [dist.user_id]);
        res.json({ success: true });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// ====== ADMIN: FOOD TOKENS & SLOTS MANAGEMENT ======
router.get('/admin/food-summary', authenticateToken, requireRole('admin'), async (req, res) => {
    try {
        let { hackathon_id } = req.query;
        if (!hackathon_id) {
            const active = await db.getOne('SELECT id FROM hackathons ORDER BY is_active DESC, created_at DESC LIMIT 1');
            if (!active) return res.json(null);
            hackathon_id = active.id;
        }
        const summary = await getFoodSummaryForHackathon(hackathon_id);
        if (!summary) return res.status(404).json({ error: 'Hackathon not found' });
        res.json(summary);
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

router.post('/admin/hackathons/:id/food-slots/sync', authenticateToken, requireRole('admin'), async (req, res) => {
    try {
        const { food_tokens_enabled, slots } = req.body;
        const hackathon = await db.getOne('SELECT * FROM hackathons WHERE id = ?', [req.params.id]);
        if (!hackathon) return res.status(404).json({ error: 'Hackathon not found' });

        if (food_tokens_enabled !== undefined) {
            await db.execute(
                'UPDATE hackathons SET food_tokens_enabled = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
                [food_tokens_enabled ? 1 : 0, req.params.id]
            );
        }

        if (Array.isArray(slots)) {
            await replaceFoodSlotsForHackathon(req.params.id, slots);
        } else {
            await syncFoodTokensForHackathon(req.params.id);
        }

        const summary = await getFoodSummaryForHackathon(req.params.id);
        res.json({ success: true, ...summary });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

router.post('/admin/food-slots', authenticateToken, requireRole('admin'), async (req, res) => {
    try {
        const { hackathon_id, name, meal_type, start_time, end_time, allocated_count, sort_order, is_active } = req.body;
        if (!hackathon_id || !name || !String(name).trim()) {
            return res.status(400).json({ error: 'Hackathon ID and slot name are required.' });
        }
        const slotId = crypto.randomUUID();
        const allocVal = allocated_count === '' || allocated_count === null || allocated_count === undefined
            ? null
            : Math.max(0, Number(allocated_count) || 0);

        await db.execute(
            `INSERT INTO food_slots (
                id, hackathon_id, name, meal_type, start_time, end_time, allocated_count, sort_order, is_active
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                slotId,
                hackathon_id,
                String(name).trim(),
                String(meal_type || 'meal').trim().toLowerCase(),
                db.toMySqlDateTime(start_time),
                db.toMySqlDateTime(end_time),
                allocVal,
                Number(sort_order) || 1,
                is_active === false || is_active === 0 ? 0 : 1,
            ]
        );
        await syncFoodTokensForHackathon(hackathon_id);
        res.status(201).json(await db.getOne('SELECT * FROM food_slots WHERE id = ?', [slotId]));
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

router.put('/admin/food-slots/:id', authenticateToken, requireRole('admin'), async (req, res) => {
    try {
        const slot = await db.getOne('SELECT * FROM food_slots WHERE id = ?', [req.params.id]);
        if (!slot) return res.status(404).json({ error: 'Food slot not found' });

        const { name, meal_type, start_time, end_time, allocated_count, sort_order, is_active } = req.body;
        const allocVal =
            allocated_count === undefined
                ? slot.allocated_count
                : allocated_count === '' || allocated_count === null
                ? null
                : Math.max(0, Number(allocated_count) || 0);

        await db.execute(
            `UPDATE food_slots
             SET name = ?, meal_type = ?, start_time = ?, end_time = ?, allocated_count = ?, sort_order = ?, is_active = ?
             WHERE id = ?`,
            [
                name !== undefined ? String(name).trim() : slot.name,
                meal_type !== undefined ? String(meal_type).trim().toLowerCase() : slot.meal_type,
                start_time !== undefined ? db.toMySqlDateTime(start_time) : slot.start_time,
                end_time !== undefined ? db.toMySqlDateTime(end_time) : slot.end_time,
                allocVal,
                sort_order !== undefined ? Number(sort_order) : slot.sort_order,
                is_active !== undefined ? (is_active ? 1 : 0) : slot.is_active,
                req.params.id,
            ]
        );

        await syncFoodTokensForHackathon(slot.hackathon_id);
        res.json(await db.getOne('SELECT * FROM food_slots WHERE id = ?', [req.params.id]));
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

router.delete('/admin/food-slots/:id', authenticateToken, requireRole('admin'), async (req, res) => {
    try {
        const slot = await db.getOne('SELECT id, hackathon_id FROM food_slots WHERE id = ?', [req.params.id]);
        if (!slot) return res.status(404).json({ error: 'Food slot not found' });
        await db.execute('DELETE FROM food_slots WHERE id = ?', [req.params.id]);
        res.json({ success: true });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// ====== STUDENT: FOOD PASS & AUTO-ROTATING SLOT QR ======
router.get('/student/food-pass', authenticateToken, async (req, res) => {
    try {
        const { hackathon_id } = req.query;
        const memberships = await db.query(
            `SELECT tm.id as member_id, tm.team_id, tm.checkin_status as member_checkin_status,
                    t.name as team_name, t.hackathon_id, t.checkin_status as team_checkin_status,
                    t.checked_in_count, h.name as hackathon_name, h.food_tokens_enabled
             FROM team_members tm
             JOIN teams t ON tm.team_id = t.id
             JOIN hackathons h ON t.hackathon_id = h.id
             WHERE tm.user_id = ?`,
            [req.user.id]
        );

        if (memberships.length === 0) {
            return res.json({ enabled: false, checked_in: false, slots: [], current_token: null, message: 'Join a team to access your Food Pass.' });
        }

        const membership = hackathon_id
            ? memberships.find((m) => m.hackathon_id === hackathon_id) || memberships[0]
            : memberships[0];

        if (!membership.food_tokens_enabled) {
            return res.json({
                enabled: false,
                hackathon_id: membership.hackathon_id,
                hackathon_name: membership.hackathon_name,
                checked_in: false,
                slots: [],
                current_token: null,
            });
        }

        await syncFoodTokensForHackathon(membership.hackathon_id);
        await expirePastDueFoodTokens(membership.hackathon_id);

        const slots = await db.query(
            'SELECT * FROM food_slots WHERE hackathon_id = ? AND is_active = 1 ORDER BY sort_order ASC, start_time ASC, created_at ASC',
            [membership.hackathon_id]
        );

        const myTokens = await db.query(
            `SELECT * FROM food_tokens
             WHERE hackathon_id = ? AND (team_member_id = ? OR user_id = ?)`,
            [membership.hackathon_id, membership.member_id, req.user.id]
        );

        const isCheckedIn =
            membership.member_checkin_status === 'checked_in' ||
            myTokens.length > 0;

        const nowMs = Date.now();
        const slotPasses = slots.map((slot) => {
            const token = myTokens.find((t) => t.food_slot_id === slot.id) || null;
            const windowStatus = getSlotWindowStatus(slot, nowMs);
            let effectiveStatus = 'locked';
            if (token) {
                if (token.status === 'used') effectiveStatus = 'used';
                else if (token.status === 'expired' || windowStatus === 'expired') effectiveStatus = 'expired';
                else if (windowStatus === 'upcoming') effectiveStatus = 'upcoming';
                else effectiveStatus = 'active';
            }

            return {
                slot_id: slot.id,
                slot_name: slot.name,
                meal_type: slot.meal_type,
                start_time: slot.start_time,
                end_time: slot.end_time,
                sort_order: slot.sort_order,
                window_status: windowStatus,
                token_id: token?.id || null,
                qr_token: token && token.status === 'active' && windowStatus !== 'expired' ? token.qr_token : null,
                token_status: effectiveStatus,
                redeemed_at: token?.redeemed_at || null,
                participant_name: token?.participant_name || null,
            };
        });

        // Automatically pick the active unredeemed slot first; once used/expired, automatically show the next upcoming slot!
        const currentToken =
            slotPasses.find((sp) => sp.token_status === 'active') ||
            slotPasses.find((sp) => sp.token_status === 'upcoming') ||
            null;

        res.json({
            enabled: true,
            hackathon_id: membership.hackathon_id,
            hackathon_name: membership.hackathon_name,
            team_name: membership.team_name,
            checked_in: isCheckedIn,
            slots: slotPasses,
            current_token: currentToken,
        });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// ====== FOOD DISTRIBUTOR PORTAL ======
router.get('/food-distributor/overview', authenticateToken, requireRole('food_distributor', 'admin'), async (req, res) => {
    try {
        const hackathons = await db.query(
            'SELECT id, name, start_date, end_date, is_active, food_tokens_enabled FROM hackathons WHERE food_tokens_enabled = 1 ORDER BY is_active DESC, created_at DESC'
        );

        if (hackathons.length === 0) {
            return res.json({ hackathons: [], selected_hackathon_id: null, summary: null });
        }

        const requestedId = req.query.hackathon_id;
        const selectedHack = hackathons.find((h) => h.id === requestedId) || hackathons[0];
        const summary = await getFoodSummaryForHackathon(selectedHack.id);

        res.json({
            hackathons,
            selected_hackathon_id: selectedHack.id,
            summary,
        });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

router.post('/food-distributor/redeem', authenticateToken, requireRole('food_distributor', 'admin'), async (req, res) => {
    try {
        const { qr_token, token_id, expected_slot_id } = req.body;
        if (!qr_token && !token_id) {
            return res.status(400).json({ error: 'QR token code or token ID is required.' });
        }

        await expirePastDueFoodTokens();

        const tokenRow = token_id
            ? await db.getOne(
                `SELECT ft.*, fs.name as slot_name, fs.meal_type, fs.start_time, fs.end_time, fs.allocated_count, fs.sort_order,
                        h.name as hackathon_name, h.food_tokens_enabled, t.name as team_name
                 FROM food_tokens ft
                 JOIN food_slots fs ON ft.food_slot_id = fs.id
                 JOIN hackathons h ON ft.hackathon_id = h.id
                 JOIN teams t ON ft.team_id = t.id
                 WHERE ft.id = ?`,
                [token_id]
            )
            : await db.getOne(
                `SELECT ft.*, fs.name as slot_name, fs.meal_type, fs.start_time, fs.end_time, fs.allocated_count, fs.sort_order,
                        h.name as hackathon_name, h.food_tokens_enabled, t.name as team_name
                 FROM food_tokens ft
                 JOIN food_slots fs ON ft.food_slot_id = fs.id
                 JOIN hackathons h ON ft.hackathon_id = h.id
                 JOIN teams t ON ft.team_id = t.id
                 WHERE UPPER(ft.qr_token) = UPPER(?)`,
                [String(qr_token).trim()]
            );

        if (!tokenRow) {
            return res.status(404).json({ error: 'Invalid or unknown QR food token.' });
        }

        if (!tokenRow.food_tokens_enabled) {
            return res.status(400).json({ error: `Food token system is disabled for ${tokenRow.hackathon_name}.` });
        }

        if (expected_slot_id && tokenRow.food_slot_id !== expected_slot_id) {
            return res.status(400).json({
                error: `This QR is for "${tokenRow.slot_name}", not the currently selected meal slot.`,
            });
        }

        if (tokenRow.status === 'used') {
            return res.status(409).json({
                error: `Already served! QR & token for "${tokenRow.slot_name}" (${tokenRow.participant_name}) already expired at ${
                    tokenRow.redeemed_at ? new Date(tokenRow.redeemed_at).toLocaleTimeString() : 'earlier'
                }.`,
            });
        }

        const windowStatus = getSlotWindowStatus(tokenRow);
        if (tokenRow.status === 'expired' || windowStatus === 'expired') {
            if (tokenRow.status !== 'expired') {
                await db.execute("UPDATE food_tokens SET status = 'expired' WHERE id = ?", [tokenRow.id]);
            }
            return res.status(410).json({
                error: `Expired! "${tokenRow.slot_name}" time window has ended for ${tokenRow.participant_name}.`,
            });
        }

        if (windowStatus === 'upcoming') {
            return res.status(400).json({
                error: `"${tokenRow.slot_name}" has not started yet (opens at ${new Date(tokenRow.start_time).toLocaleString()}).`,
            });
        }

        if (tokenRow.allocated_count !== null && tokenRow.allocated_count !== undefined) {
            const usedRow = await db.getOne(
                "SELECT COUNT(*) as cnt FROM food_tokens WHERE food_slot_id = ? AND status = 'used'",
                [tokenRow.food_slot_id]
            );
            if (Number(usedRow?.cnt || 0) >= Number(tokenRow.allocated_count)) {
                return res.status(400).json({
                    error: `Slot allocation limit (${tokenRow.allocated_count}) reached for "${tokenRow.slot_name}".`,
                });
            }
        }

        const redeemedAt = db.toMySqlDateTime(new Date());
        await db.execute(
            "UPDATE food_tokens SET status = 'used', redeemed_at = ?, redeemed_by = ? WHERE id = ?",
            [redeemedAt, req.user.id, tokenRow.id]
        );

        // Find the participant's next meal slot
        const nextSlot = await db.getOne(
            `SELECT fs.id, fs.name, fs.meal_type, fs.start_time, fs.end_time, ft.status as token_status
             FROM food_slots fs
             LEFT JOIN food_tokens ft ON ft.food_slot_id = fs.id AND ft.token_key = ?
             WHERE fs.hackathon_id = ? AND fs.is_active = 1 AND fs.id != ?
               AND (fs.sort_order > ? OR (fs.sort_order = ? AND fs.created_at > (SELECT created_at FROM food_slots WHERE id = ?)))
             ORDER BY fs.sort_order ASC, fs.start_time ASC
             LIMIT 1`,
            [tokenRow.token_key, tokenRow.hackathon_id, tokenRow.food_slot_id, tokenRow.sort_order, tokenRow.sort_order, tokenRow.food_slot_id]
        );

        res.json({
            success: true,
            message: `${tokenRow.participant_name} (${tokenRow.team_name}) marked served for ${tokenRow.slot_name}. Slot QR expired!`,
            redeemed: {
                id: tokenRow.id,
                participant_name: tokenRow.participant_name,
                team_name: tokenRow.team_name,
                slot_name: tokenRow.slot_name,
                meal_type: tokenRow.meal_type,
                redeemed_at: redeemedAt,
                status: 'used',
            },
            next_slot: nextSlot || null,
        });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

module.exports = router;
