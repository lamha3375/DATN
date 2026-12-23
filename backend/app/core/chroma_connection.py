from pathlib import Path

import chromadb

from app.core.config import settings


class ChromaConnection:
    def __init__(self):
        self.client = None
        self.persist_directory = None

    def connect(self):
        if self.client is None:
            configured_path = Path(settings.CHROMA_PERSIST_DIRECTORY).expanduser()

            # Keep the historical backend/data/chroma location when using
            # the default relative path, regardless of the process cwd.
            if not configured_path.is_absolute():
                backend_root = Path(__file__).resolve().parents[2]
                configured_path = backend_root / configured_path

            self.persist_directory = configured_path.resolve()
            self.persist_directory.mkdir(parents=True, exist_ok=True)

            self.client = chromadb.PersistentClient(
                path=str(self.persist_directory)
            )

        return self.client


chroma_connection = ChromaConnection()
