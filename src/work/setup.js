// One-time "Connect GitHub" setup (local dev): walks you through creating the GitHub OAuth
// app and saves its keys into .env, then sends you straight into GitHub's sign-in.
import { esc } from './tech.js';

export function openSetup() {
  const origin = location.origin;
  const callback = `${origin}/api/auth/callback`;
  const create = `https://github.com/settings/applications/new?${new URLSearchParams({
    'oauth_application[name]': 'My Portfolio',
    'oauth_application[url]': origin,
    'oauth_application[callback_url]': callback,
  })}`;

  const dlg = document.createElement('dialog');
  dlg.className = 'editor setup glass';
  dlg.setAttribute('aria-label', 'Connect GitHub setup');
  dlg.innerHTML = `
    <form class="editor__form" novalidate>
      <header class="editor__head">
        <div>
          <p class="editor__eyebrow">One-time setup · about a minute</p>
          <h2>Connect GitHub</h2>
        </div>
        <button type="button" class="editor__close" data-act="close" aria-label="Close">✕</button>
      </header>
      <div class="editor__body">
        <ol class="setup-steps">
          <li>
            <h3>Create a GitHub OAuth app</h3>
            <p class="hint">This lets your site ask GitHub who you are. It’s free and only takes a few clicks.</p>
            <a class="btn btn--solid" href="${esc(create)}" target="_blank" rel="noopener">Open GitHub ↗</a>
            <p class="hint setup-sub">If the form isn’t pre-filled, use these values:</p>
            <dl class="setup-values">
              <div><dt>Homepage URL</dt><dd><code>${esc(origin)}</code><button type="button" data-copy="${esc(origin)}">Copy</button></dd></div>
              <div><dt>Authorization callback URL</dt><dd><code>${esc(callback)}</code><button type="button" data-copy="${esc(callback)}">Copy</button></dd></div>
            </dl>
          </li>
          <li>
            <h3>Paste the app’s keys</h3>
            <p class="hint">After clicking <b>Register application</b>, copy the <b>Client ID</b>, then click <b>Generate a new client secret</b> and copy that too.</p>
            <label class="field"><span>Client ID</span><input name="clientId" autocomplete="off" spellcheck="false" required /></label>
            <label class="field"><span>Client secret</span><input name="clientSecret" type="password" autocomplete="off" spellcheck="false" required /></label>
            <p class="hint">Saved to the <code>.env</code> file on this computer. For your live site, add the same two values as environment variables (and use your real domain for the URLs above).</p>
          </li>
        </ol>
      </div>
      <footer class="editor__foot">
        <p class="editor__error" role="alert"></p>
        <span class="spacer"></span>
        <button type="button" class="btn btn--ghost" data-act="close">Cancel</button>
        <button type="submit" class="btn btn--solid" data-act="save">Save &amp; connect</button>
      </footer>
    </form>`;
  document.getElementById('portfolio').appendChild(dlg);

  const close = () => {
    dlg.close();
    dlg.remove();
  };
  dlg.addEventListener('cancel', (e) => {
    e.preventDefault();
    close();
  });
  dlg.addEventListener('click', async (e) => {
    if (e.target === dlg || e.target.closest('[data-act="close"]')) return close();
    const copy = e.target.closest('[data-copy]');
    if (copy) {
      await navigator.clipboard?.writeText(copy.dataset.copy).catch(() => {});
      copy.textContent = 'Copied';
      setTimeout(() => (copy.textContent = 'Copy'), 1500);
    }
  });
  dlg.querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const err = dlg.querySelector('.editor__error');
    const btn = dlg.querySelector('[data-act="save"]');
    btn.disabled = true;
    btn.textContent = 'Saving…';
    err.textContent = '';
    try {
      const res = await fetch('/api/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Portfolio': '1' },
        body: JSON.stringify({ clientId: f.elements.clientId.value, clientSecret: f.elements.clientSecret.value }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Saving failed');
      btn.textContent = 'Opening GitHub…';
      location.href = '/api/auth/login';
    } catch (ex) {
      err.textContent = ex.message;
      btn.disabled = false;
      btn.textContent = 'Save & connect';
    }
  });
  dlg.showModal();
}
