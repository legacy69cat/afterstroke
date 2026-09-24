-- Local development database. Access checks belong in the future mobile API.
-- No demo patient data or passwords are inserted.
PRAGMA foreign_keys = ON;
BEGIN;
CREATE TABLE IF NOT EXISTS mobile_users (
 id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE,
 password_hash TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS mobile_patients (
 user_id TEXT PRIMARY KEY REFERENCES mobile_users(id),
 display_name TEXT NOT NULL, settings_json TEXT NOT NULL DEFAULT '{}'
 CHECK(json_valid(settings_json))
);
CREATE TABLE IF NOT EXISTS mobile_access (
 patient_id TEXT NOT NULL REFERENCES mobile_patients(user_id),
 member_id TEXT NOT NULL REFERENCES mobile_users(id),
 role TEXT NOT NULL CHECK(role IN ('clinician','caregiver')),
 granted_at TEXT NOT NULL, revoked_at TEXT,
 PRIMARY KEY(patient_id, member_id)
);
CREATE TABLE IF NOT EXISTS mobile_sessions (
 id TEXT PRIMARY KEY, patient_id TEXT NOT NULL REFERENCES mobile_patients(user_id),
 exercise_id TEXT NOT NULL, started_at TEXT NOT NULL, completed_at TEXT,
 source TEXT NOT NULL CHECK(source IN ('self_report','game','sensor')),
 payload_json TEXT NOT NULL CHECK(json_valid(payload_json))
);
CREATE TABLE IF NOT EXISTS mobile_wellbeing (
 id TEXT PRIMARY KEY, patient_id TEXT NOT NULL REFERENCES mobile_patients(user_id),
 recorded_at TEXT NOT NULL,
 systolic INTEGER, diastolic INTEGER, sleep_hours REAL, mood TEXT,
 CHECK(systolic IS NULL OR systolic > 0),
 CHECK(diastolic IS NULL OR diastolic > 0),
 CHECK(sleep_hours IS NULL OR sleep_hours BETWEEN 0 AND 24)
);
CREATE TABLE IF NOT EXISTS mobile_medications (
 id TEXT PRIMARY KEY, patient_id TEXT NOT NULL REFERENCES mobile_patients(user_id),
 name TEXT NOT NULL, instructions TEXT NOT NULL, schedule_json TEXT NOT NULL
 CHECK(json_valid(schedule_json)), active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1))
);
CREATE TABLE IF NOT EXISTS mobile_medication_events (
 id TEXT PRIMARY KEY, medication_id TEXT NOT NULL REFERENCES mobile_medications(id),
 scheduled_at TEXT NOT NULL, recorded_at TEXT,
 status TEXT NOT NULL CHECK(status IN ('taken','skipped')),
 UNIQUE(medication_id, scheduled_at)
);
CREATE TABLE IF NOT EXISTS mobile_audit (
 id TEXT PRIMARY KEY, actor_id TEXT NOT NULL REFERENCES mobile_users(id),
 patient_id TEXT NOT NULL REFERENCES mobile_patients(user_id), action TEXT NOT NULL,
 created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS mobile_sessions_patient_date ON mobile_sessions(patient_id, started_at);
COMMIT;
