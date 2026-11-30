# Stage 1: Build React + Vite frontend
FROM node:20-alpine AS frontend-build
WORKDIR /frontend
COPY frontend/package.json frontend/package-lock.json* ./
RUN npm ci --no-audit --no-fund || npm install --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

# Stage 2: Python FastAPI runtime with faster-whisper, Ollama CLI, and built SPA
FROM python:3.12-slim AS runtime
WORKDIR /app

# Install system packages & Ollama first so ENV/code changes never re-download Ollama
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates zstd \
    && curl -fsSL https://ollama.com/install.sh | sh \
    && rm -rf /var/lib/apt/lists/*

COPY backend/requirements.txt backend/requirements-ai.txt ./
RUN pip install --no-cache-dir -r requirements.txt -r requirements-ai.txt

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PORT=7860 \
    DATA_DIR=/app/data \
    STATIC_DIR=/app/static \
    HOME=/app/data \
    OLLAMA_MODELS=/app/data/ollama \
    OLLAMA_URL=http://127.0.0.1:11434 \
    OLLAMA_MODEL=qwen2.5:1.5b-instruct \
    OLLAMA_TIMEOUT=300 \
    EMBEDDED_OLLAMA=true \
    WHISPER_MODEL=base \
    WHISPER_DEVICE=cpu \
    WHISPER_COMPUTE_TYPE=int8 \
    WHISPER_MODEL_DIR=/app/data/whisper \
    WHISPER_ALLOW_DOWNLOAD=true

COPY backend/app ./app
COPY --from=frontend-build /frontend/dist ./static
COPY docker-entrypoint.sh ./docker-entrypoint.sh

RUN sed -i 's/\r$//' /app/docker-entrypoint.sh \
    && chmod +x /app/docker-entrypoint.sh \
    && mkdir -p /app/data /app/data/whisper /app/data/ollama \
    && chmod -R 777 /app/data

EXPOSE 7860

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD curl -fsS "http://127.0.0.1:${PORT:-7860}/api/health" || exit 1

CMD ["/app/docker-entrypoint.sh"]
