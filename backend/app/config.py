from functools import lru_cache

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class DatabaseSettings(BaseSettings):
    model_config = SettingsConfigDict(env_file=("../.env", ".env"), extra="ignore")

    database_url: str = Field(min_length=1)


class Settings(DatabaseSettings):
    secret_key: SecretStr = Field(min_length=1)


@lru_cache
def get_settings() -> Settings:
    return Settings()
