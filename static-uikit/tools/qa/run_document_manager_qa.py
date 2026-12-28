"""End-to-end DOC Wizard UI, portable project and integration package checks.

Run with Python 3.11+, Playwright, PyMuPDF and Node.js. Install Chromium via
'playwright install chromium' or set DOC_WIZARD_CHROME to a local executable.
The actual Node server chooses its own loopback port and uses temporary drafts.
"""

from __future__ import annotations

import base64
import hashlib
import io
import json
import os
from pathlib import Path
import subprocess
import tempfile
import zipfile

import fitz
from playwright.sync_api import Page, expect, sync_playwright

QA_DIR = Path(__file__).resolve().parent
SERVER = QA_DIR.parent / "document-manager-server.cjs"
SOURCE = "umi.contracts.contract_number"
VALUE = "00123/QA-987"
NAME = "Тестовый Клиент"


def action(page: Page, name: str):
    return page.locator(f'button[data-a="{name}"]:visible').first


def download(page: Page, button) -> bytes:
    with page.expect_download() as event:
        button.click()
    return event.value.path().read_bytes()


def preview(page: Page) -> None:
    page.locator('[data-a="handoff"], #modal[open]').first.wait_for()
    if page.locator("#modal[open]").count():
        raise AssertionError(page.locator("#modal").inner_text()[:450])
    expect(action(page, "pdf")).to_be_visible()


def package(page: Page, expected_id: str | None = None):
    """Read the actual download. Parse the generated map as data only."""
    pdf = download(page, action(page, "pdf"))
    action(page, "handoff").click()
    archive = download(page, page.locator('#modal button[type="submit"]'))
    with zipfile.ZipFile(io.BytesIO(archive)) as bundle:
        assert bundle.testzip() is None
        manifest = json.loads(bundle.read("manifest.json"))
        paths = manifest["files"]
        assert len(paths) == 7 and len(bundle.namelist()) == 8
        assert set(bundle.namelist()) == {"manifest.json", *paths.values()}
        assert manifest["validation"]["ok"]
        assert pdf == bundle.read(paths["preview"]), "ZIP differs from the checked PDF"
        source = bundle.read(paths["source"])
        digest = hashlib.sha256(source).hexdigest()
        assert digest == manifest["sourcePdfSha256"]
        project = json.loads(bundle.read(paths["project"]))
        assert project["sourcePdfSha256"] == digest
        assert not project.get("embeddedPdf") and not project["manager"].get("profiles")
        registry = json.loads(bundle.read(paths["registry"]))
        variables = json.loads(bundle.read(paths["variables"]))
        assert len({v["key"] for v in variables}) == len(variables)
        snapshot = json.loads(bundle.read(paths["data"]))
        assert snapshot["synthetic"] and len(snapshot["profiles"]) == 1
        script = bundle.read(paths["map"]).decode("utf-8")
        template, _ = json.JSONDecoder().raw_decode(script.split("  var TEMPLATE = ", 1)[1])
    key = manifest["templateId"]
    assert project["templateId"] == snapshot["templateId"] == registry["overlayTemplateId"] == template["id"] == key
    assert {f["id"] for f in project["manager"]["fields"]} == {f["id"] for f in template["fields"]}
    if expected_id:
        assert expected_id == key
        # Match the JSON wire format, omitting optional JS properties set to undefined.
        original = json.loads(page.evaluate("id => JSON.stringify(CRMDocumentEngine.fieldMaps[id].fields)", key))
        assert original == template["fields"], f"{key}: changed production bindings or geometry"
    with fitz.open(stream=pdf, filetype="pdf") as filled, fitz.open(stream=source, filetype="pdf") as blank:
        assert len(blank) == len(filled) == template["expectedPages"]
        assert not any(list(sheet.widgets()) for sheet in filled)
    # Check the package independently of the editor's draft or preview cache.
    # No uploaded JavaScript is executed. The source PDF is read from the ZIP.
    checked = page.evaluate("""async ({map, data, source}) => {
        const bytes = Uint8Array.from(atob(source), ch => ch.charCodeAt(0));
        const url = URL.createObjectURL(new Blob([bytes], {type:'application/pdf'}));
        try {
            const report = await CRMDocumentEngine.overlayRenderer.preflight(
                {...map, templateUrl:url}, data, {validatePayload:true});
            return [report.ok, report.fingerprint];
        } finally { URL.revokeObjectURL(url); }
    }""", {"map": template, "data": snapshot["profiles"][0]["payload"],
            "source": base64.b64encode(source).decode("ascii")})
    assert checked == [True, manifest["validation"]["fingerprint"]], f"{key}: package replay diverged"
    return pdf, project, template, snapshot["profiles"][0]["payload"]


