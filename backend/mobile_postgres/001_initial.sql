CREATE SCHEMA mobile;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
REVOKE ALL ON SCHEMA mobile FROM PUBLIC;

CREATE TABLE mobile.schema_migrations (
  version integer PRIMARY KEY,
  applied_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE mobile.users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL CHECK (length(email) BETWEEN 3 AND 320),
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email_unique ON mobile.users (lower(email));
CREATE TABLE mobile.patients (
  user_id uuid PRIMARY KEY REFERENCES mobile.users(id),
  display_name text NOT NULL,
  settings jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(settings) = 'object')
);
CREATE TABLE mobile.access_grants (
  patient_id uuid NOT NULL REFERENCES mobile.patients(user_id),
  member_id uuid NOT NULL REFERENCES mobile.users(id),
  role text NOT NULL CHECK (role IN ('clinician', 'caregiver')),
  granted_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  PRIMARY KEY (patient_id, member_id),
  CHECK (patient_id <> member_id),
  CHECK (revoked_at IS NULL OR revoked_at >= granted_at)
);
CREATE INDEX access_member_idx ON mobile.access_grants(member_id);
CREATE TABLE mobile.sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id uuid NOT NULL REFERENCES mobile.patients(user_id),
  exercise_id text NOT NULL,
  started_at timestamptz NOT NULL,
  completed_at timestamptz,
  source text NOT NULL CHECK (source IN ('self_report', 'game', 'sensor')),
  payload jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(payload) = 'object'),
  CHECK (completed_at IS NULL OR completed_at >= started_at)
);
CREATE INDEX sessions_patient_date_idx ON mobile.sessions(patient_id, started_at DESC);
CREATE TABLE mobile.wellbeing (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id uuid NOT NULL REFERENCES mobile.patients(user_id),
  recorded_at timestamptz NOT NULL,
  systolic integer CHECK (systolic > 0),
  diastolic integer CHECK (diastolic > 0),
  sleep_hours numeric(4,2) CHECK (sleep_hours BETWEEN 0 AND 24),
  mood text,
  CHECK ((systolic IS NULL) = (diastolic IS NULL)),
  CHECK (systolic IS NOT NULL OR sleep_hours IS NOT NULL OR mood IS NOT NULL)
);
CREATE INDEX wellbeing_patient_date_idx ON mobile.wellbeing(patient_id, recorded_at DESC);
CREATE TABLE mobile.medications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id uuid NOT NULL REFERENCES mobile.patients(user_id),
  name text NOT NULL,
  instructions text NOT NULL DEFAULT '',
  schedule jsonb NOT NULL CHECK (jsonb_typeof(schedule) = 'object'),
  active boolean NOT NULL DEFAULT true
);
CREATE INDEX medications_patient_idx ON mobile.medications(patient_id);
CREATE TABLE mobile.medication_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  medication_id uuid NOT NULL REFERENCES mobile.medications(id),
  scheduled_at timestamptz NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL CHECK (status IN ('taken', 'skipped')),
  UNIQUE (medication_id, scheduled_at)
);
CREATE TABLE mobile.audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id uuid REFERENCES mobile.users(id),
  patient_id uuid REFERENCES mobile.patients(user_id),
  action text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_actor_idx ON mobile.audit(actor_id);
CREATE INDEX audit_patient_date_idx ON mobile.audit(patient_id, created_at DESC);

-- Health-check role has no access to personal data. Grant data privileges only
-- when authenticated, ownership-checked API endpoints are implemented.
GRANT USAGE ON SCHEMA mobile TO mobile_api;
GRANT SELECT ON mobile.schema_migrations TO mobile_api;
INSERT INTO mobile.schema_migrations(version) VALUES (1);
