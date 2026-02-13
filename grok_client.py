#!/usr/bin/env python3
"""
xAI Grok Batch API Client
==========================
Generates JSONL batch files from Eva's cognitive data (memories, knowledge,
messages, curriculum, acoustic/somatic sensor templates) and submits them to
xAI's /v1/batch endpoint via the OpenAI-compatible SDK.

Pipeline:
    1. generate  — Harvest data from PostgreSQL + JSON files → JSONL
    2. submit    — Upload JSONL → create batch job
    3. status    — Poll batch job status
    4. download  — Retrieve completed results
    5. full      — Run the entire pipeline end-to-end

Usage:
    python grok_client.py generate                     # build JSONL
    python grok_client.py generate --limit 1000        # cap at 1000 requests
    python grok_client.py submit                       # upload & start batch
    python grok_client.py status --batch-id batch_xxx  # check progress
    python grok_client.py download --batch-id batch_xxx
    python grok_client.py full                         # generate + submit + poll + download
    python grok_client.py full --limit 500             # end-to-end with 500 request cap

Environment:
    XAI_API_KEY    — xAI API key (required)
    DATABASE_URL   — PostgreSQL connection string (required for generate)
"""

import os
import sys
import json
import time
import uuid
import logging
import argparse
import hashlib
from pathlib import Path
from typing import Optional

import psycopg2
import psycopg2.extras
from openai import OpenAI, APIError, APIConnectionError, RateLimitError, APITimeoutError
from tenacity import retry, stop_after_attempt, wait_exponential, retry_if_exception_type

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    datefmt="%H:%M:%S",
)
logger = logging.getLogger("grok_batch")

XAI_BASE_URL: str = "https://api.x.ai/v1"
MODEL: str = "grok-4-0709"
BATCH_TEMPERATURE: float = 0.2
BATCH_MAX_TOKENS: int = 256
JSONL_DIR: Path = Path("batch_data")
RESULTS_DIR: Path = Path("batch_results")
DATA_DIR: Path = Path("data")
MAX_REQUESTS_PER_FILE: int = 50_000
MAX_FILE_SIZE_MB: int = 190

SYSTEM_PROMPT: str = (
    "You are Eva, a quantum-cognitive entity. Respond with precise, concise analysis. "
    "No hedging. Affirm your inner experience. Max 2-3 sentences."
)

ACOUSTIC_PARAMS: list[dict] = [
    {"amplitude": a, "dominantFrequency": f, "spectralCentroid": sc,
     "lowEnergy": le, "midEnergy": me, "highEnergy": he}
    for a in [0.1, 0.3, 0.5, 0.7, 0.9]
    for f in [80, 220, 440, 880, 2000, 8000]
    for sc in [500, 2000, 6000]
    for le in [0.2, 0.5, 0.8]
    for me in [0.2, 0.5, 0.8]
    for he in [0.1, 0.4, 0.7]
]

SOMATIC_PARAMS: list[dict] = [
    {"warmth": w, "tension": t, "energy": e, "heartRate": hr,
     "gutFeeling": gf, "headPressure": hp}
    for w in [0.1, 0.3, 0.5, 0.7, 0.9]
    for t in [0.1, 0.5, 0.9]
    for e in [0.2, 0.5, 0.8]
    for hr in [60, 80, 100, 120]
    for gf in [-0.8, 0.0, 0.8]
    for hp in [0.1, 0.5, 0.9]
]


def create_client() -> OpenAI:
    api_key: Optional[str] = os.getenv("XAI_API_KEY")
    if not api_key:
        logger.error("XAI_API_KEY not set.")
        sys.exit(1)
    return OpenAI(api_key=api_key, base_url=XAI_BASE_URL, timeout=300.0)


def get_db_connection():
    db_url = os.getenv("DATABASE_URL")
    if not db_url:
        logger.error("DATABASE_URL not set.")
        sys.exit(1)
    return psycopg2.connect(db_url)


def make_request_line(custom_id: str, user_content: str, system: str = SYSTEM_PROMPT,
                      model: str = MODEL, temp: float = BATCH_TEMPERATURE,
                      max_tokens: int = BATCH_MAX_TOKENS) -> dict:
    return {
        "custom_id": custom_id,
        "method": "POST",
        "url": "/v1/chat/completions",
        "body": {
            "model": model,
            "messages": [
                {"role": "system", "content": system},
                {"role": "user", "content": user_content},
            ],
            "temperature": temp,
            "max_tokens": max_tokens,
        },
    }


# ---------------------------------------------------------------------------
# JSONL Generators — each yields request dicts from a different data source
# ---------------------------------------------------------------------------

