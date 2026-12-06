"""Narration audio for the demo video: one mp3 per sentence group with edge-tts (Microsoft neural voice).
Usage: py -3 tts.py <narration.json> <out_dir>      narration.json = [{"id": "s1", "text": "..."}]"""
import asyncio, json, sys, pathlib
import truststore
truststore.inject_into_ssl()
import edge_tts

VOICE = "en-US-AriaNeural"

async def main(src, out):
    out = pathlib.Path(out); out.mkdir(parents=True, exist_ok=True)
    for scene in json.load(open(src, encoding="utf8")):
        com = edge_tts.Communicate(scene["text"], VOICE, rate="-4%", boundary="SentenceBoundary")
        cues = []
        with open(out / f"{scene['id']}.mp3", "wb") as f:
            async for chunk in com.stream():
                if chunk["type"] == "audio":
                    f.write(chunk["data"])
                elif chunk["type"] == "SentenceBoundary":
                    cues.append({"start": chunk["offset"] / 1e7, "dur": chunk["duration"] / 1e7, "text": chunk["text"]})
        json.dump(cues, open(out / f"{scene['id']}.cues.json", "w", encoding="utf8"))
        print(scene["id"], len(cues), "sentences")

asyncio.run(main(sys.argv[1], sys.argv[2]))
