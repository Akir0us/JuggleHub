"""Проверка и безопасное обновление открытой папки src/juggle_hub/ (Яндекс.Диск _JUGGLE_HUB -> fallback GitHub)."""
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
DEFAULT_LOCAL_ZIP_NAME = "juggle_hub_src.zip"


def parse_semver(raw: str) -> Tuple[int, int, int]:
    m = re.search(r"(\d+)\.(\d+)\.(\d+)", str(raw or ""))
    if not m:
        return (0, 0, 0)
    return (int(m.group(1)), int(m.group(2)), int(m.group(3)))


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            h.update(chunk)
    return h.hexdigest().lower()


def _parse_sha256_text(txt: str, target_name: str) -> Optional[str]:
    low_name = (target_name or "").lower()
    lines = [ln.strip() for ln in (txt or "").splitlines() if ln.strip()]
    for line in lines:
        parts = line.split()
        if len(parts) >= 2 and re.fullmatch(r"[0-9a-fA-F]{64}", parts[0]):
            if (low_name and low_name in parts[-1].lower()) or len(lines) == 1:
                return parts[0].lower()
    return None


def _base_update_info(repo: Optional[str] = None) -> Dict[str, Any]:
    target_repo = repo or get_github_repo()
    repo_url = f"https://github.com/{target_repo}"
    return {
        "ok": True,
        "source": "none",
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
        "local_zip": "",
        "sha256": "",
    }


def _resolve_local_zip(shared_meta_dir: Path, raw_name: str) -> Optional[Path]:
    name = str(raw_name or DEFAULT_LOCAL_ZIP_NAME).strip().replace("\\", "/")
    if not name or name.startswith("/") or ".." in name.split("/") or re.match(r"^[a-zA-Z]:", name):
        return None
    base = shared_meta_dir.resolve()
    cand = (base / name).resolve()
    if not cand.is_relative_to(base) or not cand.is_file():
        return None
    return cand


def check_local_update(
    shared_meta_dir: Optional[Path],
    repo: Optional[str] = None,
) -> Optional[Dict[str, Any]]:
    """Мгновенная офлайн-проверка обновлений через _JUGGLE_HUB/VERSION.json + juggle_hub_src.zip + SHA-256."""
    if not shared_meta_dir:
        return None
    manifest_file = shared_meta_dir / "VERSION.json"
    if not manifest_file.is_file():
        return None
    try:
        manifest = json.loads(manifest_file.read_text(encoding="utf-8"))
        if not isinstance(manifest, dict):
            return None
    except Exception:
        return None

    tag = str(manifest.get("version") or "").lstrip("vV").strip()
    if not tag or parse_semver(tag) == (0, 0, 0):
        return None

    info = _base_update_info(repo=repo)
    info["source"] = "yandex_disk"
    info["latest_version"] = tag
    info["release_notes"] = str(manifest.get("release_notes") or manifest.get("notes") or "")[:3000]

    has_newer = parse_semver(tag) > parse_semver(APP_VERSION)
    if not has_newer:
        info["status"] = "up_to_date"
        return info

    zip_name = str(manifest.get("zip_file") or DEFAULT_LOCAL_ZIP_NAME).strip()
    zip_path = _resolve_local_zip(shared_meta_dir, zip_name)
    if not zip_path:
        info["status"] = "syncing"
        return info
    try:
        if zip_path.stat().st_size <= 0 or zip_path.stat().st_size > MAX_RELEASE_ZIP_BYTES:
            info["status"] = "invalid_zip"
            return info
        actual_sha = _sha256_file(zip_path)
    except OSError:
        info["status"] = "syncing"
        return info

    expected_sha = str(manifest.get("sha256") or manifest.get("zip_sha256") or "").strip().lower()
    if not expected_sha:
        sums_file = shared_meta_dir / "SHA256SUMS.txt"
        if sums_file.is_file():
            try:
                expected_sha = _parse_sha256_text(sums_file.read_text(encoding="utf-8", errors="ignore"), zip_path.name) or ""
            except OSError:
                expected_sha = ""
    if expected_sha and not re.fullmatch(r"[0-9a-f]{64}", expected_sha):
        info["status"] = "invalid_sha256"
        return info
    if expected_sha and actual_sha != expected_sha:
        info["status"] = "sha256_mismatch"
        return info
    if not zipfile.is_zipfile(zip_path):
        info["status"] = "syncing"
        return info

    info.update(
        {
            "has_update": True,
            "status": "update_available",
            "local_zip": zip_path.name,
            "sha256": actual_sha,
        }
    )
    return info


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
    base = _base_update_info(repo=target_repo)
    base["source"] = "github"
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


def check_updates(
    shared_meta_dir: Optional[Path] = None,
    repo: Optional[str] = None,
    timeout: float = 12.0,
) -> Dict[str, Any]:
    """Приоритет: Яндекс.Диск (_JUGGLE_HUB/VERSION.json + zip + SHA-256), fallback: GitHub Releases."""
    local = check_local_update(shared_meta_dir, repo=repo)
    if local and local.get("has_update"):
        return local
    gh = check_github_update(repo=repo, timeout=timeout)
    if gh.get("has_update"):
        return gh
    if local and gh.get("status") in {"offline", "no_releases_yet"}:
        return local
    return gh


def _expected_sha256(sha_url: str, zip_url: str) -> Optional[str]:
    if not sha_url:
        return None
    txt = _http_get(sha_url, timeout=6.0, max_bytes=64_000).decode("utf-8", errors="ignore")
    zip_name = zip_url.rsplit("/", 1)[-1].lower()
    return _parse_sha256_text(txt, zip_name)


