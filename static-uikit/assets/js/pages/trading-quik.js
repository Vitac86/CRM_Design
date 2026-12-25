// Static UI only. No requests, credentials or persistent changes.
(function () {
  const dialog = document.querySelector('#quik-dialog');
  if (!dialog) return;

  const title = dialog.querySelector('#quik-title');
  const scope = dialog.querySelector('#quik-scope');
  const summary = dialog.querySelector('.crm-quik-summary');
  const description = dialog.querySelector('#quik-description');
  const confirm = dialog.querySelector('[data-action="confirm-quik"]');
  const cancel = dialog.querySelector('[autofocus]');
  const picker = dialog.querySelector('.crm-quik-code');
  const select = picker && picker.querySelector('select');
  const codesByUid = new Map();
  let onConfirm;

  function show(heading, rows, message, label, action) {
    title.textContent = heading;
    summary.replaceChildren();
    for (const [key, value] of rows) {
      const term = document.createElement('dt');
      const detail = document.createElement('dd');
      term.textContent = key;
      detail.textContent = value;
      summary.append(term, detail);
    }
    description.textContent = message;
    if (picker) picker.hidden = true;
    onConfirm = action;
    confirm.textContent = label || '';
    confirm.hidden = !action;
    confirm.disabled = false;
    cancel.textContent = action ? 'Отмена' : 'Закрыть';
    if (dialog.open) title.focus();
    else dialog.showModal();
  }

  function previewAll() {
    // Counts describe demo profiles. A real job would reconcile every UID
    // against a fresh export, independently of the visible registry page.
    const profiles = document.querySelectorAll('tr[data-entity="trading-profile"]');
    const changes = Array.from(profiles).filter(row => row.dataset.demoQuikChange);
    const roles = changes.filter(row => row.dataset.demoQuikChange === 'roles').length;
    scope.textContent = 'Все UID в QUIK, включая заблокированные. Фильтры и номер страницы не влияют на выборку.';
    const totals = [
      ['Всего профилей', profiles.length],
      ['Изменятся роли и коды', roles],
      ['Изменится срок', changes.length - roles],
      ['Без изменений', profiles.length - changes.length]
    ];
    if (!changes.length) {
      show('Права актуальны', totals, 'Повторное обновление не требуется.');
      return;
    }
    show('Обновить права всех пользователей?', totals,
      'Сверяем роли, коды и сроки с CRM. Действующие ручные назначения сохраняются. Пароли и настройки 2FA остаются прежними.',
      'Обновить права', function () {
        changes.forEach(row => { delete row.dataset.demoQuikChange; });
        show('Результат обновления', [
          ['Всего профилей', profiles.length],
          ['Обновлено', changes.length],
          ['Без изменений', profiles.length - changes.length]
        ], 'Демонстрация завершена. Изменения действуют только до перезагрузки страницы.');
      });
  }

  function previewTerminal(button) {
    const terminal = button.closest('.crm-terminal-card');
    const uid = terminal.querySelector('[data-role="quik-uid"]').textContent.trim();
    const name = terminal.querySelector('.crm-terminal-title').textContent.trim();
    const primary = document.querySelector('.crm-trading-code').textContent.trim();
    const extra = codesByUid.get(uid) || [];
    const accounts = [primary].concat(extra).join(', ');
    scope.textContent = name + ' · UID ' + uid;

    switch (button.dataset.action) {
      case 'compare-quik-rights':
        show('Сверка прав с CRM', [
          ['Торговые роли', 'Совпадают'],
          ['Коды договоров', accounts],
          ['Срок доступа', 'Совпадает с CRM']
        ], 'В демонстрационном профиле расхождений нет. Сверка доступна только для чтения.');
        break;
      case 'reset-terminal-password':
        show('Перевыдать пароль?', [
          ['Основание', 'Запрос клиента'],
          ['Коды договоров', accounts]
        ], 'Подтвердите, что клиент запросил новый пароль. Прежний пароль этого UID перестанет действовать. Права и 2FA сохранятся.',
        'Перевыдать пароль', function () {
          show('Заявка на перевыдачу', [['UID', uid], ['Статус', 'Демо']],
            'Запрос подтверждён в макете. Пароль не создавался и не отправлялся.');
        });
        break;
      case 'add-quik-code':
        show('Добавить код договора', [['Текущие коды', accounts]],
          'Выберите договор с действующей доверенностью. Остальные коды и общий срок UID сохранятся.',
          'Добавить код', function () {
            const code = select.value;
            if (!code || extra.includes(code)) return;
            codesByUid.set(uid, extra.concat(code));
            show('Код добавлен в макете', [['Было', accounts], ['Стало', accounts + ', ' + code]],
              'Дополнительный код учитывается при сверке этого UID до перезагрузки страницы.');
          });
        select.value = '';
        for (const option of select.options) {
          option.disabled = extra.includes(option.value) || option.value === primary;
        }
        picker.hidden = false;
        confirm.disabled = true;
        if (!Array.from(select.options).some(option => option.value && !option.disabled)) {
          show('Коды уже добавлены', [['Текущие коды', accounts]], 'Других доступных договоров нет.');
        }
        break;
    }
  }

  if (select) select.addEventListener('change', function () {
    confirm.disabled = !select.value;
  });
  document.querySelectorAll('[aria-controls="quik-dialog"]').forEach(button => {
    button.addEventListener('click', function () {
      if (button.dataset.action === 'sync-all-quik-rights') previewAll();
      else previewTerminal(button);
    });
  });
  dialog.querySelectorAll('[data-action="close-quik-dialog"]').forEach(button => {
    button.addEventListener('click', () => dialog.close());
  });
  dialog.addEventListener('click', function (event) {
    if (event.target !== dialog) return;
    const box = dialog.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right ||
        event.clientY < box.top || event.clientY > box.bottom) dialog.close();
  });
  confirm.addEventListener('click', function () {
    if (dialog.open && !confirm.disabled && onConfirm) onConfirm();
  });
}());
