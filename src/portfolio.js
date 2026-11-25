// Builds the full-screen portfolio from content.js.
// Elements marked data-paint are also painted into the genie/MacBook texture,
// so keep that attribute on anything visible in the first screen of the hero.
import { site } from './content.js';
import { paintPortfolioBackground } from './screens.js';
import { initWork } from './work/work.js';

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function buildPortfolio() {
  const root = document.getElementById('portfolio');
  const scroll = document.getElementById('portfolio-scroll');
  const titlebar = document.getElementById('titlebar');

  titlebar.dataset.paint = 'box';
  titlebar.querySelectorAll('.light').forEach((l) => (l.dataset.paint = 'light'));
  const title = titlebar.querySelector('[data-domain]');
  title.textContent = site.domain;
  title.dataset.paint = 'text';
  titlebar.querySelectorAll('.titlebar__nav a').forEach((a) => (a.dataset.paint = 'text'));

  const experience = (site.experience || [])
    .map(
      (e) => `
      <li class="reveal">
        <time>${esc(e.period)}</time>
        <div><h3>${esc(e.role)} <span>· ${esc(e.org)}</span></h3><p>${esc(e.text)}</p></div>
      </li>`,
    )
    .join('');

  const skills = Object.entries(site.skills || {})
    .filter(([, items]) => items?.length)
    .map(
      ([group, items]) => `
      <div class="reveal"><h3>${esc(group)}</h3><ul>${items.map((s) => `<li>${esc(s)}</li>`).join('')}</ul></div>`,
    )
    .join('');

  // Contact: email if you set one, otherwise Discord (both optional in content.js)
  const discordUrl = site.links?.find((l) => /discord/i.test(l.label))?.url || '';
  const primary = site.email
    ? { label: site.email, href: `mailto:${site.email}`, blurb: 'Have a project in mind or just want to say hi? My inbox is always open.' }
    : site.discord
      ? { label: `@${site.discord} on Discord`, href: discordUrl, blurb: 'Have a project in mind or just want to say hi? Message me on Discord.' }
      : null;
  const primaryIsDiscord = !site.email && !!site.discord;
  const links = (site.links || [])
    .filter((l) => !(primaryIsDiscord && /discord/i.test(l.label)))
    .map((l) => `<a class="btn btn--ghost" href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label)}</a>`)
    .join('');
  const ext = (href) => (/^https?:/i.test(href) ? ' target="_blank" rel="noopener"' : '');
  const facts = [
    ['Role', esc(site.role)],
    site.location && ['Based in', esc(site.location)],
    site.email && ['Email', `<a href="mailto:${esc(site.email)}" style="color:inherit">${esc(site.email)}</a>`],
    site.discord &&
      ['Discord', discordUrl ? `<a href="${esc(discordUrl)}"${ext(discordUrl)} style="color:inherit">@${esc(site.discord)}</a>` : `@${esc(site.discord)}`],
  ]
    .filter(Boolean)
    .map(([k, v]) => `<li><span>${k}</span><span>${v}</span></li>`)
    .join('');

  scroll.innerHTML = `
    <section class="pf-hero" id="top">
      <p class="pf-hero__eyebrow" data-paint>${esc(site.intro.eyebrow)}</p>
      <h1 class="pf-hero__name" data-paint>${esc(site.name)}</h1>
      <p class="pf-hero__role" data-paint>${esc(site.role)}</p>
      <p class="pf-hero__tagline" data-paint>${esc(site.tagline)}</p>
      <div class="pf-hero__actions">
        <a class="btn btn--solid" href="#work" data-paint="button">View work</a>
        <a class="btn btn--ghost" href="#contact" data-paint="button">Get in touch</a>
      </div>
    </section>

    <section class="pf-section" id="about">
      <h2 class="pf-section__label"><b></b> About</h2>
      <div class="pf-about">
        <div class="reveal">${site.about.map((p) => `<p>${esc(p)}</p>`).join('')}</div>
        <ul class="pf-facts reveal">
          ${facts}
        </ul>
      </div>
    </section>

    <section class="pf-section" id="work">
      <h2 class="pf-section__label"><b></b> Work</h2>
      <div class="work" data-work></div>
    </section>

    ${
      experience
        ? `<section class="pf-section" id="experience">
      <h2 class="pf-section__label"><b></b> Experience</h2>
      <ol class="pf-timeline">${experience}</ol>
    </section>`
        : ''
    }

    ${
      skills
        ? `<section class="pf-section" id="skills">
      <h2 class="pf-section__label"><b></b> Skills</h2>
      <div class="pf-skills">${skills}</div>
    </section>`
        : ''
    }

    <section class="pf-section pf-contact" id="contact">
      <h2 class="pf-section__label" style="justify-content:center"><b></b> Contact</h2>
      <h2 class="pf-contact__title reveal">Let's build<br />something.</h2>
      ${primary ? `<p class="reveal">${esc(primary.blurb)}</p>` : ''}
      ${primary?.href ? `<a class="btn btn--solid reveal" href="${esc(primary.href)}"${ext(primary.href)}>${esc(primary.label)}</a>` : ''}
      <div class="pf-contact__links reveal">${links}</div>
    </section>

    <footer class="pf-footer">
      <span>© ${new Date().getFullYear()} ${esc(site.name)}</span>
      <span>Built in the void</span>
    </footer>
  `;

  // Number the sections in order (01, 02…), so hidden ones don't leave gaps.
  scroll.querySelectorAll('.pf-section__label b').forEach((b, i) => (b.textContent = String(i + 1).padStart(2, '0')));
  // Hide nav links whose section isn't on the page.
  titlebar.querySelectorAll('.titlebar__nav a').forEach((a) => (a.hidden = !scroll.querySelector(a.getAttribute('href'))));

  // In-window navigation (keeps the URL clean and accounts for the title bar).
  root.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (!a) return;
    const target = scroll.querySelector(a.getAttribute('href'));
    if (!target) return;
    e.preventDefault();
    scroll.scrollTo({ top: target.offsetTop - 44, behavior: 'smooth' });
  });

  // Reveal-on-scroll inside the window.
  const io = new IntersectionObserver(
    (entries) => {
      for (const en of entries) {
        if (en.isIntersecting) {
          en.target.classList.add('is-visible');
          io.unobserve(en.target);
        }
      }
    },
    { root: scroll, threshold: 0.15 },
  );
  const observeReveals = (within) => within.querySelectorAll('.reveal:not(.is-visible)').forEach((el) => io.observe(el));
  observeReveals(scroll);

  // GitHub profile + projects (loads live data from the API)
  initWork(scroll.querySelector('[data-work]'), { onReveal: observeReveals });

  // Background starfield (identical to the one painted into the genie texture).
  const bg = document.getElementById('portfolio-bg');
  const paintBg = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    bg.width = Math.round(window.innerWidth * dpr);
    bg.height = Math.round(window.innerHeight * dpr);
    paintPortfolioBackground(bg.getContext('2d'), bg.width, bg.height, dpr);
  };
  paintBg();

  return { root, scroll, paintBg };
}