def import_portable(page: Page, data: bytes):
    with page.expect_file_chooser() as chooser:
        action(page, "import").click()
    chooser.value.set_files({"name": "sample.builder.json", "mimeType": "application/json", "buffer": data})


def placement_test(page: Page):
    """Use the first three text rows of the supplied IIS sample."""
    fields = page.locator(".marks .field")
    fields.first.wait_for()
    guides = page.locator(".snap-guide")

    def box(index):
        return fields.nth(index).bounding_box()

    def center(index):
        r = box(index)
        return r["x"] + r["width"] / 2, r["y"] + r["height"] / 2

    def start(dx, dy):
        x, y = center(0)
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x + dx, y + dy, steps=4)

    origin, middle = box(0), box(1)
    start(3, 7)
    assert guides.count() and abs(box(0)["x"] - origin["x"]) < .05
    page.keyboard.down("Alt")
    assert not guides.count() and abs(box(0)["x"] - origin["x"] - 3) < .05
    page.keyboard.up("Alt")
    assert guides.count()
    page.keyboard.press("Escape")
    page.mouse.up()
    assert abs(box(0)["y"] - origin["y"]) < .05 and not guides.count()

    start(16, 6)
    page.mouse.up()
    left = box(0)["x"]
    assert abs(left - origin["x"]) > 5
    page.keyboard.down("Shift")
    for idx in (1, 3):
        page.mouse.click(*center(idx))
    page.keyboard.up("Shift")
    action(page, "arrange/left").click()
    assert all(abs(box(i)["x"] - left) < .05 for i in (0, 1, 3))
    action(page, "arrange/space-y").click()
    assert abs((box(0)["y"] + box(3)["y"]) / 2 - box(1)["y"]) < .05
    for _ in range(3):
        page.keyboard.press("Control+z")
    assert abs(box(1)["y"] - middle["y"]) < .05 and abs(box(0)["x"] - origin["x"]) < .05
    print("PASS  magnet, Alt, Escape, group alignment, equal spacing and undo", flush=True)


def demo(page: Page):
    action(page, "browse").click()
    action(page, "demo").click()
    placement_test(page)
    action(page, "tool/text").click()
    page.locator(".marks").click(position={"x": 85, "y": 45})
    page.locator("#pickFind").fill(SOURCE)
    action(page, "choose/" + SOURCE).click()
    action(page, "data").click()
    page.locator(f'[data-key="{SOURCE}"]').fill(VALUE)
    page.locator('[data-key="subject.displayName"]').fill(NAME)
    page.locator('#modal button[type="submit"]').click()
    preview(page)
    pdf, project, template, payload = package(page)
    assert payload["sourceOverrides"][SOURCE] == VALUE
    assert VALUE not in json.dumps(template, ensure_ascii=False)
    with fitz.open(stream=pdf, filetype="pdf") as rendered:
        assert rendered[0].search_for(VALUE)
        assert rendered[0].search_for(NAME)
    action(page, "menu").click()
    saved = download(page, action(page, "copy"))
    portable = json.loads(saved)
    source = base64.b64decode(portable["embeddedPdf"], validate=True)
    assert hashlib.sha256(source).hexdigest() == project["sourcePdfSha256"]

    # A different PDF with the original hash must not overwrite the saved draft.
    page.locator("header .logo").click()
    action(page, "browse").click()
    tampered = {**portable, "embeddedPdf": base64.b64encode(source + b"\n").decode("ascii")}
    import_portable(page, json.dumps(tampered).encode("utf-8"))
    expect(page.locator("#toast")).to_contain_text("отличается")
    expect(page.locator("#browseList")).to_be_visible()
    page.reload()
    drafts = page.locator('.cards button[data-a^="open/"]')
    expect(drafts).to_have_count(1)
    drafts.click()
    action(page, "data").click()
    expect(page.locator(f'[data-key="{SOURCE}"]')).to_have_value(VALUE)
    expect(page.locator('[data-key="subject.displayName"]')).to_have_value(NAME)
    page.keyboard.press("Escape")
    page.locator("header .logo").click()
    action(page, "browse").click()
    import_portable(page, saved)
    action(page, "check").click()
    preview(page)
    _, _, reopened, replay = package(page)
    assert template == reopened and payload == replay

    # Move the placement in the editor. The old result must no longer be offered.
    action(page, "edit").click()
    placement = next(f for f in template["fields"] if f.get("source") == SOURCE)
    page.locator(f'.field[data-id="{placement["id"]}"]').click()
    page.keyboard.press("ArrowRight")
    expect(action(page, "handoff")).not_to_be_visible()
    expect(action(page, "pdf")).not_to_be_visible()
    action(page, "check").click()
    preview(page)
    _, _, moved, _ = package(page)
    changed = next(f for f in moved["fields"] if f["id"] == placement["id"])
    assert abs(changed["left"] - placement["left"] - 1) < .001

    # Verify the separate export guard even for a caller retaining a stale result.
    rejected = page.evaluate("""async ({portable, field, key}) => {
        const pm = await import('../assets/js/document-manager/project.js');
        const bytes = Uint8Array.from(atob(portable.embeddedPdf), ch => ch.charCodeAt(0));
        const doc = pm.fromFile(portable, bytes);
        const template = pm.mapping(doc);
        const payload = pm.payloadFor(doc, template);
        const uri = URL.createObjectURL(new Blob([bytes], {type:'application/pdf'}));
        try {
            const engine = CRMDocumentEngine.overlayRenderer;
            const report = await engine.preflight({...template, templateUrl:uri}, payload, {validatePayload:true});
            const rendered = await engine.render({...template, templateUrl:uri}, payload, {validatePayload:true});
            const result = {template, payload, report, sha:portable.sourcePdfSha256,
                            bytes:new Uint8Array(await rendered.arrayBuffer())};
            pm.pack(doc, result);
            function tryReusingResult() {
                try { pm.pack(doc, result); }
                catch (err) { return err.message; }
                return '';
            }
            const previous = doc.data[key];
            doc.data[key] = 'QA-UPDATED';
            const changedData = tryReusingResult();
            doc.data[key] = previous;
            const placement = doc.fields.find(f => f.id === field);
            placement.x += 1;
            placement.edited = true;
            return [changedData, tryReusingResult()];
        } finally { URL.revokeObjectURL(uri); }
    }""", {"portable": portable, "field": placement["id"], "key": SOURCE})
    assert all("изменились" in message for message in rejected), rejected
    print("PASS  demo, UMI input, PDF, ZIP, local and portable reopen, mismatched source and stale preview", flush=True)


