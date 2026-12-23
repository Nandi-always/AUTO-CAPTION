from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.concurrency import run_in_threadpool
from pathlib import Path
from uuid import uuid4
from threading import Lock
from backend.language_processing import convert_text

import shutil
import subprocess
import json
import os
import re
import sys


app = FastAPI(title="Fluxo Studio API", version="1.4.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

BASE_DIR = Path(__file__).resolve().parent

UPLOAD_DIR = BASE_DIR / "storage" / "uploads"
AUDIO_DIR = BASE_DIR / "storage" / "audio"
TRANSCRIPT_DIR = BASE_DIR / "storage" / "transcripts"

for directory in (UPLOAD_DIR, AUDIO_DIR, TRANSCRIPT_DIR):
    directory.mkdir(parents=True, exist_ok=True)

ALLOWED_EXTENSIONS = {".mp4", ".mov", ".mkv", ".webm", ".avi"}

FFMPEG_BIN = Path(
    os.environ.get(
        "FFMPEG_BIN",
        r"C:\Users\hp\AppData\Local\Microsoft\WinGet\Packages\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe\ffmpeg-9.0.2-full_build\bin"
    )
)

WHISPER_MODEL_SIZE = "small"

SRAVAANI_PYTHON = (
    BASE_DIR.parent / "sravaani-env" / "Scripts" / "python.exe"
)

SRAVAANI_WORKER = BASE_DIR / "sravaani_worker.py"

_whisper_model = None
_whisper_lock = Lock()
_dll_directory_handles = []


# --------------------------------------------------
# LANGUAGE PROCESSING
# --------------------------------------------------

SUPPORTED_OUTPUT_LANGUAGES = {
    "kannada",
    "kannadish",
    "mixed",
    "kannada_english"
}


def convert_transcript_word(word: dict, output_language: str):
    """Convert a word without changing its timestamps."""

    original_word = word.get("word", "")

    if original_word:
        word["original_word"] = original_word
        word["word"] = convert_text(
            original_word,
            output_language
        )

    return word


def process_transcript_language(
    transcript: dict,
    output_language: str
) -> dict:
    """
    Convert a transcript for display.

    The saved original JSON is never modified.
    Word timestamps and other metadata are preserved.
    """

    # Deep copy to protect the original transcript.
    result = json.loads(
        json.dumps(transcript, ensure_ascii=False)
    )

    result["output_language"] = output_language

    original_text = result.get("text", "")

    if original_text:
        result["original_text"] = original_text
        result["text"] = convert_text(
            original_text,
            output_language
        )

    for segment in result.get("segments", []):
        segment_text = segment.get("text", "")

        if segment_text:
            segment["original_text"] = segment_text
            segment["text"] = convert_text(
                segment_text,
                output_language
            )

        for word in segment.get("words", []):
            convert_transcript_word(
                word,
                output_language
            )

    for word in result.get("words", []):
        convert_transcript_word(
            word,
            output_language
        )

    return result


# --------------------------------------------------
# CUDA CONFIGURATION FOR FASTER-WHISPER
# --------------------------------------------------

def configure_cuda_dlls():
    """Register NVIDIA CUDA DLL folders for Windows."""

    if os.name != "nt":
        return

    site_packages = Path(sys.prefix) / "Lib" / "site-packages"
    nvidia_dir = site_packages / "nvidia"

    dll_folders = [
        nvidia_dir / "cublas" / "bin",
        nvidia_dir / "cudnn" / "bin",
        nvidia_dir / "cuda_nvrtc" / "bin",
    ]

    for folder in dll_folders:
        if folder.is_dir():
            folder_string = str(folder)

            if folder_string not in os.environ.get("PATH", ""):
                os.environ["PATH"] = (
                    folder_string + os.pathsep + os.environ.get("PATH", "")
                )

            try:
                handle = os.add_dll_directory(folder_string)
                _dll_directory_handles.append(handle)
            except (OSError, AttributeError):
                pass


def get_whisper_model():
    """Load Faster-Whisper once and reuse the GPU model."""

    global _whisper_model

    with _whisper_lock:
        if _whisper_model is None:
            configure_cuda_dlls()

            try:
                from faster_whisper import WhisperModel

                _whisper_model = WhisperModel(
                    WHISPER_MODEL_SIZE,
                    device="cuda",
                    compute_type="float16"
                )

            except Exception as exc:
                raise RuntimeError(
                    f"Unable to initialize Faster-Whisper GPU model: {exc}"
                ) from exc

        return _whisper_model


# --------------------------------------------------
# FFMPEG AND VIDEO UTILITIES
# --------------------------------------------------

def get_executable(name: str) -> str:
    """Find FFmpeg or FFprobe."""

    executable = shutil.which(name)

    if executable:
        return executable

    extension = ".exe" if os.name == "nt" else ""
    fallback = FFMPEG_BIN / f"{name}{extension}"

    if fallback.is_file():
        return str(fallback)

    raise HTTPException(
        status_code=500,
        detail=f"{name} was not found. Check your FFmpeg installation."
    )


def get_video_path(video_id: str) -> Path:
    """Find an uploaded video using its generated ID."""

    if not re.fullmatch(r"[a-f0-9-]{36}", video_id):
        raise HTTPException(
            status_code=400,
            detail="Invalid video ID"
        )

    matches = [
        path for path in UPLOAD_DIR.glob(f"{video_id}.*")
        if path.suffix.lower() in ALLOWED_EXTENSIONS and path.is_file()
    ]

    if not matches:
        raise HTTPException(
            status_code=404,
            detail="Video not found"
        )

    return matches[0]


def run_ffprobe(video_path: Path) -> dict:
    """Read video and audio metadata using FFprobe."""

    ffprobe = get_executable("ffprobe")

    command = [
        ffprobe,
        "-v", "error",
        "-show_entries",
        "format=duration,size,format_name,bit_rate:"
        "stream=codec_type,codec_name,width,height,"
        "r_frame_rate,avg_frame_rate,sample_rate,channels",
        "-of", "json",
        str(video_path)
    ]

    try:
        result = subprocess.run(
            command,
            capture_output=True,
            text=True,
            timeout=120,
            check=True
        )

        return json.loads(result.stdout)

    except subprocess.TimeoutExpired:
        raise HTTPException(
            status_code=504,
            detail="Video analysis timed out"
        )

    except subprocess.CalledProcessError:
        raise HTTPException(
            status_code=422,
            detail="Unable to analyse this video. The file may be damaged."
        )

    except json.JSONDecodeError:
        raise HTTPException(
            status_code=500,
            detail="Unable to read video metadata"
        )


def parse_frame_rate(value):
    """Convert an FFprobe frame-rate fraction into a number."""

    if not value or value in ("0/0", "N/A"):
        return None

    try:
        numerator, denominator = value.split("/")
        denominator = float(denominator)

        if denominator == 0:
            return None

        return round(float(numerator) / denominator, 3)

    except (ValueError, ZeroDivisionError):
        return None


def extract_audio_file(video_id: str, video_path: Path) -> Path:
    """Extract 16 kHz mono WAV audio."""

    audio_path = AUDIO_DIR / f"{video_id}.wav"

    if audio_path.is_file() and audio_path.stat().st_size > 44:
        return audio_path

    metadata = run_ffprobe(video_path)

    audio_stream = next(
        (
            stream for stream in metadata.get("streams", [])
            if stream.get("codec_type") == "audio"
        ),
        None
    )

    if not audio_stream:
        raise HTTPException(
            status_code=422,
            detail="This video does not contain an audio stream"
        )

    ffmpeg = get_executable("ffmpeg")

    command = [
        ffmpeg,
        "-y",
        "-i", str(video_path),
        "-vn",
        "-ac", "1",
        "-ar", "16000",
        "-c:a", "pcm_s16le",
        str(audio_path)
    ]

    try:
        subprocess.run(
            command,
            capture_output=True,
            text=True,
            timeout=1800,
            check=True
        )

        return audio_path

    except subprocess.TimeoutExpired:
        audio_path.unlink(missing_ok=True)

        raise HTTPException(
            status_code=504,
            detail="Audio extraction timed out"
        )

    except subprocess.CalledProcessError as exc:
        audio_path.unlink(missing_ok=True)

        raise HTTPException(
            status_code=422,
            detail=(
                "Audio extraction failed: "
                f"{exc.stderr[-1000:] if exc.stderr else 'Unknown error'}"
            )
        )


# --------------------------------------------------
# BASIC API ENDPOINTS
# --------------------------------------------------

@app.get("/")
async def home():
    return {
        "message": "Welcome to Fluxo Studio API",
        "status": "running"
    }


@app.get("/api/health")
async def health_check():
    return {
        "status": "healthy",
        "application": "Fluxo Studio",
        "backend": "FastAPI",
        "version": "1.4.0",
        "transcription_engines": [
            "Faster-Whisper",
            "SraVaani"
        ],
        "default_engine": "Faster-Whisper",
        "supported_output_languages": [
            "kannada",
            "kannadish",
            "mixed"
        ],
        "model": WHISPER_MODEL_SIZE,
        "device": "cuda",
        "sravaani_worker_available": SRAVAANI_WORKER.is_file(),
        "sravaani_python_available": SRAVAANI_PYTHON.is_file()
    }


# --------------------------------------------------
# VIDEO UPLOAD
# --------------------------------------------------

@app.post("/api/upload")
async def upload_video(file: UploadFile = File(...)):

    original_name = Path(file.filename or "").name
    extension = Path(original_name).suffix.lower()

    if extension not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail="Unsupported video format"
        )

    video_id = str(uuid4())
    safe_filename = f"{video_id}{extension}"
    destination = UPLOAD_DIR / safe_filename

    try:
        with destination.open("wb") as buffer:
            shutil.copyfileobj(file.file, buffer)

        return {
            "success": True,
            "video_id": video_id,
            "original_filename": original_name,
            "stored_filename": safe_filename,
            "file_size_bytes": destination.stat().st_size,
            "message": "Video uploaded successfully"
        }

    except Exception:
        destination.unlink(missing_ok=True)

        raise HTTPException(
            status_code=500,
            detail="Upload failed"
        )

    finally:
        await file.close()


