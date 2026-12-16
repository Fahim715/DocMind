from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Every field can be overridden by an environment variable with the same name in CAPITALS."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # LLM: free and local by default (Ollama). Groq or Gemini free tiers also work.
    llm_provider: str = "ollama"          # ollama | groq | gemini
    ollama_url: str = "http://localhost:11434"
    llm_base_url: str = ""                # leave empty to use the provider's normal address
    llm_api_key: str = ""                 # not needed for Ollama; needed for Groq / Gemini
    llm_model: str = "llama3.2:3b"        # whatever you pulled with "ollama pull"
    llm_temperature: float = 0.2          # low = more factual, less creative
    price_input_per_mtok: float = 0.0     # $0 for local models; kept so the dashboard can show
    price_output_per_mtok: float = 0.0    # costs if you ever switch to a paid API

    # Qdrant
    qdrant_url: str = "http://localhost:6333"
    qdrant_api_key: str | None = None
    collection_name: str = "docmind_chunks"

    # PyTorch models (a local folder path also works, e.g. a fine-tuned model)
    embedding_model: str = "BAAI/bge-small-en-v1.5"
    reranker_model: str = "cross-encoder/ms-marco-MiniLM-L-6-v2"

    # RAG knobs
    chunk_size: int = 800                 # characters per chunk
    chunk_overlap: int = 150
    top_k_retrieve: int = 20              # how many chunks Qdrant returns
    top_k_final: int = 5                  # how many survive reranking and go to the LLM
    min_rerank_score: float = 0.02        # below this a chunk is "not relevant" (tune in Phase 9)

    # AI tools (summary / compare / FAQ) read long documents in parts that fit a small model
    tool_part_chars: int = 6000
    tool_max_parts: int = 12              # first ~72,000 characters of a document

    # Shared secret that Laravel must send in the X-Internal-Key header
    internal_api_key: str = "change-me"


@lru_cache
def get_settings() -> Settings:
    return Settings()