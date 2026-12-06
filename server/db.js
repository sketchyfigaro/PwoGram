import mysql from 'mysql2/promise';

const databaseUrl = process.env.DATABASE_URL || process.env.DRIZZLE_DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL is required when the database feature is enabled');
export const pool = mysql.createPool({ uri: databaseUrl, waitForConnections: true, connectionLimit: 5, queueLimit: 0, enableKeepAlive: true });

const statements = [
  `CREATE TABLE IF NOT EXISTS users (id VARCHAR(36) PRIMARY KEY, email VARCHAR(254) NOT NULL UNIQUE, password_hash VARCHAR(255) NOT NULL, created_at DATETIME NOT NULL) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS roles (user_id VARCHAR(36) PRIMARY KEY, role ENUM('user','promoter','admin') NOT NULL DEFAULT 'user', created_at DATETIME NOT NULL, CONSTRAINT roles_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS sessions (token_hash VARCHAR(128) PRIMARY KEY, user_id VARCHAR(36) NOT NULL, expires_at BIGINT NOT NULL, created_at DATETIME NOT NULL, CONSTRAINT sessions_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE, INDEX sessions_expiry_idx (expires_at)) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS events (id VARCHAR(80) PRIMARY KEY, owner_id VARCHAR(36) NULL, name_kre VARCHAR(180) NOT NULL, name_fr VARCHAR(180) NOT NULL, description_kre TEXT NOT NULL, description_fr TEXT NOT NULL, event_date DATE NOT NULL, event_time VARCHAR(20) NULL, end_time VARCHAR(20) NULL, all_day TINYINT(1) NOT NULL DEFAULT 0, department VARCHAR(80) NULL, city VARCHAR(120) NULL, zone VARCHAR(120) NULL, price_kre VARCHAR(80) NOT NULL, price_fr VARCHAR(80) NOT NULL, whatsapp_phone VARCHAR(32) NULL, instagram_url VARCHAR(255) NULL, categories_json TEXT NOT NULL, online TINYINT(1) NOT NULL DEFAULT 0, poster_blob MEDIUMBLOB NULL, poster_mime VARCHAR(100) NULL, poster_name VARCHAR(255) NULL, poster_size INT UNSIGNED NULL, poster_uploaded_at DATETIME NULL, publication_source ENUM('organizer','pwogram') NOT NULL DEFAULT 'organizer', organizer_name VARCHAR(180) NULL, organizer_contact VARCHAR(255) NULL, organizer_email VARCHAR(254) NULL, status ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending', requested_tier VARCHAR(32) NOT NULL DEFAULT 'standard', paid_status ENUM('unpaid','pending','confirmed','expired') NOT NULL DEFAULT 'unpaid', tier_expires_at DATETIME NULL, created_at DATETIME NOT NULL, CONSTRAINT events_owner_fk FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE SET NULL, INDEX events_status_date_idx (status, event_date), INDEX events_owner_idx (owner_id), INDEX events_publication_source_idx (publication_source)) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS metrics (id BIGINT AUTO_INCREMENT PRIMARY KEY, event_id VARCHAR(80) NOT NULL, action ENUM('view','whatsapp','instagram','share','schedule') NOT NULL, referrer VARCHAR(512) NULL, created_at DATETIME NOT NULL, INDEX metrics_event_action_idx (event_id, action), INDEX metrics_created_idx (created_at)) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS clics (id BIGINT AUTO_INCREMENT PRIMARY KEY, event_id VARCHAR(80) NOT NULL, type ENUM('vue','whatsapp','instagram','pataje','google','apple','outlook') NOT NULL, created_at DATETIME NOT NULL, INDEX clics_event_type_idx (event_id, type), INDEX clics_created_idx (created_at)) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS reports (id VARCHAR(36) PRIMARY KEY, event_id VARCHAR(80) NOT NULL, category VARCHAR(40) NOT NULL DEFAULT 'other', note VARCHAR(500) NOT NULL, status ENUM('open','removed','resolved') NOT NULL DEFAULT 'open', created_at DATETIME NOT NULL, INDEX reports_status_idx (status)) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS automation_notifications (id BIGINT AUTO_INCREMENT PRIMARY KEY, kind VARCHAR(40) NOT NULL, entity_id VARCHAR(80) NOT NULL, due_key VARCHAR(40) NOT NULL, created_at DATETIME NOT NULL, UNIQUE KEY automation_notification_once (kind, entity_id, due_key)) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS automation_settings (setting_key VARCHAR(80) PRIMARY KEY, enabled TINYINT(1) NOT NULL DEFAULT 1, updated_at DATETIME NOT NULL) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS payment_proofs (id VARCHAR(36) PRIMARY KEY, event_id VARCHAR(80) NOT NULL, promoter_id VARCHAR(36) NOT NULL, amount_declared VARCHAR(80) NOT NULL, payment_method ENUM('moncash','natcash') NOT NULL, transaction_reference VARCHAR(160) NOT NULL, proof_blob MEDIUMBLOB NOT NULL, proof_mime VARCHAR(100) NOT NULL, proof_name VARCHAR(255) NOT NULL, proof_size INT UNSIGNED NOT NULL, status ENUM('pending_verification','confirmed','rejected') NOT NULL DEFAULT 'pending_verification', rejection_reason VARCHAR(500) NULL, submitted_at DATETIME NOT NULL, reviewed_at DATETIME NULL, reviewed_by VARCHAR(36) NULL, CONSTRAINT payment_proofs_event_fk FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE, CONSTRAINT payment_proofs_promoter_fk FOREIGN KEY (promoter_id) REFERENCES users(id) ON DELETE CASCADE, INDEX payment_proofs_event_idx (event_id), INDEX payment_proofs_status_idx (status)) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS promoter_trials (promoter_id VARCHAR(36) PRIMARY KEY, starts_at DATETIME NOT NULL, ends_at DATETIME NOT NULL, status ENUM('active','expired','converted') NOT NULL DEFAULT 'active', created_at DATETIME NOT NULL, CONSTRAINT promoter_trials_user_fk FOREIGN KEY (promoter_id) REFERENCES users(id) ON DELETE CASCADE, INDEX promoter_trials_status_idx (status), INDEX promoter_trials_ends_idx (ends_at)) ENGINE=InnoDB`,
];