# --------------------------------------------------
# VIDEO METADATA
# --------------------------------------------------

@app.get("/api/videos/{video_id}/metadata")
async def get_video_metadata(video_id: str):

    video_path = get_video_path(video_id)
    probe_data = run_ffprobe(video_path)

    streams = probe_data.get("streams", [])

    video_stream = next(
        (s for s in streams if s.get("codec_type") == "video"),
        None
    )

    audio_stream = next(
        (s for s in streams if s.get("codec_type") == "audio"),
        None
    )

    if not video_stream:
        raise HTTPException(
            status_code=422,
            detail="No video stream found"
        )

    format_data = probe_data.get("format", {})
    duration = float(format_data.get("duration", 0))

    width = video_stream.get("width")
    height = video_stream.get("height")

    return {
        "success": True,
        "video_id": video_id,
        "filename": video_path.name,
        "file_size_bytes": int(format_data.get("size", 0)),
        "duration_seconds": round(duration, 3),
        "duration_formatted": (
            f"{int(duration // 60):02d}:"
            f"{int(duration % 60):02d}"
        ),
        "resolution": (
            f"{width}x{height}" if width and height else None
        ),
        "width": width,
        "height": height,
        "fps": parse_frame_rate(
            video_stream.get("avg_frame_rate")
            or video_stream.get("r_frame_rate")
        ),
        "video_codec": video_stream.get("codec_name"),
        "format": format_data.get("format_name"),
        "bitrate": format_data.get("bit_rate"),
        "has_audio": audio_stream is not None,
        "audio": {
            "codec": audio_stream.get("codec_name"),
            "sample_rate": audio_stream.get("sample_rate"),
            "channels": audio_stream.get("channels")
        } if audio_stream else None
    }


