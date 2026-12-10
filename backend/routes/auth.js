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

async function verifyUserCredentials(email, password) {
    const user = await db.getOne(
        'SELECT u.*, r.role as role, r.approved, p.full_name FROM users u LEFT JOIN user_roles r ON u.id = r.user_id LEFT JOIN profiles p ON u.id = p.user_id WHERE LOWER(u.email) = LOWER(?)',
        [String(email || '').trim()]
    );
    if (!user) return { status: 404, error: 'User not found' };

    const validPassword = await bcrypt.compare(password || '', user.password_hash);
    if (!validPassword) return { status: 401, error: 'Invalid credentials' };

    return { user };
}

function issueAuthResponse(user) {
    const token = jwt.sign({ id: user.id, email: user.email, role: user.role }, JWT_SECRET, { expiresIn: '7d' });
    return {
        token,
        user: { id: user.id, email: user.email, role: user.role, full_name: user.full_name, approved: user.approved }
    };
}

// Public login (students & jury only; admin accounts are hidden from this endpoint)
router.post('/login', async (req, res) => {
    const { email, password } = req.body;
    try {
        const result = await verifyUserCredentials(email, password);
        if (result.error) return res.status(result.status).json({ error: result.error });

        if (result.user.role === 'admin' || result.user.role === 'organizer') {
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

router.get('/me', async (req, res) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (token == null) return res.sendStatus(401);

    jwt.verify(token, JWT_SECRET, async (err, decoded) => {
        if (err) return res.sendStatus(403);
        try {
            const user = await db.getOne(
                `SELECT u.id, u.email, r.role, r.approved, p.full_name, o.organizer_code, o.phone
                 FROM users u
                 LEFT JOIN user_roles r ON u.id = r.user_id
                 LEFT JOIN profiles p ON u.id = p.user_id
                 LEFT JOIN organizers o ON u.id = o.user_id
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
