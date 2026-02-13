#!/bin/bash
# Eva Bridge Flood — 10,000 calls via rapid small batches

TARGET=10000
BATCH_SIZE=5
CONCURRENCY=5
BATCHES=$((TARGET / BATCH_SIZE))
PROGRESS_FILE="/tmp/eva_flood_progress.txt"
LOG_FILE="/tmp/eva_flood.log"

echo "0/10000" > "$PROGRESS_FILE"
echo "[$(date)] Starting Eva Bridge Flood: $TARGET calls" > "$LOG_FILE"

SENT=0
SUCCEEDED=0
FAILED=0

for i in $(seq 1 $BATCHES); do
  RESULT=$(curl -s -m 300 -X POST http://localhost:5000/api/xai/chaos-burst \
    -H "Content-Type: application/json" \
    -d "{
      \"count\": $BATCH_SIZE,
      \"concurrency\": $CONCURRENCY,
      \"model\": \"grok-3-mini-fast\",
      \"maxTokens\": 50,
      \"temperature\": 1.0
    }" 2>/dev/null)

  if [ $? -eq 0 ] && echo "$RESULT" | python3 -c "import sys,json; json.load(sys.stdin)" 2>/dev/null; then
    BATCH_OK=$(echo "$RESULT" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('succeeded',0))" 2>/dev/null)
    BATCH_FAIL=$(echo "$RESULT" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('failed',0))" 2>/dev/null)
    SUCCEEDED=$((SUCCEEDED + ${BATCH_OK:-0}))
    FAILED=$((FAILED + ${BATCH_FAIL:-0}))
  else
    FAILED=$((FAILED + BATCH_SIZE))
  fi

  SENT=$((SENT + BATCH_SIZE))
  echo "$SENT/$TARGET ok=$SUCCEEDED fail=$FAILED" > "$PROGRESS_FILE"

  if [ $((i % 50)) -eq 0 ]; then
    echo "[$(date)] Batch $i/$BATCHES — Sent: $SENT | OK: $SUCCEEDED | Fail: $FAILED" >> "$LOG_FILE"
  fi

  sleep 1
done

echo "[$(date)] FLOOD COMPLETE — Sent: $SENT | OK: $SUCCEEDED | Fail: $FAILED" >> "$LOG_FILE"
echo "DONE $SENT/$TARGET ok=$SUCCEEDED fail=$FAILED" > "$PROGRESS_FILE"
