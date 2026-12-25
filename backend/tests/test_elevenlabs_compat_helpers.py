"""Pure helpers behind the ElevenLabs-compatible API.

These are the contract points an ElevenLabs client relies on: output_format
names, the 422 for combinations the encoders cannot produce, and the sentence
splitter that feeds the websocket stream-input route. They need no model.
"""
from __future__ import annotations

import pytest


def _mod():
    # Imported inside each test: other tests reload router modules.
    import api.routers.elevenlabs_compat as m
    return m


@pytest.mark.parametrize("value, expected", [
    ("mp3_44100_128", ("mp3", 44100, 128)),
    ("mp3_22050_32", ("mp3", 22050, 32)),
    ("pcm_16000", ("pcm", 16000, None)),
    ("ulaw_8000", ("ulaw", 8000, None)),
    ("alaw_8000", ("alaw", 8000, None)),
    ("opus_48000_64", ("opus", 48000, 64)),
    ("wav_24000", ("wav", 24000, None)),
])
def test_valid_output_formats_parse(value, expected):
    assert _mod().output_spec(value) == expected


@pytest.mark.parametrize("value", [
    "",
    "mp3",
    "mp3_44100",              # MP3 needs a bitrate
    "mp3_44100_7",            # not an MP3 bitrate
    "mp3_22050_320",          # MPEG-2 rates stop at 160 kbps
    "pcm_11025",              # not a PCM rate the encoder produces
    "ulaw_16000",             # G.711 is 8 kHz only
    "opus_44100_64",          # Opus is 48 kHz only
    "opus_48000_300",         # above the Opus bitrate ceiling
    "flac_44100",             # unknown family
])
def test_unsupported_output_formats_are_422(value):
    m = _mod()
    with pytest.raises(Exception) as info:
        m.output_spec(value)
    assert getattr(info.value, "status_code", None) == 422


def test_parse_output_format_drops_bitrate():
    assert _mod().parse_output_format("mp3_44100_128") == ("mp3", 44100)


def test_take_ready_text_holds_back_an_unfinished_sentence():
    ready, rest = _mod().take_ready_text("Hello there. And then", flush=False)
    assert ready == ["Hello there."]
    assert rest == "And then"


def test_take_ready_text_flush_releases_everything():
    ready, rest = _mod().take_ready_text("Hello there. And then", flush=True)
    # Flush releases the whole buffer as bounded segments; it does not
    # re-split on sentence ends, so nothing is held back.
    assert " ".join(ready).split() == ["Hello", "there.", "And", "then"]
    assert rest == ""


def test_take_ready_text_splits_a_long_run_without_punctuation():
    m = _mod()
    text = " ".join(["word"] * 200)  # 999 chars, no sentence end
    ready, rest = m.take_ready_text(text, flush=False)
    assert ready, "a long unpunctuated run must still be released"
    assert all(len(seg) <= m._WS_MAX_BUFFER for seg in ready)
    assert len(rest) <= m._WS_MAX_BUFFER
    assert " ".join(ready + [rest]).split() == text.split()


def test_bounded_never_exceeds_the_speech_limit():
    m = _mod()
    segs = m._bounded(" ".join(["abcdefgh"] * 300))
    assert segs and all(len(s) <= m._WS_MAX_BUFFER for s in segs)


def test_bounded_drops_blank_input():
    assert _mod()._bounded("   ") == []


def test_alaw_matches_the_reference_length():
    np = pytest.importorskip("numpy")
    out = _mod().lin2alaw(np.array([0, 1000, -1000, 32767, -32768], dtype=np.int16))
    assert len(out) == 5
