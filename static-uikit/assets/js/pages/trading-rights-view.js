// DOM helpers for the static handoff. All CRM and journal values are plain text.
(function () {
  'use strict';

  function node(tag, classes, ...children) {
    const element = document.createElement(tag);
    if (classes) element.className = classes;
    element.append(...children.filter(child => child != null));
    return element;
  }

  const line = (...children) => node('div', 'crm-quik-line', ...children);
  const hint = text => node('span', 'crm-quik-muted', text);
  const note = (text, tone = 'info') => node('div', 'crm-quik-notice ' + tone, text);
  const badge = (text, tone) => node('span', 'crm-badge ' + tone, text);
  const description = p => p.ops.map(([key, was, next]) => key + ' · ' + was + ' → ' + next).join(' / ');

  function button(action, title, value = '', variant = 'default') {
    const classes = {
      default: 'uk-button uk-button-default crm-button',
      primary: 'uk-button crm-button-primary crm-button',
      link: 'crm-quik-link',
      tab: 'crm-tab'
    };
    const b = node('button', classes[variant] || variant, title);
    b.type = 'button';
    b.dataset.quikAction = action;
    b.value = value;
    return b;
  }

  function select(id, title, options, selected) {
    const field = node('select', 'uk-select crm-input');
    field.id = 'quik-' + id;
    field.setAttribute('aria-label', title);
    options.forEach(([value, caption]) => field.add(new Option(caption, value)));
    field.value = selected;
    return field;
  }

  function table(title, heads, lines) {
    const header = node('tr', '', ...heads.map(text => node('th', '', text)));
    const body = node('tbody');
    for (const values of lines) {
      const tr = node('tr', '', ...values.map(value => node('td', '', value)));
      if (values[1] !== values[2]) tr.classList.add('is-changed');
      body.append(tr);
    }
    const grid = node('table', 'uk-table uk-table-divider', node('thead', '', header), body);
    grid.setAttribute('aria-label', title);
    return node('div', 'crm-table crm-quik-table', grid);
  }

  function facts(items) {
    return node('dl', 'crm-quik-facts', ...items.map(([name, value]) =>
      node('div', '', node('dt', '', name), node('dd', '', value))));
  }

  function logView(events, withLinks) {
    if (!events.length) return note('Здесь появятся результаты сверок и ручных действий.');
    const entries = events.map(event => {
      const { time, title, text, scope, uid } = event;
      const entry = node('div', '', node('strong', '', title), node('div', '', text), hint(time + ' · ' + scope));
      return node('div', 'crm-quik-entry', entry, withLinks && uid ? button('open', 'К UID ' + uid, uid, 'link') : null);
    });
    return node('div', 'crm-quik-events', ...entries);
  }

  function create(model) {
    const { state, plan, labels, linked, profile, invalid, active, rem, list, firstDate } = model;
    const tones = { change: 'info', soon: 'warning', review: 'warning', locked: 'danger', ok: 'success' };

    function status(row, p) {
      const key = state(row);
      if (key !== 'change') return badge(labels[key], tones[key]);
      if (p.lock && !row.locked) return badge('Блокировка UID', 'danger');
      if (p.expired.length) return badge('Снять код', 'danger');
      if (p.ops.length > 1) return badge('К обновлению', 'info');
      if (p.end !== row.actualTerm) {
        return badge(rem(p.end) > rem(row.actualTerm) ? 'Продлить срок' : 'Сократить срок', 'info');
      }
      return badge(p.ops[0][0] === 'Роли' ? (row.resident ? 'Вернуть M2M' : 'Снять M2M') : 'Коды', 'info');
    }

    function listItem(row, selected) {
      const p = plan(row);
      const item = button('open', '', row.uid, 'crm-quik-item');
      item.setAttribute('aria-current', String(row === selected));
      item.append(node('strong', '', row.name),
        hint(row.code + ' · UID ' + row.uid + (row.actualCodes.length > 1 ? ' · Кодов ' + row.actualCodes.length : '')));
      if (linked(row.base).length > 1) item.append(hint(row.mode + ' · ' + row.login));
      const date = firstDate(row);
      const summary = p.expired.length ? p.expired[0].code : row.locked ? 'Доступ закрыт' :
        (rem(date) < 0 ? 'Истёк ' : 'до ') + date;
      item.append(line(status(row, p), hint(summary)));
      return item;
    }

    function comparison(row, p) {
      const expiring = row.grants.find(g => g.corp && active(g) && rem(g.term) <= 14);
      const message = p.reason.concat(p.hold).join(' ') ||
        (row.locked ? 'Доступ заблокирован. Сверка сохраняет блокировку.' :
          expiring ? 'Полномочия по ' + expiring.code + ' действуют по ' + expiring.term + ' включительно. Изменений пока нет.' :
            'Роли, коды и срок совпадают.');
      const lines = [
        ['Роли договора', row.actualRoles || 'Нет', p.targetRoles || 'Нет'],
        ['Коды договора', list(row.actualCodes), list(p.targetCodes)],
        ['Класс UP', row.actualUP, row.actualUP],
        ['Срок QUIK', row.actualTerm, p.end]
      ];
      if (p.lock) lines.unshift(['Доступ', row.locked ? 'Заблокирован' : 'Открыт', 'Заблокирован']);
      const operations = line(button('compare', 'Сверить повторно'));
      if (p.ops.length) operations.append(button('sync', 'Обновить UID ' + row.uid, row.uid, 'primary'));
      else if (p.hold.length) operations.append(row.base.review ?
        button('edit', 'Проверить основание', 0, 'primary') : button('tab', 'Проверить договоры', 1, 'primary'));
      const panel = node('div', 'crm-quik-section',
        line(node('h3', '', 'Проверка прав'), hint(row.checked ? 'Сверено в ' + row.checked : 'Снимок на ' + model.TODAY)),
        note(message, p.lock || p.expired.length ? 'danger' : tones[state(row)]),
        table('Сравнение прав', ['Параметр', 'Сейчас в QUIK', 'После обновления'], lines),
        node('details', '', node('summary', '', 'Что означают ID ролей'),
          'Проектные ID — 57 общие права, 58 дополнение для ФЛ, 59 класс UP, 60 M2M. Для UP используется только UP_FAKE.'),
        operations);
      if (!p.lock && !p.hold.length) {
        const buttons = node('div', 'crm-quik-buttons');
        if (row.corp) buttons.append(button('add', 'Добавить код'));
        buttons.append(button('password', 'Перевыдать пароль'));
        panel.append(node('div', 'crm-quik-line crm-quik-manual', node('h3', '', 'Ручные действия'), buttons));
      }
      return panel;
    }

    function agreements(row) {
      const panel = node('div', 'crm-quik-section', node('h3', '', 'Договоры и основания'));
      row.grants.forEach((g, index) => {
        const gone = invalid(g);
        const present = row.actualCodes.includes(g.code);
        const text = g.review ? 'Уточнить статус' : gone || (present ? 'Действует' : row.locked ? 'Заблокирован' : 'К назначению');
        const reason = g.manual ? 'Добавлен вручную' : g.corp ? 'Представитель' : 'Личный доступ';
        const summary = reason + (g.corp ? ' · Доверенность до ' + g.term + ' включительно' : ' · Срок доступа берётся из QUIK');
        const actions = line(hint(gone ? (present ? 'Снять этот код' : 'Код снят') : present ? 'Код есть в QUIK' : 'Кода в QUIK нет'));
        if (model.editable(row, g)) actions.append(button('edit', g.review ? 'Проверить основание' : 'Изменить в CRM', index, 'link'));
        const entry = node('div', 'crm-quik-contract',
          line(node('strong', '', g.code + ' · ' + g.contract), badge(text, g.review || gone ? 'warning' : present ? 'success' : 'muted')),
          summary, actions);
        const count = linked(g).length;
        if (count > 1) entry.append(button('related', 'Связанные UID · ' + count, index, 'link'));
        panel.append(entry);
      });
      if (row.grants.length > 1) panel.append(note('Срок QUIK общий для UID. Доверенности проверяются отдельно. Системный код UP_FAKE сохраняется.'));
      return panel;
    }

    function details(row) {
      const header = line(node('h3', '', 'Профиль клиента'));
      if (model.editable(row, row.base)) header.append(button('edit', 'Изменить в CRM', 0, 'link'));
      const panel = node('div', 'crm-quik-section', header, facts([
        ['Пользователь', row.person], ['Вид доступа', profile(row)], ['Договор профиля', row.contract],
        ['Код профиля', row.code], ['Основание профиля', model.basisStatus(row.base)], ['Коды в QUIK', list(row.actualCodes)],
        ['Квалификация', row.qual === 'Квал' ? 'Квалифицированный' : 'Неквалифицированный'],
        ['Риск', row.risk], ['Терминалы', row.mode], ['Срок QUIK', row.actualTerm]
      ]), note('Действующие основания в CRM · ' + model.activeAgreements(row)),
      hint('После изменения данных CRM проверьте и подтвердите обновление прав отдельно.'));
      if (row.code === 'INV-1011') {
        const link = node('a', 'crm-link', 'Открыть торговый профиль');
        link.href = 'trading-card.html';
        panel.append(link);
      }
      return panel;
    }

    function renderRecord(container, row, tab, events, result, next) {
      container.replaceChildren();
      container.dataset.uid = row ? row.uid : '';
      if (!row) {
        container.append(note('Выберите пользователя для сверки.'));
        return;
      }
      const back = button('back', '← К списку', '', 'link');
      back.classList.add('crm-quik-back');
      container.append(back);
      if (result && result.uid === row.uid) {
        const message = note(line(node('strong', '', result.title + ' · UID ' + row.uid),
          next ? button('next', 'Следующий UID →', next.uid, 'link') : null), 'success');
        message.append(result.text);
        message.setAttribute('role', 'status');
        container.append(message);
      }
      const p = plan(row);
      const identity = node('div', 'crm-quik-identity',
        line(node('h2', '', row.name), status(row, p)),
        hint([row.code, row.contract, profile(row)].join(' · ')));
      if (row.corp) identity.append(hint('Распорядитель · ' + row.person));
      const others = linked(row.base);
      const picker = others.length > 1 ?
        select('uid', 'Выберите UID и терминал', others.map(r => [r.uid, r.uid + ' · ' + r.mode]), row.uid) : row.uid;
      container.append(identity, facts([['UID', picker], ['Логин', row.login], ['Терминал', row.mode]]));
      const tabs = node('div', 'crm-quik-tabs');
      tabs.setAttribute('role', 'group');
      tabs.setAttribute('aria-label', 'Карточка пользователя');
      ['Права QUIK', 'Договоры · ' + row.grants.length, 'Профиль', 'История'].forEach((title, i) => {
        const control = button('tab', title, i, 'tab');
        control.setAttribute('aria-pressed', String(tab === i));
        tabs.append(control);
      });
      container.append(tabs);
      if (tab === 0) container.append(comparison(row, p));
      if (tab === 1) container.append(agreements(row));
      if (tab === 2) container.append(details(row));
      if (tab === 3) container.append(logView(events.filter(e => e.uid === row.uid), false));
    }

    return { status, listItem, renderRecord };
  }

  window.CRMTradingRightsView = { create, node, line, hint, note, button, select, table, description, logView };
}());
