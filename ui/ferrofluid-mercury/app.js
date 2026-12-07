// Pack 09 — Ferrofluid & Liquid Mercury (Exact 1:1 12-Section Canonical Template)
import { initFerroPools, initFerroBackground } from './ferro.js';

const ICONS = {
  home: `<svg class="ico" viewBox="0 0 24 24"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20h14V9.5"/></svg>`,
  projects: `<svg class="ico" viewBox="0 0 24 24"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z"/></svg>`,
  studio: `<svg class="ico" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><polygon points="10 8 16 12 10 16 10 8"/></svg>`,
  saved: `<svg class="ico" viewBox="0 0 24 24"><polygon points="12 3 15 9 21 9.8 16.5 14 17.7 20 12 17 6.3 20 7.5 14 3 9.8 9 9 12 3"/></svg>`,
  search: `<svg class="ico" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>`,
  plus: `<svg class="ico" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>`,
  trash: `<svg class="ico" viewBox="0 0 24 24"><path d="M4 7h16"/><path d="M10 11v6M14 11v6"/><path d="M6 7l1 13h10l1-13"/><path d="M9 7V4h6v3"/></svg>`,
  share: `<svg class="ico" viewBox="0 0 24 24"><path d="M12 3v12"/><path d="m7 8 5-5 5 5"/><path d="M5 15v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4"/></svg>`,
  copy: `<svg class="ico" viewBox="0 0 24 24"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`,
  settings: `<svg class="ico" viewBox="0 0 24 24"><path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3"/><path d="M2 14h4M10 8h4M18 16h4"/></svg>`,
  inbox: `<svg class="ico" viewBox="0 0 24 24"><path d="M4 13V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v7"/><path d="M4 13h4l2 3h4l2-3h4v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-5Z"/></svg>`,
  releases: `<svg class="ico" viewBox="0 0 24 24"><path d="M12 3v12"/><path d="m8 11 4 4 4-4"/><path d="M4 19h16"/></svg>`,
  chevron: `<svg class="ico" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>`,
  check: `<svg class="ico" style="width:12px;height:12px;stroke-width:2.4" viewBox="0 0 24 24"><path d="m5 12 5 5L20 7"/></svg>`,
};

