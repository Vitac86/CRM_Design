"""Full-page compatibility checks for the subject cards and Document Wizard.

    python static-uikit/tools/qa/run_document_delivery_tests.py

Uses the same local Chromium driver and synthetic data as run_wizard_tests.py.
"""

import unittest

from headless_browser import Chrome, Server
from run_wizard_tests import (COMPANY, INDIVIDUAL, click_document, fill_extra_fields,
                              generate, open_wizard)


CARD_CHECKS = r"""
(async function () {
  const find = selector => document.querySelector(selector);
  const form = find('[data-form="document-delivery"]');
  const role = name => form.querySelector('[data-role="delivery-' + name + '"]');
  const lk = form.querySelector('[data-delivery-channel="lk"]');
  const email = form.querySelector('[data-delivery-channel="email"]');
  const {subject, message, requiresSignature} = form.elements;
  const tick = () => new Promise(resolve => setTimeout(resolve, 0));
  const names = () => Array.from(role('file-list').querySelectorAll('strong'), el => el.textContent);
  const check = (condition, reason) => { if (!condition) throw new Error(reason); };
  function select(input, filenames) {
    const transfer = new DataTransfer();
    filenames.forEach((name, i) => transfer.items.add(new File([String(i)], name)));
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', {bubbles: true}));
  }

  find('[data-tab-target="documents"]').click();
  find('[data-action="open-document-form"]').click();
  select(find('#document-upload-file'), ['Архив.pdf']);
  lk.click();
  check(!role('error').hidden && !role('dropzone').hidden, 'empty delivery was not validated');

  select(role('file-input'), ['Акт.pdf', 'Акт.pdf']);
  check(!role('file-input').files.length, 'native picker was not reset');
  const drop = new DataTransfer();
  drop.items.add(new File(['3'], 'Ещё.txt'));
  role('dropzone').dispatchEvent(new DragEvent('drop', {dataTransfer: drop, bubbles: true, cancelable: true}));
  check(names().join('|') === 'Акт.pdf|Акт (1).pdf|Ещё.txt', 'selection, collision or drop');
  role('file-list').querySelector('button').click();
  subject.value = 'Тест';
  message.value = 'Вложение';
  requiresSignature.checked = false;

  // A cancelled email click must not supply a channel for a later plain submit.
  email.addEventListener('click', e => e.preventDefault(), {once:true});
  email.click();
  await tick();
  form.dispatchEvent(new Event('submit', {bubbles:true, cancelable:true}));
  await tick();
  check(!role('error').hidden && names().length === 2 && subject.value === 'Тест',
        'ambiguous submission must keep the draft');

  lk.click();
  check(lk.disabled && email.disabled, 'both channels must lock during delivery');
  await tick();
  check(!role('status').hidden && role('status').textContent.includes('Документов: 2'), 'LK delivery');
  check(!names().length && !subject.value && !message.value && requiresSignature.checked, 'success reset');
  check(!lk.disabled && !email.disabled, 'buttons must unlock');

  select(role('file-input'), ['Ещё.txt']);
  subject.value = 'Повторно';
  email.click();
  await tick();
  check(!role('status').hidden && role('status').textContent.includes('Документов: 1'), 'email retry');
  check(find('#doc-title').value === 'Архив' && !find('[data-role="document-file-preview"]').hidden,
        'delivery changed the independent registration form');
}())
"""


class DocumentCompatibility(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = Server()
        cls.addClassCleanup(cls.server.stop)
        cls.browser = Chrome()
        cls.addClassCleanup(cls.browser.stop)

    def test_delivery(self):
        for page in ('subject-card', 'subject-card-individual'):
            for legacy in (False, True):
                with self.subTest(page=page, legacy=legacy):
                    self.browser.goto(f'{self.server.base}/pages/{page}.html')
                    if legacy:
                        self.browser.eval('if (window.SubmitEvent) delete SubmitEvent.prototype.submitter;'
                                          'delete Promise.prototype.finally;')
                    self.browser.eval(CARD_CHECKS, await_promise=True)
                    self.assertFalse(self.browser.console)

    def test_wizard_without_finally(self):
        for subject, doc, count in ((INDIVIDUAL, 'code-word-request', 1),
                                    (COMPANY, 'brokerage-starter-package', 3)):
            with self.subTest(doc=doc):
                open_wizard(self.browser, self.server, subject)
                self.assertTrue(click_document(self.browser, doc))
                fill_extra_fields(self.browser)
                self.browser.eval('delete Promise.prototype.finally')
                for _ in range(2):
                    result = generate(self.browser)
                    self.assertEqual(result['downloads'], count, result['status'])
                    self.assertFalse(self.browser.eval("document.getElementById('docwiz-generate-pdf-btn').disabled"))
                self.assertFalse(self.browser.console)


if __name__ == '__main__':
    unittest.main()
