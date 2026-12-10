const crypto = require('crypto');
const db = require('../db');

const DEFAULT_FOOD_SLOTS = [
    { name: 'Morning Breakfast', meal_type: 'breakfast', offsetMinutes: 0, durationMinutes: 90 },
    { name: 'Afternoon Lunch', meal_type: 'lunch', offsetMinutes: 240, durationMinutes: 90 },
    { name: 'Evening Snacks', meal_type: 'snacks', offsetMinutes: 480, durationMinutes: 60 },
    { name: 'Dinner', meal_type: 'dinner', offsetMinutes: 690, durationMinutes: 90 },
];

function generateQrTokenCode() {
    return `FD-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
}

function getSlotWindowStatus(slot, nowMs = Date.now()) {
    if (!slot) return 'upcoming';
    if (slot.is_active === 0 || slot.is_active === false) return 'inactive';
    const startMs = slot.start_time ? new Date(slot.start_time).getTime() : NaN;
    const endMs = slot.end_time ? new Date(slot.end_time).getTime() : NaN;
    if (!isNaN(endMs) && nowMs > endMs) return 'expired';
    if (!isNaN(startMs) && nowMs < startMs) return 'upcoming';
    return 'active';
}

async function expirePastDueFoodTokens(hackathonId = null) {
    const nowStr = db.toMySqlDateTime(new Date());
    if (hackathonId) {
        await db.execute(
            `UPDATE food_tokens ft
             JOIN food_slots fs ON ft.food_slot_id = fs.id
             SET ft.status = 'expired'
             WHERE ft.hackathon_id = ? AND ft.status = 'active' AND fs.end_time IS NOT NULL AND fs.end_time < ?`,
            [hackathonId, nowStr]
        );
    } else {
        await db.execute(
            `UPDATE food_tokens ft
             JOIN food_slots fs ON ft.food_slot_id = fs.id
             SET ft.status = 'expired'
             WHERE ft.status = 'active' AND fs.end_time IS NOT NULL AND fs.end_time < ?`,
            [nowStr]
        );
    }
}

async function syncFoodTokensForHackathon(hackathonId) {
    if (!hackathonId) return;
    const hackathon = await db.getOne(
        'SELECT id, food_tokens_enabled FROM hackathons WHERE id = ?',
        [hackathonId]
    );
    if (!hackathon || !hackathon.food_tokens_enabled) return;

    await expirePastDueFoodTokens(hackathonId);

    const slots = await db.query(
        'SELECT * FROM food_slots WHERE hackathon_id = ? ORDER BY sort_order ASC, start_time ASC, created_at ASC',
        [hackathonId]
    );
    if (slots.length === 0) return;

    const teams = await db.query('SELECT * FROM teams WHERE hackathon_id = ?', [hackathonId]);
    if (teams.length === 0) return;

    const allMembers = await db.query(
        `SELECT tm.*, p.full_name, u.email as user_email
         FROM team_members tm
         JOIN teams t ON tm.team_id = t.id
         LEFT JOIN profiles p ON tm.user_id = p.user_id
         LEFT JOIN users u ON tm.user_id = u.id
         WHERE t.hackathon_id = ?
         ORDER BY tm.is_leader DESC, tm.joined_at ASC`,
        [hackathonId]
    );

    const existingTokens = await db.query(
        'SELECT * FROM food_tokens WHERE hackathon_id = ?',
        [hackathonId]
    );

    const nowMs = Date.now();

    for (const team of teams) {
        const members = allMembers.filter((m) => m.team_id === team.id);
        const checkedInMembers = members.filter((m) => m.checkin_status === 'checked_in');

        let targetCount = Number(team.checked_in_count || 0);
        if (targetCount === 0 && team.checkin_status === 'checked_in') {
            targetCount = Math.max(members.length, 1);
        }
        if (checkedInMembers.length > targetCount) {
            targetCount = checkedInMembers.length;
        }

        const checkedParticipants = [];
        for (const m of checkedInMembers) {
            checkedParticipants.push({
                token_key: m.id,
                team_member_id: m.id,
                user_id: m.user_id,
                participant_name: m.full_name || m.email || m.user_email || `${team.name} Member`,
                participant_email: m.email || m.user_email || null,
            });
        }

        // If checked_in_count is greater than explicitly checked-in member rows, promote remaining members first, then guest slots
        if (checkedParticipants.length < targetCount) {
            const remainingMembers = members.filter((m) => m.checkin_status !== 'checked_in');
            for (const m of remainingMembers) {
                if (checkedParticipants.length >= targetCount) break;
                checkedParticipants.push({
                    token_key: m.id,
                    team_member_id: m.id,
                    user_id: m.user_id,
                    participant_name: m.full_name || m.email || m.user_email || `${team.name} Member`,
                    participant_email: m.email || m.user_email || null,
                });
            }
        }

        let guestIdx = 1;
        while (checkedParticipants.length < targetCount) {
            checkedParticipants.push({
                token_key: `guest:${team.id}:${guestIdx}`,
                team_member_id: null,
                user_id: null,
                participant_name: `${team.name} (Participant #${guestIdx})`,
                participant_email: null,
            });
            guestIdx++;
        }

        const desiredKeys = new Set(checkedParticipants.map((p) => p.token_key));

        for (const slot of slots) {
            const slotTokens = existingTokens.filter(
                (tok) => tok.food_slot_id === slot.id && tok.team_id === team.id
            );
            const existingByKey = new Map(slotTokens.map((tok) => [tok.token_key, tok]));

            // Remove active (unredeemed) tokens for participants whose check-in was undone
            for (const tok of slotTokens) {
                if (!desiredKeys.has(tok.token_key) && tok.status === 'active') {
                    await db.execute('DELETE FROM food_tokens WHERE id = ?', [tok.id]);
                }
            }

            if (slot.is_active === 0) continue;

            const windowStatus = getSlotWindowStatus(slot, nowMs);
            const initialStatus = windowStatus === 'expired' ? 'expired' : 'active';

            for (const p of checkedParticipants) {
                if (!existingByKey.has(p.token_key)) {
                    await db.execute(
                        `INSERT INTO food_tokens (
                            id, hackathon_id, food_slot_id, team_id, team_member_id,
                            user_id, token_key, participant_name, participant_email,
                            qr_token, status
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                        [
                            crypto.randomUUID(),
                            hackathonId,
                            slot.id,
                            team.id,
                            p.team_member_id,
                            p.user_id,
                            p.token_key,
                            p.participant_name,
                            p.participant_email,
                            generateQrTokenCode(),
                            initialStatus,
                        ]
                    );
                }
            }
        }
    }
}

async function replaceFoodSlotsForHackathon(hackathonId, slotsInput = []) {
    if (!hackathonId || !Array.isArray(slotsInput)) return [];

    const existingSlots = await db.query('SELECT * FROM food_slots WHERE hackathon_id = ?', [hackathonId]);
    const matchedIds = new Set();

    for (let i = 0; i < slotsInput.length; i++) {
        const s = slotsInput[i];
        const name = String(s.name || '').trim();
        if (!name) continue;
        const mealType = String(s.meal_type || 'meal').trim().toLowerCase();
        const sortOrder = s.sort_order !== undefined && s.sort_order !== null ? Number(s.sort_order) : i + 1;
        const startTime = db.toMySqlDateTime(s.start_time);
        const endTime = db.toMySqlDateTime(s.end_time);
        const allocatedCount =
            s.allocated_count === '' || s.allocated_count === null || s.allocated_count === undefined
                ? null
                : Math.max(0, Number(s.allocated_count) || 0);
        const isActive = s.is_active === false || s.is_active === 0 ? 0 : 1;

        let match = s.id ? existingSlots.find((es) => es.id === s.id && !matchedIds.has(es.id)) : null;
        if (!match) {
            match = existingSlots.find(
                (es) => es.name.trim().toLowerCase() === name.toLowerCase() && !matchedIds.has(es.id)
            );
        }

        if (match) {
            matchedIds.add(match.id);
            await db.execute(
                `UPDATE food_slots
                 SET name = ?, meal_type = ?, start_time = ?, end_time = ?, allocated_count = ?, sort_order = ?, is_active = ?
                 WHERE id = ?`,
                [name, mealType, startTime, endTime, allocatedCount, sortOrder, isActive, match.id]
            );
        } else {
            const slotId = crypto.randomUUID();
            matchedIds.add(slotId);
            await db.execute(
                `INSERT INTO food_slots (
                    id, hackathon_id, name, meal_type, start_time, end_time, allocated_count, sort_order, is_active
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [slotId, hackathonId, name, mealType, startTime, endTime, allocatedCount, sortOrder, isActive]
            );
        }
    }

    for (const es of existingSlots) {
        if (!matchedIds.has(es.id)) {
            await db.execute('DELETE FROM food_slots WHERE id = ?', [es.id]);
        }
    }

    await syncFoodTokensForHackathon(hackathonId);
    return db.query(
        'SELECT * FROM food_slots WHERE hackathon_id = ? ORDER BY sort_order ASC, start_time ASC, created_at ASC',
        [hackathonId]
    );
}

async function getHackathonCheckinStats(hackathonId) {
    const teams = await db.query('SELECT id, registered_count, checked_in_count, checkin_status FROM teams WHERE hackathon_id = ?', [hackathonId]);
    const memberCounts = await db.query(
        `SELECT tm.team_id, COUNT(*) as total_members,
                SUM(CASE WHEN tm.checkin_status = 'checked_in' THEN 1 ELSE 0 END) as checked_members
         FROM team_members tm
         JOIN teams t ON tm.team_id = t.id
         WHERE t.hackathon_id = ?
         GROUP BY tm.team_id`,
        [hackathonId]
    );
    const countMap = new Map(memberCounts.map((r) => [r.team_id, r]));

    let totalRegistered = 0;
    let totalCheckedIn = 0;

    for (const t of teams) {
        const mc = countMap.get(t.id);
        const memberTotal = Number(mc?.total_members || 0);
        const memberChecked = Number(mc?.checked_members || 0);
        const reg = Math.max(Number(t.registered_count || 0), memberTotal);
        let checked = Math.max(Number(t.checked_in_count || 0), memberChecked);
        if (checked === 0 && t.checkin_status === 'checked_in') {
            checked = Math.max(reg, 1);
        }
        totalRegistered += reg;
        totalCheckedIn += checked;
    }

    return {
        total_teams: teams.length,
        total_registered_participants: totalRegistered,
        total_checked_in_participants: totalCheckedIn,
        pending_checkin_participants: Math.max(0, totalRegistered - totalCheckedIn),
    };
}

async function getFoodSummaryForHackathon(hackathonId) {
    const hackathon = await db.getOne('SELECT * FROM hackathons WHERE id = ?', [hackathonId]);
    if (!hackathon) return null;

    await syncFoodTokensForHackathon(hackathonId);
    const stats = await getHackathonCheckinStats(hackathonId);

    const slots = await db.query(
        'SELECT * FROM food_slots WHERE hackathon_id = ? ORDER BY sort_order ASC, start_time ASC, created_at ASC',
        [hackathonId]
    );

    const tokens = await db.query(
        `SELECT ft.*, t.name as team_name,
                COALESCE(fd.name, p.full_name) as redeemed_by_name,
                fd.distributor_code as redeemed_by_code
         FROM food_tokens ft
         LEFT JOIN teams t ON ft.team_id = t.id
         LEFT JOIN food_distributors fd ON ft.redeemed_by = fd.user_id
         LEFT JOIN profiles p ON ft.redeemed_by = p.user_id
         WHERE ft.hackathon_id = ?
         ORDER BY t.name ASC, ft.participant_name ASC`,
        [hackathonId]
    );

    const nowMs = Date.now();
    const enrichedSlots = slots.map((slot) => {
        const slotTokens = tokens.filter((t) => t.food_slot_id === slot.id);
        const usedCount = slotTokens.filter((t) => t.status === 'used').length;
        const activeCount = slotTokens.filter((t) => t.status === 'active').length;
        const expiredCount = slotTokens.filter((t) => t.status === 'expired').length;
        const hasManualCap = slot.allocated_count !== null && slot.allocated_count !== undefined;
        const targetCount = hasManualCap ? Number(slot.allocated_count) : stats.total_checked_in_participants;
        const windowStatus = getSlotWindowStatus(slot, nowMs);

        return {
            ...slot,
            is_active: slot.is_active === 1,
            window_status: windowStatus,
            auto_food_count: stats.total_checked_in_participants,
            target_food_count: targetCount,
            is_manual_count: hasManualCap,
            total_tokens: slotTokens.length,
            active_tokens: activeCount,
            used_tokens: usedCount,
            expired_tokens: expiredCount,
            remaining_count: Math.max(0, targetCount - usedCount),
        };
    });

    const activeSlot =
        enrichedSlots.find((s) => s.window_status === 'active') ||
        enrichedSlots.find((s) => s.window_status === 'upcoming') ||
        enrichedSlots[0] ||
        null;

    return {
        hackathon: {
            id: hackathon.id,
            name: hackathon.name,
            food_tokens_enabled: hackathon.food_tokens_enabled === 1,
            start_date: hackathon.start_date,
            end_date: hackathon.end_date,
        },
        stats,
        slots: enrichedSlots,
        active_slot_id: activeSlot?.id || null,
        tokens,
    };
}

module.exports = {
    DEFAULT_FOOD_SLOTS,
    getSlotWindowStatus,
    expirePastDueFoodTokens,
    syncFoodTokensForHackathon,
    replaceFoodSlotsForHackathon,
    getHackathonCheckinStats,
    getFoodSummaryForHackathon,
};