# --------------------------------------------------
# AUDIO EXTRACTION ENDPOINT
# --------------------------------------------------

@app.post("/api/videos/{video_id}/extract-audio")
async def extract_audio(video_id: str):

    video_path = get_video_path(video_id)

    audio_path = await run_in_threadpool(
        extract_audio_file,
        video_id,
        video_path
    )

    return {
        "success": True,
        "video_id": video_id,
        "audio_filename": audio_path.name,
        "audio_path": str(audio_path),
        "audio_size_bytes": audio_path.stat().st_size,
        "sample_rate": 16000,
        "channels": 1,
        "format": "WAV",
        "message": "Audio extracted successfully"
    }


# --------------------------------------------------
# FASTER-WHISPER TRANSCRIPTION
# --------------------------------------------------

def perform_transcription(video_id: str, language: str | None = None):

    video_path = get_video_path(video_id)
    audio_path = extract_audio_file(video_id, video_path)

    model = get_whisper_model()

    try:
        segments_generator, info = model.transcribe(
            str(audio_path),
            language=language,
            word_timestamps=True,
            vad_filter=True,
            beam_size=5
        )

        segments = []
        all_words = []

        for segment in segments_generator:
            words = []

            for word in (segment.words or []):
                word_data = {
                    "word": word.word.strip(),
                    "start": round(word.start, 3),
                    "end": round(word.end, 3),
                    "probability": (
                        round(word.probability, 4)
                        if word.probability is not None else None
                    )
                }

                words.append(word_data)
                all_words.append(word_data)

            segments.append({
                "id": len(segments),
                "start": round(segment.start, 3),
                "end": round(segment.end, 3),
                "text": segment.text.strip(),
                "words": words
            })

        transcript = {
            "success": True,
            "video_id": video_id,
            "filename": video_path.name,
            "model": WHISPER_MODEL_SIZE,
            "engine": "faster-whisper",
            "device": "cuda",
            "language": info.language,
            "language_probability": round(
                info.language_probability, 4
            ),
            "duration_seconds": round(info.duration, 3),
            "segment_count": len(segments),
            "word_count": len(all_words),
            "segments": segments,
            "words": all_words
        }

        transcript_path = TRANSCRIPT_DIR / f"{video_id}.json"
        temporary_path = TRANSCRIPT_DIR / f"{video_id}.tmp"

        temporary_path.write_text(
            json.dumps(transcript, ensure_ascii=False, indent=2),
            encoding="utf-8"
        )

        temporary_path.replace(transcript_path)

        return {
            **transcript,
            "transcript_file": transcript_path.name,
            "message": "Transcription completed successfully"
        }

    except HTTPException:
        raise

    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Transcription failed: {str(exc)}"
        ) from exc


