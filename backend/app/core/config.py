from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Environment-driven application configuration."""

    APP_NAME: str = "MarketMind AI API"
    APP_VERSION: str = "1.1.0"
    ENVIRONMENT: str = "development"
    LOG_LEVEL: str = "INFO"
    API_PREFIX: str = "/api"

    AI_PROVIDER: str = "auto"  # auto | gemini | openai
    GEMINI_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-3-flash-preview"
    OPENAI_API_KEY: str = ""
    OPENAI_MODEL: str = "gpt-4o-mini"
    NEWS_API_KEY: str = ""

    DATABASE_URL: str = "sqlite:///./marketmind.db"
    CORS_ORIGINS: str = (
        "http://localhost:5173,http://127.0.0.1:5173,"
        "http://localhost:5174,http://127.0.0.1:5174,"
        "http://localhost:5175,http://127.0.0.1:5175"
    )

    RATE_LIMIT_ENABLED: bool = True
    RATE_LIMIT_PER_MINUTE: int = 120
    AI_RATE_LIMIT_PER_MINUTE: int = 30

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origin_list(self) -> list[str]:
        """Return normalized list of allowed CORS origins."""
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]

    @property
    def has_openai_key(self) -> bool:
        return bool(self.OPENAI_API_KEY and not self.OPENAI_API_KEY.startswith("your_"))

    @property
    def has_gemini_key(self) -> bool:
        return bool(self.GEMINI_API_KEY and not self.GEMINI_API_KEY.startswith("your_"))

    @property
    def active_ai_provider(self) -> str | None:
        pref = self.AI_PROVIDER.strip().lower()
        if pref == "gemini":
            return "gemini" if self.has_gemini_key else None
        if pref == "openai":
            return "openai" if self.has_openai_key else None
        # auto: prefer Gemini if configured, else OpenAI
        if self.has_gemini_key:
            return "gemini"
        if self.has_openai_key:
            return "openai"
        return None

    @property
    def active_ai_model(self) -> str:
        return self.GEMINI_MODEL if self.active_ai_provider == "gemini" else self.OPENAI_MODEL

    @property
    def has_news_api_key(self) -> bool:
        return bool(self.NEWS_API_KEY and not self.NEWS_API_KEY.startswith("your_"))


@lru_cache
def get_settings() -> Settings:
    """Return cached Settings singleton."""
    return Settings()
