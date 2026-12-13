#!/usr/bin/env bash
# One-command setup for macOS / Linux:  bash start.sh
set -e
cd "$(dirname "$0")"
command -v docker >/dev/null || { echo "Please install Docker first: https://docs.docker.com/get-docker/"; exit 1; }
docker info >/dev/null 2>&1 || { echo "Docker is installed but not running. Start it and try again."; exit 1; }
rand() { LC_ALL=C tr -dc 'A-Za-z0-9' </dev/urandom | head -c "$1"; }
setenv() { sed -i.bak "s|^$1=.*|$1=$2|" .env && rm -f .env.bak; }
if [ ! -f .env ]; then
  cp .env.example .env
  setenv POSTGRES_PASSWORD "$(rand 24)"; setenv SEARXNG_SECRET "$(rand 32)"
  echo "Created .env with fresh random passwords."
fi
sed -i.bak -E 's/^(FAST_MODEL|REASONING_MODEL|VISION_MODEL)=[[:space:]]*#.*/\1=/; s/^SEARCH_ENABLED=([A-Za-z]+)[[:space:]]*#.*/SEARCH_ENABLED=\1/' .env && rm -f .env.bak   # repair old .env files
PROFILE=""
if command -v curl >/dev/null && curl -fs --max-time 2 http://127.0.0.1:11434/api/tags >/dev/null 2>&1; then
  echo "Found Ollama on this machine - using it."; setenv OLLAMA_BASE_URL http://host.docker.internal:11434
else
  echo "No local Ollama found - using the bundled one."; setenv OLLAMA_BASE_URL http://ollama:11434; PROFILE="--profile ollama"
fi
docker compose $PROFILE up -d --build
if [ -n "$PROFILE" ]; then
  until docker compose $PROFILE exec -T ollama ollama list >/dev/null 2>&1; do sleep 2; done
  if [ -z "$(docker compose $PROFILE exec -T ollama ollama list | tail -n +2)" ]; then
    echo "Downloading the default model (llama3.2, about 2 GB, first run only)..."
    docker compose $PROFILE exec -T ollama ollama pull llama3.2
  fi
fi
echo "Ready: http://localhost:3000"