@app.post("/api/videos/{video_id}/transcribe")
async def transcribe_video(
    video_id: str,
    language: str | None = None
):

    get_video_path(video_id)

    if language is not None:
        language = language.strip().lower()

        if not re.fullmatch(r"[a-z]{2,3}", language):
            raise HTTPException(
                status_code=400,
                detail="Provide a valid two- or three-letter language code"
            )

    return await run_in_threadpool(
        perform_transcription,
        video_id,
        language
    )


# --------------------------------------------------
# SRAVAANI TRANSCRIPTION
# --------------------------------------------------

def perform_sravaani_transcription(video_id: str):

    video_path = get_video_path(video_id)
    audio_path = extract_audio_file(video_id, video_path)

    if not SRAVAANI_PYTHON.is_file():
        raise RuntimeError(
            f"SraVaani Python environment not found: {SRAVAANI_PYTHON}"
        )

    if not SRAVAANI_WORKER.is_file():
        raise RuntimeError(
            f"SraVaani worker not found: {SRAVAANI_WORKER}"
        )

    transcript_path = (
        TRANSCRIPT_DIR / f"{video_id}_sravaani.json"
    )

    command = [
        str(SRAVAANI_PYTHON),
        str(SRAVAANI_WORKER),
        "--audio",
        str(audio_path),
        "--output",
        str(transcript_path)
    ]

    result = subprocess.run(
        command,
        capture_output=True,
        text=True,
        timeout=900
    )

    if result.returncode != 0:
        error_message = result.stderr[-4000:] if result.stderr else (
            result.stdout[-1000:] if result.stdout else "Unknown worker error"
        )

        raise RuntimeError(error_message)

    if not transcript_path.is_file():
        raise RuntimeError(
            "SraVaani worker completed without creating the transcript."
        )

    try:
        transcript = json.loads(
            transcript_path.read_text(encoding="utf-8")
        )

    except json.JSONDecodeError as exc:
        raise RuntimeError(
            "SraVaani produced an invalid JSON transcript."
        ) from exc

    metadata = run_ffprobe(video_path)

    duration = float(
        metadata.get("format", {}).get("duration", 0)
    )

    transcript.update({
        "video_id": video_id,
        "filename": video_path.name,
        "engine": "sravaani",
        "model": "ARTPARK-IISc/SraVaani-1.0",
        "device": "cuda",
        "language": "kn",
        "duration_seconds": round(duration, 3),
        "transcript_file": transcript_path.name,
        "message": "SraVaani transcription completed successfully"
    })

    temporary_path = transcript_path.with_suffix(".tmp")

    temporary_path.write_text(
        json.dumps(transcript, ensure_ascii=False, indent=2),
        encoding="utf-8"
    )

    temporary_path.replace(transcript_path)

    return transcript


