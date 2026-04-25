/**
 * Options Page — Lógica
 * Gerencia configurações avançadas e dicionário pessoal.
 */

document.addEventListener('DOMContentLoaded', async () => {
  // ── Elementos ───────────────────────────────────────────
  const languageSelect = document.getElementById('opt-language');
  const spellingToggle = document.getElementById('opt-spelling');
  const grammarToggle = document.getElementById('opt-grammar');
  const styleToggle = document.getElementById('opt-style');
  const debounceRange = document.getElementById('opt-debounce');
  const debounceValue = document.getElementById('debounce-value');
  const dictNewWord = document.getElementById('dict-new-word');
  const dictAddBtn = document.getElementById('dict-add-btn');
  const dictList = document.getElementById('dict-list');
  const dictExport = document.getElementById('dict-export');
  const dictImport = document.getElementById('dict-import');
  const dictImportFile = document.getElementById('dict-import-file');

  // ── Carregar configurações ──────────────────────────────
  const settingsResp = await chrome.runtime.sendMessage({
    action: 'getSettings',
    data: {},
  });

  if (settingsResp?.success) {
    const s = settingsResp.settings;
    languageSelect.value = s.language;
    spellingToggle.checked = s.checkSpelling;
    grammarToggle.checked = s.checkGrammar;
    styleToggle.checked = s.checkStyle;
    debounceRange.value = s.debounceMs;
    debounceValue.textContent = s.debounceMs + 'ms';
  }

  // Carregar dicionário
  await loadDictionary();

  // ── Event Listeners ─────────────────────────────────────
  languageSelect.addEventListener('change', () => {
    saveSettings({ language: languageSelect.value });
  });

  spellingToggle.addEventListener('change', () => {
    saveSettings({ checkSpelling: spellingToggle.checked });
  });

  grammarToggle.addEventListener('change', () => {
    saveSettings({ checkGrammar: grammarToggle.checked });
  });

  styleToggle.addEventListener('change', () => {
    saveSettings({ checkStyle: styleToggle.checked });
  });

  debounceRange.addEventListener('input', () => {
    debounceValue.textContent = debounceRange.value + 'ms';
  });

  debounceRange.addEventListener('change', () => {
    saveSettings({ debounceMs: parseInt(debounceRange.value) });
  });

  // ── Dicionário: Adicionar ─────────────────────────────
  dictAddBtn.addEventListener('click', addWord);
  dictNewWord.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') addWord();
  });

  async function addWord() {
    const word = dictNewWord.value.trim();
    if (!word) return;

    await chrome.runtime.sendMessage({
      action: 'addToDictionary',
      data: { word },
    });

    dictNewWord.value = '';
    await loadDictionary();
  }

  // ── Dicionário: Carregar ──────────────────────────────
  async function loadDictionary() {
    const resp = await chrome.runtime.sendMessage({
      action: 'getDictionary',
      data: {},
    });

    if (!resp?.success) return;

    const words = resp.dictionary;

    if (words.length === 0) {
      dictList.innerHTML = '<span class="dict-empty">Nenhuma palavra adicionada ainda.</span>';
      return;
    }

    dictList.innerHTML = words.map(word => `
      <span class="dict-word">
        ${escapeHTML(word)}
        <button class="dict-word-remove" data-word="${escapeHTML(word)}" title="Remover">✕</button>
      </span>
    `).join('');

    // Eventos de remover
    dictList.querySelectorAll('.dict-word-remove').forEach(btn => {
      btn.addEventListener('click', async () => {
        await chrome.runtime.sendMessage({
          action: 'removeFromDictionary',
          data: { word: btn.dataset.word },
        });
        await loadDictionary();
      });
    });
  }

  // ── Dicionário: Exportar ──────────────────────────────
  dictExport.addEventListener('click', async () => {
    const resp = await chrome.runtime.sendMessage({
      action: 'getDictionary',
      data: {},
    });

    if (!resp?.success) return;

    const blob = new Blob([JSON.stringify(resp.dictionary, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'dicionario-pessoal.json';
    a.click();
    URL.revokeObjectURL(url);
  });

  // ── Dicionário: Importar ──────────────────────────────
  dictImport.addEventListener('click', () => {
    dictImportFile.click();
  });

  dictImportFile.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    try {
      const text = await file.text();
      const words = JSON.parse(text);

      if (!Array.isArray(words)) {
        alert('Formato inválido. O arquivo deve conter um array de palavras.');
        return;
      }

      // Adicionar cada palavra
      for (const word of words) {
        if (typeof word === 'string') {
          await chrome.runtime.sendMessage({
            action: 'addToDictionary',
            data: { word },
          });
        }
      }

      await loadDictionary();
    } catch (err) {
      alert('Erro ao importar: ' + err.message);
    }

    // Reset file input
    dictImportFile.value = '';
  });

  // ── Helpers ─────────────────────────────────────────────
  async function saveSettings(partial) {
    await chrome.runtime.sendMessage({
      action: 'updateSettings',
      data: { settings: partial },
    });
  }

  function escapeHTML(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }
});
