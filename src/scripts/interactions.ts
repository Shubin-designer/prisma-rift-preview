type TabGroupOptions = {
  rootSelector: string;
  tabSelector: string;
  panelSelector: string;
  copySelector: string;
};

const initHorizontalSwipe = (
  element: HTMLElement,
  onSwipe: (direction: -1 | 1) => void,
) => {
  let pointerId: number | null = null;
  let startX = 0;
  let startY = 0;

  element.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary) return;
    if ((event.target as HTMLElement).closest('button, a, input, select, textarea')) return;
    pointerId = event.pointerId;
    startX = event.clientX;
    startY = event.clientY;
    element.setPointerCapture?.(event.pointerId);
  });

  element.addEventListener('pointerup', (event) => {
    if (pointerId !== event.pointerId) return;
    const distanceX = event.clientX - startX;
    const distanceY = event.clientY - startY;
    pointerId = null;

    if (Math.abs(distanceX) < 36 || Math.abs(distanceX) < Math.abs(distanceY) * 1.15) return;
    onSwipe(distanceX < 0 ? 1 : -1);
  });

  element.addEventListener('pointercancel', () => {
    pointerId = null;
  });
};

const initTabGroup = ({
  rootSelector,
  tabSelector,
  panelSelector,
  copySelector,
}: TabGroupOptions) => {
  const root = document.querySelector<HTMLElement>(rootSelector);
  if (!root) return;

  const tabs = [...root.querySelectorAll<HTMLButtonElement>(tabSelector)];
  // Desktop animation reparents visual panels into the shared stage.
  // Keep tab state connected regardless of the panel's current parent.
  const panels = [...document.querySelectorAll<HTMLElement>(panelSelector)];
  const copies = [...document.querySelectorAll<HTMLElement>(copySelector)];
  let currentIndex = Math.max(0, tabs.findIndex((tab) => tab.classList.contains('is-active')));

  const activate = (index: number, moveFocus = false) => {
    currentIndex = Math.max(0, Math.min(index, tabs.length - 1));

    panels.forEach((panel, panelIndex) => {
      const active = panelIndex === currentIndex;
      panel.classList.toggle('is-active', active);
      panel.setAttribute('aria-hidden', String(!active));
    });

    copies.forEach((copy, copyIndex) => {
      const active = copyIndex === currentIndex;
      copy.classList.toggle('is-active', active);
      copy.setAttribute('aria-hidden', String(!active));
    });

    tabs.forEach((tab, tabIndex) => {
      const active = tabIndex === currentIndex;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
    });

    if (moveFocus) tabs[currentIndex]?.focus();
  };

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => activate(index));
    tab.addEventListener('keydown', (event) => {
      let nextIndex = index;
      if (event.key === 'ArrowRight') nextIndex = (index + 1) % tabs.length;
      if (event.key === 'ArrowLeft') nextIndex = (index - 1 + tabs.length) % tabs.length;
      if (event.key === 'Home') nextIndex = 0;
      if (event.key === 'End') nextIndex = tabs.length - 1;

      if (nextIndex !== index) {
        event.preventDefault();
        activate(nextIndex, true);
      }
    });
  });

  initHorizontalSwipe(root, (direction) => {
    activate(currentIndex + direction);
  });
};

const initInsideRiftSlider = () => {
  const root = document.querySelector<HTMLElement>('[data-inside-rift-slider]');
  if (!root) return;

  const slides = [...document.querySelectorAll<HTMLElement>('[data-inside-rift-slide]')];
  const controls = document.querySelector<HTMLElement>('.inside-rift__controls');
  const previous = document.querySelector<HTMLButtonElement>('[data-inside-rift-previous]');
  const next = document.querySelector<HTMLButtonElement>('[data-inside-rift-next]');
  const current = document.querySelector<HTMLElement>('[data-inside-rift-current]');
  let currentIndex = 0;

  const show = (index: number) => {
    currentIndex = Math.max(0, Math.min(index, slides.length - 1));

    slides.forEach((slide, slideIndex) => {
      const active = slideIndex === currentIndex;
      slide.classList.toggle('is-active', active);
      slide.setAttribute('aria-hidden', String(!active));
    });

    if (current) current.textContent = String(currentIndex + 1).padStart(2, '0');
    if (previous) previous.disabled = currentIndex === 0;
    if (next) next.disabled = currentIndex === slides.length - 1;
  };

  previous?.addEventListener('click', () => show(currentIndex - 1));
  next?.addEventListener('click', () => show(currentIndex + 1));
  controls?.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowLeft') show(currentIndex - 1);
    if (event.key === 'ArrowRight') show(currentIndex + 1);
  });

  const swipeSurface = document.querySelector<HTMLElement>('[data-mastery-gallery-face]') ?? root;
  initHorizontalSwipe(swipeSurface, (direction) => {
    show(currentIndex + direction);
  });
};

