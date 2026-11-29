"""The spoken directions' recordings (mod/art/sound/thrashdash/<voice>/*.ogg) must each spread their sound over more than one Ogg page.

A recording whose only page of sound is also the page that ends the stream is often refused by the game's browser ("media error 4"):
that is how "Turn right" and the other short ones went unheard while the longer recordings played. tools/make_voices.py writes 0.2 s
pages so that it cannot happen; this checks the files that are in the mod.
"""
import struct
import unittest
from pathlib import Path

SOUNDS = Path(__file__).resolve().parents[2] / "mod" / "art" / "sound" / "thrashdash"


def pages(path):
    """(flags, granule position) of each Ogg page in the file."""
    data = path.read_bytes()
    out, at = [], 0
    while (start := data.find(b"OggS", at)) >= 0:
        count = data[start + 26]
        size = sum(data[start + 27:start + 27 + count])
        out.append((data[start + 5], struct.unpack("<q", data[start + 6:start + 14])[0]))
        at = start + 27 + count + size
    return out


class VoiceFileTests(unittest.TestCase):
    def test_every_recording_has_more_than_one_page_of_sound(self):
        files = sorted(SOUNDS.glob("*/*.ogg"))
        self.assertGreater(len(files), 180, "the recordings are where they are expected")
        single = []
        for path in files:
            found = pages(path)
            sound = found[2:]  # (the first two pages of a Vorbis stream hold its headers)
            if len(sound) < 2:
                single.append(f"{path.parent.name}/{path.name}")
        self.assertEqual(single, [], "recordings with a single page of sound (remake them with tools/make_voices.py)")

    def test_every_recording_ends_its_stream(self):
        for path in sorted(SOUNDS.glob("*/*.ogg")):
            found = pages(path)
            self.assertTrue(found[0][0] & 2 and found[-1][0] & 4, f"{path} starts and ends one stream")


if __name__ == "__main__":
    unittest.main()
