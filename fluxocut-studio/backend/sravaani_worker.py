
import argparse
import json
import sys
from pathlib import Path

import torch
from transformers import AutoModel
from huggingface_hub import snapshot_download


MODEL_ID = "ARTPARK-IISc/SraVaani-1.0"


def log(message):
    print(message, file=sys.stderr, flush=True)


def load_model():
    if not torch.cuda.is_available():
        raise RuntimeError("CUDA GPU is not available.")

    log(f"GPU: {torch.cuda.get_device_name(0)}")
    log("Resolving SraVaani model...")

    model_path = snapshot_download(MODEL_ID)

    log("Loading SraVaani in FP16...")

    model = AutoModel.from_pretrained(
        model_path,
        trust_remote_code=True,
        torch_dtype=torch.float16
    )

    model = model.to("cuda").eval()

    log("SraVaani loaded successfully.")

    return model


def build_segments(words):
    """Group timestamped words into readable caption segments."""

    segments = []
    current = []

    for word in words:
        if current:
            previous_end = current[-1]["end"]
            gap = word["start"] - previous_end

            if gap > 0.8:
                segments.append(make_segment(current))
                current = []

        current.append(word)

        if word["word"].endswith((".", "?", "!", "।")):
            segments.append(make_segment(current))
            current = []

    if current:
        segments.append(make_segment(current))

    return segments


def make_segment(words):
    return {
        "id": 0,
        "start": words[0]["start"],
        "end": words[-1]["end"],
        "text": " ".join(item["word"] for item in words).strip(),
        "words": words
    }


def transcribe(audio_path, output_path):
    audio_path = Path(audio_path).resolve()
    output_path = Path(output_path).resolve()

    if not audio_path.is_file():
        raise FileNotFoundError(f"Audio file not found: {audio_path}")

    model = load_model()

    log(f"Transcribing: {audio_path.name}")

    with torch.inference_mode():
        hypotheses = model.transcribe(
            [str(audio_path)],
            batch_size=1,
            return_hypotheses=True,
            timestamps=True
        )

    if not hypotheses:
        raise RuntimeError("SraVaani returned no transcription.")

    hypothesis = hypotheses[0]

    words = []

    for item in hypothesis.timestamp.get("word", []):
        word_text = str(item.get("word", "")).strip()

        if not word_text:
            continue

        start = float(item["start"])
        end = float(item["end"])

        if end < start:
            continue

        words.append({
            "word": word_text,
            "start": round(start, 3),
            "end": round(end, 3),
            "probability": None
        })

    segments = build_segments(words)

    for index, segment in enumerate(segments):
        segment["id"] = index

    result = {
        "success": True,
        "model": MODEL_ID,
        "device": "cuda",
        "language": "kn",
        "text": str(hypothesis.text).strip(),
        "segment_count": len(segments),
        "word_count": len(words),
        "segments": segments,
        "words": words
    }

    output_path.parent.mkdir(parents=True, exist_ok=True)

    temporary_path = output_path.with_suffix(".tmp")

    temporary_path.write_text(
        json.dumps(result, ensure_ascii=False, indent=2),
        encoding="utf-8"
    )

    temporary_path.replace(output_path)

    log(f"Transcription completed: {len(words)} words")
    log(f"Output saved: {output_path}")

    return result


def main():
    parser = argparse.ArgumentParser()

    parser.add_argument("--audio", required=True)
    parser.add_argument("--output", required=True)

    args = parser.parse_args()

    try:
        result = transcribe(args.audio, args.output)
        print(json.dumps({
            "success": True,
            "word_count": result["word_count"],
            "output": args.output
        }))

    except Exception as exc:
        log(f"ERROR: {exc}")
        sys.exit(1)


if __name__ == "__main__":
    main()
