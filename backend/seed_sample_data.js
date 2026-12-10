const bcrypt = require('bcrypt');
const crypto = require('crypto');
const db = require('./db');
const { syncFoodTokensForHackathon } = require('./services/foodTokenService');

const DEFAULT_TASK_SCHEMA = JSON.stringify([
    { label: 'Project Title', type: 'text', required: true },
    { label: 'Progress & Implementation Summary', type: 'textarea', required: true },
    { label: 'GitHub / Prototype URL', type: 'link', required: false },
]);

function isEvaluablePhase(phase) {
    if (!phase) return false;
    if (!phase.slot_type) return true;
    if (phase.slot_type === 'submission_phase' || phase.slot_type === 'evaluation') return true;
    return Number(phase.max_marks || 0) > 0;
}

function criteriaKey(name) {
    return String(name || '')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '_');
}

function buildCriteriaScores(evalSchemaJson, targetFraction, allowedIndices = null) {
    let criteria = [
        { name: 'Innovation', max_score: 10 },
        { name: 'Technical Depth', max_score: 10 },
        { name: 'Feasibility', max_score: 10 },
        { name: 'Functionality', max_score: 10 },
        { name: 'Presentation', max_score: 10 },
    ];
    try {
        const parsed = JSON.parse(evalSchemaJson || '[]');
        if (Array.isArray(parsed) && parsed.length > 0) criteria = parsed;
    } catch (_) { }

    const scoresObj = {};
    let total = 0;
    criteria.forEach((c, idx) => {
        if (Array.isArray(allowedIndices) && allowedIndices.length > 0 && !allowedIndices.includes(idx)) {
            return;
        }
        const max = Math.max(1, parseInt(c.max_score, 10) || 10);
        const jitter = ((idx % 3) - 1) * 0.05;
        const val = Math.max(1, Math.min(max, Math.round(max * Math.max(0.4, Math.min(0.98, targetFraction + jitter)))));
        scoresObj[criteriaKey(c.name)] = val;
        total += val;
    });
    return { scoresObj, total };
}

async function ensureUser({ email, passwordHash, fullName, role, approved = 1, juryCode = null, phone = null, organization = null, expertise = null }) {
    const cleanEmail = email.trim().toLowerCase();
    let user = await db.getOne('SELECT id FROM users WHERE LOWER(email) = LOWER(?)', [cleanEmail]);
    let userId;
    if (!user) {
        userId = crypto.randomUUID();
        await db.execute('INSERT INTO users (id, email, password_hash) VALUES (?, ?, ?)', [userId, cleanEmail, passwordHash]);
        await db.execute(
            'INSERT INTO profiles (id, user_id, full_name, jury_code, phone, organization, expertise) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [crypto.randomUUID(), userId, fullName, juryCode, phone, organization, expertise]
        );
        await db.execute(
            'INSERT INTO user_roles (id, user_id, role, approved) VALUES (?, ?, ?, ?)',
            [crypto.randomUUID(), userId, role, approved]
        );
    } else {
        userId = user.id;
        await db.execute('UPDATE users SET password_hash = ? WHERE id = ?', [passwordHash, userId]);
        await db.execute(
            `UPDATE profiles SET
                full_name = COALESCE(NULLIF(full_name, ''), ?),
                jury_code = COALESCE(?, jury_code),
                phone = COALESCE(?, phone),
                organization = COALESCE(?, organization),
                expertise = COALESCE(?, expertise)
             WHERE user_id = ?`,
            [fullName, juryCode, phone, organization, expertise, userId]
        );
        const existingRole = await db.getOne('SELECT id FROM user_roles WHERE user_id = ?', [userId]);
        if (!existingRole) {
            await db.execute(
                'INSERT INTO user_roles (id, user_id, role, approved) VALUES (?, ?, ?, ?)',
                [crypto.randomUUID(), userId, role, approved]
            );
        } else {
            await db.execute('UPDATE user_roles SET role = ?, approved = ? WHERE user_id = ?', [role, approved, userId]);
        }
    }
    return userId;
}