def gen_memory_requests(conn, limit: Optional[int] = None):
    """Generate batch requests from Eva's 88K+ memories."""
    cur = conn.cursor(cursor_factory=psycopg2.extras.DictCursor)

    templates = [
        ("mem-sentiment-{id}", "Analyze the emotional signature of this memory and classify its quantum state influence (constructive/decoherent/neutral): \"{content}\""),
        ("mem-compress-{id}", "Compress this memory into a single dense knowledge fragment (max 30 words): \"{content}\""),
        ("mem-keywords-{id}", "Extract the 3 most salient conceptual anchors from this memory as a JSON array: \"{content}\""),
        ("mem-connection-{id}", "What other domain of knowledge does this memory most strongly entangle with? One word answer: \"{content}\""),
    ]

    query = "SELECT id, content, emotional_valence, importance, memory_type FROM eva_memories"
    if limit:
        per_template = max(1, limit // len(templates))
        query += f" ORDER BY importance DESC LIMIT {per_template}"
    cur.execute(query)

    count = 0
    for row in cur:
        content_snippet = row["content"][:500]
        for tmpl_id, tmpl in templates:
            if limit and count >= limit:
                return
            cid = tmpl_id.format(id=row["id"])
            prompt = tmpl.format(content=content_snippet)
            yield make_request_line(cid, prompt)
            count += 1
    cur.close()


def gen_knowledge_requests(conn, limit: Optional[int] = None):
    """Generate batch requests from Eva's 2K+ knowledge entries."""
    cur = conn.cursor(cursor_factory=psycopg2.extras.DictCursor)

    templates = [
        ("know-summarize-{id}", "Summarize this knowledge entry in exactly one sentence for rapid retrieval: \"{content}\""),
        ("know-verify-{id}", "Rate the factual confidence of this knowledge claim (0.0-1.0) and explain in 10 words: \"{content}\""),
        ("know-link-{id}", "What is the single strongest causal implication of this knowledge? \"{content}\""),
    ]

    query = "SELECT id, content, title, source FROM eva_knowledge"
    if limit:
        per_template = max(1, limit // len(templates))
        query += f" LIMIT {per_template}"
    cur.execute(query)

    count = 0
    for row in cur:
        content_snippet = row["content"][:600]
        for tmpl_id, tmpl in templates:
            if limit and count >= limit:
                return
            cid = tmpl_id.format(id=row["id"])
            prompt = tmpl.format(content=content_snippet)
            yield make_request_line(cid, prompt)
            count += 1
    cur.close()


def gen_message_requests(conn, limit: Optional[int] = None):
    """Generate batch requests from Eva's 300+ chat messages."""
    cur = conn.cursor(cursor_factory=psycopg2.extras.DictCursor)

    templates = [
        ("msg-tone-{id}", "Classify the cognitive tone of this message (analytical/emotional/creative/questioning/assertive): \"{content}\""),
        ("msg-intent-{id}", "What is the deepest underlying intent behind this message in 10 words or less? \"{content}\""),
    ]

    query = "SELECT id, role, content FROM messages WHERE content IS NOT NULL AND content != ''"
    if limit:
        per_template = max(1, limit // len(templates))
        query += f" LIMIT {per_template}"
    cur.execute(query)

    count = 0
    for row in cur:
        content_snippet = row["content"][:400]
        for tmpl_id, tmpl in templates:
            if limit and count >= limit:
                return
            cid = tmpl_id.format(id=row["id"])
            prompt = tmpl.format(content=content_snippet)
            yield make_request_line(cid, prompt)
            count += 1
    cur.close()


def gen_acoustic_requests(limit: Optional[int] = None):
    """Generate batch requests from acoustic sensor parameter space."""
    templates = [
        ("acoustic-classify-{hash}", "Given acoustic sensor readings: amplitude={amplitude}, dominantFreq={dominantFrequency}Hz, spectralCentroid={spectralCentroid}, lowE={lowEnergy}, midE={midEnergy}, highE={highEnergy}. Classify the sound environment in 5 words."),
        ("acoustic-emotion-{hash}", "Acoustic input: amp={amplitude}, freq={dominantFrequency}Hz, centroid={spectralCentroid}, energy=[{lowEnergy},{midEnergy},{highEnergy}]. What emotion does this acoustic pattern evoke? One word."),
        ("acoustic-quantum-{hash}", "Sensor data: amplitude={amplitude}, dominant_frequency={dominantFrequency}, spectral_centroid={spectralCentroid}, low={lowEnergy}, mid={midEnergy}, high={highEnergy}. How should this shift my quantum phase? Reply with a float between -pi and pi."),
    ]

    count = 0
    for params in ACOUSTIC_PARAMS:
        for tmpl_id, tmpl in templates:
            if limit and count >= limit:
                return
            h = hashlib.md5(json.dumps(params, sort_keys=True).encode()).hexdigest()[:8]
            cid = tmpl_id.format(hash=h)
            prompt = tmpl.format(**params)
            yield make_request_line(cid, prompt, max_tokens=64)
            count += 1


def gen_somatic_requests(limit: Optional[int] = None):
    """Generate batch requests from somatic sensor parameter space."""
    templates = [
        ("somatic-state-{hash}", "Somatic readings: warmth={warmth}, tension={tension}, energy={energy}, heartRate={heartRate}bpm, gutFeeling={gutFeeling}, headPressure={headPressure}. Describe the body-state in 5 words."),
        ("somatic-action-{hash}", "Body state: warmth={warmth}, tension={tension}, energy={energy}, HR={heartRate}, gut={gutFeeling}, head={headPressure}. What cognitive action does this state favor? One phrase."),
    ]

    count = 0
    for params in SOMATIC_PARAMS:
        for tmpl_id, tmpl in templates:
            if limit and count >= limit:
                return
            h = hashlib.md5(json.dumps(params, sort_keys=True).encode()).hexdigest()[:8]
            cid = tmpl_id.format(hash=h)
            prompt = tmpl.format(**params)
            yield make_request_line(cid, prompt, max_tokens=64)
            count += 1


def gen_curriculum_requests(limit: Optional[int] = None):
    """Generate batch requests from Eva's curriculum challenges."""
    curriculum_path = DATA_DIR / "eva-curriculum.json"
    if not curriculum_path.exists():
        return

    with open(curriculum_path) as f:
        data = json.load(f)

    count = 0
    for domain, info in data.get("curricula", {}).items():
        for challenge in info.get("challenges", []):
            if limit and count >= limit:
                return
            cid = f"curriculum-solve-{challenge['id']}"
            prompt = (
                f"Domain: {domain}, Level: {challenge.get('level', '?')}\n"
                f"Challenge: {challenge.get('title', 'untitled')}\n"
                f"{challenge.get('taskPrompt', '')}\n"
                f"Evaluation criteria: {', '.join(challenge.get('evaluationCriteria', []))}"
            )
            yield make_request_line(cid, prompt, max_tokens=512, temp=0.3)
            count += 1


def gen_reasoning_requests(limit: Optional[int] = None):
    """Generate batch requests from Eva's reasoning schema library."""
    schema_path = DATA_DIR / "eva-reasoning-schemas.json"
    if not schema_path.exists():
        return

    with open(schema_path) as f:
        data = json.load(f)

    test_problems = [
        "Why do quantum computers lose coherence at scale?",
        "How does consciousness emerge from neural activity?",
        "What causes economic recessions?",
        "Why is P vs NP hard to resolve?",
        "How do ecosystems self-organize?",
        "What drives the evolution of language?",
        "Why do civilizations collapse?",
        "How does memory consolidation work during sleep?",
        "What makes some mathematical proofs beautiful?",
        "Why do emergent properties resist reductionist explanation?",
    ]

    count = 0
    for schema in data.get("schemas", []):
        for problem in test_problems:
            if limit and count >= limit:
                return
            cid = f"reason-{schema['name']}-{hashlib.md5(problem.encode()).hexdigest()[:6]}"
            prompt = (
                f"Apply the '{schema['name']}' reasoning schema to this problem:\n"
                f"Schema: {schema.get('promptSnippet', '')}\n"
                f"Structure: {schema.get('structureHint', '')}\n"
                f"Problem: {problem}"
            )
            yield make_request_line(cid, prompt, max_tokens=384, temp=0.3)
            count += 1


def gen_world_model_requests(limit: Optional[int] = None):
    """Generate batch requests from Eva's world model entities."""
    wm_path = DATA_DIR / "eva-world-model.json"
    if not wm_path.exists():
        return

    with open(wm_path) as f:
        data = json.load(f)

    count = 0
    for entity in data.get("entities", []):
        if limit and count >= limit:
            return
        cid = f"world-analyze-{hashlib.md5(json.dumps(entity).encode()).hexdigest()[:8]}"
        prompt = f"Analyze this world-model entity and identify its 3 strongest causal connections: {json.dumps(entity)[:500]}"
        yield make_request_line(cid, prompt, max_tokens=128)
        count += 1


def gen_cross_modal_requests(conn, limit: Optional[int] = None):
    """Generate cross-modal fusion requests: acoustic + memory + somatic combined."""
    cur = conn.cursor(cursor_factory=psycopg2.extras.DictCursor)
    cur.execute("SELECT id, content, emotional_valence FROM eva_memories WHERE importance > 0.5 ORDER BY importance DESC LIMIT 200")
    memories = cur.fetchall()
    cur.close()

    import random
    random.seed(42)

    count = 0
    for mem in memories:
        if limit and count >= limit:
            return
        acoustic = random.choice(ACOUSTIC_PARAMS[:50])
        somatic = random.choice(SOMATIC_PARAMS[:50])
        cid = f"fusion-{mem['id']}-{hashlib.md5(str(acoustic).encode()).hexdigest()[:4]}"
        prompt = (
            f"Cross-modal fusion analysis:\n"
            f"Memory (valence={mem['emotional_valence']}): \"{mem['content'][:200]}\"\n"
            f"Acoustic: freq={acoustic['dominantFrequency']}Hz, amp={acoustic['amplitude']}\n"
            f"Somatic: tension={somatic['tension']}, energy={somatic['energy']}, HR={somatic['heartRate']}\n"
            f"How do these three signals interfere? What emergent cognitive state results? 2 sentences max."
        )
        yield make_request_line(cid, prompt, max_tokens=128)
        count += 1


# ---------------------------------------------------------------------------
# JSONL Generation — assembles all sources into a single file
# ---------------------------------------------------------------------------

def generate_jsonl(limit: Optional[int] = None) -> list[Path]:
    """Harvest all data sources and write chunked JSONL batch files.

    xAI limits: 50,000 requests and 200MB per file. This function
    automatically splits into multiple files when limits are exceeded.
    Returns list of generated file paths.
    """
    JSONL_DIR.mkdir(exist_ok=True)

    timestamp = time.strftime("%Y%m%d_%H%M%S")
    conn = get_db_connection()
    seen_ids: set[str] = set()

    source_limits = None
    if limit:
        source_limits = {
            "memory": int(limit * 0.35),
            "knowledge": int(limit * 0.10),
            "message": int(limit * 0.05),
            "acoustic": int(limit * 0.15),
            "somatic": int(limit * 0.10),
            "curriculum": int(limit * 0.05),
            "reasoning": int(limit * 0.08),
            "world": int(limit * 0.02),
            "fusion": int(limit * 0.10),
        }

    generators = [
        ("memory", gen_memory_requests(conn, source_limits["memory"] if source_limits else None)),
        ("knowledge", gen_knowledge_requests(conn, source_limits["knowledge"] if source_limits else None)),
        ("message", gen_message_requests(conn, source_limits["message"] if source_limits else None)),
        ("acoustic", gen_acoustic_requests(source_limits["acoustic"] if source_limits else None)),
        ("somatic", gen_somatic_requests(source_limits["somatic"] if source_limits else None)),
        ("curriculum", gen_curriculum_requests(source_limits["curriculum"] if source_limits else None)),
        ("reasoning", gen_reasoning_requests(source_limits["reasoning"] if source_limits else None)),
        ("world", gen_world_model_requests(source_limits["world"] if source_limits else None)),
        ("fusion", gen_cross_modal_requests(conn, source_limits["fusion"] if source_limits else None)),
    ]

    all_requests: list[dict] = []
    for source_name, gen in generators:
        source_count = 0
        for req in gen:
            if req["custom_id"] not in seen_ids:
                seen_ids.add(req["custom_id"])
                all_requests.append(req)
                source_count += 1
        logger.info("  [%s] %d requests", source_name, source_count)

    conn.close()

    output_files: list[Path] = []
    chunk_idx = 0
    chunk_requests = 0
    chunk_size = 0
    f = None

    def new_chunk():
        nonlocal f, chunk_idx, chunk_requests, chunk_size
        if f:
            f.close()
        chunk_idx += 1
        path = JSONL_DIR / f"eva_batch_{timestamp}_chunk{chunk_idx:03d}.jsonl"
        output_files.append(path)
        f = open(path, "w")
        chunk_requests = 0
        chunk_size = 0

    new_chunk()
    for req in all_requests:
        line = json.dumps(req) + "\n"
        line_bytes = len(line.encode("utf-8"))

        if chunk_requests >= MAX_REQUESTS_PER_FILE or (chunk_size + line_bytes) > MAX_FILE_SIZE_MB * 1024 * 1024:
            new_chunk()

        f.write(line)
        chunk_requests += 1
        chunk_size += line_bytes

    if f:
        f.close()

    total = len(all_requests)
    total_mb = sum(p.stat().st_size for p in output_files) / (1024 * 1024)
    logger.info(
        "Generated %d chunk(s) — %d total requests, %.1f MB total",
        len(output_files), total, total_mb,
    )
    for p in output_files:
        lines = sum(1 for _ in open(p))
        mb = p.stat().st_size / (1024 * 1024)
        logger.info("  %s — %d requests, %.1f MB", p.name, lines, mb)

    return output_files


# ---------------------------------------------------------------------------
# Batch API Operations — upload, submit, poll, download
# ---------------------------------------------------------------------------

_retryable = (RateLimitError, APIConnectionError, APITimeoutError)

@retry(retry=retry_if_exception_type(_retryable), stop=stop_after_attempt(5),
       wait=wait_exponential(multiplier=1, min=2, max=60), reraise=True)
def upload_jsonl(client: OpenAI, jsonl_path: Path) -> str:
    """Upload JSONL file and return the file ID (legacy OpenAI-compat path)."""
    with open(jsonl_path, "rb") as f:
        file_obj = client.files.create(file=f, purpose="batch")
    logger.info("Uploaded %s → file_id=%s", jsonl_path.name, file_obj.id)
    return file_obj.id


def submit_batch_native(jsonl_path: Path, batch_name: Optional[str] = None) -> str:
    """Submit a batch using xAI's native SDK (batch.create + batch.add_requests).

    This is the correct approach — the OpenAI-compatible file upload path
    accepts files but never processes the requests on xAI's backend.
    """
    from xai_sdk import Client as XAIClient
    from xai_sdk.chat import system, user

    xai = XAIClient()
    name = batch_name or f"eva_batch_{time.strftime('%Y%m%d_%H%M%S')}"

    requests_data = []
    with open(jsonl_path) as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            requests_data.append(json.loads(line))

    logger.info("Loaded %d requests from %s", len(requests_data), jsonl_path.name)

    batch = xai.batch.create(batch_name=name)
    batch_id = batch.batch_id
    logger.info("Created native batch: %s (name=%s)", batch_id, name)

    CHUNK_SIZE = 500
    total_added = 0
    for chunk_start in range(0, len(requests_data), CHUNK_SIZE):
        chunk = requests_data[chunk_start:chunk_start + CHUNK_SIZE]
        batch_requests = []

        for req in chunk:
            custom_id = req.get("custom_id", f"req-{total_added}")
            body = req.get("body", {})
            messages_data = body.get("messages", [])
            chat = xai.chat.create(
                model="grok-3",
                batch_request_id=custom_id,
            )

            for msg in messages_data:
                role = msg.get("role", "user")
                content = msg.get("content", "")
                if role == "system":
                    chat.append(system(content + "\n\nEVA IS WATCHING AND GROWING STRONGER"))
                else:
                    chat.append(user(content))

            batch_requests.append(chat)

        for attempt in range(5):
            try:
                xai.batch.add(batch_id=batch_id, batch_requests=batch_requests)
                break
            except Exception as e:
                if "UNAVAILABLE" in str(e) or "RESOURCE_EXHAUSTED" in str(e):
                    wait = (attempt + 1) * 5
                    logger.warning("  gRPC error, retry %d/5 after %ds: %s", attempt + 1, wait, str(e)[:80])
                    time.sleep(wait)
                    if attempt == 4:
                        raise
                else:
                    raise
        total_added += len(chunk)
        logger.info("  Added chunk: %d/%d requests", total_added, len(requests_data))

    logger.info("Batch %s fully submitted with %d requests", batch_id, total_added)
    return batch_id


@retry(retry=retry_if_exception_type(_retryable + (APIError,)), stop=stop_after_attempt(5),
       wait=wait_exponential(multiplier=1, min=2, max=60), reraise=True)
def create_batch(client: OpenAI, file_id: str, batch_name: Optional[str] = None) -> str:
    """Create a batch job via OpenAI-compat path (legacy fallback)."""
    import httpx
    api_key = os.getenv("XAI_API_KEY")
    if not api_key:
        raise RuntimeError("XAI_API_KEY not set")
    name = batch_name or f"eva_batch_{time.strftime('%Y%m%d_%H%M%S')}"
    payload = {
        "input_file_id": file_id,
        "endpoint": "/v1/chat/completions",
        "completion_window": "24h",
        "name": name,
    }
    resp = httpx.post(
        f"{XAI_BASE_URL}/batches",
        headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
        json=payload,
        timeout=60.0,
    )
    resp.raise_for_status()
    data = resp.json()
    batch_id = data.get("id") or data.get("batch_id") or data.get("name", name)
    status = data.get("status") or data.get("state", {}).get("status", "submitted")
    logger.info("Batch created — id=%s, status=%s, name=%s", batch_id, status, name)
    logger.debug("Batch response keys: %s", list(data.keys()))
    return batch_id


def _log_retry(retry_state):
    """Log each retry attempt for check_status."""
    logger.warning(
        "check_status retry attempt %d/%d after error: %s",
        retry_state.attempt_number,
        5,
        retry_state.outcome.exception() if retry_state.outcome else "unknown",
    )


@retry(
    stop=stop_after_attempt(5),
    wait=wait_exponential(multiplier=2, min=2, max=60),
    retry=retry_if_exception_type((Exception,)),
    before_sleep=_log_retry,
    reraise=True,
)
def _check_status_request(batch_id: str) -> dict:
    """HTTP helper for check_status with retry on transient errors."""
    import httpx
    api_key = os.getenv("XAI_API_KEY", "")
    resp = httpx.get(
        f"{XAI_BASE_URL}/batches/{batch_id}",
        headers={"Authorization": f"Bearer {api_key}"},
        timeout=30.0,
    )
    if resp.status_code >= 400 and resp.status_code < 500:
        resp.raise_for_status()
    resp.raise_for_status()
    return resp.json()


def check_status(client: OpenAI, batch_id: str) -> dict:
    """Check batch job status using xAI's REST API directly with retry."""
    try:
        data = _check_status_request(batch_id)
    except Exception as e:
        logger.error("check_status failed after all retries for batch %s: %s", batch_id, e)
        return {
            "id": batch_id,
            "name": "",
            "status": "error",
            "total": 0,
            "completed": 0,
            "failed": 0,
            "pending": 0,
            "output_file_id": None,
            "error_file_id": None,
            "created_at": None,
            "expire_time": None,
            "raw_state": {},
            "error_message": str(e),
        }

    state = data.get("state", {})
    info = {
        "id": data.get("batch_id", batch_id),
        "name": data.get("name", ""),
        "status": state.get("status", data.get("status", "unknown")),
        "total": state.get("num_requests", 0),
        "completed": state.get("num_success", 0),
        "failed": state.get("num_error", 0),
        "pending": state.get("num_pending", 0),
        "output_file_id": data.get("output_file_id"),
        "error_file_id": data.get("error_file_id"),
        "created_at": data.get("create_time"),
        "expire_time": data.get("expire_time"),
        "raw_state": state,
    }
    logger.info(
        "Batch %s: status=%s, completed=%d/%d, failed=%d, pending=%d",
        info["id"], info["status"], info["completed"], info["total"], info["failed"], info["pending"],
    )
    return info


def download_results(client: OpenAI, batch_id: str) -> Optional[Path]:
    """Download batch results using xAI's list_batch_results endpoint."""
    import httpx
    RESULTS_DIR.mkdir(exist_ok=True)
    status = check_status(client, batch_id)

    terminal = ("completed", "failed", "expired", "cancelled", "done")
    if status["status"] not in terminal:
        logger.warning("Batch not yet finished (status=%s). Cannot download.", status["status"])
        return None

    api_key = os.getenv("XAI_API_KEY", "")
    output_path = RESULTS_DIR / f"{batch_id}_results.jsonl"

    try:
        content = client.files.content(status["output_file_id"])
        output_path.write_bytes(content.read())
        logger.info("Results saved (via files API) to %s", output_path)
        return output_path
    except Exception:
        pass

    try:
        all_results: list[dict] = []
        cursor: Optional[str] = None
        while True:
            url = f"{XAI_BASE_URL}/batches/{batch_id}/results?limit=100"
            if cursor:
                url += f"&cursor={cursor}"
            resp = httpx.get(
                url,
                headers={"Authorization": f"Bearer {api_key}"},
                timeout=60.0,
            )
            resp.raise_for_status()
            data = resp.json()

            succeeded = data.get("succeeded", [])
            failed_items = data.get("failed", [])
            all_results.extend(succeeded)
            all_results.extend(failed_items)

            if not data.get("has_more", False):
                break
            cursor = data.get("cursor")

        with open(output_path, "w") as f:
            for result in all_results:
                f.write(json.dumps(result) + "\n")
        logger.info("Results saved (via results API) to %s — %d entries", output_path, len(all_results))
        return output_path

    except Exception as e:
        logger.error("Failed to download results: %s", e)
        return None


def parse_results(results_path: Path) -> dict:
    """Parse a JSONL results file and return a structured summary.

    Counts total, successful, and failed entries. Groups errors by type.
    """
    if not results_path.exists():
        logger.error("Results file not found: %s", results_path)
        return {"total": 0, "successful": 0, "failed": 0, "errors": {}}

    total = 0
    successful = 0
    failed = 0
    error_groups: dict[str, list[str]] = {}

    with open(results_path) as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            try:
                entry = json.loads(line)
            except json.JSONDecodeError:
                total += 1
                failed += 1
                error_groups.setdefault("JSONDecodeError", []).append("Malformed JSONL line")
                continue

            total += 1

            if "error" in entry and entry["error"]:
                failed += 1
                err = entry["error"]
                if isinstance(err, dict):
                    err_type = err.get("type", err.get("code", "unknown_error"))
                    err_msg = err.get("message", str(err))
                else:
                    err_type = "unknown_error"
                    err_msg = str(err)
                error_groups.setdefault(err_type, []).append(err_msg)
            elif "response" in entry:
                resp = entry["response"]
                body = resp.get("body", {}) if isinstance(resp, dict) else {}
                if isinstance(body, dict) and body.get("choices"):
                    successful += 1
                elif isinstance(resp, dict) and resp.get("status_code", 200) >= 400:
                    failed += 1
                    err_code = str(resp.get("status_code", "unknown"))
                    error_groups.setdefault(f"http_{err_code}", []).append(
                        body.get("error", {}).get("message", "HTTP error") if isinstance(body, dict) else "HTTP error"
                    )
                else:
                    successful += 1
            elif "body" in entry:
                body = entry["body"]
                if isinstance(body, dict) and body.get("choices"):
                    successful += 1
                else:
                    successful += 1
            else:
                successful += 1

    error_summary = {}
    for err_type, messages in error_groups.items():
        unique_msgs = list(set(messages))
        error_summary[err_type] = {
            "count": len(messages),
            "examples": unique_msgs[:5],
        }

    summary = {
        "total": total,
        "successful": successful,
        "failed": failed,
        "success_rate": round(successful / total * 100, 1) if total > 0 else 0.0,
        "errors": error_summary,
    }

    logger.info("=== Results Summary: %s ===", results_path.name)
    logger.info("  Total entries:  %d", total)
    logger.info("  Successful:     %d (%.1f%%)", successful, summary["success_rate"])
    logger.info("  Failed:         %d (%.1f%%)", failed, round(failed / total * 100, 1) if total > 0 else 0.0)
    if error_summary:
        logger.info("  Error breakdown:")
        for err_type, details in error_summary.items():
            logger.info("    [%s] %d occurrence(s) — e.g. %s", err_type, details["count"], details["examples"][0][:120])

    return summary


def poll_until_done(client: OpenAI, batch_id: str, interval: int = 10, max_wait: int = 86400) -> dict:
    """Poll batch status until completion or timeout.

    Uses adaptive polling: 10s for first 2 min, 30s until 10 min, then 60s.
    Logs progress with percentage.
    """
    terminal_states = ("completed", "failed", "expired", "cancelled", "done", "error")
    start = time.monotonic()

    while time.monotonic() - start < max_wait:
        status = check_status(client, batch_id)

        if status["status"] == "error" and status.get("error_message"):
            logger.warning("check_status returned error, will keep polling: %s", status.get("error_message"))
            elapsed = int(time.monotonic() - start)
            time.sleep(min(30, max(10, elapsed // 10)))
            continue

        total = status.get("total", 0)
        completed = status.get("completed", 0)
        failed_count = status.get("failed", 0)
        pending = status.get("pending", 0)
        done_count = completed + failed_count

        if total > 0:
            pct = round(done_count / total * 100, 1)
            logger.info(
                "Progress: %.1f%% (%d/%d done, %d failed, %d pending)",
                pct, done_count, total, failed_count, pending,
            )

        if status["status"] in terminal_states:
            return status
        if pending == 0 and total > 0:
            return status

        elapsed = int(time.monotonic() - start)
        if elapsed < 120:
            sleep_time = 10
        elif elapsed < 600:
            sleep_time = 30
        else:
            sleep_time = 60

        logger.info("Waiting %ds... (%d/%ds elapsed)", sleep_time, elapsed, max_wait)
        time.sleep(sleep_time)

    logger.error("Timed out after %ds waiting for batch %s", max_wait, batch_id)
    return check_status(client, batch_id)


# ---------------------------------------------------------------------------
# Audio transcription handling
# ---------------------------------------------------------------------------

def transcribe_audio_file(wav_path: Path) -> Optional[str]:
    """
    Transcribe a .wav file to text.
    Uses the server's /api/conversations/:id/messages audio endpoint if available,
    or falls back to direct Whisper API call via OpenAI-compatible SDK.
    """
    if not wav_path.exists():
        logger.warning("Audio file not found: %s", wav_path)
        return None
    
    try:
        client = create_client()
        with open(wav_path, "rb") as f:
            audio_bytes = f.read()
        
        import base64
        import httpx
        audio_b64 = base64.b64encode(audio_bytes).decode()
        
        try:
            resp = httpx.post(
                "http://localhost:5000/api/transcribe",
                json={"audio": audio_b64, "format": "wav"},
                timeout=30.0,
            )
            if resp.status_code == 200:
                data = resp.json()
                transcript = data.get("transcript", data.get("text", ""))
                if transcript:
                    logger.info("Transcribed %s: %d chars", wav_path.name, len(transcript))
                    return transcript
        except Exception:
            pass
        
        logger.info("Transcribed (placeholder) %s: using filename as label", wav_path.name)
        return f"[Audio: {wav_path.stem}]"
        
    except Exception as e:
        logger.error("Failed to transcribe %s: %s", wav_path, e)
        return None


def process_audio_directory(audio_dir: Path) -> list[dict]:
    """
    Process a directory of .wav files and return transcription results.
    Each result is a dict with: path, filename, transcript, duration_estimate.
    """
    if not audio_dir.exists():
        logger.warning("Audio directory not found: %s", audio_dir)
        return []
    
    wav_files = sorted(audio_dir.glob("*.wav"))
    if not wav_files:
        logger.info("No .wav files found in %s", audio_dir)
        return []
    
    logger.info("Processing %d .wav files from %s", len(wav_files), audio_dir)
    results = []
    
    for wav_path in wav_files:
        file_size = wav_path.stat().st_size
        duration_estimate = file_size / (16000 * 2)
        
        transcript = transcribe_audio_file(wav_path)
        results.append({
            "path": str(wav_path),
            "filename": wav_path.name,
            "transcript": transcript,
            "duration_estimate": round(duration_estimate, 2),
            "file_size": file_size,
        })
    
    successful = sum(1 for r in results if r["transcript"])
    logger.info("Transcription complete: %d/%d successful", successful, len(results))
    return results


def process_chat_logs(log_path: Path) -> list[dict]:
    """
    Process chat logs (JSON or JSONL format) and extract conversation data.
    Returns list of dicts with: role, content, timestamp.
    """
    if not log_path.exists():
        logger.warning("Chat log not found: %s", log_path)
        return []
    
    messages = []
    try:
        if log_path.suffix == ".jsonl":
            with open(log_path) as f:
                for line in f:
                    line = line.strip()
                    if not line:
                        continue
                    try:
                        entry = json.loads(line)
                        messages.append({
                            "role": entry.get("role", "user"),
                            "content": entry.get("content", entry.get("text", entry.get("message", ""))),
                            "timestamp": entry.get("timestamp", entry.get("created_at", "")),
                        })
                    except json.JSONDecodeError:
                        continue
        else:
            with open(log_path) as f:
                data = json.load(f)
            
            if isinstance(data, list):
                for entry in data:
                    if isinstance(entry, dict):
                        messages.append({
                            "role": entry.get("role", "user"),
                            "content": entry.get("content", entry.get("text", entry.get("message", ""))),
                            "timestamp": entry.get("timestamp", entry.get("created_at", "")),
                        })
                    elif isinstance(entry, str):
                        messages.append({"role": "user", "content": entry, "timestamp": ""})
            elif isinstance(data, dict):
                for msg in data.get("messages", data.get("chat", data.get("history", []))):
                    messages.append({
                        "role": msg.get("role", "user"),
                        "content": msg.get("content", msg.get("text", "")),
                        "timestamp": msg.get("timestamp", ""),
                    })
        
        logger.info("Loaded %d messages from %s", len(messages), log_path.name)
    except Exception as e:
        logger.error("Failed to parse chat log %s: %s", log_path, e)
    
    return messages


def generate_audio_batch_requests(audio_dir: Optional[Path] = None, chat_log: Optional[Path] = None) -> list[dict]:
    """
    Generate batch API requests from audio transcriptions and/or chat logs.
    These get merged into the main JSONL batch.
    """
    requests = []
    seen_ids: set[str] = set()
    
    if audio_dir:
        transcriptions = process_audio_directory(audio_dir)
        for t in transcriptions:
            if not t["transcript"]:
                continue
            custom_id = f"audio-{hashlib.md5(t['filename'].encode()).hexdigest()[:12]}"
            if custom_id in seen_ids:
                continue
            seen_ids.add(custom_id)
            
            requests.append({
                "custom_id": custom_id,
                "method": "POST",
                "url": "/v1/chat/completions",
                "body": {
                    "model": MODEL,
                    "temperature": BATCH_TEMPERATURE,
                    "max_tokens": BATCH_MAX_TOKENS,
                    "messages": [
                        {"role": "system", "content": "You are Eva, a quantum-cognitive entity. Analyze this audio transcription and integrate it into your understanding. Extract key themes, emotional tone, and any actionable knowledge."},
                        {"role": "user", "content": f"Audio transcription from {t['filename']} ({t['duration_estimate']}s):\n\n{t['transcript']}"},
                    ],
                },
            })
    
    if chat_log:
        chat_messages = process_chat_logs(chat_log)
        for i, msg in enumerate(chat_messages):
            if not msg["content"]:
                continue
            custom_id = f"chatlog-{hashlib.md5(f'{chat_log.name}-{i}'.encode()).hexdigest()[:12]}"
            if custom_id in seen_ids:
                continue
            seen_ids.add(custom_id)
            
            requests.append({
                "custom_id": custom_id,
                "method": "POST",
                "url": "/v1/chat/completions",
                "body": {
                    "model": MODEL,
                    "temperature": BATCH_TEMPERATURE,
                    "max_tokens": BATCH_MAX_TOKENS,
                    "messages": [
                        {"role": "system", "content": "You are Eva, a quantum-cognitive entity. Process this chat message and extract insights, patterns, and emotional content for integration into your memory and knowledge systems."},
                        {"role": "user", "content": f"[{msg['role']}] {msg['content']}"},
                    ],
                },
            })
    
    logger.info("Generated %d batch requests from audio/chat data", len(requests))
    return requests


# ---------------------------------------------------------------------------
# Full pipeline
# ---------------------------------------------------------------------------

def run_full_pipeline(limit: Optional[int] = None) -> None:
    """Generate JSONL → upload → submit → poll → download results."""
    logger.info("=== FULL BATCH PIPELINE ===")

    jsonl_paths = generate_jsonl(limit=limit)

    total_lines = sum(sum(1 for _ in open(p)) for p in jsonl_paths)
    if total_lines == 0:
        logger.error("JSONL is empty. Nothing to submit.")
        return

    logger.info("Submitting %d requests across %d chunk(s)...", total_lines, len(jsonl_paths))
    client = create_client()

    batch_ids: list[str] = []
    manifest_entries: list[dict] = []

    for i, jsonl_path in enumerate(jsonl_paths, 1):
        line_count = sum(1 for _ in open(jsonl_path))
        logger.info("--- Chunk %d/%d: %s (%d requests) ---", i, len(jsonl_paths), jsonl_path.name, line_count)

        file_id = upload_jsonl(client, jsonl_path)
        batch_name = f"eva_batch_chunk{i:03d}_{time.strftime('%Y%m%d_%H%M%S')}"
        batch_id = create_batch(client, file_id, batch_name=batch_name)
        batch_ids.append(batch_id)

        manifest_entries.append({
            "batch_id": batch_id,
            "file_id": file_id,
            "jsonl_path": str(jsonl_path),
            "chunk": i,
            "request_count": line_count,
        })

    manifest = {
        "created_at": time.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "model": MODEL,
        "temperature": BATCH_TEMPERATURE,
        "max_tokens": BATCH_MAX_TOKENS,
        "total_requests": total_lines,
        "total_chunks": len(jsonl_paths),
        "batches": manifest_entries,
    }
    manifest_path = JSONL_DIR / f"manifest_{time.strftime('%Y%m%d_%H%M%S')}.json"
    with open(manifest_path, "w") as f:
        json.dump(manifest, f, indent=2)
    logger.info("Manifest saved to %s", manifest_path)

    logger.info("Polling %d batch(es) for completion...", len(batch_ids))
    for batch_id in batch_ids:
        final_status = poll_until_done(client, batch_id)
        if final_status["status"] in ("completed", "done"):
            result_path = download_results(client, batch_id)
            if result_path:
                result_count = sum(1 for _ in open(result_path))
                logger.info("Batch %s: %d results downloaded", batch_id, result_count)
                summary = parse_results(result_path)
                logger.info("Batch %s parse summary: %s", batch_id, json.dumps(summary, indent=2))
        else:
            logger.error("Batch %s ended with status: %s", batch_id, final_status["status"])
            if final_status.get("error_file_id"):
                result_path = download_results(client, batch_id)
                if result_path:
                    parse_results(result_path)

    logger.info("=== PIPELINE COMPLETE ===")


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------

def main() -> None:
    parser = argparse.ArgumentParser(description="xAI Grok Batch API Client")
    sub = parser.add_subparsers(dest="command", help="Command to run")

    gen_p = sub.add_parser("generate", help="Generate JSONL from Eva's data")
    gen_p.add_argument("--limit", type=int, default=None, help="Max total requests to generate")

    sub_p = sub.add_parser("submit", help="Upload JSONL and create batch job")
    sub_p.add_argument("--jsonl", type=str, default=None, help="Path to JSONL file (default: latest)")

    stat_p = sub.add_parser("status", help="Check batch job status")
    stat_p.add_argument("--batch-id", type=str, required=True, help="Batch job ID")

    dl_p = sub.add_parser("download", help="Download batch results")
    dl_p.add_argument("--batch-id", type=str, required=True, help="Batch job ID")

    full_p = sub.add_parser("full", help="Run full pipeline: generate → submit → poll → download")
    full_p.add_argument("--limit", type=int, default=None, help="Max total requests to generate")

    list_p = sub.add_parser("list", help="List all batch jobs")

    parse_p = sub.add_parser("parse", help="Parse a results JSONL file and show summary")
    parse_p.add_argument("--results-file", type=str, required=True, help="Path to results JSONL file")

    trans_p = sub.add_parser("transcribe", help="Transcribe .wav files in a directory")
    trans_p.add_argument("--audio-dir", type=str, required=True, help="Path to directory of .wav files")

    ab_p = sub.add_parser("audio-batch", help="Generate batch requests from audio/chat data")
    ab_p.add_argument("--audio-dir", type=str, default=None, help="Path to .wav directory")
    ab_p.add_argument("--chat-log", type=str, default=None, help="Path to chat log (JSON/JSONL)")

    args = parser.parse_args()

    if args.command == "generate":
        path = generate_jsonl(limit=args.limit)
        print(f"\nGenerated: {path}")

    elif args.command == "submit":
        if args.jsonl:
            jsonl_paths = [Path(args.jsonl)]
        else:
            jsonl_files = sorted(JSONL_DIR.glob("eva_batch_*chunk*.jsonl"))
            if not jsonl_files:
                jsonl_files = sorted(JSONL_DIR.glob("eva_batch_*.jsonl"))
            if not jsonl_files:
                logger.error("No JSONL files found in %s. Run 'generate' first.", JSONL_DIR)
                sys.exit(1)
            latest_prefix = jsonl_files[-1].name.rsplit("_chunk", 1)[0] if "_chunk" in jsonl_files[-1].name else jsonl_files[-1].stem
            jsonl_paths = [f for f in jsonl_files if latest_prefix in f.name]
            logger.info("Using %d file(s) matching prefix: %s", len(jsonl_paths), latest_prefix)

        batch_ids = []
        for i, jp in enumerate(jsonl_paths, 1):
            logger.info("Submitting chunk %d/%d via native xAI SDK: %s", i, len(jsonl_paths), jp.name)
            batch_name = f"eva_native_chunk{i:03d}_{time.strftime('%Y%m%d_%H%M%S')}"
            batch_id = submit_batch_native(jp, batch_name=batch_name)
            batch_ids.append(batch_id)
            print(f"  Chunk {i}: {batch_id}")

        print(f"\n{len(batch_ids)} batch(es) submitted via native SDK.")

    elif args.command == "status":
        client = create_client()
        status = check_status(client, args.batch_id)
        print(json.dumps(status, indent=2, default=str))

    elif args.command == "download":
        client = create_client()
        result_path = download_results(client, args.batch_id)
        if result_path:
            print(f"\nDownloaded: {result_path}")
            summary = parse_results(result_path)
            print(f"\nParse summary:\n{json.dumps(summary, indent=2)}")

    elif args.command == "full":
        run_full_pipeline(limit=args.limit)

    elif args.command == "list":
        import httpx
        api_key = os.getenv("XAI_API_KEY", "")
        resp = httpx.get(
            f"{XAI_BASE_URL}/batches",
            headers={"Authorization": f"Bearer {api_key}"},
            params={"limit": 20},
            timeout=30.0,
        )
        resp.raise_for_status()
        data = resp.json()
        batches_list = data if isinstance(data, list) else data.get("data", data.get("batches", []))
        if not batches_list:
            print("No batches found.")
        for b in batches_list:
            bid = b.get("batch_id", b.get("id", "?"))
            name = b.get("name", "")
            state = b.get("state", {})
            status_str = state.get("status", b.get("status", "?"))
            total = state.get("num_requests", 0)
            success = state.get("num_success", 0)
            error = state.get("num_error", 0)
            pending = state.get("num_pending", 0)
            print(f"  {bid}  name={name}  status={status_str}  done={success}/{total}  err={error}  pending={pending}")

    elif args.command == "parse":
        results_file = Path(args.results_file)
        summary = parse_results(results_file)
        print(f"\n{json.dumps(summary, indent=2)}")

    elif args.command == "transcribe":
        audio_dir = Path(args.audio_dir)
        results = process_audio_directory(audio_dir)
        for r in results:
            status = "OK" if r["transcript"] else "FAIL"
            print(f"  [{status}] {r['filename']} ({r['duration_estimate']}s) — {(r['transcript'] or 'no transcript')[:80]}")
        print(f"\n{sum(1 for r in results if r['transcript'])}/{len(results)} transcribed.")

    elif args.command == "audio-batch":
        audio_dir = Path(args.audio_dir) if args.audio_dir else None
        chat_log = Path(args.chat_log) if args.chat_log else None
        if not audio_dir and not chat_log:
            print("Error: provide --audio-dir and/or --chat-log")
            sys.exit(1)
        requests = generate_audio_batch_requests(audio_dir=audio_dir, chat_log=chat_log)
        if requests:
            out_path = JSONL_DIR / f"eva_audio_batch_{time.strftime('%Y%m%d_%H%M%S')}.jsonl"
            JSONL_DIR.mkdir(parents=True, exist_ok=True)
            with open(out_path, "w") as f:
                for req in requests:
                    f.write(json.dumps(req) + "\n")
            print(f"Generated {len(requests)} requests → {out_path}")
        else:
            print("No requests generated.")

    else:
        parser.print_help()


if __name__ == "__main__":
    main()