function buildSpecimenHTML(paneId) {
  return `
    <!-- 01 · NAVIGATION (Coalescing Mercury Nav Pool) -->
    <section class="sec">
      <div class="sec-label">01 · Navigation</div>
      <div class="ff-nav-row" data-ff-pool="mercury">
        <nav class="ff-nav" data-nav>
          <button type="button" class="ff-nav-item is-active" data-nav-item="home" data-ff-drop>${ICONS.home}<span>Home</span></button>
          <button type="button" class="ff-nav-item" data-nav-item="projects" data-ff-drop>${ICONS.projects}<span>Projects</span></button>
          <button type="button" class="ff-nav-item" data-nav-item="studio" data-ff-drop>${ICONS.studio}<span>Studio</span></button>
          <button type="button" class="ff-nav-item" data-nav-item="saved" data-ff-drop>${ICONS.saved}<span>Saved</span></button>
        </nav>
        <button type="button" class="ff-nav-search" aria-label="Search" data-ff-drop>${ICONS.search}</button>
      </div>
    </section>

    <!-- 02 · ACTION BUTTONS & ICONS (Metaball Droplet Clusters) -->
    <section class="sec">
      <div class="sec-label">02 · Action Buttons &amp; Icons</div>
      <div class="row" data-ff-pool="mercury">
        <button type="button" class="ff-btn ff-btn-primary" data-ff-drop>${ICONS.plus}<span>New Project</span></button>
        <button type="button" class="ff-btn ff-btn-secondary" data-ff-drop>${ICONS.home}<span>Home</span></button>
        <button type="button" class="ff-btn ff-btn-danger" data-ff-drop>${ICONS.trash}<span>Delete</span></button>
        <button type="button" class="ff-btn ff-btn-ghost">Cancel</button>
        <button type="button" class="ff-btn" disabled data-ff-drop>Archived</button>
      </div>
      <div class="row" data-ff-pool="mercury">
        <button type="button" class="ff-icon-btn" aria-label="Home" data-ff-drop>${ICONS.home}</button>
        <button type="button" class="ff-icon-btn" aria-label="Projects" data-ff-drop>${ICONS.projects}</button>
        <button type="button" class="ff-icon-btn" aria-label="Share" data-ff-drop>${ICONS.share}</button>
        <button type="button" class="ff-icon-btn" aria-label="Duplicate" data-ff-drop>${ICONS.copy}</button>
        <button type="button" class="ff-icon-btn" aria-label="Settings" data-ff-drop>${ICONS.settings}</button>
        <button type="button" class="ff-icon-btn is-danger" aria-label="Delete" data-ff-drop>${ICONS.trash}</button>
      </div>
    </section>

    <!-- 03 · INPUTS & CONTROLS -->
    <section class="sec">
      <div class="sec-label">03 · Inputs &amp; Controls</div>
      <div class="ff-search-row" data-ff-pool="mercury">
        <div class="ff-input-wrap" data-ff-drop data-ff-tone="surface">
          <span class="ff-input-icon">${ICONS.search}</span>
          <input type="text" class="ff-input has-icon" placeholder="Search projects, files, or commands..." />
        </div>
        <button type="button" class="ff-btn ff-btn-primary" data-ff-drop>${ICONS.search}<span>Search</span></button>
      </div>
      <div class="ff-controls-row">
        <div class="ff-seg" data-seg data-ff-pool="tight">
          <button type="button" class="ff-seg-btn is-active" data-ff-drop>Day</button>
          <button type="button" class="ff-seg-btn" data-ff-drop>Week</button>
          <button type="button" class="ff-seg-btn" data-ff-drop>Month</button>
        </div>
        <div class="ff-toggles">
          <button type="button" class="ff-toggle" role="switch" aria-checked="true" aria-label="Enable magnetic snap" data-toggle></button>
          <button type="button" class="ff-toggle" role="switch" aria-checked="false" aria-label="Enable low viscosity" data-toggle></button>
        </div>
      </div>
      <div class="ff-slider-row">
        <div class="ff-slider-wrap">
          <div class="ff-slider-track"></div>
          <div class="ff-slider-fill" data-slider-fill style="width: 72%"></div>
          <input type="range" min="0" max="100" value="72" class="ff-slider" data-slider aria-label="Magnetic pull" />
        </div>
        <span class="ff-slider-val" data-slider-val>72%</span>
      </div>
    </section>

    <!-- 04 · CARDS (Metaball Surface Pool) -->
    <section class="sec">
      <div class="sec-label">04 · Cards</div>
      <div class="ff-card-grid" data-ff-pool="mercury">
        <div class="ff-pool-card ff-card" data-ff-drop data-ff-tone="surface">
          <div class="ff-card-top">
            <span class="ff-card-title">Response Latency</span>
            <span class="ff-badge">-18%</span>
          </div>
          <div class="ff-metric">14.2 ms</div>
          <div class="ff-progress"><div class="ff-progress-bar" style="width: 72%"></div></div>
        </div>
        <div class="ff-pool-card ff-card" data-ff-drop data-ff-tone="surface">
          <div class="ff-card-top">
            <span class="ff-card-title">Active Sessions</span>
            <span class="ff-badge ff-badge-inv">Live</span>
          </div>
          <div class="ff-metric">2,480</div>
          <div class="ff-card-sub">Updated 2 seconds ago</div>
        </div>
        <div class="ff-pool-card ff-card ff-card-wide" data-ff-drop data-ff-tone="surface">
          <div class="ff-card-wide-text">
            <div class="ff-card-wide-title">Design System · v2.4</div>
            <div class="ff-card-wide-desc">Metaball droplet primitives and magnetic mercury tokens synced across workspaces.</div>
          </div>
          <div class="row" style="flex-shrink:0" data-ff-pool="tight">
            <button type="button" class="ff-btn ff-btn-secondary ff-btn-sm" data-ff-drop>Open</button>
            <button type="button" class="ff-btn ff-btn-danger ff-btn-sm" data-ff-drop>Delete</button>
          </div>
        </div>
      </div>
    </section>

    <!-- 05 · DIALOG SHEET & CONTEXT MENU -->
    <section class="sec">
      <div class="sec-label">05 · Dialog Sheet &amp; Context Menu</div>
      <div class="ff-split-2">
        <div class="ff-surface ff-dialog">
          <div class="ff-dialog-title">Delete “Archive 2026”?</div>
          <div class="ff-dialog-body">This permanently removes 14 files and revokes all shared preview links.</div>
          <div class="ff-dialog-actions" data-ff-pool="tight">
            <button type="button" class="ff-btn ff-btn-ghost ff-btn-sm" data-ff-drop>Cancel</button>
            <button type="button" class="ff-btn ff-btn-danger ff-btn-sm" data-ff-drop>Delete</button>
          </div>
        </div>
        <div class="ff-surface ff-menu" role="menu" data-ff-pool="tight">
          <button type="button" class="ff-menu-item" role="menuitem" data-ff-drop>${ICONS.copy}<span>Duplicate</span></button>
          <button type="button" class="ff-menu-item" role="menuitem" data-ff-drop>${ICONS.share}<span>Share Link</span></button>
          <div class="ff-menu-sep"></div>
          <button type="button" class="ff-menu-item is-danger" role="menuitem" data-ff-drop>${ICONS.trash}<span>Delete</span></button>
        </div>
      </div>
    </section>

    <!-- 06 · HEADER & BREADCRUMBS -->
    <section class="sec">
      <div class="sec-label">06 · Header &amp; Breadcrumbs</div>
      <div class="ff-surface ff-header-bar" data-ff-pool="tight">
        <div class="ff-header-left">
          <button type="button" class="ff-header-search-icon" aria-label="Search workspace" data-ff-drop>${ICONS.search}</button>
          <div class="ff-crumbs">
            <span>Workspace</span>
            <span class="sep">/</span>
            <span>Archive</span>
            <span class="sep">/</span>
            <strong>v2.4</strong>
          </div>
        </div>
        <div class="ff-header-right">
          <span class="ff-avatar-pill" data-ff-drop>AL · MK</span>
          <button type="button" class="ff-btn ff-btn-primary ff-btn-sm" data-ff-drop>Publish</button>
        </div>
      </div>
    </section>

    <!-- 07 · SIDEBAR RAIL & ACCORDION -->
    <section class="sec">
      <div class="sec-label">07 · Sidebar Rail &amp; Accordion</div>
      <div class="ff-rail-grid">
        <aside class="ff-surface ff-rail" data-rail data-ff-pool="tight">
          <div class="ff-rail-heading">WORKSPACE</div>
          <button type="button" class="ff-rail-item is-active" data-ff-drop>
            <span class="ff-rail-item-left">${ICONS.inbox}<span>Inbox</span></span>
            <span class="ff-rail-count">12</span>
          </button>
          <button type="button" class="ff-rail-item" data-ff-drop>
            <span class="ff-rail-item-left">${ICONS.projects}<span>Projects</span></span>
            <span class="ff-rail-count">4</span>
          </button>
          <button type="button" class="ff-rail-item" data-ff-drop>
            <span class="ff-rail-item-left">${ICONS.releases}<span>Releases</span></span>
          </button>
          <button type="button" class="ff-rail-item" data-ff-drop>
            <span class="ff-rail-item-left">${ICONS.settings}<span>Settings</span></span>
          </button>
        </aside>

        <div class="ff-surface ff-accordion" data-accordion>
          <div class="ff-acc-item" data-open="true">
            <button type="button" class="ff-acc-trigger">
              <span>SVG Metaball Liquid Pools</span>
              <span class="ff-acc-chevron">${ICONS.chevron}</span>
            </button>
            <div class="ff-acc-panel">
              Navigation items and button clusters share a live alpha-threshold metaball field so the cursor droplet stretches and bridges between controls.
            </div>
          </div>
          <div class="ff-acc-item" data-open="false">
            <button type="button" class="ff-acc-trigger">
              <span>Elastic Droplet Splashes</span>
              <span class="ff-acc-chevron">${ICONS.chevron}</span>
            </button>
            <div class="ff-acc-panel">
              Pressing any droplet in a pool ejects four liquid satellite beads that coalesce back into the surface.
            </div>
          </div>
          <div class="ff-acc-item" data-open="false">
            <button type="button" class="ff-acc-trigger">
              <span>Crisp Foreground Type Isolation</span>
              <span class="ff-acc-chevron">${ICONS.chevron}</span>
            </button>
            <div class="ff-acc-panel">
              Only the background liquid layer passes through the metaball filter — Syne and Manrope text stays razor sharp.
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- 08 · DATA TABLE -->
    <section class="sec">
      <div class="sec-label">08 · Data Table</div>
      <div class="ff-surface ff-table-wrap">
        <table class="ff-table">
          <thead>
            <tr>
              <th>Project</th>
              <th>Status</th>
              <th>Updated</th>
              <th style="text-align:right">Actions</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>Archive 2026</strong></td>
              <td><span class="ff-badge ff-badge-inv">Active</span></td>
              <td class="ff-table-muted">2m ago</td>
              <td>
                <div class="ff-table-actions" data-ff-pool="tight">
                  <button type="button" class="ff-btn ff-btn-secondary ff-btn-sm" data-ff-drop>Open</button>
                  <button type="button" class="ff-btn ff-btn-danger ff-btn-sm" data-ff-drop>Delete</button>
                </div>
              </td>
            </tr>
            <tr>
              <td><strong>Design System v2.4</strong></td>
              <td><span class="ff-badge">Synced</span></td>
              <td class="ff-table-muted">1h ago</td>
              <td>
                <div class="ff-table-actions" data-ff-pool="tight">
                  <button type="button" class="ff-btn ff-btn-secondary ff-btn-sm" data-ff-drop>Open</button>
                  <button type="button" class="ff-btn ff-btn-danger ff-btn-sm" data-ff-drop>Delete</button>
                </div>
              </td>
            </tr>
            <tr>
              <td><strong>Mercury Pool 09</strong></td>
              <td><span class="ff-badge">Paused</span></td>
              <td class="ff-table-muted">3d ago</td>
              <td>
                <div class="ff-table-actions" data-ff-pool="tight">
                  <button type="button" class="ff-btn ff-btn-secondary ff-btn-sm" data-ff-drop>Open</button>
                  <button type="button" class="ff-btn ff-btn-danger ff-btn-sm" data-ff-drop>Delete</button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <!-- 09 · FORM FIELDS -->
    <section class="sec">
      <div class="sec-label">09 · Form Fields</div>
      <div class="ff-surface ff-form-card">
        <div class="ff-form-grid">
          <div class="field">
            <label class="field-label" for="proj-${paneId}">Project Name</label>
            <input id="proj-${paneId}" type="text" class="ff-input-rect" value="Mercury Lab 09" />
          </div>
          <div class="field">
            <span class="field-label">Appearance</span>
            <div class="ff-dropdown" data-dropdown data-open="false">
              <button type="button" class="ff-dropdown-btn" data-dropdown-btn aria-haspopup="listbox" aria-expanded="false">
                <span data-dropdown-val>System Default</span>
                ${ICONS.chevron}
              </button>
              <div class="ff-dropdown-list" role="listbox">
                <button type="button" class="ff-dropdown-opt is-selected" data-opt="System Default"><span>System Default</span>${ICONS.check}</button>
                <button type="button" class="ff-dropdown-opt" data-opt="Silver Mercury"><span>Silver Mercury</span></button>
                <button type="button" class="ff-dropdown-opt" data-opt="Obsidian Ferrofluid"><span>Obsidian Ferrofluid</span></button>
                <button type="button" class="ff-dropdown-opt" data-opt="High Contrast"><span>High Contrast</span></button>
              </div>
            </div>
          </div>
          <div class="field field-full">
            <label class="field-label" for="domain-${paneId}">Custom Domain</label>
            <input id="domain-${paneId}" type="text" class="ff-input-rect is-error" value="invalid domain" data-domain-input />
            <span class="field-error" data-domain-err>Domain cannot contain spaces.</span>
          </div>
        </div>
        <div class="ff-checks">
          <button type="button" class="ff-check-label" data-check data-checked="true">
            <span class="ff-check-box">${ICONS.check}</span>
            <span>Auto-sync liquid presets across deployments</span>
          </button>
          <button type="button" class="ff-check-label" data-check data-checked="false">
            <span class="ff-check-box"></span>
            <span>Require review approval before publishing</span>
          </button>
        </div>
      </div>
    </section>

    <!-- 10 · TOAST & STATUS BANNER (Metaball Stack Pool) -->
    <section class="sec">
      <div class="sec-label">10 · Toast &amp; Status Banner</div>
      <div class="ff-stack" data-ff-pool="mercury">
        <div class="ff-pool-card ff-toast" data-ff-drop data-ff-tone="surface">
          <span class="ff-toast-text" data-toast-msg>Workspace “Archive 2025” deleted</span>
          <button type="button" class="ff-btn ff-btn-standalone ff-btn-secondary ff-btn-sm" data-toast-undo>Undo</button>
        </div>
        <div class="ff-pool-card ff-banner" data-ff-drop data-ff-tone="surface">
          <span class="ff-banner-text">All systems operational · 99.98% uptime</span>
          <span class="ff-badge ff-badge-inv">LIVE</span>
        </div>
      </div>
    </section>

    <!-- 11 · PRICING CARDS (Metaball Surface Pool) -->
    <section class="sec">
      <div class="sec-label">11 · Pricing Cards</div>
      <div class="ff-pricing-grid" data-ff-pool="mercury">
        <div class="ff-pool-card ff-price-card" data-ff-drop data-ff-tone="surface">
          <div class="ff-price-head">
            <span class="ff-price-name">Standard</span>
            <span class="ff-badge">FREE</span>
          </div>
          <div class="ff-price-val">
            <span class="ff-price-num">$0</span>
            <span class="ff-price-period">/ month</span>
          </div>
          <ul class="ff-price-list">
            <li>Up to 3 liquid workspaces</li>
            <li>Standard metaball exports</li>
            <li>Shared preview links</li>
          </ul>
          <button type="button" class="ff-btn ff-btn-standalone ff-btn-secondary" style="width:100%;margin-top:auto">Get Started</button>
        </div>
        <div class="ff-pool-card is-featured ff-price-card" data-ff-drop data-ff-tone="surface">
          <div class="ff-price-head">
            <span class="ff-price-name">Studio Pro</span>
            <span class="ff-badge ff-badge-inv">PRO</span>
          </div>
          <div class="ff-price-val">
            <span class="ff-price-num">$24</span>
            <span class="ff-price-period">/ month</span>
          </div>
          <ul class="ff-price-list">
            <li>Unlimited pools &amp; droplets</li>
            <li>Custom viscosity shaders</li>
            <li>Priority team sync &amp; audit logs</li>
          </ul>
          <button type="button" class="ff-btn ff-btn-standalone ff-btn-primary" style="width:100%;margin-top:auto">Upgrade to Pro</button>
        </div>
      </div>
    </section>

    <!-- 12 · SKELETON LOADER (Metaball Droplet Pool) -->
    <section class="sec">
      <div class="sec-label">12 · Skeleton Loader</div>
      <div class="ff-surface ff-skel-card">
        <div class="ff-skel-head">
          <span class="ff-skel-title" data-skel-title>Loading Workspace…</span>
          <button type="button" class="ff-btn ff-btn-standalone ff-btn-secondary ff-btn-sm" data-skel-toggle>Preview Loaded</button>
        </div>
        <div data-skel-body>
          <div class="ff-skel-row" data-ff-pool="mercury">
            <div class="ff-skel-bar ff-skel-avatar" data-ff-drop></div>
            <div class="ff-skel-lines">
              <div class="ff-skel-bar" style="height:12px;width:58%" data-ff-drop></div>
              <div class="ff-skel-bar" style="height:10px;width:86%" data-ff-drop></div>
            </div>
          </div>
        </div>
      </div>
    </section>
  `;
}

