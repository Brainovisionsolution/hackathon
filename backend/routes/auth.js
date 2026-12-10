const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const db = require('../db');
const { JWT_SECRET } = require('../middleware/authMiddleware');
const crypto = require('crypto');

const router = express.Router();

router.post('/register', async (req, res) => {
    const { email, password, full_name, role } = req.body;
    try {
        if (!email || !password) {
            return res.status(400).json({ error: 'Email and password are required.' });
        }
        const normalizedEmail = String(email).trim().toLowerCase();
        const targetRole = role || 'student';
        if (!['student', 'jury'].includes(targetRole)) {
            return res.status(400).json({ error: 'Invalid role. Only student and jury are allowed.' });
        }

        const existingUser = await db.getOne('SELECT id FROM users WHERE LOWER(email) = LOWER(?)', [normalizedEmail]);
        if (existingUser) {
            return res.status(400).json({ error: 'Email already exists.' });
        }

        const hashedPassword = await bcrypt.hash(password, 10);
        const userId = crypto.randomUUID();

        await db.execute('INSERT INTO users (id, email, password_hash) VALUES (?, ?, ?)', [userId, normalizedEmail, hashedPassword]);

        const profileId = crypto.randomUUID();
        await db.execute('INSERT INTO profiles (id, user_id, full_name) VALUES (?, ?, ?)', [profileId, userId, full_name || '']);

        const roleId = crypto.randomUUID();
        const approved = targetRole === 'student' ? 1 : 0;
        await db.execute('INSERT INTO user_roles (id, user_id, role, approved) VALUES (?, ?, ?, ?)', [roleId, userId, targetRole, approved]);

        const token = jwt.sign({ id: userId, email: normalizedEmail, role: targetRole }, JWT_SECRET, { expiresIn: '7d' });
        res.status(201).json({
            token,
            user: { id: userId, email: normalizedEmail, role: targetRole, full_name: full_name || '', approved }
        });
    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY' || error.errno === 1062) {
            return res.status(400).json({ error: 'Email already exists.' });
        }
        res.status(500).json({ error: error.message });
    }
});

async function verifyUserCredentials(emailOrCode, password) {
    const clean = String(emailOrCode || '').trim();
    if (!clean) return { status: 400, error: 'Email or ID is required' };

    const candidates = await db.query(
        `SELECT DISTINCT u.*, r.role as role, r.approved, p.full_name, p.jury_code, p.organization, p.expertise,
                COALESCE(tm_team.team_code, owner_team.team_code) AS team_code,
                CASE
                    WHEN LOWER(u.email) = LOWER(?) THEN 0
                    WHEN p.jury_code IS NOT NULL AND p.jury_code != '' AND LOWER(p.jury_code) = LOWER(?) THEN 1
                    WHEN tm.is_leader = 1 THEN 2
                    ELSE 3
                END AS match_priority
         FROM users u
         LEFT JOIN user_roles r ON u.id = r.user_id
         LEFT JOIN profiles p ON u.id = p.user_id
         LEFT JOIN team_members tm ON u.id = tm.user_id
         LEFT JOIN teams tm_team ON tm.team_id = tm_team.id
         LEFT JOIN teams owner_team ON owner_team.created_by = u.id
         WHERE LOWER(u.email) = LOWER(?)
            OR (p.jury_code IS NOT NULL AND p.jury_code != '' AND LOWER(p.jury_code) = LOWER(?))
            OR (tm_team.team_code IS NOT NULL AND tm_team.team_code != '' AND LOWER(tm_team.team_code) = LOWER(?))
            OR (owner_team.team_code IS NOT NULL AND owner_team.team_code != '' AND LOWER(owner_team.team_code) = LOWER(?))
         ORDER BY match_priority ASC, COALESCE(tm_team.created_at, owner_team.created_at, u.created_at) DESC`,
        [clean, clean, clean, clean, clean, clean]
    );
    if (!candidates || candidates.length === 0) return { status: 404, error: 'User not found' };

    for (const candidate of candidates) {
        const validPassword = await bcrypt.compare(password || '', candidate.password_hash);
        if (validPassword) {
            return { user: candidate };
        }
    }

    return { status: 401, error: 'Invalid credentials' };
}

