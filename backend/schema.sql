-- MySQL 8.0 Schema for BrainO HackVerse

CREATE TABLE IF NOT EXISTS users (
    id VARCHAR(36) PRIMARY KEY,
    email VARCHAR(255) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS profiles (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) NOT NULL UNIQUE,
    full_name VARCHAR(255) NOT NULL DEFAULT '',
    avatar_url TEXT,
    jury_code VARCHAR(50) NULL,
    phone VARCHAR(50) NULL,
    organization VARCHAR(255) NULL,
    expertise VARCHAR(255) NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_profiles_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_roles (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) NOT NULL,
    role VARCHAR(50) NOT NULL,
    approved TINYINT(1) NOT NULL DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_user_role (user_id, role),
    CONSTRAINT fk_user_roles_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS hackathons (
    id VARCHAR(36) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    start_date DATETIME NULL,
    end_date DATETIME NULL,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    winner_count INT NOT NULL DEFAULT 3,
    leaderboard_published TINYINT(1) NOT NULL DEFAULT 0,
    results_locked TINYINT(1) NOT NULL DEFAULT 0,
    timer_enabled TINYINT(1) NOT NULL DEFAULT 1,
    max_team_size INT NOT NULL DEFAULT 4,
    instructions LONGTEXT,
    registration_deadline DATETIME NULL,
    marks_visible TINYINT(1) NOT NULL DEFAULT 0,
    feedback_visible TINYINT(1) NOT NULL DEFAULT 1,
    phase_scores_visible TINYINT(1) NOT NULL DEFAULT 0,
    communication_url TEXT,
    communication_label VARCHAR(255) DEFAULT 'Join Hackathon Discord',
    resources_json LONGTEXT,
    food_tokens_enabled TINYINT(1) NOT NULL DEFAULT 0,
    created_by VARCHAR(36) NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_hackathons_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS domains (
    id VARCHAR(36) PRIMARY KEY,
    hackathon_id VARCHAR(36) NOT NULL,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    evaluation_schema LONGTEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_domains_hackathon FOREIGN KEY (hackathon_id) REFERENCES hackathons(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS teams (
    id VARCHAR(36) PRIMARY KEY,
    hackathon_id VARCHAR(36) NOT NULL,
    domain_id VARCHAR(36) NULL,
    team_code VARCHAR(50) NULL,
    name VARCHAR(255) NOT NULL,
    manual_score DOUBLE NULL,
    manual_rank INT NULL,
    admin_adjustment_note TEXT,
    checkin_status VARCHAR(50) NOT NULL DEFAULT 'pending',
    registered_count INT NOT NULL DEFAULT 0,
    checked_in_count INT NOT NULL DEFAULT 0,
    checked_in_at DATETIME NULL,
    checked_in_by VARCHAR(36) NULL,
    checkin_notes TEXT NULL,
    created_by VARCHAR(36) NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_teams_hackathon FOREIGN KEY (hackathon_id) REFERENCES hackathons(id) ON DELETE CASCADE,
    CONSTRAINT fk_teams_domain FOREIGN KEY (domain_id) REFERENCES domains(id) ON DELETE SET NULL,
    CONSTRAINT fk_teams_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS team_members (
    id VARCHAR(36) PRIMARY KEY,
    team_id VARCHAR(36) NOT NULL,
    user_id VARCHAR(36) NOT NULL,
    is_leader TINYINT(1) NOT NULL DEFAULT 0,
    college_name VARCHAR(255),
    phone VARCHAR(50),
    department VARCHAR(255),
    email VARCHAR(255),
    country_code VARCHAR(20),
    city VARCHAR(120) NULL,
    address TEXT NULL,
    state_name VARCHAR(120) NULL,
    gender VARCHAR(50) NULL,
    attendance_mode VARCHAR(120) NULL,
    referred_by VARCHAR(255) NULL,
    payment_date VARCHAR(100) NULL,
    checkin_status VARCHAR(50) NOT NULL DEFAULT 'pending',
    checked_in_at DATETIME NULL,
    checked_in_by VARCHAR(36) NULL,
    joined_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_team_member (team_id, user_id),
    CONSTRAINT fk_tm_team FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE,
    CONSTRAINT fk_tm_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS phases (
    id VARCHAR(36) PRIMARY KEY,
    hackathon_id VARCHAR(36) NOT NULL,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    max_marks INT NOT NULL DEFAULT 100,
    start_date DATETIME NULL,
    end_date DATETIME NULL,
    timer_enabled TINYINT(1) NOT NULL DEFAULT 1,
    is_active TINYINT(1) NOT NULL DEFAULT 0,
    sort_order INT NOT NULL DEFAULT 0,
    task_schema LONGTEXT,
    slot_type VARCHAR(50) NOT NULL DEFAULT 'submission_phase',
    assigned_jury_ids LONGTEXT,
    criteria_indices LONGTEXT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_phases_hackathon FOREIGN KEY (hackathon_id) REFERENCES hackathons(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS submissions (
    id VARCHAR(36) PRIMARY KEY,
    team_id VARCHAR(36) NOT NULL,
    phase_id VARCHAR(36) NOT NULL,
    submission_data LONGTEXT,
    status VARCHAR(50) NOT NULL DEFAULT 'draft',
    submitted_at DATETIME NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_team_phase (team_id, phase_id),
    CONSTRAINT fk_sub_team FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE,
    CONSTRAINT fk_sub_phase FOREIGN KEY (phase_id) REFERENCES phases(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS evaluations (
    id VARCHAR(36) PRIMARY KEY,
    submission_id VARCHAR(36) NOT NULL,
    jury_user_id VARCHAR(36) NOT NULL,
    phase_id VARCHAR(36) NOT NULL,
    scores_json LONGTEXT,
    total_score INT NOT NULL DEFAULT 0,
    feedback TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_sub_jury (submission_id, jury_user_id),
    CONSTRAINT fk_eval_sub FOREIGN KEY (submission_id) REFERENCES submissions(id) ON DELETE CASCADE,
    CONSTRAINT fk_eval_jury FOREIGN KEY (jury_user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_eval_phase FOREIGN KEY (phase_id) REFERENCES phases(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS notifications (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) NOT NULL,
    title VARCHAR(255) NOT NULL,
    message TEXT NOT NULL,
    type VARCHAR(50) NOT NULL DEFAULT 'info',
    is_read TINYINT(1) NOT NULL DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_notif_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS jury_assignments (
    id VARCHAR(36) PRIMARY KEY,
    hackathon_id VARCHAR(36) NOT NULL,
    user_id VARCHAR(36) NOT NULL,
    domain_id VARCHAR(36) NOT NULL,
    phase_ids LONGTEXT NULL,
    criteria_indices LONGTEXT NULL,
    team_start_range INT NULL,
    team_end_range INT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_jury_domain (user_id, domain_id),
    CONSTRAINT fk_ja_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_ja_domain FOREIGN KEY (domain_id) REFERENCES domains(id) ON DELETE CASCADE,
    CONSTRAINT fk_ja_hackathon FOREIGN KEY (hackathon_id) REFERENCES hackathons(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS team_invites (
    id VARCHAR(36) PRIMARY KEY,
    team_id VARCHAR(36) NOT NULL,
    code VARCHAR(191) NOT NULL UNIQUE,
    max_uses INT NOT NULL DEFAULT 1,
    uses INT NOT NULL DEFAULT 0,
    expires_at DATETIME NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    created_by VARCHAR(36) NULL,
    CONSTRAINT fk_ti_team FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE,
    CONSTRAINT fk_ti_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS hackathon_join_requests (
    id VARCHAR(36) PRIMARY KEY,
    hackathon_id VARCHAR(36) NOT NULL,
    user_id VARCHAR(36) NOT NULL,
    status VARCHAR(50) NOT NULL DEFAULT 'pending',
    rejection_reason TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_hack_user (hackathon_id, user_id),
    CONSTRAINT fk_hjr_hack FOREIGN KEY (hackathon_id) REFERENCES hackathons(id) ON DELETE CASCADE,
    CONSTRAINT fk_hjr_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS phase_tasks (
    id VARCHAR(36) PRIMARY KEY,
    phase_id VARCHAR(36) NOT NULL,
    title VARCHAR(255) NOT NULL,
    description TEXT,
    task_type VARCHAR(50) NOT NULL,
    is_required TINYINT(1) NOT NULL DEFAULT 1,
    sort_order INT NOT NULL DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_pt_phase FOREIGN KEY (phase_id) REFERENCES phases(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS task_submissions (
    id VARCHAR(36) PRIMARY KEY,
    task_id VARCHAR(36) NOT NULL,
    team_id VARCHAR(36) NOT NULL,
    content_url TEXT,
    content_text LONGTEXT,
    status VARCHAR(50) NOT NULL DEFAULT 'submitted',
    submitted_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_task_team (task_id, team_id),
    CONSTRAINT fk_ts_task FOREIGN KEY (task_id) REFERENCES phase_tasks(id) ON DELETE CASCADE,
    CONSTRAINT fk_ts_team FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS team_jury_assignments (
    id VARCHAR(36) PRIMARY KEY,
    hackathon_id VARCHAR(36) NOT NULL,
    jury_user_id VARCHAR(36) NOT NULL,
    team_id VARCHAR(36) NOT NULL,
    phase_ids LONGTEXT NULL,
    criteria_indices LONGTEXT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_jury_team (jury_user_id, team_id),
    CONSTRAINT fk_tja_hack FOREIGN KEY (hackathon_id) REFERENCES hackathons(id) ON DELETE CASCADE,
    CONSTRAINT fk_tja_jury FOREIGN KEY (jury_user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_tja_team FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS password_resets (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) NOT NULL,
    token VARCHAR(191) NOT NULL UNIQUE,
    expires_at DATETIME NOT NULL,
    used TINYINT(1) NOT NULL DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_pr_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS college_hackathon_requests (
    id VARCHAR(36) PRIMARY KEY,
    college_name VARCHAR(255) NOT NULL,
    contact_name VARCHAR(255) NOT NULL,
    email VARCHAR(255) NOT NULL,
    phone VARCHAR(50),
    proposed_title VARCHAR(255) NOT NULL,
    preferred_date DATETIME NULL,
    expected_participants INT DEFAULT 100,
    domains_interest TEXT,
    message TEXT,
    status VARCHAR(50) NOT NULL DEFAULT 'pending',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS organizers (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) NOT NULL UNIQUE,
    organizer_code VARCHAR(10) NOT NULL UNIQUE,
    name VARCHAR(255) NOT NULL,
    email VARCHAR(255) NOT NULL UNIQUE,
    phone VARCHAR(50) NOT NULL,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    created_by VARCHAR(36) NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_org_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_org_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS food_slots (
    id VARCHAR(36) PRIMARY KEY,
    hackathon_id VARCHAR(36) NOT NULL,
    name VARCHAR(255) NOT NULL,
    meal_type VARCHAR(50) NOT NULL DEFAULT 'meal',
    start_time DATETIME NULL,
    end_time DATETIME NULL,
    allocated_count INT NULL,
    sort_order INT NOT NULL DEFAULT 0,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_fs_hackathon FOREIGN KEY (hackathon_id) REFERENCES hackathons(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS food_distributors (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) NOT NULL UNIQUE,
    distributor_code VARCHAR(10) NOT NULL UNIQUE,
    name VARCHAR(255) NOT NULL,
    email VARCHAR(255) NOT NULL UNIQUE,
    phone VARCHAR(50) NOT NULL,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    created_by VARCHAR(36) NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_fd_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_fd_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS food_tokens (
    id VARCHAR(36) PRIMARY KEY,
    hackathon_id VARCHAR(36) NOT NULL,
    food_slot_id VARCHAR(36) NOT NULL,
    team_id VARCHAR(36) NOT NULL,
    team_member_id VARCHAR(36) NULL,
    user_id VARCHAR(36) NULL,
    token_key VARCHAR(191) NOT NULL,
    participant_name VARCHAR(255) NOT NULL,
    participant_email VARCHAR(255) NULL,
    qr_token VARCHAR(191) NOT NULL UNIQUE,
    status VARCHAR(50) NOT NULL DEFAULT 'active',
    redeemed_at DATETIME NULL,
    redeemed_by VARCHAR(36) NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_slot_token_key (food_slot_id, token_key),
    KEY idx_ft_user (user_id),
    KEY idx_ft_team (team_id),
    CONSTRAINT fk_ft_hack FOREIGN KEY (hackathon_id) REFERENCES hackathons(id) ON DELETE CASCADE,
    CONSTRAINT fk_ft_slot FOREIGN KEY (food_slot_id) REFERENCES food_slots(id) ON DELETE CASCADE,
    CONSTRAINT fk_ft_team FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
