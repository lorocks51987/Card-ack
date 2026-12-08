"""Envia Card-ACK (100% offline com qr.js embutido + Wi-Fi local) para o Galaxy Watch via SDB.

Tambem funciona publicado na Vercel (com Service Worker offline + /bio).
"""
from __future__ import annotations

import base64
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
INDEX_HTML = HERE / "index.html"
QR_JS = HERE / "qr.js"
FAVICON_PNG = HERE / "favicon.png"
REMOTE_PATH = "/opt/usr/home/owner/apps_rw/.shared/com.samsung.wbrowser/data/card.html"

SDB_CANDIDATES = [
    Path(r"C:\Program Files\Galaxy Watch Studio\tizen\tools\sdb.exe"),
    Path(r"C:\tizen-studio\tools\sdb.exe"),
]


def find_sdb() -> str:
    on_path = shutil.which("sdb")
    if on_path:
        return on_path
    for c in SDB_CANDIDATES:
        if c.exists():
            return str(c)
    raise FileNotFoundError("sdb.exe nao encontrado.")


def find_watch_ip() -> str:
    if len(sys.argv) > 1 and sys.argv[1].strip():
        return sys.argv[1].strip()
    slides_dir = HERE.parent / "passador-slides"
    if slides_dir.exists():
        sys.path.insert(0, str(slides_dir))
        try:
            import servidor
            ip, reason = servidor.discover_watch_ip()
            if ip:
                print(f"[AUTO] {reason}")
                return ip
        except Exception:
            pass
    return "192.168.0.143"


def build_single_file_html(wifi_password: str = "") -> str:
    html = INDEX_HTML.read_text(encoding="utf-8")
    qr_code = QR_JS.read_text(encoding="utf-8")
    # Embute qr.js inline para rodar 100% offline via file:// no relogio
    html = html.replace('<script src="qr.js"></script>', f"<script>\n{qr_code}\n</script>", 1)
    # Embute favicon PNG inline para aparecer nos Favoritos do Samsung Internet mesmo offline
    if FAVICON_PNG.exists():
        b64 = base64.b64encode(FAVICON_PNG.read_bytes()).decode("ascii")
        data_uri = f"data:image/png;base64,{b64}"
        html = html.replace('href="favicon.png"', f'href="{data_uri}"')
        html = html.replace('href="icon-192.png"', f'href="{data_uri}"')
    if wifi_password:
        html = html.replace(
            "data: { ssid: 'Way_Valeria_5G', password: '', security: 'WPA' }",
            f"data: {{ ssid: 'Way_Valeria_5G', password: {wifi_password!r}, security: 'WPA' }}",
            1,
        )
    return html


def main() -> None:
    sdb = find_sdb()
    watch_ip = find_watch_ip()
    target = watch_ip if ":" in watch_ip else f"{watch_ip}:26101"

    # Le senha do Wi-Fi de variavel de ambiente ou .env local (nunca hardcode em codigo publico)
    wifi_pass = os.environ.get("WIFI_PASSWORD", "")
    env_file = HERE / ".env"
    if not wifi_pass and env_file.exists():
        for line in env_file.read_text(encoding="utf-8", errors="replace").splitlines():
            if line.strip().startswith("WIFI_PASSWORD="):
                wifi_pass = line.split("=", 1)[1].strip().strip('"').strip("'")

    bundled = build_single_file_html(wifi_password=wifi_pass)
    with tempfile.NamedTemporaryFile("w", suffix=".html", delete=False, encoding="utf-8") as tf:
        tf.write(bundled)
        tmp_path = Path(tf.name)

    try:
        subprocess.run([sdb, "connect", watch_ip], check=False)
        subprocess.run([sdb, "-s", target, "push", str(tmp_path), REMOTE_PATH], check=True)
        cmd = (
            f"chmod 644 {REMOTE_PATH}; "
            "input_generator_tool device_wakeup; sleep 1; "
            "launch_app com.samsung.wbrowser __APP_SVC_OP_TYPE__ "
            f"http://tizen.org/appcontrol/operation/view __APP_SVC_URI__ 'file://{REMOTE_PATH}'"
        )
        subprocess.run([sdb, "-s", target, "shell", cmd], check=True)
        print("\nPRONTO! Card-ACK aberto no relogio (100% offline).")
        print("-> Salve nos Favoritos do Samsung Internet ('...' na borda direita).")
    finally:
        tmp_path.unlink(missing_ok=True)


if __name__ == "__main__":
    main()
