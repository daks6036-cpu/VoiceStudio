"""Kokoro-82M backend: registry, default-engine, licence pin, adapter logic.

The `kokoro` package and its weights are stubbed, so these tests check the
adapter without downloading the model (the weights are Apache-2.0 on HF).
"""
from __future__ import annotations

import json
import os
import sys
import types

import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

torch = pytest.importorskip("torch")

from services import tts_backend  # noqa: E402
from services.tts_backend import KokoroTTSBackend, TTSInputError  # noqa: E402

LICENSES = os.path.join(os.path.dirname(os.path.dirname(__file__)),
                        "config", "model_licenses.json")


class _FakeResult:
    def __init__(self, audio):
        self.audio = audio


class _FakePipeline:
    instances: list = []

    def __init__(self, lang_code, repo_id=None, **_):
        self.lang_code = lang_code
        self.repo_id = repo_id
        self.calls: list = []
        _FakePipeline.instances.append(self)

    def __call__(self, text, voice=None, speed=1, **_):
        self.calls.append((text, voice, speed))
        if not text:
            return iter(())
        # Two segments, like kokoro's split on newlines.
        for _seg in text.split("\n"):
            yield _FakeResult(torch.full((2400,), 0.1))


@pytest.fixture()
def fake_kokoro(monkeypatch):
    _FakePipeline.instances = []
    mod = types.ModuleType("kokoro")
    mod.KPipeline = _FakePipeline
    monkeypatch.setitem(sys.modules, "kokoro", mod)
    return _FakePipeline


def test_registered_and_is_default(monkeypatch):
    assert "kokoro" in tts_backend._REGISTRY
    assert tts_backend._REGISTRY["kokoro"] is KokoroTTSBackend
    monkeypatch.delenv("OMNIVOICE_TTS_BACKEND", raising=False)
    from core import prefs
    monkeypatch.setattr(prefs, "_path", lambda: "/nonexistent/prefs.json", raising=False)
    assert prefs.resolve("tts_backend", env="OMNIVOICE_TTS_BACKEND",
                         default="kokoro") == "kokoro"


def test_capabilities_are_honest():
    b = KokoroTTSBackend()
    assert b.supports_cloning is False
    assert b.supports_voice_design is False
    assert b.sample_rate == 24000
    assert b.supported_languages == ["en"]
    assert "cpu" in KokoroTTSBackend.gpu_compat


def test_generate_returns_mono_float_tensor(fake_kokoro):
    b = KokoroTTSBackend()
    wav = b.generate("Hello there.\nSecond line.", voice="bm_george", speed=1.1)
    assert wav.dtype == torch.float32
    assert wav.shape[0] == 1 and wav.shape[1] == 2400 * 2
    pipe = fake_kokoro.instances[0]
    assert pipe.lang_code == "b"               # British voice -> 'b' pipeline
    assert pipe.repo_id == "hexgrad/Kokoro-82M"
    assert pipe.calls[0][1:] == ("bm_george", 1.1)


def test_unknown_voice_falls_back_to_default(fake_kokoro):
    b = KokoroTTSBackend()
    b.generate("Hi.", voice="not_a_voice")
    pipe = fake_kokoro.instances[0]
    assert pipe.calls[0][1] == KokoroTTSBackend.DEFAULT_VOICE
    assert pipe.lang_code == "a"                # default is American


def test_pipelines_are_cached_per_language(fake_kokoro):
    b = KokoroTTSBackend()
    b.generate("One.", voice="af_heart")
    b.generate("Two.", voice="af_bella")
    b.generate("Three.", voice="bf_emma")
    assert sorted(p.lang_code for p in fake_kokoro.instances) == ["a", "b"]


def test_empty_input_raises_clean_error(fake_kokoro):
    b = KokoroTTSBackend()
    with pytest.raises(TTSInputError):
        b.generate("   ", voice="af_heart")


def test_unsupported_language_rejected(fake_kokoro):
    b = KokoroTTSBackend()
    with pytest.raises(Exception):
        b.generate("Bonjour.", voice="af_heart", language="fr")


def test_licence_registry_pins_apache_revision():
    with open(LICENSES, encoding="utf-8") as fh:
        models = json.load(fh)["models"]
    entry = next(m for m in models if m["id"] == "hexgrad/Kokoro-82M")
    assert entry["license"] == "apache-2.0"
    assert entry["commercial_use"] is True
    assert entry["revision"] == entry["runtime_revision"] == \
        "f3ff3571791e39611d31c381e3a41a3af07b4987"
    assert entry["engines"] == ["kokoro"]


def test_omnivoice_is_not_marked_commercial():
    # Guard: the CC-BY-NC OmniVoice weights must never be flagged commercial.
    with open(LICENSES, encoding="utf-8") as fh:
        models = json.load(fh)["models"]
    ov = [m for m in models if m["id"] == "k2-fsa/OmniVoice"]
    assert ov, "OmniVoice licence entry missing"
    assert all(m.get("commercial_use") is not True for m in ov)