const initFaq = () => {
  const root = document.querySelector<HTMLElement>('[data-faq]');
  if (!root) return;

  const items = [...root.querySelectorAll<HTMLElement>('[data-faq-item]')];

  const setItemState = (item: HTMLElement, open: boolean) => {
    const toggles = [
      ...item.querySelectorAll<HTMLButtonElement>('.faq-item__toggle, .faq-item__state'),
    ];
    const answer = item.querySelector<HTMLElement>('.faq-item__answer');
    const state = item.querySelector<HTMLButtonElement>('.faq-item__state');

    item.classList.toggle('is-open', open);
    toggles.forEach((toggle) => toggle.setAttribute('aria-expanded', String(open)));
    answer?.setAttribute('aria-hidden', String(!open));
    if (state) state.textContent = open ? 'Close answer' : 'Show answer';
  };

  items.forEach((item) => {
    const toggles = [
      ...item.querySelectorAll<HTMLButtonElement>('.faq-item__toggle, .faq-item__state'),
    ];
    setItemState(item, item.classList.contains('is-open'));

    toggles.forEach((toggle) => {
      toggle.addEventListener('click', () => {
        const shouldOpen = !item.classList.contains('is-open');
        items.forEach((candidate) => setItemState(candidate, candidate === item && shouldOpen));
      });
    });
  });
};

const initSiteMenu = () => {
  const toggle = document.querySelector<HTMLButtonElement>('[data-menu-toggle]');
  const menu = document.querySelector<HTMLElement>('[data-site-menu]');
  const overlay = document.querySelector<HTMLElement>('[data-menu-overlay]');
  const siteShell = document.querySelector<HTMLElement>('[data-site-shell]');
  const cornerCta = document.querySelector<HTMLElement>('.corner-cta');
  if (!toggle || !menu || !overlay) return;

  let isOpen = false;
  let previouslyFocused: HTMLElement | null = null;

  const focusableElements = () => [
    toggle,
    ...menu.querySelectorAll<HTMLElement>('a[href], button:not([disabled])'),
  ];

  const setOpen = (open: boolean, restoreFocus = true) => {
    if (isOpen === open) return;
    isOpen = open;

    if (open) previouslyFocused = document.activeElement as HTMLElement | null;

    document.documentElement.classList.toggle('menu-open', open);
    document.documentElement.classList.remove('header-controls-hidden');
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    menu.setAttribute('aria-hidden', String(!open));
    overlay.setAttribute('aria-hidden', String(!open));
    menu.inert = !open;
    if (siteShell) siteShell.inert = open;
    if (cornerCta) cornerCta.inert = open;

    window.dispatchEvent(new CustomEvent('site-menu:toggle', { detail: { open } }));

    if (open) {
      window.requestAnimationFrame(() => menu.querySelector<HTMLElement>('a[href]')?.focus());
    } else if (restoreFocus) {
      previouslyFocused?.focus({ preventScroll: true });
    }
  };

  menu.inert = true;
  toggle.addEventListener('click', () => setOpen(!isOpen));
  overlay.addEventListener('click', () => setOpen(false));

  menu.addEventListener('click', (event) => {
    const link = (event.target as HTMLElement).closest<HTMLAnchorElement>('a[href]');
    if (!link) return;

    const href = link.getAttribute('href');
    if (!href?.startsWith('#')) return;

    const target = document.querySelector<HTMLElement>(href);
    if (!target) return;

    event.preventDefault();
    setOpen(false, false);
    window.setTimeout(() => target.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
  });

  document.addEventListener('keydown', (event) => {
    if (!isOpen) return;

    if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
      return;
    }

    if (event.key !== 'Tab') return;
    const focusable = focusableElements();
    const first = focusable[0];
    const last = focusable[focusable.length - 1];

    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  });
};

const initAutoHideHeaderControls = () => {
  const controls = document.querySelectorAll<HTMLElement>('.menu-button, .corner-cta');
  if (controls.length === 0) return;

  let previousScrollY = Math.max(0, window.scrollY);
  let frameRequested = false;
  let accumulatedDistance = 0;
  let previousDirection = 0;

  const update = () => {
    const currentScrollY = Math.max(0, window.scrollY);
    const delta = currentScrollY - previousScrollY;
    const direction = Math.sign(delta);

    if (direction !== 0 && direction !== previousDirection) accumulatedDistance = 0;
    if (Math.abs(delta) >= 0.5) accumulatedDistance += Math.abs(delta);

    if (currentScrollY < 48 || (direction < 0 && accumulatedDistance > 16)) {
      document.documentElement.classList.remove('header-controls-hidden');
      accumulatedDistance = 0;
    } else if (direction > 0 && accumulatedDistance > 28 && currentScrollY > 120) {
      document.documentElement.classList.add('header-controls-hidden');
      accumulatedDistance = 0;
    }

    if (direction !== 0) previousDirection = direction;
    previousScrollY = currentScrollY;
    frameRequested = false;
  };

  window.addEventListener('scroll', () => {
    if (frameRequested) return;
    frameRequested = true;
    window.requestAnimationFrame(update);
  }, { passive: true });
};

initTabGroup({
  rootSelector: '[data-chroma-slider]',
  tabSelector: '[data-chroma-tab]',
  panelSelector: '[data-chroma-slide]',
  copySelector: '[data-chroma-copy]',
});

initTabGroup({
  rootSelector: '[data-mastery-tabs]',
  tabSelector: '[data-mastery-tab]',
  panelSelector: '[data-mastery-panel]',
  copySelector: '[data-mastery-copy]',
});

initInsideRiftSlider();
initFaq();
initSiteMenu();
initAutoHideHeaderControls();
