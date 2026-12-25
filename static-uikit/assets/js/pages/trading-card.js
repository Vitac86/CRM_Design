(function () {
  if (!document.body || document.body.getAttribute('data-page') !== 'trading-card') return;

  /* ─── Toast ─────────────────────────────────────────────────────────────── */

  function showToast(msg) {
    var toast = document.createElement('div');
    toast.className = 'crm-trading-toast';
    toast.textContent = msg;
    document.body.appendChild(toast);
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        toast.classList.add('is-visible');
      });
    });
    setTimeout(function () {
      toast.classList.remove('is-visible');
      setTimeout(function () {
        if (toast.parentNode) toast.parentNode.removeChild(toast);
      }, 250);
    }, 2800);
  }

  /* ─── Event delegation ──────────────────────────────────────────────────── */

  document.addEventListener('click', function (e) {
    var target = e.target;

    /* Выдать терминал */
    if (target.closest('[data-action="issue-terminal"]')) {
      e.preventDefault();
      showToast('Выдача терминала добавлена как заглушка');
      return;
    }

    /* Редактировать параметры */
    if (target.closest('[data-action="edit-trading-params"]')) {
      e.preventDefault();
      showToast('Редактирование параметров будет доступно в следующем шаге');
      return;
    }
  });
}());