export const ready = (async () => {
  for (const statement of statements) await pool.query(statement);
  const migrations = [
    ['event_time', 'ALTER TABLE events ADD COLUMN event_time VARCHAR(20) NULL'],
    ['end_time', 'ALTER TABLE events ADD COLUMN end_time VARCHAR(20) NULL'],
    ['all_day', 'ALTER TABLE events ADD COLUMN all_day TINYINT(1) NOT NULL DEFAULT 0'],
    ['whatsapp_phone', 'ALTER TABLE events ADD COLUMN whatsapp_phone VARCHAR(32) NULL'],
    ['instagram_url', 'ALTER TABLE events ADD COLUMN instagram_url VARCHAR(255) NULL'],
    ['poster_blob', 'ALTER TABLE events ADD COLUMN poster_blob MEDIUMBLOB NULL'],
    ['poster_mime', 'ALTER TABLE events ADD COLUMN poster_mime VARCHAR(100) NULL'],
    ['poster_name', 'ALTER TABLE events ADD COLUMN poster_name VARCHAR(255) NULL'],
    ['poster_size', 'ALTER TABLE events ADD COLUMN poster_size INT UNSIGNED NULL'],
    ['poster_uploaded_at', 'ALTER TABLE events ADD COLUMN poster_uploaded_at DATETIME NULL'],
    ['publication_source', "ALTER TABLE events ADD COLUMN publication_source ENUM('organizer','pwogram') NOT NULL DEFAULT 'organizer' AFTER poster_uploaded_at"],
    ['organizer_name', 'ALTER TABLE events ADD COLUMN organizer_name VARCHAR(180) NULL AFTER publication_source'],
    ['organizer_contact', 'ALTER TABLE events ADD COLUMN organizer_contact VARCHAR(255) NULL AFTER organizer_name'],
    ['organizer_email', 'ALTER TABLE events ADD COLUMN organizer_email VARCHAR(254) NULL AFTER organizer_contact'],
  ];
  for (const [column, statement] of migrations) {
    const [columns] = await pool.query('SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = \'events\' AND COLUMN_NAME = ?', [column]);
    if (!columns.length) await pool.query(statement);
  }
  const [reportCategory] = await pool.query('SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = \'reports\' AND COLUMN_NAME = \'category\'');
  if (!reportCategory.length) await pool.query('ALTER TABLE reports ADD COLUMN category VARCHAR(40) NOT NULL DEFAULT \'other\' AFTER event_id');
  await pool.query("ALTER TABLE roles MODIFY COLUMN role ENUM('user','promoter','admin') NOT NULL DEFAULT 'user'");
  await pool.query(`INSERT IGNORE INTO automation_settings (setting_key, enabled, updated_at) VALUES ('remove_past_events', 1, NOW())`);
  await pool.query(`INSERT IGNORE INTO automation_settings (setting_key, enabled, updated_at) VALUES ('expire_placements', 1, NOW())`);
  await pool.query(`INSERT IGNORE INTO automation_settings (setting_key, enabled, updated_at) VALUES ('promote_waitlist', 1, NOW())`);
  await pool.query(`INSERT IGNORE INTO automation_settings (setting_key, enabled, updated_at) VALUES ('send_reminders', 1, NOW())`);
  await pool.query(`INSERT IGNORE INTO automation_settings (setting_key, enabled, updated_at) VALUES ('moderate_spam', 1, NOW())`);
})();

export async function query(sql, params = []) { await ready; return pool.execute(sql, params); }
export async function withTransaction(callback) {
  await ready;
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const result = await callback(connection);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}
export async function closeDb() { await pool.end(); }
