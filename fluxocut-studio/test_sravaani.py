
import os
import sys
import time
import torch
from transformers import AutoModel

# --------------------------------------------------
# CONFIGURATION
# --------------------------------------------------

MODEL_PATH = os.path.expanduser(
    r"~\.cache\huggingface\hub\models--ARTPARK-IISc--SraVaani-1.0"
)

# Resolve the actual snapshot directory
from huggingface_hub import snapshot_download

MODEL_PATH = snapshot_download(
    "ARTPARK-IISc/SraVaani-1.0"
)

AUDIO_PATH = (
    r"backend\storage\audio"
    r"\2851f1e9-e079-4c5e-932b-47552058a001.wav"
)

OUTPUT_PATH = "sravaani_test_output.txt"

# --------------------------------------------------
# CHECKS
# --------------------------------------------------

if not os.path.isfile(AUDIO_PATH):
    print("ERROR: Audio file not found:", AUDIO_PATH)
    sys.exit(1)

if not torch.cuda.is_available():
    print("ERROR: CUDA GPU is not available.")
    sys.exit(1)

print("GPU:", torch.cuda.get_device_name(0))
print("PyTorch:", torch.__version__)
print("CUDA:", torch.version.cuda)

# --------------------------------------------------
# LOAD MODEL
# --------------------------------------------------

print("\nLoading SraVaani in FP16...")

start = time.time()

model = AutoModel.from_pretrained(
    MODEL_PATH,
    trust_remote_code=True,
    torch_dtype=torch.float16
)

model = model.to("cuda").eval()

print("Model loaded successfully.")
print("Model loading time:", round(time.time() - start, 2), "seconds")

print(
    "GPU memory allocated:",
    round(torch.cuda.memory_allocated(0) / 1024**3, 2),
    "GB"
)

# --------------------------------------------------
# TRANSCRIBE
# --------------------------------------------------

print("\nTranscribing audio...")
print("Audio:", AUDIO_PATH)

start = time.time()

with torch.inference_mode():
    hypotheses = model.transcribe(
        [AUDIO_PATH],
        batch_size=1,
        return_hypotheses=True,
        timestamps=True
    )

elapsed = time.time() - start

# --------------------------------------------------
# DISPLAY RESULTS
# --------------------------------------------------

hyp = hypotheses[0]

print("\n" + "=" * 60)
print("SRAVAANI TRANSCRIPTION")
print("=" * 60)

print(hyp.text)

print("\nWORD-LEVEL TIMESTAMPS")
print("-" * 60)

for word in hyp.timestamp["word"]:
    print(
        f'{word["start"]:7.2f} - '
        f'{word["end"]:7.2f} : '
        f'{word["word"]}'
    )

# --------------------------------------------------
# SAVE RESULTS
# --------------------------------------------------

with open(OUTPUT_PATH, "w", encoding="utf-8") as f:
    f.write("SRAVAANI TRANSCRIPTION\n\n")
    f.write(hyp.text)
    f.write("\n\nWORD TIMESTAMPS\n")

    for word in hyp.timestamp["word"]:
        f.write(
            f'{word["start"]:.2f} - '
            f'{word["end"]:.2f} : '
            f'{word["word"]}\n'
        )

print("\n" + "=" * 60)
print("TEST COMPLETED")
print("=" * 60)

print("Transcription time:", round(elapsed, 2), "seconds")
print(
    "Peak GPU memory:",
    round(torch.cuda.max_memory_allocated(0) / 1024**3, 2),
    "GB"
)
print("Output saved to:", OUTPUT_PATH)
