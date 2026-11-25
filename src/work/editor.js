// The owner's editor: one dialog for GitHub repos (overrides) and custom projects.
import { ENGINES, KIND_LABELS, esc, logoHTML, resolveTech, searchTech } from './tech.js';
import { PRESETS, gradientCSS, resolveStatus, statusHTML } from './status.js';
import { CATEGORY_LABELS } from './render.js';

const CATEGORIES = Object.entries(CATEGORY_LABELS);
const sameStatus = (a, b) =>
  !!a && !!b && (a.preset ? a.preset === b.preset : !b.preset && a.label === b.label && (a.colors || []).join() === (b.colors || []).join() && (a.angle ?? 90) === (b.angle ?? 90));

/**
 * @param item   a card item from buildItems(), or null for a new custom project
 * @param data   the current saved data
 * @param save   async (newData) => savedData
 */
export function openEditor({ item, data: current, save, onSaved }) {
  // work on a copy: nothing changes until you press Save
  const data = structuredClone(current || {});
  data.customStatuses ||= [];
  const isRepo = item?.type === 'repo';
  const isNew = !item;
  const repo = item?.repo;
  const ov = isRepo ? data.repoOverrides?.[repo.name] || {} : null;
  const cp = item?.type === 'custom' ? item.custom : null;

  const draft = isRepo
    ? {
        title: ov.title || '',
        description: ov.description || '',
        category: ov.category || '',
        engine: ov.engine || null,
        tech: (ov.tech || []).map((t) => ({ ...t })),
        status: ov.status || null,
        demo: ov.demo || '',
        pinned: !!ov.pinned,
        hidden: !!ov.hidden,
        shown: !!ov.shown,
      }
    : {
        id: cp?.id || '',
        title: cp?.title || '',
        description: cp?.description || '',
        category: cp?.category || 'game',
        engine: cp?.engine || null,
        tech: (cp?.tech || []).map((t) => ({ ...t })),
        status: cp?.status || null,
        demo: cp?.links?.demo || '',
        source: cp?.links?.source || '',
        image: cp?.image || '',
        date: cp?.date || '',
        pinned: !!cp?.pinned,
      };
  let saveStatusForReuse = false;
  let customOpen = !!draft.status && !draft.status.preset && !(data.customStatuses || []).some((s) => sameStatus(s, draft.status));
  let techKind = '';
  let techQuery = '';

  const dlg = document.createElement('dialog');
  dlg.className = 'editor glass';
  dlg.setAttribute('aria-label', isNew ? 'New project' : `Edit ${item.title}`);
  document.getElementById('portfolio').appendChild(dlg);

  const title = isNew ? 'New project' : isRepo ? 'Edit repository' : 'Edit project';
  dlg.innerHTML = `
    <form method="dialog" class="editor__form" novalidate>
      <header class="editor__head">
        <div>
          <p class="editor__eyebrow">${isRepo ? 'GitHub · ' + esc(repo.fullName) : 'Custom project'}</p>
          <h2>${title}</h2>
        </div>
        <button type="button" class="editor__close" data-act="cancel" aria-label="Close">✕</button>
      </header>
      <div class="editor__body">
        <section class="ed-sec">
          <label class="field"><span>Title${isRepo ? ' <i>(optional, defaults to the repo name)</i>' : ''}</span>
            <input name="title" maxlength="100" value="${esc(draft.title)}" placeholder="${isRepo ? esc(repo.name) : 'My awesome game'}" ${isRepo ? '' : 'required'} /></label>
          <label class="field"><span>Description${isRepo ? ' <i>(optional, defaults to GitHub’s)</i>' : ''}</span>
            <textarea name="description" rows="3" maxlength="1500" placeholder="${isRepo ? esc(repo.description || 'No description on GitHub') : 'What is it, what did you build, what are you proud of?'}">${esc(draft.description)}</textarea></label>
          <div class="field"><span>Category</span><div class="seg" data-group="category">
            ${isRepo ? `<button type="button" data-val="" class="${!draft.category ? 'on' : ''}">None</button>` : ''}
            ${CATEGORIES.map(([k, v]) => `<button type="button" data-val="${k}" class="${draft.category === k ? 'on' : ''}">${v}</button>`).join('')}
          </div></div>
        </section>

        <section class="ed-sec">
          <h3>Engine <i>shown as “Made with …”</i></h3>
          <div class="engine-grid" data-slot="engine"></div>
        </section>

        <section class="ed-sec">
          <h3>${isRepo ? 'Frameworks & tools' : 'Languages, frameworks & tools'}</h3>
          <p class="hint">${
            isRepo
              ? 'Languages and their percentages come from GitHub automatically. Add anything else you used here.'
              : 'Add what you coded or worked in. Give languages a percentage to show a GitHub-style language bar.'
          }</p>
          <div data-slot="tech-selected"></div>
          <div class="tech-search">
            <input type="search" placeholder="Search C++, Unity, Blender, React…" aria-label="Search technologies" />
            <div class="seg seg--small" data-group="kind">
              <button type="button" data-val="" class="on">All</button>
              ${Object.entries(KIND_LABELS).map(([k, v]) => `<button type="button" data-val="${k}">${v}</button>`).join('')}
            </div>
          </div>
          <div class="tech-results" data-slot="tech-results"></div>
        </section>

        <section class="ed-sec">
          <h3>Status</h3>
          <div data-slot="status"></div>
        </section>

        <section class="ed-sec ed-grid">
          <label class="field"><span>Live demo URL</span><input name="demo" type="url" maxlength="500" placeholder="https://" value="${esc(draft.demo)}" /></label>
          ${
            isRepo
              ? ''
              : `<label class="field"><span>Source code URL</span><input name="source" type="url" maxlength="500" placeholder="https://github.com/…" value="${esc(draft.source)}" /></label>
                 <label class="field"><span>Cover image URL</span><input name="image" type="url" maxlength="500" placeholder="https://…/screenshot.png" value="${esc(draft.image)}" /></label>
                 <label class="field"><span>Date</span><input name="date" type="month" value="${esc(draft.date.length === 4 ? draft.date + '-01' : draft.date)}" /></label>`
          }
        </section>

        <section class="ed-sec ed-toggles">
          <label class="toggle"><input type="checkbox" name="pinned" ${draft.pinned ? 'checked' : ''} /><span></span>Pin to the top</label>
          ${
            isRepo
              ? repo.fork
                ? `<label class="toggle"><input type="checkbox" name="shown" ${draft.shown ? 'checked' : ''} /><span></span>Show this fork on the portfolio</label>`
                : `<label class="toggle"><input type="checkbox" name="hidden" ${draft.hidden ? 'checked' : ''} /><span></span>Hide from the portfolio</label>`
              : ''
          }
        </section>
      </div>
      <footer class="editor__foot">
        <p class="editor__error" role="alert"></p>
        ${cp ? '<button type="button" class="btn btn--danger" data-act="delete">Delete</button>' : ''}
        <span class="spacer"></span>
        <button type="button" class="btn btn--ghost" data-act="cancel">Cancel</button>
        <button type="submit" class="btn btn--solid" data-act="save">${isNew ? 'Add project' : 'Save'}</button>
      </footer>
    </form>`;

  const $ = (sel) => dlg.querySelector(sel);
  const slot = (name) => dlg.querySelector(`[data-slot="${name}"]`);

  // ── engine ──
  function renderEngine() {
    const cur = draft.engine;
    const isOther = cur && !cur.id;
    slot('engine').innerHTML =
      `<button type="button" class="eng ${!cur ? 'on' : ''}" data-engine=""><span class="eng__none">—</span><span>None</span></button>` +
      ENGINES.map(
        (e) => `<button type="button" class="eng ${cur?.id === e.id ? 'on' : ''}" data-engine="${e.id}">${logoHTML(e, 28)}<span>${esc(e.name)}</span></button>`,
      ).join('') +
      `<button type="button" class="eng ${isOther ? 'on' : ''}" data-engine="__other"><span class="eng__none">＋</span><span>Other…</span></button>` +
      (isOther ? `<label class="field eng-other"><span>Engine name</span><input data-engine-name maxlength="40" value="${esc(cur.name)}" placeholder="e.g. Source 2" /></label>` : '');
  }
  slot('engine').addEventListener('click', (e) => {
    const b = e.target.closest('[data-engine]');
    if (!b) return;
    const id = b.dataset.engine;
    draft.engine = id === '' ? null : id === '__other' ? { id: '', name: draft.engine && !draft.engine.id ? draft.engine.name : '' } : { id, name: '' };
    renderEngine();
    if (id === '__other') slot('engine').querySelector('[data-engine-name]')?.focus();
  });
  slot('engine').addEventListener('input', (e) => {
    if (e.target.matches('[data-engine-name]')) draft.engine = { id: '', name: e.target.value };
  });

  // ── technologies ──
  function renderTechSelected() {
    slot('tech-selected').innerHTML = draft.tech.length
      ? `<ul class="tech-picked">${draft.tech
          .map((t, i) => {
            const r = resolveTech(t);
            return `<li>${logoHTML(r, 20)}<span>${esc(r.name)}</span>${
              isRepo ? '' : `<label class="pct"><input type="number" min="0" max="100" step="0.1" data-pct="${i}" value="${t.percent ?? ''}" placeholder="%" aria-label="${esc(r.name)} percentage" />%</label>`
            }<button type="button" data-remove="${i}" aria-label="Remove ${esc(r.name)}">✕</button></li>`;
          })
          .join('')}</ul>${isRepo ? '' : percentHint()}`
      : '<p class="hint hint--empty">Nothing added yet.</p>';
  }
  function percentHint() {
    const sum = draft.tech.reduce((a, t) => a + (Number(t.percent) || 0), 0);
    if (!sum) return '';
    return `<p class="hint">Percentages total ${Math.round(sum * 10) / 10}%${Math.abs(sum - 100) > 0.5 ? ' (they’ll be scaled to 100%)' : ''}.</p>`;
  }
  function renderTechResults() {
    const picked = new Set(draft.tech.map((t) => t.id).filter(Boolean));
    const list = searchTech(techQuery, techKind ? [techKind] : null).filter((t) => !picked.has(t.id)).slice(0, 60);
    const custom =
      techQuery.trim() && !list.some((t) => t.name.toLowerCase() === techQuery.trim().toLowerCase())
        ? `<button type="button" class="tech-tile tech-tile--custom" data-add-custom="${esc(techQuery.trim())}"><span class="logo logo--badge" style="--s:28px">＋</span><span>Add “${esc(techQuery.trim())}”</span></button>`
        : '';
    slot('tech-results').innerHTML =
      list.map((t) => `<button type="button" class="tech-tile" data-add="${t.id}">${logoHTML(t, 28)}<span>${esc(t.name)}</span></button>`).join('') + custom;
  }
  slot('tech-selected').addEventListener('click', (e) => {
    const b = e.target.closest('[data-remove]');
    if (!b) return;
    draft.tech.splice(Number(b.dataset.remove), 1);
    renderTechSelected();
    renderTechResults();
  });
  slot('tech-selected').addEventListener('input', (e) => {
    if (!e.target.matches('[data-pct]')) return;
    const v = e.target.value === '' ? null : Math.min(100, Math.max(0, Number(e.target.value)));
    draft.tech[Number(e.target.dataset.pct)].percent = v;
    const hint = slot('tech-selected').querySelector('.tech-picked + .hint');
    const html = percentHint();
    if (hint) hint.outerHTML = html || '<span></span>';
    else if (html) slot('tech-selected').insertAdjacentHTML('beforeend', html);
  });
  slot('tech-results').addEventListener('click', (e) => {
    const add = e.target.closest('[data-add]');
    const custom = e.target.closest('[data-add-custom]');
    if (!add && !custom) return;
    if (draft.tech.length >= 24) return;
    draft.tech.push(add ? { id: add.dataset.add, name: '', percent: null } : { id: '', name: custom.dataset.addCustom.slice(0, 40), percent: null });
    renderTechSelected();
    renderTechResults();
  });
  $('.tech-search input').addEventListener('input', (e) => {
    techQuery = e.target.value;
    renderTechResults();
  });

  // ── status ──
  function renderStatus() {
    const saved = data.customStatuses || [];
    const cur = draft.status;
    const s = customOpen ? resolveStatus(cur?.preset ? null : cur) || { label: '', colors: ['#38bdf8', '#a855f7'], angle: 90 } : null;
    slot('status').innerHTML = `
      <div class="status-opts">
        <button type="button" class="st-opt ${!cur ? 'on' : ''}" data-st="none"><span class="st-none">No status</span></button>
        ${PRESETS.map((p) => `<button type="button" class="st-opt ${cur?.preset === p.id ? 'on' : ''}" data-st="preset:${p.id}">${statusHTML({ preset: p.id })}</button>`).join('')}
        ${saved
          .map(
            (c, i) =>
              `<span class="st-saved"><button type="button" class="st-opt ${!customOpen && sameStatus(c, cur) ? 'on' : ''}" data-st="saved:${i}">${statusHTML(c)}</button><button type="button" class="st-del" data-st-del="${i}" aria-label="Delete saved status ${esc(c.label)}">✕</button></span>`,
          )
          .join('')}
        <button type="button" class="st-opt st-opt--new ${customOpen ? 'on' : ''}" data-st="custom">＋ Custom…</button>
      </div>
      ${
        customOpen
          ? `<div class="status-custom">
              <label class="field"><span>Label</span><input data-st-label maxlength="32" value="${esc(s.label)}" placeholder="e.g. Steam release soon" /></label>
              <div class="field"><span>Gradient colours <i>(up to 4)</i></span>
                <div class="stops">
                  ${s.colors
                    .map(
                      (c, i) =>
                        `<span class="stop"><input type="color" data-stop="${i}" value="${esc(c)}" aria-label="Colour ${i + 1}" />${s.colors.length > 1 ? `<button type="button" data-stop-del="${i}" aria-label="Remove colour ${i + 1}">✕</button>` : ''}</span>`,
                    )
                    .join('')}
                  ${s.colors.length < 4 ? '<button type="button" class="stop-add" data-stop-add>＋</button>' : ''}
                </div>
              </div>
              <label class="field"><span>Angle <b data-angle-out>${s.angle}°</b></span><input type="range" min="0" max="360" step="5" data-st-angle value="${s.angle}" /></label>
              <div class="status-preview"><span class="status-swatch" style="background:${esc(gradientCSS(s))}"></span>${s.label ? statusHTML(s) : '<span class="hint">Type a label to preview</span>'}</div>
              <label class="toggle"><input type="checkbox" data-st-save ${saveStatusForReuse ? 'checked' : ''} /><span></span>Save to my statuses for reuse</label>
            </div>`
          : ''
      }`;
  }
  const customDraft = () => {
    const s = draft.status && !draft.status.preset ? draft.status : { label: '', colors: ['#38bdf8', '#a855f7'], angle: 90 };
    draft.status = { label: s.label, colors: [...s.colors], angle: s.angle ?? 90 };
    return draft.status;
  };
  slot('status').addEventListener('click', (e) => {
    const del = e.target.closest('[data-st-del]');
    if (del) {
      data.customStatuses.splice(Number(del.dataset.stDel), 1);
      renderStatus();
      return;
    }
    const b = e.target.closest('[data-st]');
    if (b) {
      const v = b.dataset.st;
      if (v === 'none') (draft.status = null), (customOpen = false);
      else if (v === 'custom') (customOpen = true), customDraft();
      else if (v.startsWith('preset:')) (draft.status = { preset: v.slice(7) }), (customOpen = false);
      else if (v.startsWith('saved:')) {
        const c = data.customStatuses[Number(v.slice(6))];
        draft.status = { label: c.label, colors: [...c.colors], angle: c.angle ?? 90 };
        customOpen = false;
      }
      renderStatus();
      return;
    }
    if (e.target.closest('[data-stop-add]')) {
      const s = customDraft();
      if (s.colors.length < 4) s.colors.push(s.colors[s.colors.length - 1]);
      renderStatus();
    }
    const rm = e.target.closest('[data-stop-del]');
    if (rm) {
      const s = customDraft();
      s.colors.splice(Number(rm.dataset.stopDel), 1);
      renderStatus();
    }
  });
  slot('status').addEventListener('input', (e) => {
    const t = e.target;
    if (!customOpen) return;
    const s = customDraft();
    if (t.matches('[data-st-label]')) s.label = t.value;
    else if (t.matches('[data-stop]')) s.colors[Number(t.dataset.stop)] = t.value;
    else if (t.matches('[data-st-angle]')) {
      s.angle = Number(t.value);
      slot('status').querySelector('[data-angle-out]').textContent = `${s.angle}°`;
    } else if (t.matches('[data-st-save]')) {
      saveStatusForReuse = t.checked;
      return;
    } else return;
    // update just the preview so typing/picking stays smooth
    const prev = slot('status').querySelector('.status-preview');
    prev.innerHTML = `<span class="status-swatch" style="background:${esc(gradientCSS(s))}"></span>${s.label ? statusHTML(s) : '<span class="hint">Type a label to preview</span>'}`;
  });

  // ── categories / kind tabs ──
  dlg.addEventListener('click', (e) => {
    const b = e.target.closest('.seg button');
    if (!b) return;
    const group = b.parentElement.dataset.group;
    b.parentElement.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    if (group === 'category') draft.category = b.dataset.val;
    if (group === 'kind') {
      techKind = b.dataset.val;
      renderTechResults();
    }
  });

  renderEngine();
  renderTechSelected();
  renderTechResults();
  renderStatus();

  // ── save / delete / cancel ──
  const errorEl = $('.editor__error');
  const close = () => {
    dlg.close();
    dlg.remove();
  };
  dlg.addEventListener('cancel', (e) => {
    e.preventDefault();
    close();
  });
  dlg.addEventListener('click', (e) => {
    if (e.target === dlg) close(); // backdrop click
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'cancel') close();
    if (act === 'delete' && cp && confirm(`Delete “${cp.title}”? This can’t be undone.`)) commit('delete');
  });
  $('form').addEventListener('submit', (e) => {
    e.preventDefault();
    commit('save');
  });

  async function commit(kind) {
    const f = $('form');
    const val = (n) => (f.elements[n] ? f.elements[n].value.trim() : '');
    const chk = (n) => !!f.elements[n]?.checked;
    const next = structuredClone(data);
    next.repoOverrides ||= {};
    next.customProjects ||= [];
    next.customStatuses ||= [];

    if (draft.status && !draft.status.preset && !draft.status.label?.trim()) {
      errorEl.textContent = 'Give your custom status a label (or pick another status).';
      return;
    }
    if (saveStatusForReuse && draft.status && !draft.status.preset && !next.customStatuses.some((s) => sameStatus(s, draft.status))) {
      next.customStatuses.push({ id: '', ...draft.status });
    }
    const tech = draft.tech.map((t) => ({ id: t.id, name: t.id ? '' : t.name, percent: isRepo ? null : t.percent ?? null }));
    const engine = draft.engine && (draft.engine.id || draft.engine.name?.trim()) ? { id: draft.engine.id, name: draft.engine.id ? '' : draft.engine.name.trim() } : null;

    if (isRepo) {
      next.repoOverrides[repo.name] = {
        title: val('title'),
        description: val('description'),
        category: draft.category,
        engine,
        tech,
        status: draft.status,
        demo: val('demo'),
        pinned: chk('pinned'),
        hidden: chk('hidden'),
        shown: chk('shown'),
      };
    } else if (kind === 'delete') {
      next.customProjects = next.customProjects.filter((p) => p.id !== cp.id);
    } else {
      if (!val('title')) {
        errorEl.textContent = 'Your project needs a title.';
        f.elements.title.focus();
        return;
      }
      const project = {
        id: cp?.id || '',
        title: val('title'),
        description: val('description'),
        category: draft.category || 'other',
        engine,
        tech,
        status: draft.status,
        links: { demo: val('demo'), source: val('source') },
        image: val('image'),
        date: val('date'),
        pinned: chk('pinned'),
      };
      const idx = cp ? next.customProjects.findIndex((p) => p.id === cp.id) : -1;
      if (idx >= 0) next.customProjects[idx] = project;
      else next.customProjects.unshift(project);
    }

    const btn = $('[data-act="save"]');
    btn.disabled = true;
    btn.textContent = 'Saving…';
    errorEl.textContent = '';
    try {
      const saved = await save(next);
      close();
      onSaved?.(saved);
    } catch (err) {
      errorEl.textContent = err.message || 'Saving failed.';
      btn.disabled = false;
      btn.textContent = isNew ? 'Add project' : 'Save';
    }
  }

  dlg.showModal();
  $(isRepo ? 'textarea' : 'input[name="title"]')?.focus();
}
