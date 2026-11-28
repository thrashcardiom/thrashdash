"""Runs the Lua tests (tests/lua) for the BeamNG mod against fake game objects. Skipped if LuaJIT is not installed."""
import json
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
LUAJIT = shutil.which("luajit")


@unittest.skipIf(LUAJIT is None, "needs LuaJIT (the interpreter BeamNG itself uses)")
class ModLuaTests(unittest.TestCase):
    def test_telemetry_mod_against_fake_game_objects(self):
        done = subprocess.run([LUAJIT, "tests/lua/test_telemetry.lua"], cwd=ROOT, capture_output=True, text=True, timeout=60)
        self.assertEqual(done.returncode, 0, done.stdout + done.stderr)
        self.assertIn("0 failed", done.stdout)

    def test_trip_log_extension_against_fake_game_objects(self):
        done = subprocess.run([LUAJIT, "tests/lua/test_trips.lua"], cwd=ROOT, capture_output=True, text=True, timeout=60)
        self.assertEqual(done.returncode, 0, done.stdout + done.stderr)
        self.assertIn("0 failed", done.stdout)

    def test_directions_extension_against_a_fake_game(self):
        done = subprocess.run([LUAJIT, "tests/lua/test_directions.lua"], cwd=ROOT, capture_output=True, text=True, timeout=60)
        self.assertEqual(done.returncode, 0, done.stdout + done.stderr)
        self.assertIn("0 failed", done.stdout)

    def test_spoken_directions_against_a_fake_game(self):
        done = subprocess.run([LUAJIT, "tests/lua/test_voice.lua"], cwd=ROOT, capture_output=True, text=True, timeout=60)
        self.assertEqual(done.returncode, 0, done.stdout + done.stderr)
        self.assertIn("0 failed", done.stdout)

    @unittest.skipIf(shutil.which("node") is None, "needs Node")
    def test_the_games_wording_is_the_route_panels_wording(self):
        """The directions app (Lua) and the dashboards' route panel (JavaScript) say the same thing about the same maneuver."""
        cases = [{"type": kind, "modifier": modifier, "name": street, "exit": 3, "metres": metres}
                 for kind in ("turn", "fork", "roundabout", "rotary", "exit roundabout", "end of road", "merge", "on ramp", "off ramp", "new name", "continue", "arrive", "depart", "notification")
                 for modifier in (None, "left", "slight left", "sharp right", "right", "straight", "uturn")
                 for street, metres in (("Cuba Street", 5), (None, 144), ("", 12345))]
        script = """
          import { maneuverText, maneuverArrow, formatManeuverDistance } from "./web/js/widgets/route.js";
          const cases = JSON.parse(process.argv[1]);
          for (const c of cases) {
            const step = { type: c.type, modifier: c.modifier ?? undefined, street: c.name || undefined, exit: c.exit };
            console.log([maneuverText(step), formatManeuverDistance(c.metres, {}), formatManeuverDistance(c.metres, { distance: "mi" })].join("|"));
          }"""
        lua = ["package.path = 'mod/lua/ge/extensions/?.lua;' .. package.path", "local M = dofile('mod/lua/ge/extensions/thrashdash/directions.lua')"]
        for c in cases:
            fields = ", ".join(f"{k} = {json.dumps(v)}" for k, v in c.items() if k != "metres" and v is not None)
            lua.append(f"print(table.concat({{ M.words({{ {fields} }}), M.formatDistance({c['metres']}, true), M.formatDistance({c['metres']}, false) }}, '|'))")
        js = subprocess.run([shutil.which("node"), "--input-type=module", "-e", script, "--", json.dumps(cases)], cwd=ROOT, capture_output=True, text=True, timeout=60)
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "words.lua"
            path.write_text("\n".join(lua), encoding="utf-8")
            game = subprocess.run([LUAJIT, str(path)], cwd=ROOT, capture_output=True, text=True, timeout=60)
        self.assertEqual((js.returncode, game.returncode), (0, 0), js.stderr + game.stderr)
        self.assertEqual((len(js.stdout.splitlines()), len(game.stdout.splitlines())), (len(cases), len(cases)))
        for case, a, b in zip(cases, js.stdout.splitlines(), game.stdout.splitlines()):
            self.assertEqual(b, a, case)


if __name__ == "__main__":
    unittest.main()
