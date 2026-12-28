"""Build the portable Windows release from the same entry point as the checkout."""

import argparse
from pathlib import Path
import re
import zipfile

ROOT = Path(__file__).resolve().parents[1]
PAGE = "tools/document-template-builder.html"


def resources():
    # Allowlist release inputs. Never walk the working directory or bundle
    # local projects, customer handoffs, test fixtures or previous releases.
    files = {
        PAGE, "DOC Wizard.cmd", "tools/start-template-builder.ps1",
        "tools/document-manager-server.cjs", "assets/css/pages/document-manager.css",
        "assets/js/document-manager/LICENSES.txt",
        "assets/document-manager-samples/IIS_v1.pdf",
        "assets/document-manager-samples/IIS_v2.pdf",
        "assets/vendor/pdfjs/pdf.mjs", "assets/vendor/pdfjs/pdf.worker.mjs",
        "assets/vendor/pdfjs/LICENSE", "assets/vendor/pdfjs/README.md",
        "assets/fonts/pdf/LiberationSerif-LICENSE.txt", "assets/fonts/pdf/README.md",
    }
    html = (ROOT / PAGE).read_text(encoding="utf-8")
    scripts = re.findall(r'<script[^>]+src="\.\./(assets/[\w./-]+\.js)"', html)
    files.update(scripts)
    for script in scripts:
        if script.startswith("assets/js/document-field-maps/"):
            files.add("assets/document-pdf-templates/" + Path(script).stem + ".pdf")
    for pattern in ("assets/fonts/inter/*.woff2", "assets/fonts/inter-tight/*.woff2",
                    "assets/fonts/pdf/*.ttf", "assets/js/document-manager/*.js"):
        files.update(path.relative_to(ROOT).as_posix() for path in ROOT.glob(pattern))
    for name in sorted(files):
        yield ROOT / name, name
    yield ROOT / "docs/doc-wizard.md", "README.md"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--runtime", required=True, type=Path,
                        help="Folder containing Windows x64 node.exe and LICENSE-node.txt")
    parser.add_argument("--out", required=True, type=Path, help="Destination ZIP file")
    args = parser.parse_args()
    files = list(resources())
    for name in ("node.exe", "LICENSE-node.txt"):
        files.append((args.runtime / name, "runtime/" + name))
    for source, _ in files:
        if not source.is_file():
            parser.error(f"Required file missing: {source}")
    if args.out.suffix.lower() != ".zip":
        parser.error("--out must be a ZIP file")
    args.out.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(args.out, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as archive:
        for source, name in files:
            archive.write(source, "DOC Wizard/" + name)
    print(f"{len(files)} files in {args.out}")


if __name__ == "__main__":
    main()
