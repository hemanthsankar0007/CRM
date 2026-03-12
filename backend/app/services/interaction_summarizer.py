from __future__ import annotations

# How many recent interactions to send verbatim.
RECENT_COUNT = 3
# Total interactions beyond which older ones are compressed.
SUMMARY_THRESHOLD = 10


def build_interaction_context(interactions: list[str]) -> tuple[str, str]:
    """Convert a flat list of interaction messages into (summary_block, recent_block).

    Parameters
    ----------
    interactions:
        Messages sorted newest-first (as returned by MongoDB DESC sort on created_at).

    Returns
    -------
    summary_block:
        Compact text covering interactions older than the RECENT_COUNT window.
        Empty string when there are no older interactions.
    recent_block:
        Last RECENT_COUNT interactions, verbatim, formatted as a bullet list.
    """
    if not interactions:
        return "", "No interactions recorded yet."

    recent = interactions[:RECENT_COUNT]
    older = interactions[RECENT_COUNT:]

    recent_block = "\n".join(f"- {msg.strip()}" for msg in recent)

    if not older:
        return "", recent_block

    window_size = SUMMARY_THRESHOLD - RECENT_COUNT  # default: 7 entries in the window
    window = older[:window_size]
    overflow_count = len(older) - len(window)

    lines = [
        f"  [{RECENT_COUNT + i + 1}] {_truncate(msg, 90)}"
        for i, msg in enumerate(window)
    ]
    if overflow_count:
        lines.append(f"  … and {overflow_count} earlier interaction(s) not included.")

    summary_block = "Earlier interactions (summarised):\n" + "\n".join(lines)
    return summary_block, recent_block


def _truncate(text: str, max_len: int) -> str:
    text = text.strip()
    return text[:max_len] + "…" if len(text) > max_len else text
