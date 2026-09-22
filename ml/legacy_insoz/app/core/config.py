"""Archived integration: connection details must be supplied explicitly."""
from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    MONGO_URL: str
    DB_NAME: str = "insoz"
    SECRET_KEY: str
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7
    RAG_PDF_DIR: str = "speech_therapy_pdfs"
    RAG_FAISS_DIR: str = "app/data/faiss_speech_therapy"


settings = Settings()
