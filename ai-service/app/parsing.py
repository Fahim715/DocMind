"""Turn an uploaded file into a list of pages: [{"page": 1, "text": "..."}, ...]."""
import io

from docx import Document as DocxDocument
from pypdf import PdfReader


def extract_pages(filename: str, data: bytes) -> list[dict]:
    name = filename.lower()
    if name.endswith(".pdf"):
        reader = PdfReader(io.BytesIO(data))
        return [
            {"page": i + 1, "text": page.extract_text() or ""}
            for i, page in enumerate(reader.pages)
        ]
    if name.endswith(".docx"):
        doc = DocxDocument(io.BytesIO(data))
        parts = [p.text for p in doc.paragraphs]
        # Tables are not in doc.paragraphs, so read them too (one row per line).
        for table in doc.tables:
            for row in table.rows:
                parts.append(" | ".join(cell.text.strip() for cell in row.cells))
        return _split_into_pages("\n".join(parts))
    if name.endswith(".txt") or name.endswith(".md"):
        return _split_into_pages(data.decode("utf-8", errors="replace"))
    raise ValueError(f"Unsupported file type: {filename}. Use PDF, DOCX or TXT.")


def _split_into_pages(text: str, chars_per_page: int = 3000) -> list[dict]:
    """DOCX and TXT have no real pages. We cut them into ~3000-character 'pages'
    so that citations still point somewhere useful ("page 4" ~ the 4th screenful)."""
    pages, start, number = [], 0, 1
    while start < len(text):
        end = min(start + chars_per_page, len(text))
        if end < len(text):
            newline = text.rfind("\n", start, end)
            if newline > start + chars_per_page // 2:
                end = newline
        pages.append({"page": number, "text": text[start:end]})
        start, number = end, number + 1
    return pages or [{"page": 1, "text": ""}]