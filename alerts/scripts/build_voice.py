"""Record the call messages ahead of time, so the family app plays a ready-made voice
instead of making one on the spot.

Reads the messages from list_call_messages.js (the same words the clinic app sends),
turns each into an MP3 with a natural Australian voice, and writes:
  alerts/demo/voice/<fingerprint>.mp3
  alerts/demo/voice/manifest.js      (window.CALL_VOICE: fingerprint -> file)

Needs internet while it runs and the edge-tts package (pip install edge-tts), which uses
Microsoft's online read-aloud voices. Playing the recordings afterwards needs neither.

Run from the repository root:
  node alerts/scripts/list_call_messages.js > messages.json
  python3 alerts/scripts/build_voice.py messages.json
"""
import asyncio, json, sys
from pathlib import Path

import edge_tts

VOICE = "en-AU-NatashaNeural"
OUT = Path(__file__).resolve().parents[1] / "demo" / "voice"


async def main():
    items = json.loads(Path(sys.argv[1]).read_text())
    OUT.mkdir(parents=True, exist_ok=True)
    sem = asyncio.Semaphore(4)

    async def one(item):
        target = OUT / f"{item['hash']}.mp3"
        if not target.exists() or target.stat().st_size < 2000:
            async with sem:
                await edge_tts.Communicate(item["text"], VOICE, rate="-6%").save(str(target))
        return item["hash"]

    done = await asyncio.gather(*(one(i) for i in items))
    manifest = {h: f"/alerts/demo/voice/{h}.mp3" for h in done}
    (OUT / "manifest.js").write_text(
        "/* Recorded call messages (synthetic demo). Built by alerts/scripts/build_voice.py. */\n"
        "window.CALL_VOICE = " + json.dumps(manifest, separators=(",", ":")) + ";\n")
    print(f"{len(done)} recordings in {OUT}, voice {VOICE}")


asyncio.run(main())
