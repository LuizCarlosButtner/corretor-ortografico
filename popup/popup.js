/**
 * Popup — Lógica
 * Gerencia toggle, idioma, e opções de verificação.
 */

document.addEventListener('DOMContentLoaded', async () => {
  const toggleEnabled = document.getElementById('toggle-enabled');
  const statusDot = document.getElementById('status-dot');
  const statusText = document.getElementById('status-text');
  const languageSelect = document.getElementById('language-select');
  const checkSpelling = document.getElementById('check-spelling');
  const checkGrammar = document.getElementById('check-grammar');
  const checkStyle = document.getElementById('check-style');
  const openOptions = document.getElementById('open-options');

  // ── Carregar configurações atuais ─────────────────────────
  const response = await chrome.runtime.sendMessage({
    action: 'getSettings',
    data: {},
  });

  if (response?.success) {
    const s = response.settings;
    toggleEnabled.checked = s.enabled;
    languageSelect.value = s.language;
    checkSpelling.checked = s.checkSpelling;
    checkGrammar.checked = s.checkGrammar;
    checkStyle.checked = s.checkStyle;
    updateStatusUI(s.enabled);
  }

  // ── Toggle ON/OFF ─────────────────────────────────────────
  toggleEnabled.addEventListener('change', async () => {
    const enabled = toggleEnabled.checked;
    updateStatusUI(enabled);
    await saveSettings({ enabled });
  });

  // ── Idioma ────────────────────────────────────────────────
  languageSelect.addEventListener('change', async () => {
    await saveSettings({ language: languageSelect.value });
  });

  // ── Check options ─────────────────────────────────────────
  checkSpelling.addEventListener('change', async () => {
    await saveSettings({ checkSpelling: checkSpelling.checked });
  });

  checkGrammar.addEventListener('change', async () => {
    await saveSettings({ checkGrammar: checkGrammar.checked });
  });

  checkStyle.addEventListener('change', async () => {
    await saveSettings({ checkStyle: checkStyle.checked });
  });

  // ── Abrir Options ─────────────────────────────────────────
  openOptions.addEventListener('click', (e) => {
    e.preventDefault();
    chrome.runtime.openOptionsPage();
  });

  // ── Helpers ───────────────────────────────────────────────
  function updateStatusUI(enabled) {
    statusDot.className = 'status-dot ' + (enabled ? 'active' : 'inactive');
    statusText.textContent = enabled ? 'Ativo' : 'Desativado';
  }

  async function saveSettings(partial) {
    await chrome.runtime.sendMessage({
      action: 'updateSettings',
      data: { settings: partial },
    });
  }
});