function hydratePane(root) {
  // 01 Nav
  root.querySelectorAll('[data-nav]').forEach((nav) => {
    nav.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-nav-item]');
      if (!btn) return;
      nav.querySelectorAll('[data-nav-item]').forEach((b) => b.classList.remove('is-active'));
      btn.classList.add('is-active');
    });
  });

  // 03 Segmented Control
  root.querySelectorAll('[data-seg]').forEach((seg) => {
    seg.addEventListener('click', (e) => {
      const btn = e.target.closest('.ff-seg-btn');
      if (!btn) return;
      seg.querySelectorAll('.ff-seg-btn').forEach((b) => b.classList.remove('is-active'));
      btn.classList.add('is-active');
    });
  });

  // 03 Toggles
  root.querySelectorAll('[data-toggle]').forEach((t) => {
    t.addEventListener('click', () => {
      const next = t.getAttribute('aria-checked') !== 'true';
      t.setAttribute('aria-checked', String(next));
    });
  });

  // 03 Slider
  const slider = root.querySelector('[data-slider]');
  const fill = root.querySelector('[data-slider-fill]');
  const val = root.querySelector('[data-slider-val]');
  slider?.addEventListener('input', () => {
    fill.style.width = `${slider.value}%`;
    val.textContent = `${slider.value}%`;
  });

  // 07 Sidebar Rail
  root.querySelectorAll('[data-rail]').forEach((rail) => {
    rail.addEventListener('click', (e) => {
      const item = e.target.closest('.ff-rail-item');
      if (!item) return;
      rail.querySelectorAll('.ff-rail-item').forEach((i) => i.classList.remove('is-active'));
      item.classList.add('is-active');
    });
  });

  // 07 Accordion
  root.querySelectorAll('[data-accordion]').forEach((acc) => {
    acc.addEventListener('click', (e) => {
      const trigger = e.target.closest('.ff-acc-trigger');
      if (!trigger) return;
      const item = trigger.closest('.ff-acc-item');
      const open = item.getAttribute('data-open') === 'true';
      acc.querySelectorAll('.ff-acc-item').forEach((el) => el.setAttribute('data-open', 'false'));
      item.setAttribute('data-open', String(!open));
    });
  });

  // 09 Dropdown
  root.querySelectorAll('[data-dropdown]').forEach((dd) => {
    const btn = dd.querySelector('[data-dropdown-btn]');
    const valEl = dd.querySelector('[data-dropdown-val]');
    const close = () => {
      dd.setAttribute('data-open', 'false');
      btn.setAttribute('aria-expanded', 'false');
    };
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const open = dd.getAttribute('data-open') === 'true';
      document.querySelectorAll('[data-dropdown]').forEach((other) => {
        if (other !== dd) {
          other.setAttribute('data-open', 'false');
          other.querySelector('[data-dropdown-btn]')?.setAttribute('aria-expanded', 'false');
        }
      });
      dd.setAttribute('data-open', String(!open));
      btn.setAttribute('aria-expanded', String(!open));
    });
    dd.querySelectorAll('[data-opt]').forEach((opt) => {
      opt.addEventListener('click', () => {
        valEl.textContent = opt.dataset.opt;
        dd.querySelectorAll('[data-opt]').forEach((o) => {
          o.classList.remove('is-selected');
          o.innerHTML = `<span>${o.dataset.opt}</span>`;
        });
        opt.classList.add('is-selected');
        opt.innerHTML = `<span>${opt.dataset.opt}</span>${ICONS.check}`;
        close();
      });
    });
  });

  // 09 Domain Validation
  const domainInput = root.querySelector('[data-domain-input]');
  const domainErr = root.querySelector('[data-domain-err]');
  domainInput?.addEventListener('input', () => {
    const bad = /\s/.test(domainInput.value);
    domainInput.classList.toggle('is-error', bad);
    domainErr.textContent = bad ? 'Domain cannot contain spaces.' : '';
  });

  // 09 Checkboxes
  root.querySelectorAll('[data-check]').forEach((chk) => {
    chk.addEventListener('click', () => {
      const next = chk.getAttribute('data-checked') !== 'true';
      chk.setAttribute('data-checked', String(next));
      chk.querySelector('.ff-check-box').innerHTML = next ? ICONS.check : '';
    });
  });

  // 10 Toast Undo
  const toastMsg = root.querySelector('[data-toast-msg]');
  const toastUndo = root.querySelector('[data-toast-undo]');
  let undone = false;
  toastUndo?.addEventListener('click', () => {
    undone = !undone;
    toastMsg.textContent = undone ? 'Restored “Archive 2025” to Workspace' : 'Workspace “Archive 2025” deleted';
    toastUndo.textContent = undone ? 'Dismiss' : 'Undo';
  });

  // 12 Skeleton Toggle
  const skelTitle = root.querySelector('[data-skel-title]');
  const skelToggle = root.querySelector('[data-skel-toggle]');
  const skelBody = root.querySelector('[data-skel-body]');
  const skeleton = skelBody.innerHTML;
  let loaded = false;
  skelToggle?.addEventListener('click', () => {
    loaded = !loaded;
    skelTitle.textContent = loaded ? 'Workspace Ready' : 'Loading Workspace…';
    skelToggle.textContent = loaded ? 'Show Skeleton' : 'Preview Loaded';
    skelBody.innerHTML = loaded
      ? `<div class="ff-loaded-box">
           <div class="ff-loaded-meta">
             <span class="ff-loaded-name">Mercury Lab 09 · v2.4</span>
             <span class="ff-loaded-sub">14 liquid droplets · synced 1s ago</span>
           </div>
           <span class="ff-badge ff-badge-inv">READY</span>
         </div>`
      : skeleton;
  });

  initFerroPools(root);
}

document.addEventListener('click', () => {
  document.querySelectorAll('[data-dropdown]').forEach((dd) => {
    dd.setAttribute('data-open', 'false');
    dd.querySelector('[data-dropdown-btn]')?.setAttribute('aria-expanded', 'false');
  });
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    document.querySelectorAll('[data-dropdown]').forEach((dd) => {
      dd.setAttribute('data-open', 'false');
      dd.querySelector('[data-dropdown-btn]')?.setAttribute('aria-expanded', 'false');
    });
  }
});

for (const id of ['light', 'dark']) {
  const mount = document.getElementById(`mount-${id}`);
  if (!mount) continue;
  mount.innerHTML = buildSpecimenHTML(id);
  hydratePane(mount);
}

initFerroBackground();
