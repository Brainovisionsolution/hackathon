const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const express = require('express');
const cors = require('cors');
const db = require('./db.js');
const { seedAdmin } = require('./seed.js');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '10mb' }));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Routes
const authRoutes = require('./routes/auth.js');
const apiRoutes = require('./routes/api.js');
const storageRoutes = require('./routes/storage.js');
const foodRoutes = require('./routes/food.js');

// Basic health check and db verification
app.get('/api/health', async (req, res) => {
    try {
        const result = await db.getOne('SELECT VERSION() AS version');
        res.json({ status: 'ok', database: 'MySQL', version: result.version });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.use('/api/auth', authRoutes);
app.use('/api/storage', storageRoutes);
app.use('/api', foodRoutes);
app.use('/api', apiRoutes);

// Optionally serve built frontend when present
const distPath = path.join(__dirname, '../frontend/dist');
if (fs.existsSync(distPath)) {
    app.use(express.static(distPath));
    app.use((req, res, next) => {
        if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) {
            return next();
        }
        res.sendFile(path.join(distPath, 'index.html'));
    });
}

// Start the MySQL-backed Express server
db.initPromise
    .then(() => seedAdmin())
    .catch((err) => {
        console.error('Database startup failed:', err.message);
    });

app.listen(PORT, () => {
    console.log(`Server is running on http://localhost:${PORT}`);
});
