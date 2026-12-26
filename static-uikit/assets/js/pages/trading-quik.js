// Page adapter and interactions. This demo deliberately lives only for the current page load.
(function () {
  'use strict';

  const shell = document.querySelector('body[data-page="trading"] .crm-trading-shell');
  if (!shell || !window.CRMTradingRights || !window.CRMTradingRightsView) return;

  const find = selector => shell.querySelector(selector);
  const workspace = find('.crm-quik');
  const record = find('.crm-quik-record');
  const search = find('#quik-search');
  const sort = find('#quik-sort');
  const list = find('.crm-quik-list');
  const nav = find('[data-trading-nav]');
  const footer = find('.crm-quik-footer');
  const title = find('.crm-page-subtitle');
  const caption = title.textContent;
  const dialog = document.getElementById('quik-dialog');
  const ok = dialog.querySelector('[data-quik-action="confirm"]');
  const ack = dialog.querySelector('.crm-quik-ack');
  const check = ack.querySelector('input');
  const { node, line, hint, note, button, select, table, description, logView } = window.CRMTradingRightsView;
  const queues = [
    ['all', 'Все UID'], ['change', 'К обновлению'], ['soon', 'До 14 дней'],
    ['review', 'На проверку'], ['multi', 'Несколько кодов'], ['locked', 'Заблокированы']
  ];

  // Snapshot all rows once, including those hidden by the existing CRM filters and pager.
  const registry = Array.from(shell.querySelectorAll('tr[data-entity="trading-profile"]'));
  const keys = ['client', 'code', 'investor', 'risk', 'agreement', 'manager', 'trade-mode', 'expiry', 'status'];
  const columns = new Map(Array.from(shell.querySelectorAll('[data-entity="trading-table"] th[data-sort-key]'),
    th => [th.dataset.sortKey, th.cellIndex]));
  if (!keys.every(key => columns.has(key))) return;
  const cell = (tr, key) => tr.cells[columns.get(key)];
  const profiles = registry.map(tr => keys.map(key => cell(tr, key).textContent.trim().replace(/\s+/g, ' ')));
  const clean = value => value.toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9]/g, '');
  const now = () => new Date().toLocaleTimeString('ru-RU', { hour12: false });
  const events = [];
  let model, view, selected, result, confirmAction;
  let mode = 'profiles';
  let queue = 'all';
  let tab = 0;
  let mobileDetail = false;
  let unknownUid = false;

  function initialize() {
    model = window.CRMTradingRights.create(profiles);
    view = window.CRMTradingRightsView.create(model);
    events.length = 0;
    selected = result = null;
    unknownUid = false;
    mobileDetail = false;
    search.value = '';
    sort.value = 'priority';
    queue = 'all';
    tab = 0;
  }

  function connectRegistry() {
    registry.forEach(tr => {
      const row = model.rows.find(user => user.code === tr.dataset.id);
      if (!row) return;
      const url = '#quik/' + encodeURIComponent(row.uid);
      const link = node('a', 'crm-link', row.code);
      link.href = url;
      link.title = 'Открыть доступы QUIK · ' + row.code;
      cell(tr, 'code').replaceChildren(link);
      // Only the first demo profile has a full terminal card in this static package.
      if (row.code !== 'INV-1011') {
        tr.dataset.href = url;
        const name = cell(tr, 'client').querySelector('a');
        if (name) name.href = url;
      }
    });
  }

  function refreshRegistry() {
    let changed = false;
    registry.forEach(tr => {
      const row = model.rows.find(user => user.code === tr.dataset.id);
      if (!row) return;
      const g = row.base;
      const invalid = model.invalid(g);
      const status = cell(tr, 'status').querySelector('.crm-badge');
      if (g.corp && cell(tr, 'expiry').textContent.trim() !== g.term) {
        cell(tr, 'expiry').textContent = g.term;
        changed = true;
      }
      if (status && status.textContent.trim() !== (invalid || g.status)) {
        changed = true;
        status.textContent = invalid || g.status;
        status.className = 'crm-badge ' + (invalid || g.status === 'Истёк' ? 'warning' : 'success');
        status.dataset.status = invalid || g.status === 'Истёк' ? 'expired' : 'active';
      }
    });
    if (changed) find('.crm-registry-filters').dispatchEvent(new Event('crm:registry-updated', { bubbles: true }));
  }

  function journal(row, action, text, scope) {
    events.unshift({
      title: action, text, time: now(), uid: row && row.uid,
      scope: row ? row.code + ' · UID ' + row.uid : scope
    });
  }

  function visible() {
    if (unknownUid) return [];
    const term = clean(search.value);
    if (!term && search.value.trim()) return [];
    const rows = model.rows.filter(row => {
      if (!model.matches(row, queue)) return false;
      const values = [row.name, row.person, row.agent, row.uid, 'UID' + row.uid, row.login, row.mode];
      row.grants.forEach(g => values.push(g.code, g.contract));
      return !term || values.some(x => clean(x).includes(term));
    });
    if (sort.value === 'abc') return rows.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
    if (sort.value === 'date') return rows.sort(model.byDate);
    const ranks = new Map(rows.map(row => [row, model.rank(row)]));
    return rows.sort((a, b) => ranks.get(a) - ranks.get(b) || model.byDate(a, b));
  }

  function drawCard(rows = visible()) {
    // When the current UID has left the queue, resume at the first outstanding row.
    const next = rows[rows.indexOf(selected) + 1];
    workspace.classList.toggle('is-detail', mobileDetail && !!selected);
    view.renderRecord(record, selected, tab, events, result, next);
  }

  function paint(resetScroll = false) {
    const totals = new Map(queues.map(([key]) => [key, model.rows.filter(r => model.matches(r, key)).length]));
    const pending = totals.get('change');
    find('[data-count="pending"]').textContent = pending ? ' · ' + pending : '';
    title.textContent = {
      profiles: caption,
      quik: 'Торговых профилей — ' + profiles.length + ' · UID — ' + model.rows.length + ' · К обновлению — ' + pending,
      journal: 'История сверок и ручных действий за текущий сеанс.'
    }[mode];
    find('[data-quik-action="bulk"]').hidden = mode === 'journal';
    footer.hidden = mode === 'profiles';
    shell.querySelectorAll('[data-view-panel]').forEach(panel => { panel.hidden = panel.dataset.viewPanel !== mode; });
    nav.querySelectorAll('a').forEach(a => {
      const current = a.hash === '#' + mode;
      a.parentElement.classList.toggle('uk-active', current);
      if (current) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    if (mode === 'profiles') return;
    if (mode === 'journal') {
      find('.crm-quik-journal').replaceChildren(logView(events, true));
      return;
    }
    find('.crm-quik-queues').replaceChildren(...queues.map(([key, name]) => {
      const b = button('queue', name, key, 'crm-quik-filter');
      b.append(node('span', '', totals.get(key)));
      b.setAttribute('aria-pressed', String(queue === key));
      return b;
    }));
    const rows = visible();
    if (!rows.includes(selected) && !result) {
      selected = rows[0];
      tab = 0;
    }
    find('[data-quik-count]').textContent = 'UID · ' + rows.length;
    const offset = resetScroll ? 0 : list.scrollTop;
    list.replaceChildren(...rows.map(row => view.listItem(row, selected)));
    if (!rows.length) {
      list.append(node('div', 'crm-quik-empty', search.value ? 'Ничего не найдено' : 'В этой очереди нет записей',
        button('clear', 'Показать все UID', '', 'link')));
    }
    list.scrollTop = offset;
    drawCard(rows);
  }

  function showUser(row) {
    unknownUid = false;
    if (!visible().includes(row)) {
      search.value = '';
      queue = 'all';
    }
    selected = row;
    tab = 0;
    result = null;
    mobileDetail = true;
    paint();
    const item = list.querySelector('[aria-current="true"]');
    if (item && (item.offsetTop < list.scrollTop || item.offsetTop + item.offsetHeight > list.scrollTop + list.clientHeight)) {
      list.scrollTop = item.offsetTop;
    }
    record.focus({ preventScroll: true });
    if (record.getBoundingClientRect().top < 64) record.scrollIntoView({ block: 'start' });
  }

  function route() {
    if (dialog.open) dialog.close();
    const [page, uid, action] = location.hash.slice(1).split('/');
    mode = ['quik', 'journal'].includes(page) ? page : 'profiles';
    window.scrollTo(0, 0);
    if (mode === 'quik' && uid) {
      const row = model.rows.find(r => r.uid === uid);
      if (row) {
        showUser(row);
        if (action === 'add' || action === 'password') {
          history.replaceState(null, '', '#quik/' + uid);
          manual(row, action);
        }
        return;
      }
      // A stale deep link must never silently select a different user.
      unknownUid = true;
      queue = 'all';
      search.value = uid;
      selected = result = null;
      mobileDetail = false;
      history.replaceState(null, '', '#quik');
      paint(true);
      show('UID не найден', [note('Выберите пользователя из списка.', 'warning')]);
      return;
    }
    mobileDetail = false;
    paint();
  }

  function navigate(hash) {
    if (location.hash === hash) route();
    else location.hash = hash;
  }

  function changeFilter(key, resetSearch) {
    unknownUid = false;
    queue = key;
    if (resetSearch) search.value = '';
    selected = result = null;
    mobileDetail = false;
    tab = 0;
    history.replaceState(null, '', '#quik');
    paint(true);
  }

  function finish(row, title, text) {
    result = { uid: row.uid, title, text };
    selected = row;
    tab = 0;
    paint();
    if (mode === 'quik') {
      record.focus({ preventScroll: true });
      record.querySelector('[role="status"]').scrollIntoView({ block: 'nearest' });
    }
  }

  function show(heading, content, label, action, acknowledgment, wide = false) {
    const title = dialog.querySelector('#quik-title');
    title.textContent = heading;
    const body = dialog.querySelector('.crm-quik-body');
    body.replaceChildren(...content);
    body.scrollTop = 0;
    dialog.classList.toggle('is-wide', wide);
    ack.hidden = !acknowledgment;
    check.checked = false;
    ack.querySelector('span').textContent = acknowledgment || '';
    ok.hidden = !action;
    ok.disabled = !!acknowledgment;
    ok.textContent = label || '';
    dialog.querySelector('.crm-modal-actions [data-quik-action="cancel"]').textContent = action ? 'Отмена' : 'Закрыть';
    confirmAction = action;
    if (!dialog.open) dialog.showModal();
    title.focus();
  }

  const identity = row => node('div', 'crm-quik-identity', node('strong', '', row.name),
    hint(row.person === row.name ? null : row.person), hint([row.code, 'UID ' + row.uid, row.login, row.mode].join(' · ')));

  function preview(single, grant) {
    const scope = single ? [single] : grant ? model.linked(grant) : model.rows;
    const plans = scope.map(row => ({ row, p: model.plan(row) }));
    const changes = plans.filter(({ p }) => p.ops.length);
    const skipped = plans.filter(({ row, p }) => !p.ops.length && (p.hold.length || row.locked));
    const isRemoval = changes.some(({ p }) => p.expired.length || p.lock);
    const heading = single ? 'Обновить права UID ' + single.uid + '?' :
      grant ? 'Сверка по договору ' + grant.code : 'Сверка всех UID';
    const content = [single ? identity(single) : grant ?
      node('strong', '', grant.contract + ' · Только связанные UID (' + scope.length + ')') :
      node('strong', '', 'Все ' + scope.length + ' UID · Фильтры и пагинация не учитываются.')];
    if (!single) content.push(note('Изменятся ' + changes.length + ' · Без изменений ' +
      (scope.length - changes.length - skipped.length) + ' · Пропущено ' + skipped.length));
    if (changes.length) {
      const rows = changes.map(({ row, p }) => {
        const columns = [1, 2].map(i => node('div', '', ...p.ops.map(op => node('div', '', op[0] + ' · ' + op[i]))));
        if (p.expired.length || p.lock) columns[1].append(hint(p.reason.join(' ')));
        return [identity(row), ...columns];
      });
      content.push(table(heading, ['Клиент и UID', 'Сейчас в QUIK', 'После обновления'], rows));
    } else content.push(note('Нет изменений для отправки.', 'success'));
    if (skipped.length) {
      content.push(node('details', '', node('summary', '', 'Пропущенные UID (' + skipped.length + ')'),
        ...skipped.map(({ row, p }) => node('p', '', row.code + ' · UID ' + row.uid + ' — ' +
          (p.hold.join(' ') || 'Блокировка сохраняется.')))));
    }
    content.push(hint('Действующие ручные коды, UP_FAKE, пароль и настройки 2FA сохранятся.'));
    function applyChanges() {
      if (plans.some(({ row, p }) => JSON.stringify(model.plan(row)) !== JSON.stringify(p))) {
        preview(single, grant);
        return;
      }
      for (const { row, p } of changes) {
        const blocking = p.lock && !row.locked;
        if (!model.apply(row, p)) continue;
        if (blocking) journal(row, 'Блокировка подтверждена', 'Действующих кодов не осталось.');
        journal(row, 'Обновлены права', description(p));
      }
      scope.forEach(row => { row.checked = now(); });
      if (single) {
        dialog.close();
        finish(single, 'Права обновлены', description(changes[0].p));
        return;
      }
      const summary = 'Проверено UID — ' + scope.length + '. Обновлено — ' + changes.length + '. Пропущено — ' + skipped.length + '.';
      journal(null, heading, summary, grant ? grant.contract : 'Все пользователи');
      const current = changes.find(({ row }) => row === selected);
      if (current) finish(selected, 'Права обновлены', description(current.p));
      else paint();
      show(grant ? 'Результат по договору ' + grant.code : 'Результат массовой сверки',
        [note(summary, 'success'), hint('Прежние и новые значения сохранены в журнале текущего сеанса.')],
        'Открыть журнал', () => navigate('#journal'));
    }
    show(heading, content, single ? 'Подтвердить обновление' : 'Обновить права (' + changes.length + ')',
      changes.length ? applyChanges : null, isRemoval ? 'Я проверил коды к снятию и последствия для доступа.' : '', true);
  }

  function manual(row, action) {
    const p = model.plan(row);
    if (p.lock || p.hold.length) {
      show('Действие недоступно', [identity(row), note('Проверьте статус доступа и основания этого UID.', 'warning')]);
      return;
    }
    if (action === 'password') {
      show('Перевыдача пароля', [identity(row),
        note('Прежний пароль перестанет действовать для всех приложений этого UID. Остальные UID и настройки 2FA сохранятся.', 'warning')],
      'Подтвердить заявку', () => {
        journal(row, 'Запрос на перевыдачу пароля', 'Заявка записана. В демо пароль не создавался.');
        dialog.close();
        finish(row, 'Заявка записана', 'Пароль в QUIK не менялся.');
      }, 'Клиент запросил перевыдачу, личность подтверждена');
      return;
    }
    if (!row.corp || p.ops.length) {
      show('Добавить код договора', [identity(row), note('Проверьте доступные договоры и запланированные изменения по UID.', 'warning')]);
      return;
    }
    const grant = model.availableGrant(row);
    if (!grant) {
      show('Дополнительные коды', [identity(row), note('Других подтверждённых договоров для этого UID нет.')]);
      return;
    }
    const code = grant.code;
    const picker = select('extra', 'Дополнительный договор',
      [['', 'Выберите договор'], [code, code + ' · Доверенность до ' + grant.term]], '');
    show('Добавить код договора', [identity(row), note('Общий срок UID сохранится. Если он короче доверенности, потребуется проверка.'),
      node('label', '', 'Дополнительный договор', picker), hint('Сейчас в QUIK — ' + model.list(row.actualCodes))],
    'Добавить код', () => {
      if (picker.value !== code || !model.attachGrant(row, grant)) return;
      dialog.close();
      journal(row, 'Добавлен код договора', code + ' · Общий срок UID сохранён.');
      finish(row, 'Добавлен ' + code, 'Общий срок UID сохранён.');
    });
    ok.disabled = true;
    picker.onchange = () => { ok.disabled = picker.value !== code; };
  }

  function related(grant) {
    const group = model.linked(grant);
    const items = group.map(row => {
      const p = model.plan(row);
      return node('div', 'crm-quik-contract', line(node('strong', '', row.uid + ' · ' + row.mode), view.status(row, p)),
        p.reason.concat(p.hold).join(' ') || 'Изменений нет.', hint('Коды после сверки · ' + model.list(p.targetCodes)));
    });
    show('Последствия для связанных UID', [node('strong', '', grant.code + ' · ' + grant.contract),
      ...items, hint('Можно обновить только связанные UID. Остальные пользователи сохранят свои права.')],
    'К сверке по договору', group.some(row => model.plan(row).ops.length) ? () => preview(null, grant) : null);
  }

  function edit(row, grant) {
    if (!model.editable(row, grant)) return;
    const group = model.linked(grant);
    const choices = [['active', grant.corp ? 'Доверенность подтверждена' : 'Договор действует']];
    if (grant.review) choices.unshift(['', 'Уточните статус в источнике']);
    if (grant.corp) choices.push(['revoked', 'Доверенность отозвана']);
    choices.push(['closed', 'Договор окончательно закрыт']);
    const basis = select('basis', 'Основание доступа', choices, grant.review ? '' : 'active');
    const term = node('input', 'uk-input crm-input');
    Object.assign(term, { type: 'date', required: true, min: '2000-01-01', max: '2099-12-31',
      id: 'quik-term', value: grant.term.split('.').reverse().join('-') });
    const resident = select('resident', 'Резидентство', [['1', 'Резидент'], ['0', 'Нерезидент']], row.resident ? '1' : '0');
    const params = grant.corp ? node('label', '', 'Доверенность действует по', term) :
      node('label', '', 'Резидентство', resident, hint('Срок доступа ФЛ определяется при сверке с QUIK.'));
    const warning = note('Код ' + grant.code + ' попадёт на снятие. Без других действующих кодов UID будет заблокирован.', 'warning');
    function inspect() {
      ok.disabled = !basis.value;
      params.hidden = basis.value !== 'active';
      warning.hidden = !basis.value || (!params.hidden && (!grant.corp || model.rem(term.value.split('-').reverse().join('.')) >= 0));
    }
    function save() {
      if (!basis.value || (grant.corp && basis.value === 'active' && !term.reportValidity())) return;
      const old = grant.review ? 'Статус не подтверждён' : grant.corp ? grant.term : model.profile(row);
      if (!model.editGrant(row, grant, {
        reason: basis.value, term: term.value.split('-').reverse().join('.'), resident: resident.value === '1'
      })) return;
      group.forEach(user => {
        const after = grant.reason === 'active' ? (grant.corp ? grant.term : model.profile(user)) : model.invalid(grant);
        if (after !== old) journal(user, 'Изменены данные CRM', grant.code + ' · ' + old + ' → ' + after);
        user.checked = now();
      });
      refreshRegistry();
      dialog.close();
      finish(row, 'CRM сверена', 'В QUIK изменения пока не отправлены.');
      if (group.length > 1) related(grant);
    }
    show('Данные договора в CRM', [identity(row),
      note(grant.code + ' · ' + grant.contract + ' · Связанные UID — ' + group.map(r => r.uid).join(', ')),
      node('label', '', 'Основание доступа', basis), params, warning,
      hint('Перед обновлением QUIK вы увидите последствия для каждого UID.')], 'Сохранить и сверить', save);
    basis.onchange = term.oninput = inspect;
    inspect();
  }

  function exportRows() {
    const data = [['Клиент', 'Код профиля', 'UID', 'Логин', 'Договор профиля', 'Основание профиля',
      'Коды в QUIK', 'Срок QUIK', 'Действующие основания в CRM', 'Статус сверки', 'Предлагаемые изменения']];
    visible().forEach(row => data.push([row.name, row.code, row.uid, row.login, row.contract, model.basisStatus(row.base),
      model.list(row.actualCodes), row.actualTerm, model.activeAgreements(row),
      model.labels[model.state(row)], description(model.plan(row))]));
    const csv = data.map(fields => fields.map(x => '"' + x.replace(/"/g, '""') + '"').join(';')).join('\r\n');
    const link = node('a');
    link.href = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }));
    link.download = 'trading-quik.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  function reset() {
    initialize();
    refreshRegistry();
    dialog.close();
    history.replaceState(null, '', '#quik');
    mode = 'quik';
    paint(true);
  }

  // This listener is scoped to trading. Registry controls remain owned by crm-static.js.
  shell.addEventListener('click', event => {
    const control = event.target.closest('[data-quik-action]');
    if (!control) return;
    const { quikAction: action } = control.dataset;
    const value = control.value;
    switch (action) {
      case 'queue':
      case 'clear':
        changeFilter(value || 'all', true);
        find('.crm-quik-filter[aria-pressed="true"]').focus({ preventScroll: true });
        break;
      case 'open':
      case 'next':
        navigate('#quik/' + encodeURIComponent(value));
        break;
      case 'back':
        mobileDetail = false;
        history.replaceState(null, '', '#quik');
        drawCard();
        (list.querySelector('[aria-current="true"]') || search).focus();
        break;
      case 'tab':
        tab = Number(value);
        drawCard();
        record.querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
        break;
      case 'compare':
        selected.checked = now();
        journal(selected, 'Сверка прав', description(model.plan(selected)) || model.labels[model.state(selected)]);
        finish(selected, 'Сверено в ' + selected.checked, model.labels[model.state(selected)]);
        break;
      case 'sync':
        if (selected.uid === value) preview(selected);
        break;
      case 'bulk': preview(); break;
      case 'password':
      case 'add': manual(selected, action); break;
      case 'edit': edit(selected, selected.grants[Number(value)]); break;
      case 'related': related(selected.grants[Number(value)]); break;
      case 'export': exportRows(); break;
      case 'reset':
        show('Сбросить демо?', [note('Исходные данные будут восстановлены, журнал текущего сеанса очистится.')],
          'Сбросить', reset);
        break;
    }
  });
  workspace.addEventListener('change', event => {
    if (event.target.id === 'quik-uid') navigate('#quik/' + encodeURIComponent(event.target.value));
  });
  search.addEventListener('input', () => changeFilter(queue, false));
  sort.addEventListener('change', () => paint(true));
  dialog.addEventListener('click', event => {
    const control = event.target.closest('[data-quik-action]');
    if (!control) return;
    if (control.dataset.quikAction === 'cancel') dialog.close();
    if (control === ok && confirmAction && !ok.disabled && (ack.hidden || check.checked)) confirmAction();
  });
  check.addEventListener('change', () => { ok.disabled = !check.checked; });
  window.addEventListener('hashchange', route);
  initialize();
  connectRegistry();
  find('[data-quik-demo]').textContent = 'Демо · ' + model.TODAY + ' · Изменения сохраняются до перезагрузки страницы';
  nav.hidden = false;
  route();
}());
