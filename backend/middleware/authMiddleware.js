const jwt = require('jsonwebtoken');
const db = require('../db');

const JWT_SECRET = process.env.JWT_SECRET || 'brainohack_jwt_secret_key_2024_prod';

const authenticateToken = (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (token == null) return res.sendStatus(401);

    jwt.verify(token, JWT_SECRET, async (err, decoded) => {
        if (err) return res.sendStatus(403);
        try {
            const dbUser = await db.getOne(
                'SELECT u.id, u.email, r.role, r.approved FROM users u LEFT JOIN user_roles r ON u.id = r.user_id WHERE u.id = ?',
                [decoded.id]
            );
            if (!dbUser) return res.sendStatus(401);
            req.user = {
                id: dbUser.id,
                email: dbUser.email,
                role: dbUser.role,
                approved: dbUser.approved === 1,
            };
            next();
        } catch (dbErr) {
            return res.status(500).json({ error: dbErr.message });
        }
    });
};

const requireRole = (...roles) => {
    return (req, res, next) => {
        if (!req.user || !roles.includes(req.user.role)) {
            return res.status(403).json({ error: 'Forbidden: Insufficient privileges' });
        }
        if (req.user.role === 'jury' && !req.user.approved) {
            return res.status(403).json({ error: 'Forbidden: Jury account pending admin approval' });
        }
        next();
    };
};

module.exports = { authenticateToken, requireRole, JWT_SECRET };
