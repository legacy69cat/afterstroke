"""Mobile database readiness API. No unauthenticated patient-data endpoints."""

import json
import logging

from fastapi import FastAPI, HTTPException
import psycopg

from .manage import CONFIG

app = FastAPI(title='Afterstroke Mobile API', version='0.1.0')


@app.get('/health')
def health():
    try:
        config = json.loads(CONFIG.read_text())
        with psycopg.connect(**config, connect_timeout=3) as connection:
            row = connection.execute('SELECT max(version) FROM mobile.schema_migrations').fetchone()
        if row is None or row[0] != 1:
            raise ValueError('Unexpected schema version')
    except (OSError, ValueError, psycopg.Error):
        logging.getLogger(__name__).warning('Mobile database readiness check failed')
        raise HTTPException(status_code=503, detail='Database unavailable') from None
    return {'status': 'ok', 'database': 'postgresql', 'schema_version': row[0]}
