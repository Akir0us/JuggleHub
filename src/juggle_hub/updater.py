"""Проверка и безопасное обновление открытой папки src/juggle_hub/ из GitHub Releases."""
from __future__ import annotations

import hashlib
import io
import json
import re
import shutil
import tempfile
import zipfile
from pathlib import Path
from typing import Any, Dict, Optional, Tuple
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from .version import APP_VERSION, get_github_repo

MAX_RELEASE_ZIP_BYTES = 20 * 1024 * 1024  # 20 МБ


def parse_semver(raw: str) -> Tuple[int, int, int]:
    m = re.search(r"(\d+)\.(\d+)\.(\d+)", str(raw or ""))
    if not m:
        return (0, 0, 0)
    return (int(m.group(1)), int(m.group(2)), int(m.group(3)))


def _http_get(url: str, timeout: float = 5.0, max_bytes: int = MAX_RELEASE_ZIP_BYTES) -> bytes:
    req = Request(
        url,
        headers={
            "User-Agent": f"JuggleHub/{APP_VERSION}",
            "Accept": "application/vnd.github+json",
        },
    )
    with urlopen(req, timeout=timeout) as resp:
        data = resp.read(max_bytes + 1)
        if len(data) > max_bytes:
            raise ValueError("Файл релиза превышает допустимый лимит 20 МБ.")
        return data


def check_github_update(repo: Optional[str] = None, timeout: float = 12.0) -> Dict[str, Any]:
    """Read-only проверка последнего релиза на GitHub (никогда не вешает старт)."""
    target_repo = repo or get_github_repo()
    api_url = f"https://api.github.com/repos/{target_repo}/releases/latest"
    repo_url = f"https://github.com/{target_repo}"
    base = {
        "ok": True,
        "repo": target_repo,
        "repo_url": repo_url,
        "issues_url": f"{repo_url}/issues/new",
        "current_version": APP_VERSION,
        "latest_version": APP_VERSION,
        "has_update": False,
        "status": "up_to_date",
        "release_notes": "",
        "release_url": f"{repo_url}/releases",
        "zip_url": "",
        "sha256_url": "",
    }
    try:
        raw = _http_get(api_url, timeout=timeout, max_bytes=512_000)
        rel = json.loads(raw.decode("utf-8"))
    except HTTPError as exc:
        if exc.code == 404:
            base["status"] = "no_releases_yet"
            return base
        base["status"] = f"http_{exc.code}"
        return base
    except (URLError, TimeoutError, OSError, ValueError):
        base["status"] = "offline"
        return base

    tag = str(rel.get("tag_name") or rel.get("name") or APP_VERSION).lstrip("vV")
    assets = rel.get("assets") or []
    zip_url = ""
    sha_url = ""
    for a in assets:
        name = str(a.get("name") or "").lower()
        dl = str(a.get("browser_download_url") or "")
        if name.endswith(".zip") and ("juggle_hub" in name or "src" in name):
            zip_url = dl
        elif "sha256" in name:
            sha_url = dl
    if not zip_url and rel.get("zipball_url"):
        zip_url = str(rel["zipball_url"])

    has_upd = parse_semver(tag) > parse_semver(APP_VERSION)
    base.update(
        {
            "latest_version": tag,
            "has_update": has_upd,
            "status": "update_available" if has_upd else "up_to_date",
            "release_notes": str(rel.get("body") or "")[:3000],
            "release_url": str(rel.get("html_url") or base["release_url"]),
            "zip_url": zip_url,
            "sha256_url": sha_url,
        }
    )
    return base


def _expected_sha256(sha_url: str, zip_url: str) -> Optional[str]:
    if not sha_url:
        return None
    txt = _http_get(sha_url, timeout=6.0, max_bytes=64_000).decode("utf-8", errors="ignore")
    zip_name = zip_url.rsplit("/", 1)[-1].lower()
    for line in txt.splitlines():
        parts = line.strip().split()
        if len(parts) >= 2 and re.fullmatch(r"[0-9a-fA-F]{64}", parts[0]):
            if zip_name in parts[-1].lower() or len(txt.splitlines()) == 1:
                return parts[0].lower()
    return None


def apply_github_update(package_dir: Path, repo: Optional[str] = None) -> Dict[str, Any]:
    """Скачивает релиз, проверяет SHA-256, делает .bak и обновляет src/juggle_hub/."""
    info = check_github_update(repo=repo, timeout=14.0)
    if not info.get("zip_url"):
        raise ValueError("В релизе на GitHub не найден архив обновления.")
    data = _http_get(info["zip_url"], timeout=20.0, max_bytes=MAX_RELEASE_ZIP_BYTES)
    actual_sha = hashlib.sha256(data).hexdigest().lower()
    expected = _expected_sha256(info.get("sha256_url", ""), info["zip_url"])
    if expected and actual_sha != expected:
        raise ValueError("Контрольная сумма SHA-256 архива не совпала — обновление отменено!")

    with tempfile.TemporaryDirectory() as tmp:
        tmp_root = Path(tmp)
        with zipfile.ZipFile(io.BytesIO(data)) as zf:
            for member in zf.infolist():
                dest = (tmp_root / member.filename).resolve()
                if not dest.is_relative_to(tmp_root.resolve()):
                    raise ValueError("Обнаружен небезопасный путь в архиве обновления.")
            zf.extractall(tmp_root)

        # Ищем корень пакета juggle_hub (поддержка как juggle_hub_src.zip, так и GitHub zipball)
        src_pkg: Optional[Path] = None
        for cand in tmp_root.rglob("__main__.py"):
            if cand.parent.name == "juggle_hub":
                src_pkg = cand.parent
                break
        if not src_pkg:
            raise ValueError("В архиве не найдена папка src/juggle_hub/__main__.py.")

        backup_dir = package_dir.with_name(f"{package_dir.name}.bak")
        if backup_dir.exists():
            shutil.rmtree(backup_dir, ignore_errors=True)
        shutil.copytree(package_dir, backup_dir)
        try:
            for item in src_pkg.rglob("*"):
                rel = item.relative_to(src_pkg)
                dst = package_dir / rel
                if item.is_dir():
                    dst.mkdir(parents=True, exist_ok=True)
                else:
                    dst.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copy2(item, dst)
        except Exception:
            # Откат из резервной копии при ошибке записи
            for item in backup_dir.rglob("*"):
                if item.is_file():
                    rel = item.relative_to(backup_dir)
                    dst = package_dir / rel
                    dst.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copy2(item, dst)
            raise

    return {
        "ok": True,
        "updated_to": info["latest_version"],
        "sha256": actual_sha[:16],
        "restart_required": True,
    }
