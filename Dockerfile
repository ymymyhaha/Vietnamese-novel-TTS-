FROM python:3.12-slim

WORKDIR /app

# libsndfile1 is required by soundfile for WAV encoding
RUN apt-get update && apt-get install -y --no-install-recommends \
    libsndfile1 \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY app.py text_parser.py tts_engine.py ./
COPY static/ ./static/

EXPOSE 8765

CMD ["python", "-m", "uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8765"]
