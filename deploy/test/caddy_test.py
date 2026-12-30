"""python3 deploy/test/caddy_test.py: what the web server is told, with the job pages off and on."""

import pathlib
import re
import subprocess
import tempfile

ROLISH = pathlib.Path(__file__).parent.parent / "server/bin/rolish"


def written(*more):
    """The settings of the web server, from the functions of `rolish` itself."""
    parts = re.findall(r"^(?:fail|value_of|host_of)\(\).*?$|^caddyfile\(\) \{.*?^T\n\}$", ROLISH.read_text(), re.M | re.S)
    assert len(parts) == 4, parts
    with tempfile.NamedTemporaryFile("w", suffix=".env") as settings:
        settings.write("\n".join(["APP_URL=https://app.example.com", "SITE_URL=https://example.com", *more, ""]))
        settings.flush()
        script = "set -euo pipefail\n" + "\n".join(parts) + f'\ncaddyfile "{settings.name}"'
        return subprocess.run(["bash", "-c", script], check=True, capture_output=True, text=True).stdout


def block(words, start):
    """From a line to the brace that closes it."""
    lines = words[words.index(start):].splitlines()
    depth, taken = 0, []
    for line in lines:
        taken.append(line)
        depth += line.count("{") - line.count("}")
        if depth == 0:
            return "\n".join(taken)
    raise AssertionError(f"never closed: {start}")


off, zero, on = written(), written("JOB_PAGES_ENABLED=0"), written("JOB_PAGES_ENABLED=1")
for words in (off, zero, on):
    assert words.count("{") == words.count("}"), words
    assert "${" not in words and "$(" not in words, words

# Off: the website is files and nothing else, and no address of it reaches the app.
assert off == zero
site = block(off[off.index("\nexample.com {") + 1:], "example.com {")
assert "open-jobs" not in off and "reverse_proxy" not in site
assert "handle_errors 404" in site and "file_server" in site

# On: one folder goes to the app, everything else stays as it was.
site = block(on[on.index("\nexample.com {") + 1:], "example.com {")
assert "@jobs path /open-jobs /open-jobs/*\n" in site
passed = block(site, "\thandle @jobs {")
assert "reverse_proxy 127.0.0.1:3100" in passed
assert "header" not in passed and "root" not in passed, "the app sends its own headers for these"
files = block(site, "\thandle {")
assert "file_server" in files and "header @pages Cache-Control no-cache" in files
assert "reverse_proxy" not in files and "handle_errors" not in files
assert on.count("reverse_proxy") == 2
# What the website's files get is word for word the same, switched on or off.
kept = [line.strip() for line in files.splitlines()[1:-1]]
assert all(line in [each.strip() for each in off.splitlines()] for line in kept), files
print("The web server passes on the job pages only when they are on.")
