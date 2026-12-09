"""Generate checkpoint wording for a saved offline activity."""

import json
import re
from datetime import UTC, date, datetime
from functools import lru_cache
from threading import Lock
from time import monotonic
from typing import Literal, get_args

import httpx2
from pydantic import BaseModel, ConfigDict, Field, SecretStr

from app.core.config import Settings
from app.domain.recommendations import TEMPLATES

Tone = Literal["Supportive", "Direct", "Playful", "Intense"]
QUEST_STYLES = (
    "Suggest a small practical action.",
    "Suggest a playful experiment.",
    "Suggest a short skill-building exercise.",
    "Suggest a creative twist on a familiar action.",
)


class NudgeCopy(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True, strict=True)

    quarter: str = Field(min_length=1, max_length=72)
    halfway: str = Field(min_length=1, max_length=72)
    three_quarters: str = Field(min_length=1, max_length=72)
    quest_title: str = Field(min_length=1, max_length=65)


def nudge_request(
    model: str,
    activity_id: str,
    tone: Tone,
    quest_minutes: int | None = None,
    quest_variant: int = 0,
) -> dict:
    activity = TEMPLATES[activity_id][1] if activity_id in TEMPLATES else "an offline activity"
    return {
        "model": model,
        "store": False,
        "max_output_tokens": 500,
        **({"reasoning": {"effort": "none"}} if model == "gpt-6-luna" else {}),
        "instructions": (
            "Write three phone notification lines, aiming for 45–65 characters, maximum 72, "
            "that help someone return to a chosen offline activity. Use this progression: "
            "quarter invites them to put what they need within reach; halfway suggests a clear "
            "moment to put the phone down; three_quarters asks them to start one small, specific "
            "step now. Each notification must stand alone and clearly relate to the activity. "
            "Keep the tone distinct: Supportive is reassuring, Direct is plain and brief, Playful "
            "uses light humor sparingly, and Intense is firm without shaming. Use everyday "
            "language. "
            "Avoid cutesy nicknames, exclamation marks, generic encouragement, and invented time "
            "commitments. Avoid filler like This is a good moment. Give one action per line. "
            "Avoid assuming they own specific equipment, have already started the activity, "
            "or can safely do a specific exercise. Use an easy alternative when appropriate. "
            "Never claim knowledge of their behavior, location, screen contents, usage or time "
            "remaining. Never mention points or rewards. Make the quest title a concrete verb-led "
            "action someone can complete, such as Read one page."
            + (
                f" Make quest_title a single concrete offline action that fits within "
                f"{quest_minutes} minutes. Do not put the duration in the title. "
                f"Tie the quest to the selected activity. {QUEST_STYLES[quest_variant]}"
                if quest_minutes is not None
                else ""
            )
        ),
        "input": json.dumps({"activity": activity, "tone": tone}),
        "text": {
            "format": {
                "type": "json_schema",
                "name": "hoosh_nudge_copy",
                "strict": True,
                "schema": NudgeCopy.model_json_schema(),
            }
        },
    }


def read_nudge_copy(payload: dict) -> NudgeCopy:
    if not isinstance(payload, dict) or payload.get("status") != "completed":
        raise ValueError("The provider did not complete generation")
    content = [
        part
        for item in payload["output"]
        if item["type"] == "message" and item["role"] == "assistant"
        for part in item["content"]
    ]
    if len(content) != 1 or content[0]["type"] != "output_text":
        raise ValueError("The provider did not return a nudge pack")
    copy = NudgeCopy.model_validate_json(content[0]["text"])
    lines = (copy.quarter, copy.halfway, copy.three_quarters)
    if any(
        re.search(r"[\x00-\x1f\x7f-\x9f\u2028\u2029]", line) for line in (*lines, copy.quest_title)
    ):
        raise ValueError("Each copy field must fit on a single line")
    if len({line.casefold() for line in lines}) != 3:
        raise ValueError("The nudge messages must be distinct")
    return copy


def generate_nudge_copy(
    client: httpx2.Client,
    *,
    api_key: str,
    model: str,
    activity_id: str,
    tone: Tone,
    quest_minutes: int | None = None,
    quest_variant: int = 0,
) -> NudgeCopy:
    response = client.post(
        "https://api.openai.com/v1/responses",
        headers={"Authorization": f"Bearer {api_key}"},
        json=nudge_request(model, activity_id, tone, quest_minutes, quest_variant),
        timeout=15,
        follow_redirects=False,
    )
    response.raise_for_status()
    return read_nudge_copy(response.json())


_generation_locks = {
    (activity, tone): Lock() for activity in (*TEMPLATES, "general") for tone in get_args(Tone)
}
_generation_retry_at: dict[tuple[str, Tone, int | None, int], float] = {}


@lru_cache(maxsize=128)
def _daily_pack(
    api_key: SecretStr,
    model: str,
    activity_id: str,
    tone: Tone,
    day: date,
    quest_minutes: int | None,
    quest_variant: int,
) -> NudgeCopy:
    with httpx2.Client() as client:
        return generate_nudge_copy(
            client,
            api_key=api_key.get_secret_value(),
            model=model,
            activity_id=activity_id,
            tone=tone,
            quest_minutes=quest_minutes,
            quest_variant=quest_variant,
        )


def cached_nudge_copy(
    config: Settings,
    activity_id: str,
    tone: Tone,
    *,
    quest_minutes: int | None = None,
    quest_variant: int = 0,
) -> NudgeCopy | None:
    if not config.openai_api_key or not config.openai_nudge_model:
        return None
    if quest_minutes is None:
        if activity_id not in TEMPLATES:
            return None
        quest_variant = 0
    elif quest_minutes not in (5, 10, 15, 20) or quest_variant not in range(len(QUEST_STYLES)):
        return None
    elif activity_id not in TEMPLATES:
        activity_id = "general"
    key = (activity_id, tone, quest_minutes, quest_variant)
    with _generation_locks[activity_id, tone]:
        if monotonic() < _generation_retry_at.get(key, 0):
            return None
        try:
            return _daily_pack(
                config.openai_api_key,
                config.openai_nudge_model,
                activity_id,
                tone,
                datetime.now(UTC).date(),
                quest_minutes,
                quest_variant,
            )
        except (httpx2.HTTPError, ValueError, TypeError, KeyError):
            _generation_retry_at[key] = monotonic() + 300
            return None
