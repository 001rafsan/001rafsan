import json
import os
import re
import urllib.request
from datetime import datetime, timezone, timedelta

USER = "001rafsan"
TOKEN = os.environ.get("GH_TOKEN", "")
HEADERS = {
    "Accept": "application/vnd.github+json",
    "User-Agent": "001rafsan-profile-sync",
}
if TOKEN:
    HEADERS["Authorization"] = f"Bearer {TOKEN}"


def gh_get(url: str):
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=20) as resp:
        return json.loads(resp.read().decode("utf-8"))


def main():
    user = gh_get(f"https://api.github.com/users/{USER}")
    repos = gh_get(f"https://api.github.com/users/{USER}/repos?per_page=100&type=owner&sort=updated")
    public_repos = user.get("public_repos", len(repos))
    total_stars = sum(r.get("stargazers_count", 0) for r in repos if not r.get("fork"))

    # Latest rboard release tag (public)
    rboard_tag = "v1.3.0"
    try:
        rel = gh_get(f"https://api.github.com/repos/{USER}/rboard-releases/releases/latest")
        rboard_tag = rel.get("tag_name") or rboard_tag
    except Exception:
        pass

    # Latest recently updated public repo (excluding profile repo)
    active = next((r for r in repos if r.get("name") != USER and not r.get("private")), None)
    active_md = (
        f"[`{active['name']}`]({active['html_url']})"
        if active
        else f"[`rafsan-tab`](https://github.com/{USER}/rafsan-tab)"
    )

    dhaka = timezone(timedelta(hours=6))
    synced_at = datetime.now(dhaka).strftime("%Y-%m-%d %H:%M BST")

    block = (
        "<!-- LIVE_STATS:START -->\n"
        f"| Public Repositories | Total Stars | Latest `rboard` | Most Recent Active Repo | Last Synced (Dhaka) |\n"
        f"| :---: | :---: | :---: | :---: | :---: |\n"
        f"| **{public_repos}** | **{total_stars}** | **`{rboard_tag}`** | {active_md} | `{synced_at}` |\n"
        "<!-- LIVE_STATS:END -->"
    )

    readme_path = "README.md"
    with open(readme_path, "r", encoding="utf-8") as f:
        text = f.read()

    pattern = re.compile(r"<!-- LIVE_STATS:START -->.*?<!-- LIVE_STATS:END -->", re.DOTALL)
    if pattern.search(text):
        updated = pattern.sub(block, text)
    else:
        section = f"\n---\n\n### 📊 Live Engineering Snapshot\n\n{block}\n"
        updated = text.rstrip() + section

    with open(readme_path, "w", encoding="utf-8") as f:
        f.write(updated)
    print(f"Synced stats: repos={public_repos}, stars={total_stars}, rboard={rboard_tag}, at={synced_at}")


if __name__ == "__main__":
    main()
