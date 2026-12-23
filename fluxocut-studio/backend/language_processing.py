import re
from indic_transliteration import sanscript


# Common English words that SraVaani may recognise phonetically
# and return in Kannada script.
ENGLISH_WORD_MAP = {
    "ಆಫ್": "of",
    "ಬೆಸ್ಟ್": "best",
    "ಕಪಲ್ಸ್": "couples",
    "ಮೂವಿ": "movie",
    "ಮೂವೀಸ್": "movies",
    "ಫ್ರೆಂಡ್": "friend",
    "ಫ್ರೆಂಡ್ಸ್": "friends",
    "ಲವ್": "love",
    "ಲೈಕ್": "like",
    "ಸಾಂಗ್": "song",
    "ಸಾಂಗ್ಸ್": "songs",
    "ವಿಡಿಯೋ": "video",
    "ವಿಡಿಯೊ": "video",
    "ಯೂಟ್ಯೂಬ್": "YouTube",
    "ಇನ್ಸ್ಟಾಗ್ರಾಮ್": "Instagram",
    "ಇನ್ಸ್ಟಾ": "Insta",
    "ಫೋನ್": "phone",
    "ಮೊಬೈಲ್": "mobile",
    "ಕ್ಯಾಮೆರಾ": "camera",
    "ಕಂಪ್ಯೂಟರ್": "computer",
    "ಲ್ಯಾಪ್ಟಾಪ್": "laptop",
    "ಮ್ಯೂಸಿಕ್": "music",
    "ಡ್ಯಾನ್ಸ್": "dance",
    "ಪಾರ್ಟಿ": "party",
    "ಸ್ಟೈಲ್": "style",
    "ಸ್ಟೈಲಿಶ್": "stylish",
    "ಪರ್ಫೆಕ್ಟ್": "perfect",
    "ಸೂಪರ್": "super",
    "ಕೂಲ್": "cool",
    "ಫನ್ನಿ": "funny",
    "ಹ್ಯಾಪಿ": "happy",
    "ಸ್ಯಾಡ್": "sad",
    "ಟೈಮ್": "time",
    "ಡೇ": "day",
    "ನೈಟ್": "night",
    "ವೀಕೆಂಡ್": "weekend",
    "ಫ್ಯಾಮಿಲಿ": "family",
    "ಮೆಸೇಜ್": "message",
    "ಚಾಟ್": "chat",
    "ಕಾಲ್": "call",
    "ಆನ್ಲೈನ್": "online",
    "ಆಫ್ಲೈನ್": "offline",
    "ಟೆಕ್ನಾಲಜಿ": "technology",
    "ಸಿಸ್ಟಮ್": "system",
    "ಆ್ಯಪ್": "app",
    "ಆಪ್": "app",
    "ವೆಬ್ಸೈಟ್": "website",
    "ಪ್ರಾಜೆಕ್ಟ್": "project",
    "ಕೋಡ್": "code",
    "ಡೇಟಾ": "data",
    "ಸಾಫ್ಟ್ವೇರ್": "software",
    "ಹಾರ್ಡ್ವೇರ್": "hardware",
}


def clean_kannadish(text: str) -> str:
    """Clean ITRANS output into readable Kannada written in English letters."""

    text = re.sub(r"\bI\b", "ee", text)

    replacements = [
        ("è", "e"),
        ("È", "E"),
        ("Sh", "sh"),
        ("Ch", "ch"),
        ("Th", "th"),
        ("Dh", "dh"),
        ("A", "a"),
        ("I", "i"),
        ("U", "u"),
        ("M", "m"),
        ("N", "n"),
        ("T", "t"),
        ("D", "d"),
    ]

    for old, new in replacements:
        text = text.replace(old, new)

    text = re.sub(r"\s+", " ", text).strip()

    # Capitalise the beginning of sentences.
    text = re.sub(
        r"(^|[.!?]\s+)([a-z])",
        lambda match: match.group(1) + match.group(2).upper(),
        text,
    )

    return text


def to_kannadish(text: str) -> str:
    """Convert Kannada script into Kannada written using English letters."""

    if not text:
        return ""

    converted = sanscript.transliterate(
        text,
        sanscript.KANNADA,
        sanscript.ITRANS,
    )

    return clean_kannadish(converted)


def to_mixed_script(text: str) -> str:
    """
    Convert recognised English words written phonetically in Kannada
    back into English, while transliterating the remaining Kannada.
    """

    if not text:
        return ""

    def replace_english_word(match):
        word = match.group(0)
        return ENGLISH_WORD_MAP.get(word, word)

    # Replace only complete Kannada-script words.
    recovered_text = re.sub(
        r"[\u0C80-\u0CFF]+",
        replace_english_word,
        text,
    )

    # Convert the remaining Kannada script into readable English letters.
    return to_kannadish(recovered_text)


def convert_text(text: str, mode: str = "kannada") -> str:
    """
    Supported modes:
        kannada  -> Original Kannada script
        kannadish -> Kannada spoken words in English letters
        mixed -> Kannada + recovered English words
    """

    if not isinstance(text, str):
        raise TypeError("Text must be a string.")

    mode = mode.strip().lower()

    if mode == "kannada":
        return text

    if mode == "kannadish":
        return to_kannadish(text)

    if mode in ("mixed", "kannada_english"):
        return to_mixed_script(text)

    raise ValueError(
        "Unsupported mode. Use 'kannada', 'kannadish', or 'mixed'."
    )