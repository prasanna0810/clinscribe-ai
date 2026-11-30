#!/bin/sh
set -e

mkdir -p "${DATA_DIR:-/app/data}" "${WHISPER_MODEL_DIR:-/app/data/whisper}" "${OLLAMA_MODELS:-/app/data/ollama}"

# On Hugging Face Spaces (or all-in-one cloud containers), start embedded Ollama
# and pull the configured Qwen model in the background so the web UI boots immediately.
if [ "${EMBEDDED_OLLAMA:-false}" = "true" ] && command -v ollama >/dev/null 2>&1; then
  export OLLAMA_HOST="127.0.0.1:11434"
  echo "[ClinScribe] Starting embedded Ollama server..."
  ollama serve >/tmp/ollama.log 2>&1 &
  (
    for _ in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15; do
      if curl -fsS http://127.0.0.1:11434/api/tags >/dev/null 2>&1; then
        break
      fi
      sleep 1
    done
    MODEL="${OLLAMA_MODEL:-qwen2.5:1.5b-instruct}"
    echo "[ClinScribe] Ensuring Ollama model ${MODEL} is pulled..."
    ollama pull "${MODEL}" >/tmp/ollama-pull.log 2>&1 || true
    # Pre-load model into memory so the first user request does not hit ReadTimeout
    curl -fsS -X POST http://127.0.0.1:11434/api/generate \
      -d "{\"model\":\"${MODEL}\",\"prompt\":\"\",\"keep_alive\":\"30m\"}" >/dev/null 2>&1 || true
    echo "[ClinScribe] Ollama model ${MODEL} ready and warm."
  ) &
fi

exec uvicorn app.main:app --host 0.0.0.0 --port "${PORT:-7860}"
