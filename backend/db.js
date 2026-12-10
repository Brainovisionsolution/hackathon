const mysql = require('mysql2/promise');
const fs = require('fs');
const path = require('path');

require('dotenv').config({ path: path.join(__dirname, '.env') });

const DB_HOST = process.env.DB_HOST;
const DB_PORT = Number(process.env.DB_PORT || 3306);
const DB_USER = process.env.DB_USER;
const DB_PASSWORD = process.env.DB_PASSWORD;
const DB_NAME = process.env.DB_NAME;
const DB_SOCKET = process.env.DB_SOCKET;

if (
    (!DB_SOCKET && (!DB_HOST || !DB_PORT)) ||
    !DB_USER ||
    DB_PASSWORD === undefined ||
    !DB_NAME
) {
    throw new Error('Missing required MySQL environment variables in backend/.env');
}

const schemaPath = path.resolve(__dirname, 'schema.sql');

// Shared MySQL connection configuration (Unix socket when DB_SOCKET is set, otherwise TCP)
const connectionConfig = {
    user: DB_USER,
    password: DB_PASSWORD,
    ...(DB_SOCKET
        ? { socketPath: DB_SOCKET }
        : { host: DB_HOST, port: DB_PORT }),
};

const pool = mysql.createPool({
    ...connectionConfig,
    database: DB_NAME,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    decimalNumbers: true,
});

function sanitizeParams(params = []) {
    return params.map((p) => (p === undefined ? null : p));
}

function toMySqlDateTime(val) {
    if (val === null || val === undefined || val === '') return null;
    const d = val instanceof Date ? val : new Date(val);
    if (isNaN(d.getTime())) return null;
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

async function initDatabase() {
    try {
        await pool.query('SELECT 1');
    } catch (err) {
        if (err.code === 'ER_BAD_DB_ERROR') {
            const bootstrapConn = await mysql.createConnection({
                ...connectionConfig,
            });
            try {
                await bootstrapConn.query(
                    `CREATE DATABASE IF NOT EXISTS \`${DB_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
                );
            } finally {
                await bootstrapConn.end();
            }
        } else {
            throw err;
        }
    }

    const schemaSql = fs.readFileSync(schemaPath, 'utf8');
    const statements = schemaSql
        .split(/;\s*(?:\r?\n|$)/)
        .map((s) =>
            s
                .split(/\r?\n/)
                .filter((line) => !line.trim().startsWith('--'))
                .join('\n')
                .trim()
        )
        .filter((s) => s.length > 0);

    for (const stmt of statements) {
        await pool.query(stmt);
    }

    const columnMigrations = [
        ['profiles', 'jury_code', 'VARCHAR(50) NULL'],
        ['profiles', 'phone', 'VARCHAR(50) NULL'],
        ['profiles', 'organization', 'VARCHAR(255) NULL'],
        ['profiles', 'expertise', 'VARCHAR(255) NULL'],
        ['hackathons', 'food_tokens_enabled', 'TINYINT(1) NOT NULL DEFAULT 0'],
        ['teams', 'team_code', 'VARCHAR(50) NULL'],
        ['teams', 'checkin_status', "VARCHAR(50) NOT NULL DEFAULT 'pending'"],
        ['teams', 'registered_count', 'INT NOT NULL DEFAULT 0'],
        ['teams', 'checked_in_count', 'INT NOT NULL DEFAULT 0'],
        ['teams', 'checked_in_at', 'DATETIME NULL'],
        ['teams', 'checked_in_by', 'VARCHAR(36) NULL'],
        ['teams', 'checkin_notes', 'TEXT NULL'],
        ['team_members', 'city', 'VARCHAR(120) NULL'],
        ['team_members', 'address', 'TEXT NULL'],
        ['team_members', 'state_name', 'VARCHAR(120) NULL'],
        ['team_members', 'gender', 'VARCHAR(50) NULL'],
        ['team_members', 'attendance_mode', 'VARCHAR(120) NULL'],
        ['team_members', 'referred_by', 'VARCHAR(255) NULL'],
        ['team_members', 'payment_date', 'VARCHAR(100) NULL'],
        ['team_members', 'checkin_status', "VARCHAR(50) NOT NULL DEFAULT 'pending'"],
        ['team_members', 'checked_in_at', 'DATETIME NULL'],
        ['team_members', 'checked_in_by', 'VARCHAR(36) NULL'],
        ['phases', 'criteria_indices', 'LONGTEXT NULL'],
        ['jury_assignments', 'phase_ids', 'LONGTEXT NULL'],
        ['jury_assignments', 'criteria_indices', 'LONGTEXT NULL'],
        ['team_jury_assignments', 'phase_ids', 'LONGTEXT NULL'],
        ['team_jury_assignments', 'criteria_indices', 'LONGTEXT NULL'],
    ];

    for (const [table, column, definition] of columnMigrations) {
        const [cols] = await pool.query(
            `SELECT COLUMN_NAME
             FROM INFORMATION_SCHEMA.COLUMNS
             WHERE TABLE_SCHEMA = ?
             AND TABLE_NAME = ?
             AND COLUMN_NAME = ?`,
            [DB_NAME, table, column]
        );
        if (cols.length === 0) {
            await pool.query(
                `ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`
            );
        }
    }

    console.log(`Connected to MySQL database "${DB_NAME}" and verified schema.`);
    console.log(`Connection mode: ${DB_SOCKET ? 'Unix Socket' : 'TCP'}`);
}

const initPromise = initDatabase().catch((err) => {
    console.error('Error initializing MySQL database:', err.message);
    throw err;
});

async function query(sql, params = []) {
    await initPromise;
    const [rows] = await pool.query(sql, sanitizeParams(params));
    return rows;
}

async function execute(sql, params = []) {
    await initPromise;
    const [result] = await pool.execute(sql, sanitizeParams(params));
    return result;
}

async function getOne(sql, params = []) {
    await initPromise;
    const [rows] = await pool.query(sql, sanitizeParams(params));
    return rows[0] || null;
}

module.exports = {
    pool,
    initPromise,
    query,
    execute,
    getOne,
    toMySqlDateTime,
};
