/**
 * WhatsApp Web — Módulo de Correção Ortográfica
 * Injeta botão "Corrigir", colore botão enviar, e exibe painel de correções.
 */

(() => {
  'use strict';

  // ── Seletores do WhatsApp Web ─────────────────────────────
  // Isolados em constantes para fácil manutenção quando o WhatsApp atualizar
  const SELECTORS = {
    messageInput: 'div[contenteditable="true"][data-tab="10"]',
    sendButton: 'button[data-testid="send"], span[data-testid="send"], [aria-label="Enviar"], [aria-label="Send"]',
    footer: 'footer, div[data-testid="conversation-compose-box-input"]',
    composerContainer: 'div._ak1l, footer > div, div[data-testid="conversation-compose-box-input"]',
  };

  // ── Estado ────────────────────────────────────────────────
  let currentMatches = [];
  let isEnabled = true;
  let debounceTimer = null;
  let lastCheckedText = '';
  let settings = {
    language: 'pt-BR',
    debounceMs: 800,
    checkSpelling: true,
    checkGrammar: true,
    checkStyle: true,
  };
  let correctButtonInjected = false;
  let panelOpen = false;

  // ── Inicialização ─────────────────────────────────────────
  async function init() {
    console.log('[Corretor] Inicializando módulo WhatsApp Web...');

    // Carregar configurações
    const response = await sendMessage('getSettings', {});
    if (response?.success) {
      settings = response.settings;
      isEnabled = settings.enabled;
    }

    // Observar mudanças no DOM para detectar o campo de mensagem
    observeDOM();

    // Escutar mudanças de configuração
    chrome.storage.onChanged.addListener((changes) => {
      if (changes.settings) {
        settings = changes.settings.newValue;
        isEnabled = settings.enabled;
        if (!isEnabled) {
          cleanup();
        }
      }
    });

    console.log('[Corretor] Módulo WhatsApp Web pronto!');
  }

  // ── Comunicação com Background ────────────────────────────
  function sendMessage(action, data) {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage({ action, data }, (response) => {
        if (chrome.runtime.lastError) {
          console.warn('[Corretor] Erro de comunicação:', chrome.runtime.lastError.message);
          resolve(null);
        } else {
          resolve(response);
        }
      });
    });
  }

  // ── Observer do DOM ───────────────────────────────────────
  function observeDOM() {
    const observer = new MutationObserver(() => {
      if (!isEnabled) return;

      const input = document.querySelector(SELECTORS.messageInput);
      if (input && !input.dataset.corretorAttached) {
        attachToInput(input);
      }

      // Re-injetar botão se necessário (WhatsApp re-renderiza o footer)
      if (input && !document.getElementById('corretor-btn')) {
        injectCorrectButton();
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
    });
  }

  // ── Attach ao Input ───────────────────────────────────────
  function attachToInput(input) {
    input.dataset.corretorAttached = 'true';
    console.log('[Corretor] Campo de mensagem detectado!');

    // Listener de input com debounce
    input.addEventListener('input', () => {
      if (!isEnabled) return;
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        const text = getInputText(input);
        if (text && text !== lastCheckedText && text.trim().length > 2) {
          lastCheckedText = text;
          checkCurrentText(text);
        } else if (!text || text.trim().length <= 2) {
          // Texto vazio ou muito curto, limpar estado
          currentMatches = [];
          updateSendButtonColor(false);
          updateCorrectButtonBadge(0);
        }
      }, settings.debounceMs);
    });

    // Injetar botão de correção
    injectCorrectButton();
  }

  // ── Obter texto do input ──────────────────────────────────
  function getInputText(input) {
    if (!input) {
      input = document.querySelector(SELECTORS.messageInput);
    }
    if (!input) return '';

    // WhatsApp usa spans dentro do contenteditable
    return input.innerText || input.textContent || '';
  }

  // ── Verificar texto ───────────────────────────────────────
  async function checkCurrentText(text) {
    if (!text || text.trim().length === 0) return;

    const response = await sendMessage('checkText', {
      text: text,
      language: settings.language,
    });

    if (!response) return;

    if (response.success) {
      currentMatches = filterMatches(response.matches);
      const hasErrors = currentMatches.length > 0;
      updateSendButtonColor(hasErrors);
      updateCorrectButtonBadge(currentMatches.length);

      if (panelOpen) {
        renderCorrectionPanel();
      }
    } else {
      console.warn('[Corretor] Erro:', response.message);
    }
  }

  // ── Filtrar matches por configuração ──────────────────────
  function filterMatches(matches) {
    return matches.filter(match => {
      const ruleCategory = match.rule?.category?.id || '';
      if (ruleCategory === 'TYPOS' || ruleCategory === 'MISSPELLING') {
        return settings.checkSpelling;
      }
      if (ruleCategory === 'GRAMMAR') {
        return settings.checkGrammar;
      }
      if (ruleCategory === 'STYLE' || ruleCategory === 'REDUNDANCY') {
        return settings.checkStyle;
      }
      return true; // Mostrar outros tipos por padrão
    });
  }

  // ── Injetar Botão "Corrigir" ──────────────────────────────
  function injectCorrectButton() {
    if (document.getElementById('corretor-btn')) return;

    const sendBtn = document.querySelector(SELECTORS.sendButton);
    if (!sendBtn) return;

    // Encontrar o container pai do botão enviar
    const sendBtnContainer = sendBtn.closest('div[role="button"]') || sendBtn.closest('button') || sendBtn.parentElement;
    if (!sendBtnContainer) return;

    const btn = document.createElement('button');
    btn.id = 'corretor-btn';
    btn.className = 'corretor-btn';
    btn.title = 'Verificar ortografia';
    btn.innerHTML = `
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M12 3L2 7V9H22V7L12 3Z" fill="currentColor" opacity="0.3"/>
        <path d="M5 14L2 21H4.5L5.5 18H10.5L11.5 21H14L11 14H5ZM6.3 16L8 12.5L9.7 16H6.3Z" fill="currentColor"/>
        <path d="M15.5 14L14 21H16L16.8 17.5L18 20L19.2 17.5L20 21H22L20.5 14H19L18 16.5L17 14H15.5Z" fill="currentColor" opacity="0.6"/>
        <path d="M16 9L18 11L22 7" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
      </svg>
      <span class="corretor-btn-badge" id="corretor-badge" style="display:none;">0</span>
    `;

    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      toggleCorrectionPanel();
    });

    // Inserir antes do botão enviar
    sendBtnContainer.parentElement.insertBefore(btn, sendBtnContainer);
    correctButtonInjected = true;
    console.log('[Corretor] Botão "Corrigir" injetado!');
  }

  // ── Atualizar cor do botão Enviar ─────────────────────────
  function updateSendButtonColor(hasErrors) {
    const sendBtn = document.querySelector(SELECTORS.sendButton);
    if (!sendBtn) return;

    const btnElement = sendBtn.closest('div[role="button"]') || sendBtn.closest('button') || sendBtn;

    // Remover classes anteriores
    btnElement.classList.remove('corretor-send-error', 'corretor-send-ok');

    if (hasErrors) {
      btnElement.classList.add('corretor-send-error');
    } else if (lastCheckedText.trim().length > 0) {
      btnElement.classList.add('corretor-send-ok');
    }
  }

  // ── Atualizar badge do botão Corrigir ─────────────────────
  function updateCorrectButtonBadge(count) {
    const badge = document.getElementById('corretor-badge');
    if (!badge) return;

    if (count > 0) {
      badge.textContent = count > 99 ? '99+' : count;
      badge.style.display = 'flex';
    } else {
      badge.style.display = 'none';
    }

    // Atualizar estilo do botão
    const btn = document.getElementById('corretor-btn');
    if (btn) {
      btn.classList.toggle('has-errors', count > 0);
      btn.classList.toggle('all-good', count === 0 && lastCheckedText.trim().length > 0);
    }
  }

  // ── Painel de Correções ───────────────────────────────────
  function toggleCorrectionPanel() {
    panelOpen = !panelOpen;

    if (panelOpen) {
      // Se não há verificação recente, verificar agora
      const input = document.querySelector(SELECTORS.messageInput);
      const text = getInputText(input);
      if (text && text !== lastCheckedText) {
        lastCheckedText = text;
        checkCurrentText(text);
      }
      renderCorrectionPanel();
    } else {
      removeCorrectionPanel();
    }
  }

  function renderCorrectionPanel() {
    removeCorrectionPanel();

    const input = document.querySelector(SELECTORS.messageInput);
    if (!input) return;

    const panel = document.createElement('div');
    panel.id = 'corretor-panel';
    panel.className = 'corretor-panel';

    const currentText = getInputText(input);

    if (currentMatches.length === 0) {
      panel.innerHTML = `
        <div class="corretor-panel-header">
          <span class="corretor-panel-title">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#00c853" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/>
              <polyline points="22 4 12 14.01 9 11.01"/>
            </svg>
            Nenhum erro encontrado!
          </span>
          <button class="corretor-panel-close" id="corretor-panel-close">✕</button>
        </div>
        <div class="corretor-panel-body corretor-all-good">
          <p>Seu texto está perfeito! ✨</p>
        </div>
        <div class="corretor-panel-footer">
          <span class="corretor-attribution">Powered by <a href="https://languagetool.org" target="_blank" rel="noopener">LanguageTool</a></span>
        </div>
      `;
    } else {
      const errorsHTML = currentMatches.map((match, index) => {
        const errorText = currentText.substring(match.offset, match.offset + match.length);
        const suggestions = match.replacements?.slice(0, 3) || [];
        const categoryClass = getCategoryClass(match);
        const categoryLabel = getCategoryLabel(match);

        return `
          <div class="corretor-error-card ${categoryClass}" data-index="${index}">
            <div class="corretor-error-header">
              <span class="corretor-error-type">${categoryLabel}</span>
              <button class="corretor-add-dict" data-word="${errorText}" title="Adicionar ao dicionário">📖</button>
            </div>
            <div class="corretor-error-word">"${escapeHTML(errorText)}"</div>
            <div class="corretor-error-message">${escapeHTML(match.message)}</div>
            ${suggestions.length > 0 ? `
              <div class="corretor-suggestions">
                ${suggestions.map(s => `
                  <button class="corretor-suggestion-btn" data-index="${index}" data-replacement="${escapeHTML(s.value)}">${escapeHTML(s.value)}</button>
                `).join('')}
              </div>
            ` : ''}
          </div>
        `;
      }).join('');

      panel.innerHTML = `
        <div class="corretor-panel-header">
          <span class="corretor-panel-title">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#ff6b6b" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="12" r="10"/>
              <line x1="12" y1="8" x2="12" y2="12"/>
              <line x1="12" y1="16" x2="12.01" y2="16"/>
            </svg>
            ${currentMatches.length} ${currentMatches.length === 1 ? 'erro encontrado' : 'erros encontrados'}
          </span>
          <button class="corretor-panel-close" id="corretor-panel-close">✕</button>
        </div>
        <div class="corretor-panel-body">
          ${errorsHTML}
        </div>
        <div class="corretor-panel-footer">
          <button class="corretor-fix-all-btn" id="corretor-fix-all">✨ Corrigir Tudo</button>
          <span class="corretor-attribution">Powered by <a href="https://languagetool.org" target="_blank" rel="noopener">LanguageTool</a></span>
        </div>
      `;
    }

    // Posicionar o painel acima do campo de entrada
    const footer = input.closest('footer') || input.closest('div[data-testid="conversation-compose-box-input"]') || input.parentElement?.parentElement?.parentElement;
    if (footer) {
      footer.style.position = 'relative';
      footer.appendChild(panel);
    } else {
      document.body.appendChild(panel);
    }

    // Eventos do painel
    setupPanelEvents(panel);

    // Animação de entrada
    requestAnimationFrame(() => {
      panel.classList.add('corretor-panel-visible');
    });
  }

  function setupPanelEvents(panel) {
    // Fechar painel
    const closeBtn = panel.querySelector('#corretor-panel-close');
    if (closeBtn) {
      closeBtn.addEventListener('click', () => {
        panelOpen = false;
        removeCorrectionPanel();
      });
    }

    // Corrigir individual
    panel.querySelectorAll('.corretor-suggestion-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const index = parseInt(e.target.dataset.index);
        const replacement = e.target.dataset.replacement;
        applySingleCorrection(index, replacement);
      });
    });

    // Corrigir tudo
    const fixAllBtn = panel.querySelector('#corretor-fix-all');
    if (fixAllBtn) {
      fixAllBtn.addEventListener('click', () => {
        applyAllCorrections();
      });
    }

    // Adicionar ao dicionário
    panel.querySelectorAll('.corretor-add-dict').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        const word = e.target.dataset.word;
        await sendMessage('addToDictionary', { word });
        // Re-verificar texto
        const input = document.querySelector(SELECTORS.messageInput);
        const text = getInputText(input);
        lastCheckedText = '';
        await checkCurrentText(text);
        if (panelOpen) renderCorrectionPanel();
      });
    });
  }

  function removeCorrectionPanel() {
    const panel = document.getElementById('corretor-panel');
    if (panel) {
      panel.classList.remove('corretor-panel-visible');
      setTimeout(() => panel.remove(), 200);
    }
  }

  // ── Aplicar Correções ─────────────────────────────────────
  function applySingleCorrection(matchIndex, replacement) {
    const input = document.querySelector(SELECTORS.messageInput);
    if (!input) return;

    const match = currentMatches[matchIndex];
    if (!match) return;

    let text = getInputText(input);
    const before = text.substring(0, match.offset);
    const after = text.substring(match.offset + match.length);
    text = before + replacement + after;

    setInputText(input, text);

    // Re-verificar
    lastCheckedText = '';
    setTimeout(() => {
      const newText = getInputText(input);
      lastCheckedText = newText;
      checkCurrentText(newText);
    }, 300);
  }

  function applyAllCorrections() {
    const input = document.querySelector(SELECTORS.messageInput);
    if (!input) return;

    let text = getInputText(input);

    // Aplicar correções de trás para frente para manter os offsets corretos
    const sortedMatches = [...currentMatches]
      .filter(m => m.replacements && m.replacements.length > 0)
      .sort((a, b) => b.offset - a.offset);

    for (const match of sortedMatches) {
      const replacement = match.replacements[0].value;
      const before = text.substring(0, match.offset);
      const after = text.substring(match.offset + match.length);
      text = before + replacement + after;
    }

    setInputText(input, text);

    // Re-verificar
    lastCheckedText = '';
    setTimeout(() => {
      const newText = getInputText(input);
      lastCheckedText = newText;
      checkCurrentText(newText);
    }, 300);
  }

  // ── Setar texto no input do WhatsApp ──────────────────────
  function setInputText(input, text) {
    // Limpar o conteúdo
    input.innerHTML = '';

    // Criar span com o texto (formato do WhatsApp)
    const span = document.createElement('span');
    span.className = 'selectable-text copyable-text';
    const innerSpan = document.createElement('span');
    innerSpan.textContent = text;
    span.appendChild(innerSpan);
    input.appendChild(span);

    // Posicionar cursor no final
    const range = document.createRange();
    const sel = window.getSelection();
    range.selectNodeContents(input);
    range.collapse(false);
    sel.removeAllRanges();
    sel.addRange(range);

    // Disparar eventos para o React do WhatsApp reconhecer a mudança
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));

    // Workaround: disparar evento de teclado para garantir atualização do estado React
    input.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Unidentified' }));
    input.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, key: 'Unidentified' }));
  }

  // ── Helpers ───────────────────────────────────────────────
  function getCategoryClass(match) {
    const category = match.rule?.category?.id || '';
    if (category === 'TYPOS' || category === 'MISSPELLING' || match.rule?.issueType === 'misspelling') {
      return 'error-spelling';
    }
    if (category === 'GRAMMAR') {
      return 'error-grammar';
    }
    if (category === 'STYLE' || category === 'REDUNDANCY') {
      return 'error-style';
    }
    return 'error-grammar';
  }

  function getCategoryLabel(match) {
    const category = match.rule?.category?.id || '';
    if (category === 'TYPOS' || category === 'MISSPELLING' || match.rule?.issueType === 'misspelling') {
      return '🔴 Ortografia';
    }
    if (category === 'GRAMMAR') {
      return '🔵 Gramática';
    }
    if (category === 'STYLE' || category === 'REDUNDANCY') {
      return '🟡 Estilo';
    }
    return '🔵 Gramática';
  }

  function escapeHTML(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  function cleanup() {
    currentMatches = [];
    lastCheckedText = '';
    clearTimeout(debounceTimer);
    removeCorrectionPanel();
    updateSendButtonColor(false);

    const btn = document.getElementById('corretor-btn');
    if (btn) btn.remove();

    // Remover dataset dos inputs
    document.querySelectorAll('[data-corretor-attached]').forEach(el => {
      delete el.dataset.corretorAttached;
    });
    correctButtonInjected = false;
  }

  // ── Iniciar ───────────────────────────────────────────────
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
