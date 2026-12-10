const bcrypt = require('bcrypt');
const crypto = require('crypto');
const db = require('./db');

const ADMIN_EMAIL = 'it@brainovision.in';
const ADMIN_PASSWORD = 'Brain@0987654';
const ADMIN_FULL_NAME = 'Brainovision Admin';

async function seedAdmin() {
    try {
        await db.initPromise;
        const hashed = await bcrypt.hash(ADMIN_PASSWORD, 10);

        // Check if admin already exists
        const existing = await db.getOne(
            'SELECT id FROM users WHERE LOWER(email) = LOWER(?)',
            [ADMIN_EMAIL]
        );

        if (existing) {
            await db.execute('UPDATE users SET password_hash = ? WHERE id = ?', [hashed, existing.id]);
            const existingProfile = await db.getOne('SELECT id FROM profiles WHERE user_id = ?', [existing.id]);
            if (!existingProfile) {
                await db.execute('INSERT INTO profiles (id, user_id, full_name) VALUES (?, ?, ?)', [crypto.randomUUID(), existing.id, ADMIN_FULL_NAME]);
            }
            const existingRole = await db.getOne('SELECT id FROM user_roles WHERE user_id = ?', [existing.id]);
            if (existingRole) {
                await db.execute('UPDATE user_roles SET role = ?, approved = 1 WHERE user_id = ?', ['admin', existing.id]);
            } else {
                await db.execute('INSERT INTO user_roles (id, user_id, role, approved) VALUES (?, ?, ?, ?)', [crypto.randomUUID(), existing.id, 'admin', 1]);
            }
            console.log(`[Seed] ✅ Admin account "${ADMIN_EMAIL}" synced.`);
            return;
        }

        const userId = crypto.randomUUID();
        const profileId = crypto.randomUUID();
        const roleId = crypto.randomUUID();

        await db.execute(
            'INSERT INTO users (id, email, password_hash) VALUES (?, ?, ?)',
            [userId, ADMIN_EMAIL, hashed]
        );
        await db.execute(
            'INSERT INTO profiles (id, user_id, full_name) VALUES (?, ?, ?)',
            [profileId, userId, ADMIN_FULL_NAME]
        );
        await db.execute(
            'INSERT INTO user_roles (id, user_id, role, approved) VALUES (?, ?, ?, ?)',
            [roleId, userId, 'admin', 1]
        );

        console.log(`[Seed] ✅ Admin account created:`);
        console.log(`       Email   : ${ADMIN_EMAIL}`);
        console.log(`       Password: ${ADMIN_PASSWORD}`);
        console.log(`       (Change the password after first login)`);
    } catch (err) {
        console.error('[Seed] ❌ Error seeding admin:', err.message);
    }
}

module.exports = { seedAdmin };
