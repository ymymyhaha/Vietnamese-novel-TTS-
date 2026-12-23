"""FastAPI backend for the Vietnamese Novel TTS Reader powered by local VieNeu-TTS."""

import re
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from text_parser import clean_extracted_text, extract_text_from_pdf, split_into_chunks
from tts_engine import get_voices, synthesize_chunk, synthesize_many

app = FastAPI(title="Kể Chuyện AI - VieNeu-TTS Novel Reader")

STATIC_DIR = Path(__file__).parent / "static"
STATIC_DIR.mkdir(parents=True, exist_ok=True)


class ParseTextRequest(BaseModel):
    title: Optional[str] = "Truyện chưa đặt tên"
    text: str


class SynthesizeRequest(BaseModel):
    text: str
    voice: str = "Ngọc Linh"
    temperature: float = 0.78
    is_heading: bool = False


class ExportChunkItem(BaseModel):
    text: str
    is_heading: bool = False


class ExportAudioRequest(BaseModel):
    title: str = "audio-truyen"
    chunks: list[ExportChunkItem]
    voice: str = "Ngọc Linh"
    temperature: float = 0.78
    pause_ms: int = 600


@app.get("/api/voices")
async def list_voices():
    """Return available local VieNeu-TTS Vietnamese voices."""
    return {"voices": get_voices()}


@app.post("/api/parse-text")
async def parse_text(req: ParseTextRequest):
    """Parse pasted long text into chapters and readable chunks."""
    if not req.text or not req.text.strip():
        raise HTTPException(status_code=400, detail="Vui lòng nhập nội dung văn bản.")
    cleaned = clean_extracted_text(req.text)
    parsed = split_into_chunks(cleaned, max_chars=240)
    return {
        "title": req.title or "Truyện chưa đặt tên",
        "page_count": None,
        **parsed,
    }


@app.post("/api/import-file")
async def import_file(
    file: UploadFile = File(...),
    title: Optional[str] = Form(None),
):
    """Import a PDF or TXT file and segment it into chapters and TTS chunks."""
    filename = file.filename or "truyen"
    ext = Path(filename).suffix.lower()
    raw_bytes = await file.read()

    if not raw_bytes:
        raise HTTPException(status_code=400, detail="File rỗng hoặc không đọc được.")

    if ext == ".pdf":
        try:
            pdf_data = extract_text_from_pdf(raw_bytes)
        except Exception as exc:
            raise HTTPException(status_code=400, detail=f"Lỗi đọc file PDF: {exc}") from exc
        cleaned_text = pdf_data["text"]
        page_count = pdf_data["page_count"]
    elif ext in {".txt", ".md"}:
        decoded = None
        for encoding in ("utf-8-sig", "utf-8", "utf-16", "cp1258", "latin-1"):
            try:
                decoded = raw_bytes.decode(encoding)
                break
            except UnicodeDecodeError:
                continue
        if decoded is None:
            raise HTTPException(status_code=400, detail="Không thể giải mã encoding của file text.")
        cleaned_text = clean_extracted_text(decoded)
        page_count = None
    else:
        raise HTTPException(status_code=400, detail="Chỉ hỗ trợ file .pdf hoặc .txt/.md.")

    if not cleaned_text.strip():
        raise HTTPException(
            status_code=400,
            detail="Không tìm thấy văn bản trong file (nếu là PDF scan ảnh, vui lòng dùng PDF có lớp text).",
        )

    parsed = split_into_chunks(cleaned_text, max_chars=240)
    book_title = title.strip() if title and title.strip() else Path(filename).stem
    return {
        "title": book_title,
        "page_count": page_count,
        **parsed,
    }


@app.post("/api/tts")
async def generate_tts(req: SynthesizeRequest):
    """Generate 48kHz WAV audio for a single chunk using local VieNeu-TTS."""
    if not req.text or not req.text.strip():
        raise HTTPException(status_code=400, detail="Đoạn văn bản trống.")

    try:
        audio_bytes = await synthesize_chunk(
            text=req.text,
            voice=req.voice,
            temperature=req.temperature,
            is_heading=req.is_heading,
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Lỗi tạo giọng đọc VieNeu: {exc}") from exc

    if not audio_bytes:
        return Response(content=b"", media_type="audio/wav")

    return Response(
        content=audio_bytes,
        media_type="audio/wav",
        headers={"Cache-Control": "public, max-age=86400"},
    )


@app.post("/api/export-audio")
async def export_audio(req: ExportAudioRequest):
    """Synthesize multiple chunks (e.g. a chapter) and return a downloadable WAV."""
    if not req.chunks:
        raise HTTPException(status_code=400, detail="Không có nội dung để xuất audio.")
    if len(req.chunks) > 250:
        raise HTTPException(
            status_code=400,
            detail="Giới hạn xuất tối đa 250 đoạn mỗi lần để đảm bảo tốc độ.",
        )

    try:
        audio_bytes = await synthesize_many(
            items=[c.model_dump() for c in req.chunks],
            voice=req.voice,
            temperature=req.temperature,
            pause_ms=req.pause_ms,
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Lỗi xuất audio: {exc}") from exc

    safe_name = re.sub(r"[^\w\s\-]", "", req.title).strip().replace(" ", "_") or "truyen"
    return Response(
        content=audio_bytes,
        media_type="audio/wav",
        headers={
            "Content-Disposition": f'attachment; filename="{safe_name}.wav"',
        },
    )


app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")


@app.get("/")
async def serve_index():
    """Serve the main audiobook reader page."""
    return FileResponse(STATIC_DIR / "index.html")


@app.get("/favicon.ico", include_in_schema=False)
async def favicon():
    """Silence browser /favicon.ico 404 requests."""
    return Response(status_code=204)