def run(page: Page, url: str):
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.goto(url)
    assert page.url.endswith("/tools/document-template-builder.html")
    demo(page)
    page.locator("header .logo").click()
    action(page, "browse").click()
    ids = page.locator('#browseList [data-a^="catalog/"]').evaluate_all(
        "buttons => buttons.map(button => button.dataset.a.slice(8))")
    required = json.loads((QA_DIR / "document-identifier-manifest.json").read_text(encoding="utf-8"))
    assert {entry["id"] for entry in required["maps"]} <= set(ids)
    assert len(set(ids)) == len(ids)
    fields = pages = 0
    for index, key in enumerate(ids, 1):
        if index > 1:
            page.locator("header .logo").click()
            action(page, "browse").click()
        action(page, "catalog/" + key).click()
        action(page, "check").click()
        preview(page)
        _, _, template, _ = package(page, key)
        fields += len(template["fields"])
        pages += template["expectedPages"]
        print(f"PASS  {index}/{len(ids)}  {key}", flush=True)
    assert not errors, errors
    print(f"DOC Wizard QA: {len(ids)}/{len(ids)} catalog packages, {fields} fields, {pages} pages")


def main():
    with tempfile.TemporaryDirectory(prefix="doc-wizard-qa-") as directory:
        # A broken draft must remain untouched, without hiding other drafts.
        broken = Path(directory) / "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.json"
        broken.write_bytes(b"{")
        server = subprocess.Popen(
            ["node", str(SERVER)], stdout=subprocess.PIPE, text=True,
            env={**os.environ, "DOC_WIZARD_DATA": directory},
        )
        try:
            url = server.stdout.readline().strip()
            if not url.startswith("http://127.0.0.1:"):
                raise RuntimeError(f"Node server did not start: {url}")
            with sync_playwright() as pw:
                browser = pw.chromium.launch(executable_path=os.environ.get("DOC_WIZARD_CHROME"))
                try:
                    page = browser.new_page(viewport={"width": 1440, "height": 920}, accept_downloads=True)
                    page.set_default_timeout(20000)
                    run(page, url)
                    assert broken.read_bytes() == b"{"
                finally:
                    browser.close()
        finally:
            server.terminate()
            server.wait(timeout=10)


if __name__ == "__main__":
    main()