def _install_zip_bytes(
    data: bytes,
    package_dir: Path,
    expected_sha: Optional[str],
    latest_version: str,
    source: str,
) -> Dict[str, Any]:
    if not data or len(data) > MAX_RELEASE_ZIP_BYTES:
        raise ValueError("Размер архива обновления вне допустимых пределов (до 20 МБ).")
    actual_sha = hashlib.sha256(data).hexdigest().lower()
    if expected_sha and actual_sha != expected_sha.lower():
        raise ValueError("Контрольная сумма SHA-256 архива не совпала — обновление отменено!")

    with tempfile.TemporaryDirectory() as tmp:
        tmp_root = Path(tmp)
        tmp_resolved = tmp_root.resolve()
        with zipfile.ZipFile(io.BytesIO(data)) as zf:
            for member in zf.infolist():
                dest = (tmp_root / member.filename).resolve()
                if not dest.is_relative_to(tmp_resolved):
                    raise ValueError("Обнаружен небезопасный путь в архиве обновления.")
            zf.extractall(tmp_root)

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
            for item in backup_dir.rglob("*"):
                if item.is_file():
                    rel = item.relative_to(backup_dir)
                    dst = package_dir / rel
                    dst.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copy2(item, dst)
            raise

        if len(package_dir.parents) >= 2:
            install_root = package_dir.parents[1]
            dst_ver_file = install_root / "VERSION.json"
            meta: Dict[str, Any] = {}
            zip_ver_cand = src_pkg.parents[1] / "VERSION.json" if len(src_pkg.parents) >= 2 else None
            zip_ver_file = (
                zip_ver_cand
                if (zip_ver_cand and zip_ver_cand.is_file())
                else next(tmp_root.rglob("VERSION.json"), None)
            )
            for cand_ver in (dst_ver_file, zip_ver_file):
                if cand_ver and cand_ver.is_file():
                    try:
                        loaded = json.loads(cand_ver.read_text(encoding="utf-8"))
                        if isinstance(loaded, dict):
                            meta.update(loaded)
                    except Exception:
                        pass
            for transient_key in ("zip_file", "sha256", "zip_sha256", "release_notes"):
                meta.pop(transient_key, None)
            if not meta.get("name") or str(meta.get("name")).strip().lower() == "juggle hub":
                meta["name"] = "JUGGLINK"
            meta.setdefault("repo", get_github_repo())
            meta.setdefault("mode", "data_only")
            meta.setdefault("no_auto_exec", True)
            meta["version"] = latest_version
            try:
                install_root.mkdir(parents=True, exist_ok=True)
                dst_ver_file.write_text(
                    json.dumps(meta, ensure_ascii=False, indent=2) + "\n",
                    encoding="utf-8",
                )
            except OSError:
                pass

    return {
        "ok": True,
        "source": source,
        "updated_to": latest_version,
        "sha256": actual_sha[:16],
        "restart_required": True,
    }


def apply_local_update(package_dir: Path, shared_meta_dir: Path) -> Dict[str, Any]:
    """Применяет обновление напрямую из _JUGGLE_HUB/VERSION.json + juggle_hub_src.zip с проверкой SHA-256."""
    info = check_local_update(shared_meta_dir)
    if not info:
        raise ValueError("Локальный манифест _JUGGLE_HUB/VERSION.json не найден.")
    if info.get("status") == "sha256_mismatch":
        raise ValueError("Контрольная сумма SHA-256 архива в _JUGGLE_HUB не совпала — обновление отменено!")
    if not info.get("has_update") or not info.get("local_zip"):
        raise ValueError("В папке _JUGGLE_HUB нет готового нового архива обновления.")
    zip_path = _resolve_local_zip(shared_meta_dir, str(info["local_zip"]))
    if not zip_path:
        raise ValueError("Архив обновления вне разрешённой папки _JUGGLE_HUB.")
    data = zip_path.read_bytes()
    return _install_zip_bytes(
        data=data,
        package_dir=package_dir,
        expected_sha=str(info.get("sha256") or "") or None,
        latest_version=str(info["latest_version"]),
        source="yandex_disk",
    )


def apply_github_update(package_dir: Path, repo: Optional[str] = None) -> Dict[str, Any]:
    """Скачивает релиз с GitHub, проверяет SHA-256, делает .bak и обновляет src/juggle_hub/."""
    info = check_github_update(repo=repo, timeout=14.0)
    if not info.get("zip_url"):
        raise ValueError("В релизе на GitHub не найден архив обновления.")
    data = _http_get(info["zip_url"], timeout=20.0, max_bytes=MAX_RELEASE_ZIP_BYTES)
    expected = _expected_sha256(info.get("sha256_url", ""), info["zip_url"])
    return _install_zip_bytes(
        data=data,
        package_dir=package_dir,
        expected_sha=expected,
        latest_version=str(info["latest_version"]),
        source="github",
    )


def apply_update(
    package_dir: Path,
    shared_meta_dir: Optional[Path] = None,
    repo: Optional[str] = None,
) -> Dict[str, Any]:
    """Приоритетно обновляется из _JUGGLE_HUB на Яндекс.Диске, иначе — fallback на GitHub Releases."""
    if shared_meta_dir:
        local = check_local_update(shared_meta_dir, repo=repo)
        if local and local.get("status") == "sha256_mismatch":
            raise ValueError("Контрольная сумма SHA-256 архива в _JUGGLE_HUB не совпала — обновление отменено!")
        if local and local.get("has_update"):
            return apply_local_update(package_dir, shared_meta_dir)
    return apply_github_update(package_dir, repo=repo)
