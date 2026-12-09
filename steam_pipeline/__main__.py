import argparse
import sys
from pathlib import Path

from .build import build
from .inputs import obtain, read_lock


def main():
    parser = argparse.ArgumentParser(description="Refresh the Steam hardware recommendation database.")
    parser.add_argument("command", choices=("fetch", "build", "update"))
    parser.add_argument("--lock", type=Path, default=Path("sources.lock.json"))
    parser.add_argument("--raw", type=Path, default=Path("data/raw"))
    parser.add_argument("--output", type=Path, default=Path("dist"))
    args = parser.parse_args()
    try:
        lock = read_lock(args.lock)
        if args.command == "fetch":
            for source in lock["sources"]:
                print(obtain(args.raw, source, download=True), flush=True)
        else:
            print(build(lock, args.raw, args.output, fetch=args.command == "update"))
    except (OSError, ValueError) as error:
        parser.exit(1, f"{error}\n")


if __name__ == "__main__":
    sys.exit(main())
