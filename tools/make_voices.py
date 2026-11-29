#!/usr/bin/env python3
"""Make the spoken directions: the recordings in mod/art/sound/thrashdash/ and the list of them the game side reads
(mod/lua/ge/extensions/thrashdash/voicedata.lua).

The voices are Piper neural voices (https://github.com/OHF-Voice/piper1-gpl). Piper is only used here, to make audio; it is not part
of ThrashDash. Needs ffmpeg, and Piper with the four voice models, for example (in a folder of your own, not in the repository):

    python3 -m venv piper-venv
    piper-venv/bin/pip install piper-tts
    piper-venv/bin/python -m piper.download_voices --data-dir piper-voices \\
        en_GB-cori-medium en_GB-vctk-medium en_US-kathleen-medium en_US-mike-medium
    piper-venv/bin/python tools/make_voices.py piper-voices

The recordings are committed, so this is only needed to change a phrase or a voice. Piper adds a little randomness, so a new run
sounds slightly different. Licences and credits: mod/art/sound/thrashdash/CREDITS.txt (keep it true if a voice changes).
"""
import io
import shutil
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOUND = ROOT / "mod" / "art" / "sound" / "thrashdash"
DATA = ROOT / "mod" / "lua" / "ge" / "extensions" / "thrashdash" / "voicedata.lua"

# (folder and setting name, name in the game's menu, Piper model, speaker within a model of many)
VOICES = [
    ("cori-medium", "Cori (British woman)", "en_GB-cori-medium", None),
    ("aus-male-2", "Australian man", "en_GB-vctk-medium", "p326"),
    ("kathleen", "Kathleen (American woman)", "en_US-kathleen-medium", None),
    ("mike", "Mike (American man)", "en_US-mike-medium", None),
]

# How far off ("In ..."), played before a maneuver's words. Metric: metres. Imperial: feet, then parts of a mile.
DISTANCES = {
    "m100": "In one hundred metres,", "m200": "In two hundred metres,", "m300": "In three hundred metres,", "m400": "In four hundred metres,",
    "m500": "In five hundred metres,", "m600": "In six hundred metres,", "m800": "In eight hundred metres,",
    "f200": "In two hundred feet,", "f300": "In three hundred feet,", "f500": "In five hundred feet,", "f700": "In seven hundred feet,",
    "f1000": "In one thousand feet,", "mi025": "In a quarter of a mile,", "mi050": "In half a mile,",
}
ORDINALS = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth"]
PHRASES = {
    "turn_left": "Turn left.", "turn_right": "Turn right.", "turn": "Turn ahead.",
    "bear_left": "Bear left.", "bear_right": "Bear right.", "sharp_left": "Turn sharp left.", "sharp_right": "Turn sharp right.",
    "uturn": "Make a U turn.",
    "fork_left": "Keep left at the fork.", "fork_right": "Keep right at the fork.", "fork_straight": "Keep straight at the fork.",
    "exit_left": "Take the exit on the left.", "exit_right": "Take the exit on the right.", "exit": "Take the exit.",
    "ramp_left": "Take the ramp on the left.", "ramp_right": "Take the ramp on the right.", "ramp": "Take the ramp.",
    "merge_left": "Merge left.", "merge_right": "Merge right.", "merge": "Merge.",
    "end_left": "At the end of the road, turn left.", "end_right": "At the end of the road, turn right.",
    "round": "Go round the roundabout.",
    **{f"round{i}": f"At the roundabout, take the {word} exit." for i, word in enumerate(ORDINALS, 1)},
    "dest_left": "Your destination is on the left.", "dest_right": "Your destination is on the right.", "dest": "You will reach your destination.",
    "stop_left": "Your stop is on the left.", "stop_right": "Your stop is on the right.", "stop": "You will reach your stop.",
    "arrive_dest": "You are arriving at your destination.", "arrive_stop": "You are arriving at your stop.",
    "reroute": "Re-routing.",
}
CLIPS = {**DISTANCES, **PHRASES}


def trim(samples, rate, keep=0.03):
    """Cut the silence off both ends (so two clips join closely), keeping a little."""
    import numpy as np
    loud = np.flatnonzero(np.abs(samples.astype(np.int32)) > 300)
    if not len(loud):
        return samples
    pad = int(rate * keep)
    return samples[max(0, loud[0] - pad): loud[-1] + pad]


def main():
    if len(sys.argv) != 2 or not Path(sys.argv[1]).is_dir():
        sys.exit("usage: make_voices.py FOLDER_OF_PIPER_VOICES")
    if not shutil.which("ffmpeg"):
        sys.exit("ffmpeg is needed")
    import numpy as np
    from piper import PiperVoice, SynthesisConfig

    models = Path(sys.argv[1])
    durations = {}
    for name, _, model, speaker in VOICES:
        voice = PiperVoice.load(str(models / f"{model}.onnx"))
        config = None if speaker is None else SynthesisConfig(speaker_id=voice.config.speaker_id_map[speaker])
        folder = SOUND / name
        shutil.rmtree(folder, ignore_errors=True)
        folder.mkdir(parents=True)
        durations[name] = {}
        with tempfile.TemporaryDirectory() as tmp:
            for clip, words in CLIPS.items():
                spoken = io.BytesIO()
                with wave.open(spoken, "wb") as w:
                    voice.synthesize_wav(words, w, syn_config=config)
                spoken.seek(0)
                with wave.open(spoken, "rb") as w:
                    rate = w.getframerate()
                    samples = trim(np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16), rate)
                plain = Path(tmp) / f"{clip}.wav"
                with wave.open(str(plain), "wb") as w:
                    w.setnchannels(1)
                    w.setsampwidth(2)
                    w.setframerate(rate)
                    w.writeframes(samples.tobytes())
                # (-page_duration: Ogg pages of 0.2 s, not ffmpeg's 1 s. A recording shorter than a page has all its sound on the one
                # page that also ends the stream, and the game's browser often will not load such a file: "Turn right" failed with
                # media error 4 while the longer recordings played.)
                subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(plain), "-ac", "1", "-c:a", "libvorbis", "-q:a", "4",
                                "-page_duration", "200000", "-map_metadata", "-1", str(folder / f"{clip}.ogg")], check=True)
                durations[name][clip] = round(len(samples) / rate, 3)
        print(f"{name}: {len(CLIPS)} recordings, {sum(durations[name].values()):.0f} s, {sum(f.stat().st_size for f in folder.iterdir()) // 1024} KB")

    lines = ["-- Written by tools/make_voices.py: the voices and how long each recording lasts (seconds). Do not edit by hand.", "return {", "  voices = {"]
    lines += [f'    {{ id = "{name}", label = "{label}" }},' for name, label, *_ in VOICES]
    lines += ["  },", "  clips = {"]
    for name, found in durations.items():
        lines.append(f'    ["{name}"] = {{')
        lines += [f"      {clip} = {seconds}," for clip, seconds in sorted(found.items())]
        lines.append("    },")
    lines += ["  },", "}", ""]
    DATA.write_text("\n".join(lines), encoding="utf-8")
    print(f"wrote {DATA.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