@app.post("/api/videos/{video_id}/transcribe-sravaani")
async def transcribe_video_sravaani(video_id: str):

    get_video_path(video_id)

    try:
        return await run_in_threadpool(
            perform_sravaani_transcription,
            video_id
        )

    except HTTPException:
        raise

    except subprocess.TimeoutExpired:
        raise HTTPException(
            status_code=504,
            detail="SraVaani transcription timed out."
        )

    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"SraVaani transcription failed: {str(exc)}"
        ) from exc


# --------------------------------------------------
# TRANSCRIPT RETRIEVAL + LANGUAGE CONVERSION
# --------------------------------------------------

@app.get("/api/videos/{video_id}/transcript")
async def get_transcript(
    video_id: str,
    engine: str = "faster-whisper",
    output_language: str = "kannada"
):
    """
    Retrieve a saved transcript in the requested language.

    Engines:
        faster-whisper
        sravaani

    Output languages:
        kannada
        kannadish
        mixed
    """

    get_video_path(video_id)

    engine = engine.strip().lower()
    output_language = output_language.strip().lower()

    if engine == "faster-whisper":
        transcript_path = TRANSCRIPT_DIR / f"{video_id}.json"

    elif engine == "sravaani":
        transcript_path = (
            TRANSCRIPT_DIR / f"{video_id}_sravaani.json"
        )

    else:
        raise HTTPException(
            status_code=400,
            detail="Engine must be faster-whisper or sravaani."
        )

    if output_language not in SUPPORTED_OUTPUT_LANGUAGES:
        raise HTTPException(
            status_code=400,
            detail=(
                "Output language must be kannada, "
                "kannadish, or mixed."
            )
        )

    if not transcript_path.is_file():
        raise HTTPException(
            status_code=404,
            detail="Transcript not found. Generate captions first."
        )

    try:
        transcript = json.loads(
            transcript_path.read_text(encoding="utf-8")
        )

        result = process_transcript_language(
            transcript,
            output_language
        )

        result["message"] = (
            "Transcript retrieved and language conversion completed."
        )

        return result

    except HTTPException:
        raise

    except json.JSONDecodeError:
        raise HTTPException(
            status_code=500,
            detail="Saved transcript is damaged"
        )

    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Language conversion failed: {str(exc)}"
        ) from exc