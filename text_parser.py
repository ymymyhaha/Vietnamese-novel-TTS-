"""PDF and long-text parser with smart Vietnamese novel chapter and paragraph segmentation."""

import re
from typing import Any
import pymupdf


CHAPTER_PATTERN = re.compile(
    r"^(?:chương|hồi|phần|quyển|tập|chapter|part)\s+(?:\d+|[ivxlcdm]+|một|hai|ba|bốn|năm|sáu|bảy|tám|chín|mười)\b.*$",
    re.IGNORECASE,
)

# Lines that are likely just page numbers or running headers
PAGE_NUM_PATTERN = re.compile(r"^\s*(?:trang\s+)?\d{1,5}\s*$", re.IGNORECASE)


def extract_text_from_pdf(pdf_bytes: bytes) -> dict[str, Any]:
    """Extract clean text and page count from a PDF file."""
    doc = pymupdf.open(stream=pdf_bytes, filetype="pdf")
    pages_text: list[str] = []
    for page in doc:
        text = page.get_text("text")
        if text:
            pages_text.append(text)
    page_count = len(doc)
    doc.close()

    raw_text = "\n\n".join(pages_text)
    cleaned = clean_extracted_text(raw_text)
    return {
        "text": cleaned,
        "page_count": page_count,
    }


def clean_extracted_text(raw_text: str) -> str:
    """Clean PDF/raw text artifacts while preserving paragraph and chapter breaks."""
    # Normalize line endings
    text = raw_text.replace("\r\n", "\n").replace("\r", "\n")

    lines = text.split("\n")
    cleaned_lines: list[str] = []

    for line in lines:
        stripped = line.strip()
        if not stripped:
            cleaned_lines.append("")
            continue
        if PAGE_NUM_PATTERN.match(stripped):
            continue
        cleaned_lines.append(stripped)

    # Reconstruct paragraphs: join lines that were wrapped mid-sentence
    paragraphs: list[str] = []
    buffer: list[str] = []

    def flush_buffer() -> None:
        if buffer:
            joined = " ".join(buffer)
            joined = re.sub(r"\s{2,}", " ", joined).strip()
            if joined:
                paragraphs.append(joined)
            buffer.clear()

    sentence_endings = (".", "!", "?", "…", '"', "”", "»", ":", ";", "—")

    for line in cleaned_lines:
        if line == "":
            flush_buffer()
            continue

        if CHAPTER_PATTERN.match(line):
            flush_buffer()
            paragraphs.append(line)
            continue

        # Dialogue lines usually start a new paragraph
        if line.startswith(("-", "–", "—", "“", '"')) and buffer:
            flush_buffer()

        # Fix hyphenated line breaks at end of line
        if buffer and buffer[-1].endswith("-") and not buffer[-1].endswith("--"):
            buffer[-1] = buffer[-1][:-1] + line
        else:
            buffer.append(line)

        if line.endswith(sentence_endings):
            # If it's a short line ending in punctuation, it's likely end of paragraph
            if len(line) < 65:
                flush_buffer()

    flush_buffer()
    return "\n\n".join(paragraphs)


def split_into_chunks(text: str, max_chars: int = 450) -> list[dict[str, Any]]:
    """
    Split novel text into chapters and readable TTS chunks (paragraphs/sentences).
    Keeping chunks around 300-500 chars ensures fast TTS generation and natural pauses.
    """
    raw_paragraphs = [p.strip() for p in re.split(r"\n\s*\n", text.strip()) if p.strip()]
    if not raw_paragraphs:
        raw_paragraphs = [p.strip() for p in text.splitlines() if p.strip()]

    chapters: list[dict[str, Any]] = []
    chunks: list[dict[str, Any]] = []

    current_chapter_idx = 0
    chapters.append({
        "index": 0,
        "title": "Phần mở đầu",
        "start_chunk": 0,
    })

    for para in raw_paragraphs:
        is_chapter = bool(CHAPTER_PATTERN.match(para)) and len(para) <= 120
        if is_chapter:
            if len(chunks) > 0 or chapters[0]["title"] != "Phần mở đầu":
                if len(chunks) == 0 and current_chapter_idx == 0:
                    chapters[0]["title"] = para
                else:
                    current_chapter_idx = len(chapters)
                    chapters.append({
                        "index": current_chapter_idx,
                        "title": para,
                        "start_chunk": len(chunks),
                    })
            else:
                chapters[0]["title"] = para

            chunks.append({
                "id": len(chunks),
                "chapter_index": current_chapter_idx,
                "text": para,
                "is_heading": True,
                "is_dialogue": False,
            })
            continue

        # Split overly long paragraphs by sentence boundaries so TTS stays responsive
        sub_parts = _split_long_paragraph(para, max_chars=max_chars)
        is_dialogue = para.startswith(("“", '"', "-", "–", "—"))
        for part in sub_parts:
            chunks.append({
                "id": len(chunks),
                "chapter_index": current_chapter_idx,
                "text": part,
                "is_heading": False,
                "is_dialogue": is_dialogue,
            })

    return {
        "chapters": chapters,
        "chunks": chunks,
        "total_chars": sum(len(c["text"]) for c in chunks),
    }


def _split_long_paragraph(para: str, max_chars: int = 450) -> list[str]:
    """Split a long paragraph along sentence boundaries without breaking sentences."""
    if len(para) <= max_chars:
        return [para]

    sentences = re.split(r"(?<=[.!?…])\s+", para)
    result: list[str] = []
    current = ""

    for sent in sentences:
        sent = sent.strip()
        if not sent:
            continue
        if len(current) + len(sent) + 1 <= max_chars:
            current = f"{current} {sent}".strip() if current else sent
        else:
            if current:
                result.append(current)
            # If a single sentence is still > max_chars, split by commas/semicolons
            if len(sent) > max_chars:
                clauses = re.split(r"(?<=[,;:])\s+", sent)
                sub = ""
                for clause in clauses:
                    if len(sub) + len(clause) + 1 <= max_chars:
                        sub = f"{sub} {clause}".strip() if sub else clause
                    else:
                        if sub:
                            result.append(sub)
                        sub = clause
                if sub:
                    current = sub
                else:
                    current = ""
            else:
                current = sent

    if current:
        result.append(current)
    return result or [para]
