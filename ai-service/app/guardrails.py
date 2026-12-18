"""Cheap checks that run before we spend money on the LLM.
The system prompt (rules 4 and 5) is the second layer; the 'no relevant sources -> I don't know' rule is the third."""
import re

INJECTION_PATTERNS = re.compile(
    r"ignore (all|any|the|your) (previous |prior )?(instructions|rules)|you are now|system prompt",
    re.IGNORECASE,
)


def check_question(question: str) -> str | None:
    """Return an error message for the user, or None if the question is fine."""
    q = question.strip()
    if len(q) < 3:
        return "Please type a full question."
    if len(q) > 2000:
        return "That question is too long. Please keep it under 2000 characters."
    return None


def flags_for(question: str) -> list[str]:
    """Labels we log for the admin dashboard; we do not block on them."""
    return ["possible_prompt_injection"] if INJECTION_PATTERNS.search(question) else []