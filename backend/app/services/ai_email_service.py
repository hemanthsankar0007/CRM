from __future__ import annotations

import asyncio
import re
from abc import ABC, abstractmethod

from google import genai

from app.schemas.ai_schema import GenerateEmailRequest, GenerateEmailResponse
from app.services.ai_cache import AIResponseCache
from app.services.interaction_summarizer import build_interaction_context


# ---------------------------------------------------------------------------
# Provider interface — swap Gemini for any other LLM without touching service
# ---------------------------------------------------------------------------

class AIEmailProviderInterface(ABC):
    @abstractmethod
    async def generate_email(self, prompt: str) -> GenerateEmailResponse:
        raise NotImplementedError


# ---------------------------------------------------------------------------
# Prompt builder (pure function — easy to unit-test)
# ---------------------------------------------------------------------------

def _build_prompt(
    payload: GenerateEmailRequest,
    summary_block: str,
    recent_block: str,
) -> str:
    user_notes_line = (
        f"User intent / notes: {payload.user_notes.strip()}\n"
        if payload.user_notes and payload.user_notes.strip()
        else ""
    )

    interaction_section = ""
    if summary_block:
        interaction_section += f"\n{summary_block}\n"
    interaction_section += f"\nMost recent interactions:\n{recent_block}\n"

    return (
        "You are a professional SaaS sales assistant.\n"
        "Write a concise, polite, natural follow-up email. Never exceed 120 words.\n\n"
        f"Customer: {payload.customer_name}\n"
        f"Deal Stage: {payload.deal_stage}\n"
        f"Product: {payload.product}\n"
        f"Tone: {payload.tone}\n"
        f"{user_notes_line}"
        f"{interaction_section}"
        "\nReturn ONLY in this exact format (no markdown, no extra text):\n\n"
        "Subject: <subject line>\n\n"
        "Body:\n<email body>"
    )


# ---------------------------------------------------------------------------
# Response parser
# ---------------------------------------------------------------------------

def _parse_subject_body(text: str) -> tuple[str, str]:
    text = text.strip()

    subject_match = re.search(r"(?i)^subject[:\s]+(.+)$", text, re.MULTILINE)
    subject = subject_match.group(1).strip().strip("*").strip() if subject_match else ""

    body_match = re.search(r"(?i)^body[:\s]*\n([\s\S]+)", text, re.MULTILINE)
    if body_match:
        body = body_match.group(1).strip()
    else:
        lines = text.splitlines()
        past_subject = False
        body_lines: list[str] = []
        for line in lines:
            if past_subject:
                body_lines.append(line)
            elif subject and subject.lower() in line.lower():
                past_subject = True
        body = "\n".join(body_lines).strip()

    if not subject or not body:
        raise ValueError("AI response did not contain a parseable subject and body.")

    return subject[:180], body


# ---------------------------------------------------------------------------
# Gemini provider (raw LLM call — no business logic here)
# ---------------------------------------------------------------------------

class GeminiEmailProvider(AIEmailProviderInterface):
    def __init__(self, *, api_key: str, model: str, timeout_seconds: float) -> None:
        self.api_key = api_key.strip()
        self.model_name = model.strip() or "gemini-2.5-flash"
        self.timeout_seconds = timeout_seconds

    async def generate_email(self, prompt: str) -> GenerateEmailResponse:
        if not self.api_key:
            raise RuntimeError("AI email generation is not configured. Set GEMINI_API_KEY.")

        client = genai.Client(api_key=self.api_key)
        loop = asyncio.get_running_loop()
        response = await asyncio.wait_for(
            loop.run_in_executor(
                None,
                lambda: client.models.generate_content(
                    model=self.model_name,
                    contents=prompt,
                ),
            ),
            timeout=self.timeout_seconds,
        )

        raw = response.text or ""
        if not raw.strip():
            raise ValueError("AI provider returned an empty response.")

        subject, body = _parse_subject_body(raw)
        return GenerateEmailResponse(subject=subject, body=body)


# ---------------------------------------------------------------------------
# AI Email Service — orchestrates: summarise → hash → cache → call → store
# ---------------------------------------------------------------------------

class AIEmailService:
    def __init__(
        self,
        provider: AIEmailProviderInterface,
        cache: AIResponseCache,
    ) -> None:
        self.provider = provider
        self.cache = cache

    async def generate_follow_up_email(
        self,
        payload: GenerateEmailRequest,
        interaction_history: list[str] | None = None,
    ) -> GenerateEmailResponse:
        """Generate (or return cached) a follow-up email.

        Parameters
        ----------
        payload:
            Validated request data from the route.
        interaction_history:
            Flat list of interaction messages, newest-first.
            When provided, replaces the plain `last_interaction` string.
        """
        if interaction_history:
            summary_block, recent_block = build_interaction_context(interaction_history)
        else:
            summary_block = ""
            recent_block = payload.last_interaction

        # Build a deterministic cache key from everything that affects the output.
        cache_context = {
            "customer_name": payload.customer_name,
            "deal_stage": payload.deal_stage,
            "product": payload.product,
            "tone": payload.tone,
            "user_notes": payload.user_notes,
            "summary_block": summary_block,
            "recent_block": recent_block,
        }
        cache_key = AIResponseCache.make_key(cache_context)

        cached = await self.cache.get(cache_key)
        if cached is not None:
            return cached

        prompt = _build_prompt(payload, summary_block, recent_block)
        result = await self.provider.generate_email(prompt)

        await self.cache.set(cache_key, result)
        return result

