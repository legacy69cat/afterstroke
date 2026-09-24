"""Integration checks against local PostgreSQL; test data is rolled back."""

import json
from uuid import uuid4

import psycopg

from .manage import CONFIG, PORT, STATE


def main():
    config = json.loads(CONFIG.read_text())
    with psycopg.connect(**config) as api:
        assert api.execute('SELECT version FROM mobile.schema_migrations').fetchone() == (1,)
        privileges = api.execute(
            "SELECT rolsuper, rolcreatedb, rolcreaterole, rolbypassrls "
            "FROM pg_roles WHERE rolname = current_user").fetchone()
        assert privileges == (False, False, False, False)
        try:
            with api.transaction():
                api.execute('SELECT * FROM mobile.patients')
        except psycopg.errors.InsufficientPrivilege:
            pass
        else:
            raise AssertionError('Unauthenticated health role can read patient data')

    with psycopg.connect(host=str(STATE), port=PORT, dbname=config['dbname'],
                         user='mobile_owner') as owner:
        # Force rollback of every test record even when assertions fail.
        with owner.transaction(force_rollback=True):
            user = owner.execute(
                'INSERT INTO mobile.users(email,password_hash) VALUES (%s,%s) RETURNING id',
                (f'{uuid4()}@example.invalid', 'test-only-not-a-login')).fetchone()[0]
            owner.execute('INSERT INTO mobile.patients(user_id,display_name) VALUES (%s,%s)',
                          (user, 'Тест'))
            owner.execute("INSERT INTO mobile.sessions(patient_id,exercise_id,started_at,source) "
                          "VALUES (%s,'pinch',now(),'game')", (user,))
            assert owner.execute('SELECT count(*) FROM mobile.sessions WHERE patient_id=%s',
                                 (user,)).fetchone()[0] == 1
            for statement, values, error in [
                ('INSERT INTO mobile.patients(user_id,display_name) VALUES (%s,%s)',
                 (uuid4(), 'Missing'), psycopg.errors.ForeignKeyViolation),
                ('INSERT INTO mobile.wellbeing(patient_id,recorded_at,sleep_hours) '
                 'VALUES (%s,now(),25)', (user,), psycopg.errors.CheckViolation),
                ('INSERT INTO mobile.wellbeing(patient_id,recorded_at,systolic) '
                 'VALUES (%s,now(),120)', (user,), psycopg.errors.CheckViolation),
            ]:
                try:
                    with owner.transaction():
                        owner.execute(statement, values)
                except error:
                    pass
                else:
                    raise AssertionError('Invalid data accepted')
    print('PASS: schema, connection, least privilege, insert/read, foreign keys, validation; test data rolled back.')


if __name__ == '__main__':
    main()
