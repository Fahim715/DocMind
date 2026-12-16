"""Split pages into overlapping chunks that try to end at a sentence or line break."""
import re


def clean(text: str) -> str:
    text = text.replace("\x00", " ")
    text = re.sub(r"[ \t]+", " ", text)          # many spaces -> one space
    text = re.sub(r"\n{3,}", "\n\n", text)       # many blank lines -> one blank line
    return text.strip()


def chunk_pages(pages: list[dict], size: int = 800, overlap: int = 150) -> list[dict]:
    chunks: list[dict] = []
    for page in pages:
        text = clean(page["text"])
        start = 0
        while start < len(text):
            end = min(start + size, len(text))
            if end < len(text):
                # Prefer to cut at the end of a paragraph or sentence in the second half of the window.
                cut = max(text.rfind("\n", start, end), text.rfind(". ", start, end))
                if cut > start + size // 2:
                    end = cut + 1
            piece = text[start:end].strip()
            if piece:
                chunks.append({"page": page["page"], "text": piece, "chunk_index": len(chunks)})
            if end >= len(text):
                break
            start = max(end - overlap, start + 1)    # step back a little = overlap
    return chunks