async function seedSampleData() {
    await db.initPromise;

    const hackathon = await db.getOne('SELECT * FROM hackathons ORDER BY is_active DESC, created_at DESC LIMIT 1');
    if (!hackathon) {
        throw new Error('No hackathon found in database. Create a hackathon first.');
    }

    const admin = await db.getOne("SELECT u.id FROM users u JOIN user_roles r ON u.id = r.user_id WHERE r.role = 'admin' LIMIT 1");
    const adminId = admin?.id || null;

    const domains = await db.query('SELECT * FROM domains WHERE hackathon_id = ?', [hackathon.id]);
    const domainByName = new Map(domains.map((d) => [d.name.toLowerCase(), d]));

    const allPhases = await db.query('SELECT * FROM phases WHERE hackathon_id = ? ORDER BY sort_order ASC', [hackathon.id]);
    const evaluablePhases = allPhases.filter(isEvaluablePhase);

    const round1Phase = allPhases.find((p) => /round\s*1/i.test(p.name)) || evaluablePhases[0];
    const round2Phase = allPhases.find((p) => /round\s*2/i.test(p.name)) || evaluablePhases[evaluablePhases.length - 1];

    // Configure Round 1 (Criteria 1 & 2) and Round 2 (Criteria 3, 4 & 5)
    if (round1Phase) {
        await db.execute(
            'UPDATE phases SET criteria_indices = ? WHERE id = ?',
            [JSON.stringify([0, 1]), round1Phase.id]
        );
    }
    if (round2Phase) {
        await db.execute(
            'UPDATE phases SET criteria_indices = ? WHERE id = ?',
            [JSON.stringify([2, 3, 4]), round2Phase.id]
        );
    }

    for (const ph of evaluablePhases) {
        if (ph.slot_type === 'submission_phase' && !ph.task_schema) {
            await db.execute('UPDATE phases SET task_schema = ? WHERE id = ?', [DEFAULT_TASK_SCHEMA, ph.id]);
        }
    }

    const juryPassHash = await bcrypt.hash('Jury@1234', 10);
    const teamPassHash = await bcrypt.hash('Team@1234', 10);
    const staffPassHash = await bcrypt.hash('Staff@1234', 10);

    // Clear previous sample evaluations in MINDSPRINT 2K26 so Round 1 (20m) & Round 2 (30m) stay clean on re-run
    await db.execute(
        `DELETE e FROM evaluations e
         JOIN submissions s ON e.submission_id = s.id
         JOIN teams t ON s.team_id = t.id
         WHERE t.hackathon_id = ?`,
        [hackathon.id]
    );

    // 1. Seed Juries:
    // - JURY1A: Round 1 ONLY (Criteria 1 & 2) across all domains
    // - JURY1B: Round 2 / Final Round ONLY (Criteria 3, 4 & 5) across all domains
    // - JURY001: Cross-phase master jury (sees all phases cleanly)
    // - JURY002/003/004: Domain-specialist juries
    const jurySpecs = [
        {
            juryCode: 'JURY1A',
            fullName: 'Jury 1a (Day-1 Round 1 Panel)',
            email: 'jury1a@brainovision.in',
            phone: '9876543201',
            organization: 'Brainovision Academic Panel',
            expertise: 'Round 1 (Criteria 1 & 2 • 20 Marks)',
            phaseIds: round1Phase ? [round1Phase.id] : [],
            criteriaIndices: [0, 1],
            domains: domains.map((d) => d.name),
        },
        {
            juryCode: 'JURY1B',
            fullName: 'Jury 1b (Final Round 2 Panel)',
            email: 'jury1b@brainovision.in',
            phone: '9876543202',
            organization: 'Industry Jury Board',
            expertise: 'Round 2 / Final (Criteria 3, 4 & 5 • 30 Marks)',
            phaseIds: round2Phase ? [round2Phase.id] : [],
            criteriaIndices: [2, 3, 4],
            domains: domains.map((d) => d.name),
        },
        {
            juryCode: 'JURY001',
            fullName: 'Dr. Rajesh Kumar',
            email: 'rajesh.jury@brainovision.in',
            phone: '9876543210',
            organization: 'Brainovision Solutions India Pvt. Ltd.',
            expertise: 'All Phases Super Jury',
            phaseIds: null,
            criteriaIndices: null,
            domains: domains.map((d) => d.name),
        },
        {
            juryCode: 'JURY002',
            fullName: 'Ananya Verma',
            email: 'ananya.jury@brainovision.in',
            phone: '9876501234',
            organization: 'IIT Hyderabad',
            expertise: 'Agentic AI & Open Innovation',
            phaseIds: round1Phase ? [round1Phase.id] : null,
            criteriaIndices: [0, 1],
            domains: ['Agentic AI', 'Open Domain'],
        },
        {
            juryCode: 'JURY003',
            fullName: 'Vikram Reddy',
            email: 'vikram.jury@brainovision.in',
            phone: '9988776655',
            organization: 'PSCMR Engineering College',
            expertise: 'IoT, Embedded Hardware & Robotics',
            phaseIds: round2Phase ? [round2Phase.id] : null,
            criteriaIndices: [2, 3, 4],
            domains: ['IoT & Robotics'],
        },
        {
            juryCode: 'JURY004',
            fullName: 'Meera Krishnan',
            email: 'meera.jury@brainovision.in',
            phone: '9848012345',
            organization: 'Vardhaman Studios',
            expertise: 'Media Production & Video Storytelling',
            phaseIds: round2Phase ? [round2Phase.id] : null,
            criteriaIndices: [2, 3, 4],
            domains: ['Video Editing'],
        },
    ];

    const juryUsers = {};
    for (const js of jurySpecs) {
        const uid = await ensureUser({
            email: js.email,
            passwordHash: juryPassHash,
            fullName: js.fullName,
            role: 'jury',
            approved: 1,
            juryCode: js.juryCode,
            phone: js.phone,
            organization: js.organization,
            expertise: js.expertise,
        });
        juryUsers[js.juryCode] = { id: uid, spec: js };

        const pJson = js.phaseIds && js.phaseIds.length > 0 ? JSON.stringify(js.phaseIds) : null;
        const cJson = js.criteriaIndices && js.criteriaIndices.length > 0 ? JSON.stringify(js.criteriaIndices) : null;

        for (const dName of js.domains) {
            const dom = domainByName.get(dName.toLowerCase());
            if (!dom) continue;
            const existsJa = await db.getOne(
                'SELECT id FROM jury_assignments WHERE user_id = ? AND domain_id = ?',
                [uid, dom.id]
            );
            if (!existsJa) {
                await db.execute(
                    'INSERT INTO jury_assignments (id, hackathon_id, user_id, domain_id, phase_ids, criteria_indices) VALUES (?, ?, ?, ?, ?, ?)',
                    [crypto.randomUUID(), hackathon.id, uid, dom.id, pJson, cJson]
                );
            } else {
                await db.execute(
                    'UPDATE jury_assignments SET phase_ids = ?, criteria_indices = ? WHERE id = ?',
                    [pJson, cJson, existsJa.id]
                );
            }
        }
    }

    // 2. Seed Sample Organizer (MS0001) & Food Distributor (FD0001)
    const orgUserId = await ensureUser({
        email: 'organizer@brainovision.in',
        passwordHash: staffPassHash,
        fullName: 'Kiran Organizer Desk',
        role: 'organizer',
        approved: 1,
        phone: '9000011111',
        organization: 'MindSprint Check-In Desk',
    });
    const existingOrg = await db.getOne('SELECT id FROM organizers WHERE user_id = ? OR organizer_code = ?', [orgUserId, 'MS0001']);
    if (!existingOrg) {
        await db.execute(
            'INSERT INTO organizers (id, user_id, organizer_code, name, email, phone, is_active, created_by) VALUES (?, ?, ?, ?, ?, ?, 1, ?)',
            [crypto.randomUUID(), orgUserId, 'MS0001', 'Kiran Organizer Desk', 'organizer@brainovision.in', '9000011111', adminId]
        );
    }

    const fdUserId = await ensureUser({
        email: 'food@brainovision.in',
        passwordHash: staffPassHash,
        fullName: 'Food Counter Lead',
        role: 'food_distributor',
        approved: 1,
        phone: '9000022222',
        organization: 'MindSprint Dining Hall',
    });
    const existingFd = await db.getOne('SELECT id FROM food_distributors WHERE user_id = ? OR distributor_code = ?', [fdUserId, 'FD0001']);
    if (!existingFd) {
        await db.execute(
            'INSERT INTO food_distributors (id, user_id, distributor_code, name, email, phone, is_active, created_by) VALUES (?, ?, ?, ?, ?, ?, 1, ?)',
            [crypto.randomUUID(), fdUserId, 'FD0001', 'Food Counter Lead', 'food@brainovision.in', '9000022222', adminId]
        );
    }

    // 3. Seed 8 Sample Teams across all 4 domains
    const teamSpecs = [
        {
            teamCode: 'MS26-101', name: 'Neural Sparks', domainName: 'Agentic AI',
            projectTitle: 'AutoOps Multi-Agent Incident Resolver', repoUrl: 'https://github.com/mindsprint-sample/neural-sparks',
            college: 'PSCMR Engineering College', city: 'Vijayawada', state: 'Andhra Pradesh',
            registeredCount: 3, checkedInCount: 3,
            leaderName: 'Aarav Sharma', leaderEmail: 'aarav.sharma@student.in', leaderPhone: '919876543210',
            mateName: 'Neha Kulkarni', mateEmail: 'neha.kulkarni@student.in',
            scoreBase: 0.90, r1Scored: true, r2Scored: true,
        },
        {
            teamCode: 'MS26-102', name: 'AutoMind AI', domainName: 'Agentic AI',
            projectTitle: 'VoiceFlow Autonomous Campus Concierge', repoUrl: 'https://github.com/mindsprint-sample/automind-ai',
            college: 'VIT-AP University', city: 'Amaravati', state: 'Andhra Pradesh',
            registeredCount: 4, checkedInCount: 3,
            leaderName: 'Diya Patel', leaderEmail: 'diya.patel@student.in', leaderPhone: '919876543211',
            mateName: 'Siddharth Rao', mateEmail: 'siddharth.rao@student.in',
            scoreBase: 0.82, r1Scored: true, r2Scored: false, // Pending for Jury 1b!
        },
        {
            teamCode: 'MS26-201', name: 'RoboPulse', domainName: 'IoT & Robotics',
            projectTitle: 'AgroBot Soil & Drip Telemetry Rover', repoUrl: 'https://github.com/mindsprint-sample/robopulse',
            college: 'Vardhaman College of Engineering', city: 'Hyderabad', state: 'Telangana',
            registeredCount: 3, checkedInCount: 3,
            leaderName: 'Karthik Rao', leaderEmail: 'karthik.rao@student.in', leaderPhone: '919876543212',
            mateName: 'Varun Teja', mateEmail: 'varun.teja@student.in',
            scoreBase: 0.88, r1Scored: true, r2Scored: true,
        },
        {
            teamCode: 'MS26-202', name: 'EdgeSense Labs', domainName: 'IoT & Robotics',
            projectTitle: 'SmartGrid Sub-Station Fault Predictor', repoUrl: 'https://github.com/mindsprint-sample/edgesense-labs',
            college: 'KL University', city: 'Guntur', state: 'Andhra Pradesh',
            registeredCount: 3, checkedInCount: 2,
            leaderName: 'Sneha Reddy', leaderEmail: 'sneha.reddy@student.in', leaderPhone: '919876543213',
            mateName: 'Aditya Varma', mateEmail: 'aditya.varma@student.in',
            scoreBase: 0.76, r1Scored: true, r2Scored: false,
        },
        {
            teamCode: 'MS26-301', name: 'NEXORA', domainName: 'Open Domain',
            projectTitle: 'DisasterLink Mesh Relief Coordinator', repoUrl: 'https://github.com/mindsprint-sample/nexora-open',
            college: 'PSCMR Engineering College', city: 'Vijayawada', state: 'Andhra Pradesh',
            registeredCount: 4, checkedInCount: 4,
            leaderName: 'Rohan Verma', leaderEmail: 'rohan.verma@student.in', leaderPhone: '919876543214',
            mateName: 'Ishita Sen', mateEmail: 'ishita.sen@student.in',
            scoreBase: 0.94, r1Scored: true, r2Scored: true,
        },
        {
            teamCode: 'MS26-302', name: 'CivicGrid', domainName: 'Open Domain',
            projectTitle: 'Municipal Water Audit & Citizen App', repoUrl: 'https://github.com/mindsprint-sample/civicgrid',
            college: 'NIT Warangal', city: 'Warangal', state: 'Telangana',
            registeredCount: 2, checkedInCount: 2,
            leaderName: 'Priya Nair', leaderEmail: 'priya.nair@student.in', leaderPhone: '919876543215',
            mateName: 'Harsha Vardhan', mateEmail: 'harsha.vardhan@student.in',
            scoreBase: 0.78, r1Scored: true, r2Scored: false,
        },
        {
            teamCode: 'MS26-401', name: 'FrameCraft Studios', domainName: 'Video Editing',
            projectTitle: 'Chronicle 2K26 — 36-Hour Docu-Reel', repoUrl: 'https://drive.google.com/file/d/mindsprint-framecraft-sample',
            college: 'SRM University AP', city: 'Amaravati', state: 'Andhra Pradesh',
            registeredCount: 2, checkedInCount: 2,
            leaderName: 'Arjun Menon', leaderEmail: 'arjun.menon@student.in', leaderPhone: '919876543216',
            mateName: 'Tanvi Joshi', mateEmail: 'tanvi.joshi@student.in',
            scoreBase: 0.86, r1Scored: true, r2Scored: true,
        },
        {
            teamCode: 'MS26-402', name: 'CineForge', domainName: 'Video Editing',
            projectTitle: 'Pulse of Innovation — Event Highlight Cut', repoUrl: 'https://drive.google.com/file/d/mindsprint-cineforge-sample',
            college: 'KL University', city: 'Guntur', state: 'Andhra Pradesh',
            registeredCount: 3, checkedInCount: 0,
            leaderName: 'Kavya Iyer', leaderEmail: 'kavya.iyer@student.in', leaderPhone: '919876543217',
            mateName: 'Manoj Kumar', mateEmail: 'manoj.kumar@student.in',
            scoreBase: 0.72, r1Scored: false, r2Scored: false, // Pending for both Jury 1a & Jury 1b!
            skipLastTwoSubmissions: true,
        },
    ];

    let submissionsSeeded = 0;
    let evaluationsSeeded = 0;

    for (const spec of teamSpecs) {
        const domain = domainByName.get(spec.domainName.toLowerCase()) || domains[0];

        const leaderId = await ensureUser({
            email: spec.leaderEmail, passwordHash: teamPassHash, fullName: spec.leaderName,
            role: 'student', approved: 1, phone: spec.leaderPhone, organization: spec.college,
        });
        const mateId = await ensureUser({
            email: spec.mateEmail, passwordHash: teamPassHash, fullName: spec.mateName,
            role: 'student', approved: 1, organization: spec.college,
        });

        for (const uid of [leaderId, mateId]) {
            const jr = await db.getOne('SELECT id FROM hackathon_join_requests WHERE hackathon_id = ? AND user_id = ?', [hackathon.id, uid]);
            if (!jr) {
                await db.execute(
                    'INSERT INTO hackathon_join_requests (id, hackathon_id, user_id, status) VALUES (?, ?, ?, ?)',
                    [crypto.randomUUID(), hackathon.id, uid, 'approved']
                );
            }
        }

        let team = await db.getOne(
            'SELECT * FROM teams WHERE hackathon_id = ? AND UPPER(team_code) = UPPER(?)',
            [hackathon.id, spec.teamCode]
        );
        const checkinStatus =
            spec.checkedInCount <= 0 ? 'pending' : spec.checkedInCount < spec.registeredCount ? 'partial' : 'checked_in';
        const checkedInAt = spec.checkedInCount > 0 ? db.toMySqlDateTime(new Date()) : null;

        let teamId;
        if (!team) {
            teamId = crypto.randomUUID();
            await db.execute(
                `INSERT INTO teams (
                    id, hackathon_id, domain_id, team_code, name, registered_count, checked_in_count,
                    checkin_status, checked_in_at, checked_in_by, checkin_notes, created_by
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    teamId, hackathon.id, domain?.id || null, spec.teamCode, spec.name,
                    spec.registeredCount, spec.checkedInCount, checkinStatus, checkedInAt,
                    spec.checkedInCount > 0 ? orgUserId : null,
                    checkinStatus === 'partial' ? `${spec.checkedInCount} arrived at desk, ${spec.registeredCount - spec.checkedInCount} arriving soon` : null,
                    leaderId,
                ]
            );
        } else {
            teamId = team.id;
        }

        const membersToEnsure = [
            { uid: leaderId, isLeader: 1, email: spec.leaderEmail, phone: spec.leaderPhone, came: spec.checkedInCount >= 1 },
            { uid: mateId, isLeader: 0, email: spec.mateEmail, phone: null, came: spec.checkedInCount >= 2 },
        ];
        for (const m of membersToEnsure) {
            const em = await db.getOne('SELECT id FROM team_members WHERE team_id = ? AND user_id = ?', [teamId, m.uid]);
            if (!em) {
                await db.execute(
                    `INSERT INTO team_members (
                        id, team_id, user_id, is_leader, college_name, phone, department, email,
                        city, address, state_name, gender, attendance_mode, referred_by, checkin_status, checked_in_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                    [
                        crypto.randomUUID(), teamId, m.uid, m.isLeader, spec.college, m.phone,
                        'CSE / Engineering', m.email, spec.city, `${spec.city} Campus`, spec.state,
                        m.isLeader ? 'Male' : 'Female', 'Offline (PSCMR College premises)', 'Campus Ambassador',
                        m.came ? 'checked_in' : 'pending', m.came ? checkedInAt : null,
                    ]
                );
            }
        }

        // Link team_jury_assignments with explicit phase_ids & criteria_indices!
        for (const js of jurySpecs) {
            const matchesDomain = js.domains.some((dn) => dn.toLowerCase() === spec.domainName.toLowerCase());
            if (!matchesDomain) continue;
            const jEntry = juryUsers[js.juryCode];
            const pJson = js.phaseIds && js.phaseIds.length > 0 ? JSON.stringify(js.phaseIds) : null;
            const cJson = js.criteriaIndices && js.criteriaIndices.length > 0 ? JSON.stringify(js.criteriaIndices) : null;

            const existingTja = await db.getOne(
                'SELECT id FROM team_jury_assignments WHERE jury_user_id = ? AND team_id = ?',
                [jEntry.id, teamId]
            );
            if (!existingTja) {
                await db.execute(
                    'INSERT INTO team_jury_assignments (id, hackathon_id, jury_user_id, team_id, phase_ids, criteria_indices) VALUES (?, ?, ?, ?, ?, ?)',
                    [crypto.randomUUID(), hackathon.id, jEntry.id, teamId, pJson, cJson]
                );
            } else {
                await db.execute(
                    'UPDATE team_jury_assignments SET phase_ids = ?, criteria_indices = ? WHERE id = ?',
                    [pJson, cJson, existingTja.id]
                );
            }
        }

        // Ensure submissions across all evaluable phases
        for (let pIdx = 0; pIdx < evaluablePhases.length; pIdx++) {
            const phase = evaluablePhases[pIdx];
            const isLastTwo = pIdx >= evaluablePhases.length - 2;
            const shouldCreateSubmission = !(spec.skipLastTwoSubmissions && isLastTwo);

            let submission = await db.getOne('SELECT * FROM submissions WHERE team_id = ? AND phase_id = ?', [teamId, phase.id]);
            if (!submission && shouldCreateSubmission) {
                const subId = crypto.randomUUID();
                const payload = {
                    'Project Title': spec.projectTitle,
                    'Progress & Implementation Summary': `${spec.name} checkpoint for "${phase.name}" — completed deliverables and prototype repository updates.`,
                    'GitHub / Prototype URL': spec.repoUrl,
                };
                await db.execute(
                    'INSERT INTO submissions (id, team_id, phase_id, submission_data, status, submitted_at) VALUES (?, ?, ?, ?, ?, ?)',
                    [subId, teamId, phase.id, JSON.stringify(payload), 'submitted', db.toMySqlDateTime(new Date())]
                );
                submission = { id: subId };
                submissionsSeeded++;
            }

            if (!submission) continue;

            // Round 1 evaluations -> JURY1A (Criteria 1 & 2, max 20) + domain R1 jury
            if (round1Phase && phase.id === round1Phase.id && spec.r1Scored) {
                for (const jc of ['JURY1A', 'JURY002']) {
                    const jEntry = juryUsers[jc];
                    if (!jEntry) continue;
                    const matchesDomain = jEntry.spec.domains.some((dn) => dn.toLowerCase() === spec.domainName.toLowerCase());
                    if (!matchesDomain) continue;
                    const { scoresObj, total } = buildCriteriaScores(domain?.evaluation_schema, spec.scoreBase, [0, 1]);
                    await db.execute(
                        'INSERT INTO evaluations (id, submission_id, jury_user_id, phase_id, scores_json, total_score, feedback) VALUES (?, ?, ?, ?, ?, ?, ?)',
                        [
                            crypto.randomUUID(), submission.id, jEntry.id, phase.id,
                            JSON.stringify(scoresObj), total,
                            `Round 1 Ideation (${total}/20 — Criteria 1 & 2) by ${jc} for ${spec.name}.`,
                        ]
                    );
                    evaluationsSeeded++;
                }
            }

            // Round 2 evaluations -> JURY1B (Criteria 3, 4 & 5, max 30) + domain R2 jury
            if (round2Phase && phase.id === round2Phase.id && spec.r2Scored) {
                for (const jc of ['JURY1B', 'JURY003', 'JURY004']) {
                    const jEntry = juryUsers[jc];
                    if (!jEntry) continue;
                    const matchesDomain = jEntry.spec.domains.some((dn) => dn.toLowerCase() === spec.domainName.toLowerCase());
                    if (!matchesDomain) continue;
                    const { scoresObj, total } = buildCriteriaScores(domain?.evaluation_schema, spec.scoreBase, [2, 3, 4]);
                    await db.execute(
                        'INSERT INTO evaluations (id, submission_id, jury_user_id, phase_id, scores_json, total_score, feedback) VALUES (?, ?, ?, ?, ?, ?, ?)',
                        [
                            crypto.randomUUID(), submission.id, jEntry.id, phase.id,
                            JSON.stringify(scoresObj), total,
                            `Round 2 Final Demo (${total}/30 — Criteria 3, 4 & 5) by ${jc} for ${spec.name}.`,
                        ]
                    );
                    evaluationsSeeded++;
                }
            }
        }
    }

    await syncFoodTokensForHackathon(hackathon.id);

    console.log(JSON.stringify({
        hackathon: hackathon.name,
        round1: round1Phase ? { id: round1Phase.id, name: round1Phase.name, criteria: '1 & 2 (20 Marks)', assigned_jury: 'JURY1A' } : null,
        round2: round2Phase ? { id: round2Phase.id, name: round2Phase.name, criteria: '3, 4 & 5 (30 Marks)', assigned_jury: 'JURY1B' } : null,
        teams_seeded: teamSpecs.length,
        submissions_created: submissionsSeeded,
        evaluations_created: evaluationsSeeded,
        credentials: {
            jury_1a_round1_only: { login: 'JURY1A', email: 'jury1a@brainovision.in', password: 'Jury@1234', scope: 'Round 1 ONLY (Criteria 1 & 2 / 20 marks)' },
            jury_1b_round2_only: { login: 'JURY1B', email: 'jury1b@brainovision.in', password: 'Jury@1234', scope: 'Round 2 ONLY (Criteria 3, 4 & 5 / 30 marks)' },
            super_jury_all_phases: { login: 'JURY001', email: 'rajesh.jury@brainovision.in', password: 'Jury@1234', scope: 'All phases' },
            sample_team_login: { login: 'MS26-101', email: 'aarav.sharma@student.in', password: 'Team@1234' },
        },
    }, null, 2));

    process.exit(0);
}

seedSampleData().catch((err) => {
    console.error('Sample data seed failed:', err);
    process.exit(1);
});
