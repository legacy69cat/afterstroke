"""Isolated local PostgreSQL. Never modifies the existing MongoDB/SQLite stores."""

import argparse
import json
import os
from pathlib import Path
import secrets
import shutil
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[2]
STATE = ROOT / '.local' / 'mobile-postgres'
DATA = STATE / 'data'
CONFIG = STATE / 'server.json'
PORT = 55432


def binary(name):
    directory = os.environ.get('POSTGRES_BIN', '/opt/homebrew/opt/postgresql@17/bin')
    path = Path(directory) / name
    found = str(path) if path.is_file() else shutil.which(name)
    if not found:
        raise SystemExit('PostgreSQL 17 is required. Install: brew install postgresql@17')
    return found


def run(name, *args, **kwargs):
    return subprocess.run([binary(name), *map(str, args)], check=True, **kwargs)


def query(statement, database='postgres'):
    result = run('psql', '-X', '-v', 'ON_ERROR_STOP=1', '-h', STATE,
                 '-p', PORT, '-U', 'mobile_owner', '-d', database, '-At',
                 input=statement, text=True, capture_output=True)
    return result.stdout.strip()


def running():
    return subprocess.run([binary('pg_ctl'), '-D', str(DATA), 'status'],
                          capture_output=True).returncode == 0


def start():
    os.umask(0o077)
    STATE.mkdir(parents=True, exist_ok=True, mode=0o700)
    STATE.chmod(0o700)
    if not CONFIG.exists():
        if DATA.exists():
            raise SystemExit('Existing database without configuration: restore server.json first.')
        CONFIG.write_text(json.dumps({'host': '127.0.0.1', 'port': PORT,
                                     'dbname': 'afterstroke_mobile', 'user': 'mobile_api',
                                     'password': secrets.token_urlsafe(32)}))
        CONFIG.chmod(0o600)
    config = json.loads(CONFIG.read_text())
    if not DATA.exists():
        # Trust is limited to a private Unix socket; all TCP requires SCRAM.
        with tempfile.NamedTemporaryFile(mode='w', dir=STATE) as password:
            password.write(secrets.token_urlsafe(32))
            password.flush()
            run('initdb', '-D', DATA, '-U', 'mobile_owner', '--auth-local=trust',
                '--auth-host=scram-sha-256', f'--pwfile={password.name}',
                '--encoding=UTF8', '--locale=C')
    if not running():
        run('pg_ctl', '-D', DATA, '-l', STATE / 'postgres.log', '-o',
            f"-h 127.0.0.1 -p {PORT} -k '{STATE}' -c unix_socket_permissions=0700", '-w', 'start')
    if query("SELECT 1 FROM pg_roles WHERE rolname='mobile_api'") != '1':
        # Configuration is generated locally; quote defensively, never log it.
        password = config['password'].replace("'", "''")
        query(f"CREATE ROLE mobile_api LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE "
              f"NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 10 PASSWORD '{password}';")
    if query("SELECT 1 FROM pg_database WHERE datname='afterstroke_mobile'") != '1':
        query('CREATE DATABASE afterstroke_mobile OWNER mobile_owner;')
    query('REVOKE ALL ON DATABASE afterstroke_mobile FROM PUBLIC; '
          'GRANT CONNECT ON DATABASE afterstroke_mobile TO mobile_api;', 'afterstroke_mobile')
    migrated = query("SELECT to_regclass('mobile.schema_migrations') IS NOT NULL", 'afterstroke_mobile')
    if migrated != 't':
        run('psql', '-X', '-v', 'ON_ERROR_STOP=1', '--single-transaction',
            '-h', STATE, '-p', PORT, '-U', 'mobile_owner', '-d', 'afterstroke_mobile',
            '-f', Path(__file__).with_name('001_initial.sql'))
    if query('SELECT max(version) FROM mobile.schema_migrations', 'afterstroke_mobile') != '1':
        raise SystemExit('Unexpected schema version; no changes applied.')
    print(f'PostgreSQL ready on 127.0.0.1:{PORT}. Schema v1. Credentials are private and Git-ignored.')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=['start', 'stop', 'status'])
    action = parser.parse_args().action
    if action == 'start':
        start()
    elif action == 'stop':
        if DATA.exists() and running():
            run('pg_ctl', '-D', DATA, '-m', 'fast', '-w', 'stop')
        else:
            print('Already stopped; data preserved.')
    else:
        print('Running' if DATA.exists() and running() else 'Stopped')


if __name__ == '__main__':
    main()
