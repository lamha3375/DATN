
from pathlib import Path\n\nfrom pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):

    # Application
    APP_NAME: str = "Tay Son GraphRAG"
    APP_VERSION: str = "1.0.0"
    DEBUG: bool = True

    # Neo4j
    NEO4J_URI: str = "bolt://localhost:7687"
    NEO4J_USERNAME: str = "neo4j"
    NEO4J_PASSWORD: str
    NEO4J_DATABASE: str = "datn"

    # Persistent storage (relative paths are resolved from backend/).
    CHROMA_PERSIST_DIRECTORY: str = "data/chroma"

    # Comma-separated frontend origins; empty uses local development defaults.
    CORS_ALLOWED_ORIGINS: str = ""

    # Gemini
    GEMINI_API_KEY: str
    GEMINI_MODEL: str = "gemini-3.5-flash-lite"
    GEMINI_TIMEOUT: int = 120000

    model_config = SettingsConfigDict(
        env_file=str(Path(__file__).resolve().parents[2] / ".env"),
        env_file_encoding="utf-8",
        extra="ignore"
    )


settings = Settings()
