// MCP Server admin access tokens: list / create (shown once) / revoke.
// Tokens are stored hashed (SHA-256) in private.mcp_admin_tokens and used as
// Authorization: Bearer <token> against /api/mcp-admin.

import { $, h, formatDateTime } from './dom.js';
import { client, run } from './api.js';
import { toast, confirmDialog, stateBlock, setBusy } from './ui.js';

export function initMcpTokens() {
  const list = $('#mcpTokensList');
  const stateBox = $('#mcpTokensState');
  const form = $('#mcpTokenForm');
  const labelInput = $('#mcpTokenLabel');
  const expirySelect = $('#mcpTokenExpiry');
  const errorBox = $('#mcpTokenError');
  const revealBox = $('#mcpTokenReveal');
  const revealValue = $('#mcpTokenValue');
  const copyTokenBtn = $('#mcpTokenCopyBtn');
  const configPre = $('#mcpAdminConfig');
  const copyConfigBtn = $('#mcpAdminConfigCopyBtn');

  if (!form || !list) return { load: () => {} };

  const adminEndpoint = `${window.location.origin}/api/mcp-admin`;
  const buildSnippet = (tokenPlaceholder) => JSON.stringify({
    mcpServers: {
      'belal-portfolio-admin': {
        type: 'http',
        url: adminEndpoint,
        headers: {
          Authorization: `Bearer ${tokenPlaceholder}`,
        },
      },
    },
  }, null, 2);

  if (configPre) configPre.textContent = buildSnippet('<YOUR_MCP_TOKEN>');

  const setError = (message) => {
    errorBox.textContent = message || '';
    errorBox.hidden = !message;
    if (message) labelInput.setAttribute('aria-invalid', 'true');
    else labelInput.removeAttribute('aria-invalid');
  };

  async function copyText(text, btn, okMsg) {
    try {
      await navigator.clipboard.writeText(text);
      toast(okMsg, { kind: 'success' });
      if (btn) {
        const prev = btn.textContent;
        btn.textContent = 'Copied';
        setTimeout(() => { btn.textContent = prev; }, 1500);
      }
    } catch {
      toast('Could not copy automatically. Select and copy manually.', { kind: 'error' });
    }
  }

  copyTokenBtn?.addEventListener('click', () => {
    copyText(revealValue.textContent || '', copyTokenBtn, 'Token copied.');
  });

  copyConfigBtn?.addEventListener('click', () => {
    copyText(configPre.textContent || '', copyConfigBtn, 'Config snippet copied.');
  });

  function statusOf(tok) {
    if (tok.revoked_at) return { label: 'Revoked', cls: 'mcp-badge-muted' };
    if (tok.expires_at && new Date(tok.expires_at).getTime() <= Date.now()) return { label: 'Expired', cls: 'mcp-badge-danger' };
    return { label: 'Active', cls: 'badge-public-quiet' };
  }

  function render(tokens) {
    const activeCount = tokens.filter((t) => !t.revoked_at && (!t.expires_at || new Date(t.expires_at).getTime() > Date.now())).length;
    const countEl = $('#mcpTokensCount');
    const statEl = $('#mcpStatActive');
    if (countEl) { countEl.textContent = String(tokens.length); countEl.hidden = false; }
    if (statEl) statEl.textContent = String(activeCount);

    if (!tokens.length) {
      list.replaceChildren();
      stateBox.replaceChildren(stateBlock({
        kind: 'empty',
        title: 'No MCP tokens yet',
        message: 'Create a token to connect Claude to /api/mcp-admin for adding and editing UI components.',
      }));
      return;
    }
    stateBox.replaceChildren();
    list.replaceChildren(...tokens.map((tok) => {
      const st = statusOf(tok);
      const isRevoked = Boolean(tok.revoked_at);
      const usage = tok.last_used_at ? `Last used ${formatDateTime(tok.last_used_at)}` : 'Never used';
      const expiry = tok.expires_at ? `Expires ${formatDateTime(tok.expires_at)}` : 'No expiry';
      return h('li', { class: `admin-item mcp-token-item${isRevoked ? ' is-revoked' : ''}` },
        h('div', { class: 'admin-main' },
          h('div', { class: 'admin-email-row' },
            h('strong', {}, tok.label),
            h('span', { class: `badge ${st.cls}` }, st.label)),
          h('div', { class: 'mcp-token-meta' },
            h('code', { class: 'mcp-prefix-pill' }, tok.token_prefix),
            h('span', { class: 'admin-meta' }, `${usage} · ${expiry}`))),
        h('button', {
          class: 'btn btn-outline btn-sm btn-danger-outline',
          type: 'button',
          disabled: isRevoked,
          'aria-label': `Revoke token ${tok.label}`,
          onclick: () => revoke(tok),
        }, isRevoked ? 'Revoked' : 'Revoke'));
    }));
  }

  async function load() {
    stateBox.replaceChildren(stateBlock({ kind: 'loading', title: 'Loading MCP tokens…' }));
    try {
      const rows = (await run(() => client.rpc('admin_list_mcp_tokens'))) || [];
      render(rows);
    } catch (error) {
      console.error('MCP token list failed', error);
      list.replaceChildren();
      stateBox.replaceChildren(stateBlock({
        kind: 'error',
        title: 'Could not load MCP tokens',
        message: error.message,
        action: { label: 'Try again', onClick: load },
      }));
    }
  }

  async function revoke(tok) {
    const ok = await confirmDialog({
      title: `Revoke “${tok.label}”?`,
      message: 'Any Claude client using this token will immediately lose admin MCP access.',
      confirmLabel: 'Revoke token',
      danger: true,
    });
    if (!ok) return;
    try {
      await run(() => client.rpc('admin_revoke_mcp_token', { p_id: tok.id }));
      toast(`Revoked “${tok.label}”.`, { kind: 'success' });
    } catch (error) {
      toast(`Could not revoke token. ${error.message}`, { kind: 'error' });
    }
    await load();
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const label = labelInput.value.trim();
    if (!label || label.length > 80) {
      setError('Enter a short label (1–80 characters), e.g. “My Laptop Claude”.');
      labelInput.focus();
      return;
    }
    setError('');
    const daysRaw = expirySelect.value;
    const days = daysRaw ? Number(daysRaw) : null;
    const btn = $('#mcpTokenCreateBtn');
    setBusy(btn, true, 'Creating…');
    try {
      const rows = await run(() => client.rpc('admin_create_mcp_token', {
        p_label: label,
        p_expires_days: days,
      }));
      const created = rows?.[0];
      if (!created?.token) throw new Error('Token was not returned by the server.');
      labelInput.value = '';
      revealValue.textContent = created.token;
      revealBox.hidden = false;
      if (configPre) configPre.textContent = buildSnippet(created.token);
      toast('MCP token created. Copy it now — it will not be shown again.', { kind: 'success' });
    } catch (error) {
      setError(error.message);
      labelInput.focus();
    } finally {
      setBusy(btn, false);
    }
    await load();
  });

  return { load };
}