function issueAuthResponse(user) {
    const token = jwt.sign({ id: user.id, email: user.email, role: user.role }, JWT_SECRET, { expiresIn: '7d' });
    return {
        token,
        user: {
            id: user.id,
            email: user.email,
            role: user.role,
            full_name: user.full_name,
            jury_code: user.jury_code || null,
            team_code: user.team_code || null,
            approved: user.approved
        }
    };
}

// Public login (students & jury only; admin accounts are hidden from this endpoint)
router.post('/login', async (req, res) => {
    const { email, password } = req.body;
    try {
        const result = await verifyUserCredentials(email, password);
        if (result.error) return res.status(result.status).json({ error: result.error });

        if (result.user.role === 'admin' || result.user.role === 'organizer' || result.user.role === 'food_distributor') {
            return res.status(401).json({ error: 'Invalid credentials' });
        }

        res.json(issueAuthResponse(result.user));
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Dedicated organizer login (email + 6-char organizer code, e.g. MS0001)
router.post('/organizer-login', async (req, res) => {
    const { email, organizer_code } = req.body;
    try {
        const normalizedEmail = String(email || '').trim().toLowerCase();
        const normalizedCode = String(organizer_code || '').trim().toUpperCase();
        if (!normalizedEmail || !normalizedCode) {
            return res.status(400).json({ error: 'Email and organizer code are required.' });
        }

        const org = await db.getOne(
            `SELECT o.*, r.role, r.approved, p.full_name
             FROM organizers o
             JOIN users u ON o.user_id = u.id
             LEFT JOIN user_roles r ON u.id = r.user_id
             LEFT JOIN profiles p ON u.id = p.user_id
             WHERE LOWER(o.email) = LOWER(?) AND UPPER(o.organizer_code) = UPPER(?)`,
            [normalizedEmail, normalizedCode]
        );

        if (!org || !org.is_active || org.role !== 'organizer' || !org.approved) {
            return res.status(401).json({ error: 'Invalid organizer email or code.' });
        }

        const token = jwt.sign(
            { id: org.user_id, email: org.email, role: 'organizer', organizer_code: org.organizer_code },
            JWT_SECRET,
            { expiresIn: '7d' }
        );
        res.json({
            token,
            user: {
                id: org.user_id,
                email: org.email,
                role: 'organizer',
                full_name: org.full_name || org.name,
                organizer_code: org.organizer_code,
                phone: org.phone,
                approved: org.approved
            }
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Dedicated hidden admin login
router.post('/admin-login', async (req, res) => {
    const { email, password } = req.body;
    try {
        const result = await verifyUserCredentials(email, password);
        if (result.error) return res.status(result.status).json({ error: result.error });

        if (result.user.role !== 'admin' || !result.user.approved) {
            return res.status(403).json({ error: 'Access denied. Administrator privileges required.' });
        }

        res.json(issueAuthResponse(result.user));
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Dedicated food distributor login (email + 6-char distributor code, e.g. FD0001)
router.post('/food-distributor-login', async (req, res) => {
    const { email, distributor_code } = req.body;
    try {
        const normalizedEmail = String(email || '').trim().toLowerCase();
        const normalizedCode = String(distributor_code || '').trim().toUpperCase();
        if (!normalizedEmail || !normalizedCode) {
            return res.status(400).json({ error: 'Email and distributor code are required.' });
        }

        const dist = await db.getOne(
            `SELECT fd.*, r.role, r.approved, p.full_name
             FROM food_distributors fd
             JOIN users u ON fd.user_id = u.id
             LEFT JOIN user_roles r ON u.id = r.user_id
             LEFT JOIN profiles p ON u.id = p.user_id
             WHERE LOWER(fd.email) = LOWER(?) AND UPPER(fd.distributor_code) = UPPER(?)`,
            [normalizedEmail, normalizedCode]
        );

        if (!dist || !dist.is_active || dist.role !== 'food_distributor' || !dist.approved) {
            return res.status(401).json({ error: 'Invalid food distributor email or code.' });
        }

        const token = jwt.sign(
            { id: dist.user_id, email: dist.email, role: 'food_distributor', distributor_code: dist.distributor_code },
            JWT_SECRET,
            { expiresIn: '7d' }
        );
        res.json({
            token,
            user: {
                id: dist.user_id,
                email: dist.email,
                role: 'food_distributor',
                full_name: dist.full_name || dist.name,
                distributor_code: dist.distributor_code,
                phone: dist.phone,
                approved: dist.approved
            }
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

router.get('/me', async (req, res) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (token == null) return res.sendStatus(401);

    jwt.verify(token, JWT_SECRET, async (err, decoded) => {
        if (err) return res.sendStatus(403);
        try {
            const user = await db.getOne(
                `SELECT u.id, u.email, r.role, r.approved, p.full_name, p.jury_code, p.organization, p.expertise,
                        o.organizer_code, fd.distributor_code, COALESCE(o.phone, fd.phone, p.phone) as phone,
                        (
                            SELECT t.team_code
                            FROM team_members tm
                            JOIN teams t ON tm.team_id = t.id
                            WHERE tm.user_id = u.id AND t.team_code IS NOT NULL AND t.team_code != ''
                            ORDER BY tm.is_leader DESC, tm.joined_at DESC
                            LIMIT 1
                        ) AS team_code
                 FROM users u
                 LEFT JOIN user_roles r ON u.id = r.user_id
                 LEFT JOIN profiles p ON u.id = p.user_id
                 LEFT JOIN organizers o ON u.id = o.user_id
                 LEFT JOIN food_distributors fd ON u.id = fd.user_id
                 WHERE u.id = ?`,
                [decoded.id]
            );
            if (!user) return res.sendStatus(401);
            res.json(user);
        } catch (e) {
            res.status(500).json({ error: e.message });
        }
    });
});

router.post('/forgot-password', async (req, res) => {
    const { email } = req.body;
    try {
        const user = await db.getOne('SELECT id FROM users WHERE LOWER(email) = LOWER(?)', [String(email || '').trim()]);
        if (!user) {
            return res.json({ success: true, message: 'If that email exists, a reset link was sent.' });
        }

        const token = crypto.randomBytes(32).toString('hex');
        const expiresAt = db.toMySqlDateTime(new Date(Date.now() + 3600000)); // 1 hour
        const id = crypto.randomUUID();

        await db.execute('INSERT INTO password_resets (id, user_id, token, expires_at) VALUES (?, ?, ?, ?)', [id, user.id, token, expiresAt]);

        console.log(`[AUTH] Password reset requested for ${email}. Reset link: /reset-password?token=${token}`);

        res.json({ success: true, message: 'Password reset link sent.' });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

router.post('/reset-password', async (req, res) => {
    const { token, password } = req.body;
    try {
        const resetRecord = await db.getOne('SELECT * FROM password_resets WHERE token = ? AND used = 0 AND expires_at > ?', [token, db.toMySqlDateTime(new Date())]);
        if (!resetRecord) {
            return res.status(400).json({ error: 'Invalid or expired token.' });
        }

        const hashedPassword = await bcrypt.hash(password, 10);
        await db.execute('UPDATE users SET password_hash = ? WHERE id = ?', [hashedPassword, resetRecord.user_id]);
        await db.execute('UPDATE password_resets SET used = 1 WHERE id = ?', [resetRecord.id]);

        res.json({ success: true, message: 'Password reset successfully.' });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

module.exports = router;
