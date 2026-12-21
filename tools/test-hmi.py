#!/usr/bin/env python3
"""Run the popup and settings simulations without a radio or native build."""
from pathlib import Path
from runpy import run_path
from subprocess import run
from tempfile import TemporaryDirectory

tools = Path(__file__).resolve().parent
stock = run_path(str(tools / "test-install.py"))["STOCK"]
with TemporaryDirectory() as stage:
    root = Path(stage) / "fordhmi/qml"
    for name, source in stock.items():
        path = root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(source.encode())
    run(["sh", tools / "apply-hmi-fragments.sh", stage, tools.parent / "payload/hmi"], check=True)
    run(["node", tools / "test-hmi-behavior.js", root], check=True)
    print("Popup and settings simulations passed")
