import json
from typing import TypeVar
from pydantic import BaseModel, ValidationError
import requests

from app.core.exceptions import RateLimitError, UpstreamServiceError
from app.core.logging import get_logger, redact_sensitive

logger = get_logger(__name__)

T = TypeVar("T", bound=BaseModel)


class GeminiClient:
    """Lightweight REST client for Google Gemini structured JSON generation."""

    ENDPOINT_TEMPLATE = (
        "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    )

    @classmethod
    def generate_structured(
        cls,
        api_key: str,
        model: str,
        system_prompt: str,
        contents: list[dict],
        schema_cls: type[T],
        temperature: float = 0.2,
    ) -> T:
        url = cls.ENDPOINT_TEMPLATE.format(model=model)
        schema_hint = json.dumps(schema_cls.model_json_schema(), indent=2)

        augmented_system = (
            f"{system_prompt}\n\n"
            f"OUTPUT FORMAT REQUIREMENT:\n"
            f"Return ONLY valid JSON matching this JSON schema:\n{schema_hint}"
        )

        payload = {
            "systemInstruction": {"parts": [{"text": augmented_system}]},
            "contents": contents,
            "generationConfig": {
                "temperature": temperature,
                "responseMimeType": "application/json",
            },
        }

        try:
            resp = requests.post(
                url,
                headers={
                    "Content-Type": "application/json",
                    "x-goog-api-key": api_key,
                },
                json=payload,
                timeout=60,
            )
            if resp.status_code == 429:
                raise RateLimitError(
                    "Gemini API rate limit exceeded. Please retry shortly."
                )
            if resp.status_code in {401, 403}:
                raise UpstreamServiceError(
                    "Gemini API authentication failed. Check GEMINI_API_KEY."
                )
            resp.raise_for_status()
            data = resp.json()
        except (RateLimitError, UpstreamServiceError):
            raise
        except Exception as exc:
            safe_err = redact_sensitive(str(exc))
            logger.error("Gemini API request failed (%s): %s", model, safe_err)
            raise UpstreamServiceError(f"Gemini API request failed: {safe_err}") from exc

        try:
            candidates = data.get("candidates") or []
            if not candidates:
                raise UpstreamServiceError("Gemini API returned no response candidates.")
            parts = (candidates[0].get("content") or {}).get("parts") or []
            raw_text = "".join(
                p.get("text", "") for p in parts if not p.get("thought")
            ).strip()
            if raw_text.startswith("```"):
                raw_text = raw_text.strip("`")
                if raw_text.lower().startswith("json"):
                    raw_text = raw_text[4:].strip()
            return schema_cls.model_validate_json(raw_text)
        except UpstreamServiceError:
            raise
        except (ValidationError, json.JSONDecodeError) as exc:
            logger.error("Gemini structured JSON validation failed: %s", exc)
            raise UpstreamServiceError(
                "Gemini API returned malformed structured JSON output."
            ) from exc
