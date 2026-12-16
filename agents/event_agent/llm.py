import httpx
from pydantic import BaseModel

MODEL_TIMEOUT = 120  # seconds per AI request; a batch of 20 events can take over a minute


class ModelUnavailable(ValueError):
    pass


def structured(
    client: httpx.Client, *, key, model, base_url, schema: type[BaseModel], content, max_output_tokens: int = 12000,
    reasoning_effort: str | None = None,
):
    """One Responses API request whose answer must match the schema. reasoning_effort (e.g. "low") makes reasoning
    models answer faster; a provider that rejects the option gets the request again without it."""
    if not key:
        raise ModelUnavailable("An agent model API key is missing")
    body = {
        "model": model, "store": False, "max_output_tokens": max_output_tokens,
        "text": {"format": {
            "type": "json_schema", "name": schema.__name__, "strict": True,
            "schema": schema.model_json_schema(),
        }},
        "input": [{"role": "user", "content": content}],
    }
    if reasoning_effort:
        body["reasoning"] = {"effort": reasoning_effort}
    url, headers = f"{base_url.rstrip('/')}/responses", {"Authorization": f"Bearer {key}"}
    try:
        response = client.post(url, headers=headers, json=body)
        if response.status_code == 400 and "reasoning" in body:
            del body["reasoning"]  # the model or provider does not support the option
            response = client.post(url, headers=headers, json=body)
        response.raise_for_status()
        payload = response.json()
        parts = [
            part["text"] for item in payload.get("output", []) for part in item.get("content", [])
            if part.get("type") == "output_text"
        ]
        if (payload.get("incomplete_details") or {}).get("reason") == "max_output_tokens":
            raise ModelUnavailable(
                f"The model ran out of output tokens (max_output_tokens={max_output_tokens}); raise the limit"
            )
        if payload.get("status") != "completed" or not parts:
            raise ValueError("The model response was incomplete")
        # PostgreSQL cannot store NUL characters, which models occasionally emit (e.g. "Caf\u0000" for "Café").
        raw = "".join(parts).replace("\\u0000", "").replace("\x00", "")
        return schema.model_validate_json(raw)
    except ModelUnavailable:
        raise
    except httpx.HTTPStatusError as error:
        status = error.response.status_code
        if status == 429:
            raise ModelUnavailable("The AI provider rate-limited the request (HTTP 429)") from error
        raise ModelUnavailable(f"The AI provider rejected the request (HTTP {status})") from error
    except (httpx.HTTPError, ValueError, KeyError, TypeError) as error:
        raise ModelUnavailable("The agent model did not return a valid response") from error
