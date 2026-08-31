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

  // Desktop animation can move the controls and visual panels into fixed
  // viewport layers. Resolve every member globally so the group keeps one
  // state and one set of listeners after that move.
  const tabs = [...document.querySelectorAll<HTMLButtonElement>(tabSelector)];
  const panels = [...document.querySelectorAll<HTMLElement>(panelSelector)];
  const copies = [...document.querySelectorAll<HTMLElement>(copySelector)];
  let currentIndex = Math.max(0, tabs.findIndex((tab) => tab.classList.contains('is-active')));

  const activate = (index: number, moveFocus = false) => {
    const previousIndex = currentIndex;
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

    if (root.matches('[data-mastery-tabs]')) {
      window.dispatchEvent(new CustomEvent('mastery:change', {
        detail: { from: previousIndex, index: currentIndex },
      }));
    }

    if (root.matches('[data-chroma-slider]') && previousIndex !== currentIndex) {
      window.dispatchEvent(new CustomEvent('chroma:change', {
        detail: { from: previousIndex, index: currentIndex },
      }));
    }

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

const initSliderWaveTransitions = () => {
  // The desktop WebGL renderers perform the same wave in their shaders. Keep
  // this canvas implementation for the complete CSS experience and for the
  // responsive tablet/mobile path where WebGL deliberately falls back to DOM.
  const usesWebGL = (
    new URLSearchParams(window.location.search).get('renderer') === 'webgl'
    || document.documentElement.dataset.renderer === 'webgl'
  );
  if (
    usesWebGL
    && window.matchMedia('(min-width: 1025px)').matches
  ) return;

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const initWave = (
    eventName: 'chroma:change' | 'mastery:change' | 'inside-rift:change',
    stage: HTMLElement | null,
    slides: HTMLElement[],
    captureMode: 'layers' | 'element-cover' = 'layers',
  ) => {
    if (!stage || slides.length === 0) return;

    let activeFrame = 0;
    let activeCanvas: HTMLCanvasElement | null = null;

    const stop = () => {
      if (activeFrame) window.cancelAnimationFrame(activeFrame);
      activeFrame = 0;
      activeCanvas?.remove();
      activeCanvas = null;
    };

    const drawSlide = (
      context: CanvasRenderingContext2D,
      slide: HTMLElement,
      stageRect: DOMRect,
      width: number,
      height: number,
    ) => {
      const scaleX = width / Math.max(1, stageRect.width);
      const scaleY = height / Math.max(1, stageRect.height);
      slide.querySelectorAll<HTMLImageElement>('img').forEach((image) => {
        if (!image.complete || image.naturalWidth === 0 || image.naturalHeight === 0) return;

        if (captureMode === 'element-cover') {
          // Use pre-transform layout geometry. getBoundingClientRect() includes
          // the parent card's current scale/perspective and produced a bitmap
          // with a different height from the final DOM image.
          let layoutLeft = 0;
          let layoutTop = 0;
          let offsetNode: HTMLElement | null = image;
          while (offsetNode && offsetNode !== stage) {
            layoutLeft += offsetNode.offsetLeft;
            layoutTop += offsetNode.offsetTop;
            offsetNode = offsetNode.offsetParent as HTMLElement | null;
          }

          const elementWidth = image.offsetWidth;
          const elementHeight = image.offsetHeight;
          if (elementWidth < 1 || elementHeight < 1) return;
          const sourceAspect = image.naturalWidth / image.naturalHeight;
          const elementAspect = elementWidth / elementHeight;
          let sourceX = 0;
          let sourceY = 0;
          let sourceWidth = image.naturalWidth;
          let sourceHeight = image.naturalHeight;

          if (sourceAspect > elementAspect) {
            sourceWidth = image.naturalHeight * elementAspect;
            sourceX = (image.naturalWidth - sourceWidth) / 2;
          } else {
            sourceHeight = image.naturalWidth / elementAspect;
            sourceY = (image.naturalHeight - sourceHeight) / 2;
          }

          context.drawImage(
            image,
            sourceX,
            sourceY,
            sourceWidth,
            sourceHeight,
            layoutLeft,
            layoutTop,
            elementWidth,
            elementHeight,
          );
          return;
        }

        const rect = image.getBoundingClientRect();
        context.drawImage(
          image,
          (rect.left - stageRect.left) * scaleX,
          (rect.top - stageRect.top) * scaleY,
          rect.width * scaleX,
          rect.height * scaleY,
        );
      });
    };

    window.addEventListener(eventName, (event) => {
      if (reduceMotion) return;
      const detail = (event as CustomEvent<{ from: number; index: number }>).detail;
      const fromSlide = slides[detail?.from];
      const toSlide = slides[detail?.index];
      if (!fromSlide || !toSlide || fromSlide === toSlide) return;

      stop();
      const stageRect = stage.getBoundingClientRect();
      if (stageRect.width < 2 || stageRect.height < 2) return;

      // The site stage is already scaled as a whole. Layout resolution keeps
      // the effect crisp without multiplying fill-rate by devicePixelRatio.
      const width = Math.max(1, Math.round(stage.clientWidth));
      const height = Math.max(1, Math.round(stage.clientHeight));
      const fromBuffer = document.createElement('canvas');
      const toBuffer = document.createElement('canvas');
      fromBuffer.width = toBuffer.width = width;
      fromBuffer.height = toBuffer.height = height;
      const fromContext = fromBuffer.getContext('2d');
      const toContext = toBuffer.getContext('2d');
      if (!fromContext || !toContext) return;
      drawSlide(fromContext, fromSlide, stageRect, width, height);
      drawSlide(toContext, toSlide, stageRect, width, height);

      const canvas = document.createElement('canvas');
      canvas.className = 'chroma-wave-canvas';
      canvas.width = width;
      canvas.height = height;
      canvas.setAttribute('aria-hidden', 'true');
      stage.append(canvas);
      const context = canvas.getContext('2d');
      if (!context) {
        canvas.remove();
        return;
      }

      activeCanvas = canvas;
      const startedAt = performance.now();
      const duration = 760;
      const sliceHeight = Math.max(4, Math.round(height / 170));

      const drawDisplacedSlice = (
        buffer: HTMLCanvasElement,
        y: number,
        sourceHeight: number,
        offset: number,
        opacity: number,
      ) => {
        if (opacity <= 0.001) return;
        context.globalAlpha = opacity;
        context.drawImage(
          buffer,
          0,
          y,
          width,
          sourceHeight,
          offset,
          y,
          width,
          sourceHeight,
        );

        // Extend only the edge pixel revealed by horizontal displacement.
        // This prevents transparent seams without scaling the actual image.
        if (offset > 0) {
          context.drawImage(buffer, 0, y, 1, sourceHeight, 0, y, Math.ceil(offset), sourceHeight);
        } else if (offset < 0) {
          context.drawImage(
            buffer,
            width - 1,
            y,
            1,
            sourceHeight,
            width + offset,
            y,
            Math.ceil(-offset),
            sourceHeight,
          );
        }
      };

      const renderWave = (time: number) => {
        const linear = Math.min(1, (time - startedAt) / duration);
        const progress = linear * linear * (3 - 2 * linear);
        const strength = Math.sin(progress * Math.PI);
        context.clearRect(0, 0, width, height);

        for (let y = 0; y < height; y += sliceHeight) {
          const sourceHeight = Math.min(sliceHeight, height - y);
          const normalizedY = y / Math.max(1, height);
          const wave = Math.sin(normalizedY * Math.PI * 7 - progress * Math.PI * 5);
          const ripple = Math.sin(normalizedY * Math.PI * 17 + progress * Math.PI * 3);
          const displacement = (wave * 26 + ripple * 5) * strength;
          const waveMix = Math.max(0, Math.min(1, progress + wave * 0.085 * strength));

          // Blend continuously through the distorted slices. The former
          // midpoint swap replaced the complete frame at 50%, which looked
          // like a sudden resize whenever two scenes had different content.
          drawDisplacedSlice(fromBuffer, y, sourceHeight, displacement, 1 - waveMix);
          drawDisplacedSlice(toBuffer, y, sourceHeight, -displacement * 0.72, waveMix);
        }

        context.globalAlpha = 1;

        if (linear < 1) {
          activeFrame = window.requestAnimationFrame(renderWave);
          return;
        }
        // Leave the destination for one paint while the DOM transition below
        // has already settled, preventing a dark or blank handoff frame.
        activeFrame = window.requestAnimationFrame(stop);
      };

      activeFrame = window.requestAnimationFrame(renderWave);
    });
  };

  const chromaRoot = document.querySelector<HTMLElement>('[data-chroma-slider]');
  initWave(
    'chroma:change',
    chromaRoot?.querySelector<HTMLElement>('.chroma-stage') ?? null,
    [...document.querySelectorAll<HTMLElement>('[data-chroma-slide]')],
  );
  initWave(
    'mastery:change',
    document.querySelector<HTMLElement>('.mastery-shape__front-canvas'),
    [...document.querySelectorAll<HTMLElement>('[data-mastery-panel]')],
    'element-cover',
  );
  initWave(
    'inside-rift:change',
    document.querySelector<HTMLElement>('.mastery-shape__back-canvas'),
    [...document.querySelectorAll<HTMLElement>('[data-inside-rift-slide]')],
    'element-cover',
  );
};

const initInsideRiftSlider = () => {
  const root = document.querySelector<HTMLElement>('[data-inside-rift-slider]');
  if (!root) return;

  const slides = [...document.querySelectorAll<HTMLElement>('[data-inside-rift-slide]')];
  const controls = document.querySelector<HTMLElement>('.inside-rift__controls');
  const previous = document.querySelector<HTMLButtonElement>('[data-inside-rift-previous]');
  const next = document.querySelector<HTMLButtonElement>('[data-inside-rift-next]');
  const current = document.querySelector<HTMLElement>('[data-inside-rift-current]');
  const persistentTitle = document.querySelector<HTMLElement>('[data-inside-rift-persistent-title]');
  const persistentBody = document.querySelector<HTMLElement>('[data-inside-rift-persistent-body]');
  let currentIndex = 0;

  const show = (index: number) => {
    const previousIndex = currentIndex;
    currentIndex = Math.max(0, Math.min(index, slides.length - 1));

    slides.forEach((slide, slideIndex) => {
      const active = slideIndex === currentIndex;
      slide.classList.toggle('is-active', active);
      slide.setAttribute('aria-hidden', String(!active));
    });

    if (current) current.textContent = String(currentIndex + 1).padStart(2, '0');
    if (previous) previous.disabled = currentIndex === 0;
    if (next) next.disabled = currentIndex === slides.length - 1;
    const activeCaption = slides[currentIndex]?.querySelector<HTMLElement>('.inside-rift__caption');
    if (persistentTitle) {
      persistentTitle.textContent = activeCaption?.querySelector('h3')?.textContent?.trim() ?? '';
    }
    if (persistentBody) {
      persistentBody.textContent = activeCaption?.querySelector('p')?.textContent?.trim() ?? '';
    }
    if (previousIndex !== currentIndex) {
      window.dispatchEvent(new CustomEvent('inside-rift:change', {
        detail: { from: previousIndex, index: currentIndex },
      }));
    }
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
  let menuScrollFrame = 0;

  const cancelMenuScroll = () => {
    if (!menuScrollFrame) return;
    window.cancelAnimationFrame(menuScrollFrame);
    menuScrollFrame = 0;
  };

  const animateMenuScroll = (requestedDestination: number) => {
    cancelMenuScroll();

    const start = window.scrollY;
    const maximumScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    const destination = Math.max(0, Math.min(requestedDestination, maximumScroll));
    const distance = destination - start;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reducedMotion || Math.abs(distance) < 2) {
      window.scrollTo(0, destination);
      return;
    }

    // Long story sections can be tens of thousands of pixels apart. Native
    // smooth scrolling crosses those distances too abruptly, so cap a
    // distance-aware duration and use a gentle quintic acceleration curve.
    const duration = Math.max(900, Math.min(1800, 760 + Math.abs(distance) * 0.055));
    const startedAt = performance.now();
    const easeInOutQuint = (progress: number) => (
      progress < 0.5
        ? 16 * progress ** 5
        : 1 - ((-2 * progress + 2) ** 5) / 2
    );

    const update = (time: number) => {
      const progress = Math.min(1, (time - startedAt) / duration);
      window.scrollTo(0, start + distance * easeInOutQuint(progress));

      if (progress < 1) {
        menuScrollFrame = window.requestAnimationFrame(update);
      } else {
        menuScrollFrame = 0;
      }
    };

    menuScrollFrame = window.requestAnimationFrame(update);
  };

  window.addEventListener('wheel', cancelMenuScroll, { passive: true });
  window.addEventListener('touchstart', cancelMenuScroll, { passive: true });
  window.addEventListener('keydown', (event) => {
    if (['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End', ' '].includes(event.key)) {
      cancelMenuScroll();
    }
  });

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
    window.setTimeout(() => {
      const authoredProgress = Number.parseFloat(link.dataset.menuProgress ?? '');
      const usesDesktopTimeline = window.matchMedia('(min-width: 1025px)').matches
        && Number.isFinite(authoredProgress);

      if (!usesDesktopTimeline) {
        animateMenuScroll(window.scrollY + target.getBoundingClientRect().top);
        return;
      }

      const stage = document.querySelector<HTMLElement>('[data-site-stage]');
      if (!stage) {
        animateMenuScroll(window.scrollY + target.getBoundingClientRect().top);
        return;
      }

      const getLayoutOffsetTop = (element: HTMLElement, ancestor: HTMLElement) => {
        let top = 0;
        let node: HTMLElement | null = element;

        while (node && node !== ancestor) {
          top += node.offsetTop;
          node = node.offsetParent as HTMLElement | null;
        }

        return top;
      };

      const stageRect = stage.getBoundingClientRect();
      const renderedScale = stageRect.width / Math.max(1, stage.offsetWidth);
      const stageDocumentTop = window.scrollY + stageRect.top;
      const sectionStart = stageDocumentTop + getLayoutOffsetTop(target, stage) * renderedScale;
      const sectionHeight = target.offsetHeight * renderedScale;
      const sectionEnd = Math.max(sectionStart + 1, sectionStart + sectionHeight - window.innerHeight);
      const progress = Math.max(0, Math.min(authoredProgress, 1));
      const destination = sectionStart + (sectionEnd - sectionStart) * progress;

      animateMenuScroll(destination);
    }, 80);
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
  const siteBrand = document.querySelector<HTMLElement>('[data-site-brand]');
  const firstScreen = document.querySelector<HTMLElement>('.screen-one');
  if (controls.length === 0) return;

  let previousScrollY = Math.max(0, window.scrollY);
  let frameRequested = false;
  let accumulatedDistance = 0;
  let previousDirection = 0;

  const update = () => {
    const currentScrollY = Math.max(0, window.scrollY);
    const delta = currentScrollY - previousScrollY;
    const direction = Math.sign(delta);
    if (siteBrand && firstScreen) {
      const firstScreenRect = firstScreen.getBoundingClientRect();
      const firstScreenTop = currentScrollY + firstScreenRect.top;
      const logoHandoffPoint = firstScreenTop + firstScreenRect.height * 0.22;
      const isAfterHeroLogo = currentScrollY >= logoHandoffPoint;
      siteBrand.classList.toggle('is-after-hero-logo', isAfterHeroLogo);
      document.documentElement.classList.toggle('hero-logo-handed-off', isAfterHeroLogo);
    }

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

  update();
};

initSliderWaveTransitions();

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
