// Static QA pages use the same engine and maps without opening project storage.
if (!new URLSearchParams(location.search).has('embeddedQa')) import('./app.js').catch(error => {
  console.error(error);
  document.getElementById('loading').hidden = true;
  document.getElementById('root').textContent =
    'Не удалось запустить просмотр PDF. Откройте редактор в актуальной версии Microsoft Edge или Google Chrome.';
});
