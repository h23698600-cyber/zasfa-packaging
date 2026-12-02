/**
 * Zasfa Packaging, Faridabad
 * Interactive Product Filtering, CAD Dieline SVG Renderer, Rate Estimator & Motion Layer
 */

document.addEventListener('DOMContentLoaded', () => {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = window.matchMedia('(pointer: fine)').matches;

  // Enable progressive motion styles only after JS initializes
  if (!reducedMotion) {
    document.documentElement.classList.add('motion-ready');
  }

  // =========================================================================
  // 0. LENIS SMOOTH SCROLL (https://github.com/darkroomengineering/lenis)
  // =========================================================================
  let lenis = null;
  if (!reducedMotion && typeof window.Lenis === 'function') {
    lenis = new window.Lenis({
      duration: 1.15,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
      touchMultiplier: 1.4,
    });

    function lenisRaf(time) {
      lenis.raf(time);
      requestAnimationFrame(lenisRaf);
    }
    requestAnimationFrame(lenisRaf);
  }

  function scrollToSection(targetOrSelector) {
    const el = typeof targetOrSelector === 'string'
      ? document.querySelector(targetOrSelector)
      : targetOrSelector;
    if (!el) return;
    if (lenis) {
      lenis.scrollTo(el, { offset: -78, duration: 1.15 });
    } else {
      el.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth' });
    }
  }

  // Smooth anchor navigation via Lenis
  document.querySelectorAll('a[href^="#"]').forEach((anchor) => {
    anchor.addEventListener('click', (e) => {
      const href = anchor.getAttribute('href');
      if (!href || href === '#') return;
      const target = document.querySelector(href);
      if (!target) return;
      e.preventDefault();
      scrollToSection(target);
    });
  });

  // Set current year in footer
  const yearSpan = document.getElementById('yearSpan');
  if (yearSpan) {
    yearSpan.textContent = new Date().getFullYear();
  }

  // Mobile navigation toggle
  const mobileMenuBtn = document.getElementById('mobileMenuBtn');
  const navLinks = document.getElementById('navLinks');
  if (mobileMenuBtn && navLinks) {
    mobileMenuBtn.addEventListener('click', () => {
      const isOpen = navLinks.classList.toggle('mobile-open');
      mobileMenuBtn.setAttribute('aria-expanded', String(isOpen));
    });

    navLinks.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', () => {
        navLinks.classList.remove('mobile-open');
        mobileMenuBtn.setAttribute('aria-expanded', 'false');
      });
    });
  }

  // =========================================================================
  // 1. HERO ENTRANCE, WORD-BY-WORD HEADLINE, COUNTERS & PARALLAX
  // =========================================================================
  const heroSection = document.querySelector('.hero');
  const heroHeadline = document.querySelector('.hero-content h1');

  function splitHeadlineWords(h1) {
    if (!h1 || reducedMotion) return;
    const nodes = Array.from(h1.childNodes);
    const fragment = document.createDocumentFragment();
    let wordIndex = 0;

    nodes.forEach((node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        const parts = node.textContent.split(/(\s+)/);
        parts.forEach((part) => {
          if (!part) return;
          if (/^\s+$/.test(part)) {
            fragment.appendChild(document.createTextNode(' '));
          } else {
            const mask = document.createElement('span');
            mask.className = 'hero-word-mask';
            const word = document.createElement('span');
            word.className = 'hero-word';
            word.style.setProperty('--word-delay', `${wordIndex * 55}ms`);
            word.textContent = part;
            mask.appendChild(word);
            fragment.appendChild(mask);
            wordIndex++;
          }
        });
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        const words = node.textContent.trim().split(/\s+/);
        const wrapper = document.createElement(node.tagName.toLowerCase());
        wrapper.className = node.className;
        words.forEach((w, idx) => {
          if (idx > 0) wrapper.appendChild(document.createTextNode(' '));
          const mask = document.createElement('span');
          mask.className = 'hero-word-mask';
          const word = document.createElement('span');
          word.className = 'hero-word';
          word.style.setProperty('--word-delay', `${wordIndex * 55}ms`);
          word.textContent = w;
          mask.appendChild(word);
          wrapper.appendChild(mask);
          wordIndex++;
        });
        fragment.appendChild(wrapper);
      }
    });

    h1.innerHTML = '';
    h1.appendChild(fragment);
  }

  function animateHeroMetrics() {
    const metricEls = document.querySelectorAll('.hero-metrics .metric-item strong');
    if (!metricEls.length || reducedMotion) return;

    const specs = [
      { target: 250000, decimals: 0, format: (v) => Math.round(v).toLocaleString('en-US') + '+' },
      { target: 6, decimals: 0, format: (v) => Math.round(v) + '-Color + UV' },
      { target: 0.2, decimals: 1, format: (v) => '±' + v.toFixed(1) + ' mm' },
      { target: 48, decimals: 0, format: (v) => Math.round(v) + ' Hours' },
    ];

    const duration = 1150;
    const start = performance.now();

    function frame(now) {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);

      metricEls.forEach((el, idx) => {
        const spec = specs[idx];
        if (!spec) return;
        el.textContent = spec.format(spec.target * eased);
      });

      if (progress < 1) {
        requestAnimationFrame(frame);
      }
    }

    requestAnimationFrame(frame);
  }

  if (heroSection) {
    splitHeadlineWords(heroHeadline);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        heroSection.classList.add('is-entered');
        setTimeout(animateHeroMetrics, 420);
      });
    });

    if (finePointer && !reducedMotion) {
      let heroRaf = null;
      let targetPx = 0;
      let targetPy = 0;

      heroSection.addEventListener('mousemove', (e) => {
        const rect = heroSection.getBoundingClientRect();
        const nx = (e.clientX - rect.left) / rect.width - 0.5;
        const ny = (e.clientY - rect.top) / rect.height - 0.5;
        targetPx = nx * 18;
        targetPy = ny * 14;

        if (!heroRaf) {
          heroRaf = requestAnimationFrame(() => {
            heroSection.style.setProperty('--px', `${targetPx.toFixed(2)}px`);
            heroSection.style.setProperty('--py', `${targetPy.toFixed(2)}px`);
            heroRaf = null;
          });
        }
      });

      heroSection.addEventListener('mouseleave', () => {
        heroSection.style.setProperty('--px', '0px');
        heroSection.style.setProperty('--py', '0px');
      });
    }
  }

  // =========================================================================
  // 2B. KINETIC SECTION HEADING SENTENCES & HERO SENTENCE ROTATOR
  // =========================================================================
  function splitSectionHeadings() {
    if (reducedMotion) return;
    document.querySelectorAll('.section-header h2').forEach((h2) => {
      const words = h2.textContent.trim().split(/\s+/);
      const frag = document.createDocumentFragment();
      words.forEach((w, idx) => {
        if (idx > 0) frag.appendChild(document.createTextNode(' '));
        const mask = document.createElement('span');
        mask.className = 'sentence-word-mask';
        const span = document.createElement('span');
        span.className = 'sentence-word';
        span.style.setProperty('--sword-delay', `${idx * 42}ms`);
        span.textContent = w;
        mask.appendChild(span);
        frag.appendChild(mask);
      });
      h2.innerHTML = '';
      h2.appendChild(frag);
    });
  }

  splitSectionHeadings();

  const heroSentenceEl = document.getElementById('heroSentenceRotator');
  if (heroSentenceEl && !reducedMotion) {
    const heroSentences = [
      'Food-Grade Cartons · 3/5/7-Ply Corrugation · Rigid & Window Boxes',
      '6-Color UV Offset Mono Cartons · ±0.2 mm Auto Die-Cutting',
      'ISO 9001:2015 Certified Lab · Daily Delhi NCR Fleet Dispatch',
      'Custom E-Flute D2C Mailers · Copper Foil & Raised Spot UV',
    ];
    let sentenceIdx = 0;
    setInterval(() => {
      sentenceIdx = (sentenceIdx + 1) % heroSentences.length;
      heroSentenceEl.classList.add('is-switching');
      setTimeout(() => {
        heroSentenceEl.textContent = heroSentences[sentenceIdx];
        heroSentenceEl.classList.remove('is-switching');
      }, 260);
    }, 3400);
  }

  // =========================================================================
  // 2C. INTERACTIVE 3D MOVING PACKAGING BOX CONTROLLERS
  // =========================================================================
  function init3DBox(boxEl, surfaceEl, speed = 0.28, baseRx = -20) {
    if (!boxEl || !surfaceEl) return;

    let rotX = baseRx;
    let rotY = 32;
    let isDragging = false;
    let lastX = 0;
    let lastY = 0;
    let isVisible = true;

    function applyTransform() {
      boxEl.style.setProperty('--rx', `${rotX.toFixed(2)}deg`);
      boxEl.style.setProperty('--ry', `${rotY.toFixed(2)}deg`);
    }

    applyTransform();

    if ('IntersectionObserver' in window) {
      const visObserver = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            isVisible = entry.isIntersecting;
          });
        },
        { threshold: 0 }
      );
      visObserver.observe(surfaceEl);
    }

    surfaceEl.addEventListener('pointerdown', (e) => {
      isDragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      if (surfaceEl.setPointerCapture) {
        try {
          surfaceEl.setPointerCapture(e.pointerId);
        } catch (_) {}
      }
    });

    window.addEventListener('pointermove', (e) => {
      if (!isDragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      rotY += dx * 0.65;
      rotX = Math.max(-65, Math.min(65, rotX - dy * 0.55));
      applyTransform();
    });

    window.addEventListener('pointerup', () => {
      isDragging = false;
    });

    if (!reducedMotion) {
      let t = 0;
      function orbitStep() {
        if (!isDragging && isVisible) {
          t += 0.02;
          rotY = (rotY + speed) % 360;
          rotX = baseRx + Math.sin(t) * 4;
          applyTransform();
        }
        requestAnimationFrame(orbitStep);
      }
      requestAnimationFrame(orbitStep);
    }
  }

  init3DBox(document.getElementById('hero3dBox'), document.getElementById('hero3dWidget'), 0.38, -22);
  init3DBox(document.getElementById('est3dBox'), document.getElementById('est3dPane'), 0.34, -20);

  // =========================================================================
  // 2. STICKY NAVBAR SCROLL STATE & ACTIVE LINK SCROLLSPY
  // =========================================================================
  const siteHeader = document.querySelector('.site-header');
  const navAnchors = Array.from(document.querySelectorAll('.nav-links a[href^="#"]'));
  const observedSections = navAnchors
    .map((a) => document.querySelector(a.getAttribute('href')))
    .filter(Boolean);

  function updateHeaderState() {
    if (!siteHeader) return;
    siteHeader.classList.toggle('is-scrolled', window.scrollY > 24);
  }

  updateHeaderState();
  window.addEventListener('scroll', updateHeaderState, { passive: true });

  if (observedSections.length && 'IntersectionObserver' in window) {
    const spyObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const id = '#' + entry.target.id;
            navAnchors.forEach((a) => {
              a.classList.toggle('active', a.getAttribute('href') === id);
            });
          }
        });
      },
      { rootMargin: '-35% 0px -55% 0px', threshold: 0 }
    );

    observedSections.forEach((sec) => spyObserver.observe(sec));
  }

  // =========================================================================
  // 3. SCROLL-TRIGGERED STAGGERED REVEAL SYSTEM
  // =========================================================================
  function tagRevealGroup(selector, stepDelay = 75, extraClass = '') {
    const items = document.querySelectorAll(selector);
    items.forEach((el, idx) => {
      el.classList.add('reveal-item');
      if (extraClass) el.classList.add(extraClass);
      el.style.setProperty('--stagger-delay', `${idx * stepDelay}ms`);
    });
  }

  tagRevealGroup('.section-header', 0);
  tagRevealGroup('#productsGrid .product-card', 90);
  tagRevealGroup('.finishes-grid .finish-card', 100);
  tagRevealGroup('.estimator-panel, .estimator-output', 130);
  tagRevealGroup('.machine-list .machine-item', 90);
  tagRevealGroup('.plant-gallery .plant-photo-frame', 120, 'reveal-scale');
  tagRevealGroup('.industries-grid .industry-card', 80);
  tagRevealGroup('.workflow-grid .workflow-step', 130);
  tagRevealGroup('#faqList .faq-item', 80);
  tagRevealGroup('#contact .contact-detail, #contact .ncr-corridor-box, #contact .factory-address-photo', 90);
  tagRevealGroup('.contact-card', 110);
  tagRevealGroup('#quoteForm .form-group', 60);
  tagRevealGroup('.footer-grid > div', 90);
  tagRevealGroup('.footer-bottom', 180);

  const revealTargets = Array.from(document.querySelectorAll('.reveal-item, .workflow-grid'));

  function revealElement(el, observer) {
    if (el.classList.contains('is-revealed')) return;
    el.classList.add('is-revealed');
    if (observer) observer.unobserve(el);
    if (el.classList.contains('reveal-item')) {
      const delay = parseInt(el.style.getPropertyValue('--stagger-delay'), 10) || 0;
      setTimeout(() => {
        el.classList.add('reveal-settled');
      }, delay + 780);
    }
  }

  if (!reducedMotion && 'IntersectionObserver' in window) {
    const revealObserver = new IntersectionObserver(
      (entries, observer) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            revealElement(entry.target, observer);
          }
        });
      },
      { threshold: 0.05, rootMargin: '0px 0px -50px 0px' }
    );

    revealTargets.forEach((el) => revealObserver.observe(el));

    // Safety sweep during fast scrolling so elements above the viewport bottom never stay hidden
    let sweepTick = false;
    window.addEventListener(
      'scroll',
      () => {
        if (sweepTick) return;
        sweepTick = true;
        requestAnimationFrame(() => {
          const triggerY = window.innerHeight - 36;
          revealTargets.forEach((el) => {
            if (!el.classList.contains('is-revealed')) {
              const r = el.getBoundingClientRect();
              if (r.top < triggerY && r.bottom > 0) {
                revealElement(el, revealObserver);
              }
            }
          });
          sweepTick = false;
        });
      },
      { passive: true }
    );
  } else {
    revealTargets.forEach((el) => el.classList.add('is-revealed', 'reveal-settled'));
  }

  // =========================================================================
  // 4. FACTORY & ADDRESS PHOTO SCROLL PARALLAX
  // =========================================================================
  const parallaxImgs = Array.from(document.querySelectorAll('img[data-parallax]'));
  if (parallaxImgs.length && !reducedMotion) {
    let parallaxTicking = false;

    function updateParallax() {
      const vh = window.innerHeight || 900;
      parallaxImgs.forEach((img) => {
        const frame = img.parentElement;
        if (!frame) return;
        const rect = frame.getBoundingClientRect();
        if (rect.bottom < -100 || rect.top > vh + 100) return;

        const factor = Number(img.dataset.parallax) || 0.06;
        const centerOffset = (rect.top + rect.height / 2 - vh / 2) / vh;
        const shift = Math.max(-22, Math.min(22, -centerOffset * 340 * factor));
        img.style.setProperty('--parallax-y', `${shift.toFixed(2)}px`);
      });
      parallaxTicking = false;
    }

    window.addEventListener(
      'scroll',
      () => {
        if (!parallaxTicking) {
          parallaxTicking = true;
          requestAnimationFrame(updateParallax);
        }
      },
      { passive: true }
    );
    updateParallax();
  }

  // =========================================================================
  // 4B. 3D PERSPECTIVE TILT ON CARDS (DESKTOP POINTER)
  // =========================================================================
  if (finePointer && !reducedMotion) {
    document.querySelectorAll('.product-card, .workflow-step').forEach((card) => {
      card.addEventListener('mousemove', (e) => {
        if (!card.classList.contains('reveal-settled')) return;
        const rect = card.getBoundingClientRect();
        const x = (e.clientX - rect.left) / rect.width - 0.5;
        const y = (e.clientY - rect.top) / rect.height - 0.5;
        card.style.setProperty('--tilt-x', `${(-y * 5.5).toFixed(2)}deg`);
        card.style.setProperty('--tilt-y', `${(x * 5.5).toFixed(2)}deg`);
      });
      card.addEventListener('mouseleave', () => {
        card.style.setProperty('--tilt-x', '0deg');
        card.style.setProperty('--tilt-y', '0deg');
      });
    });
  }

  // =========================================================================
  // 5. PACKAGING PRODUCT CATEGORY FILTERS (WITH SMOOTH TRANSITIONS)
  // =========================================================================
  const filterTabs = document.querySelectorAll('.filter-tab');
  const productCards = Array.from(document.querySelectorAll('.product-card'));
  let filterTimer = null;

  filterTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      const filter = tab.dataset.filter;
      filterTabs.forEach((t) => {
        t.classList.remove('active');
        t.setAttribute('aria-selected', 'false');
      });
      tab.classList.add('active');
      tab.setAttribute('aria-selected', 'true');

      if (filterTimer) clearTimeout(filterTimer);

      if (reducedMotion) {
        productCards.forEach((card) => {
          const match = filter === 'all' || card.dataset.category === filter;
          card.classList.toggle('hidden', !match);
        });
        return;
      }

      productCards.forEach((card) => {
        card.classList.remove('is-filtering-in');
        if (!card.classList.contains('hidden')) {
          card.classList.add('is-filtering-out');
        }
      });

      filterTimer = setTimeout(() => {
        let visibleIdx = 0;
        productCards.forEach((card) => {
          const match = filter === 'all' || card.dataset.category === filter;
          card.classList.remove('is-filtering-out');
          card.classList.toggle('hidden', !match);

          if (match) {
            card.classList.add('is-revealed', 'reveal-settled');
            card.style.animationDelay = `${visibleIdx * 65}ms`;
            card.classList.add('is-filtering-in');
            visibleIdx++;
          }
        });
      }, 150);
    });
  });

  // =========================================================================
  // 6. BOX ESTIMATOR & CAD DIELINE (EXACT LOGIC PRESERVED + ANIMATIONS)
  // =========================================================================
  const estCategory = document.getElementById('estCategory');
  const estStock = document.getElementById('estStock');
  const dimL = document.getElementById('dimL');
  const dimW = document.getElementById('dimW');
  const dimH = document.getElementById('dimH');
  const estPrint = document.getElementById('estPrint');
  const estFinish = document.getElementById('estFinish');
  const estQty = document.getElementById('estQty');
  const qtyLabel = document.getElementById('qtyLabel');

  const flatSizeBadge = document.getElementById('flatSizeBadge');
  const dielineSvg = document.getElementById('dielineSvg');
  const dielineStage = document.querySelector('.dieline-stage');
  const est3dBox = document.getElementById('est3dBox');
  const box3dFaceDims = document.getElementById('box3dFaceDims');
  const unitRateOutput = document.getElementById('unitRateOutput');

  // Estimator 2D / 3D / Split mode switcher
  document.querySelectorAll('.stage-mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.mode;
      document.querySelectorAll('.stage-mode-btn').forEach((b) => {
        b.classList.remove('active');
        b.setAttribute('aria-selected', 'false');
      });
      btn.classList.add('active');
      btn.setAttribute('aria-selected', 'true');
      if (dielineStage) {
        dielineStage.dataset.mode = mode;
        updateEstimator3DBox(
          clamp(dimL.value, 40, 800),
          clamp(dimW.value, 30, 600),
          clamp(dimH.value, 20, 500),
          estStock.value
        );
      }
    });
  });

  function updateEstimator3DBox(L, W, H, stock) {
    if (!est3dBox) return;
    const maxDim = Math.max(L, W, H, 1);
    const maxPx = dielineStage && dielineStage.dataset.mode === '3d' ? 112 : 86;
    const bx = Math.max(30, (L / maxDim) * maxPx);
    const by = Math.max(22, (H / maxDim) * maxPx);
    const bz = Math.max(26, (W / maxDim) * maxPx);

    est3dBox.style.setProperty('--bx', `${bx.toFixed(1)}px`);
    est3dBox.style.setProperty('--by', `${by.toFixed(1)}px`);
    est3dBox.style.setProperty('--bz', `${bz.toFixed(1)}px`);

    const matMap = {
      '300fbb': 'fbb',
      '350fbb': 'fbb',
      eflute: 'kraft',
      '5ply': 'kraft',
      kappa: 'kappa',
    };
    est3dBox.dataset.material = matMap[stock] || 'kraft';
    if (box3dFaceDims) {
      box3dFaceDims.textContent = `${L}×${W}×${H}`;
    }
  }
  const batchTotalOutput = document.getElementById('batchTotalOutput');
  const toolingNoteOutput = document.getElementById('toolingNoteOutput');
  const leadTimeOutput = document.getElementById('leadTimeOutput');

  const categoryDefaults = {
    carton: { stock: '300fbb', L: 160, W: 90, H: 55, lead: '7–9 Working Days', tooling: 'Laser Die + CTP Plates' },
    mailer: { stock: 'eflute', L: 240, W: 180, H: 75, lead: '8–10 Working Days', tooling: 'E-Flute Rotary/Flatbed Die' },
    shipper: { stock: '5ply', L: 400, W: 300, H: 250, lead: '5–7 Working Days', tooling: 'RSC Slotting + Flexo Stereo' },
    rigid: { stock: 'kappa', L: 220, W: 160, H: 80, lead: '12–15 Working Days', tooling: 'Grooving + Foil Brass Die' },
  };

  let lastLow = null;
  let lastHigh = null;
  let lastBatchLow = null;
  let lastBatchHigh = null;
  let priceAnimFrame = null;
  let cadPulseTimer = null;

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, Number(val) || min));
  }

  function formatINR(num) {
    return '₹' + Math.round(num).toLocaleString('en-IN');
  }

  function updateQtySliderTrack() {
    if (!estQty) return;
    const min = Number(estQty.min) || 500;
    const max = Number(estQty.max) || 25000;
    const val = Number(estQty.value) || min;
    const pct = ((val - min) / (max - min)) * 100;
    estQty.style.setProperty('--qty-pct', `${pct.toFixed(1)}%`);
  }

  function pulseCadPreview() {
    if (!dielineStage || reducedMotion) return;
    dielineStage.classList.remove('is-updating');
    if (flatSizeBadge) flatSizeBadge.classList.remove('is-updating');
    void dielineStage.offsetWidth;
    dielineStage.classList.add('is-updating');
    if (flatSizeBadge) flatSizeBadge.classList.add('is-updating');
    if (cadPulseTimer) clearTimeout(cadPulseTimer);
    cadPulseTimer = setTimeout(() => {
      dielineStage.classList.remove('is-updating');
      if (flatSizeBadge) flatSizeBadge.classList.remove('is-updating');
    }, 580);
  }

  function animatePricingDisplay(targetLow, targetHigh, targetBatchLow, targetBatchHigh, animate) {
    if (!animate || reducedMotion || lastLow === null) {
      unitRateOutput.innerHTML = `₹${targetLow.toFixed(2)} – ₹${targetHigh.toFixed(2)} <span style="font-size:0.9rem; font-weight:400; color:#B0B4BD;">/ unit</span>`;
      batchTotalOutput.textContent = `${formatINR(targetBatchLow)} – ${formatINR(targetBatchHigh)}`;
      lastLow = targetLow;
      lastHigh = targetHigh;
      lastBatchLow = targetBatchLow;
      lastBatchHigh = targetBatchHigh;
      return;
    }

    if (priceAnimFrame) cancelAnimationFrame(priceAnimFrame);

    const startLow = lastLow;
    const startHigh = lastHigh;
    const startBLow = lastBatchLow;
    const startBHigh = lastBatchHigh;
    const duration = 260;
    const startTime = performance.now();

    unitRateOutput.classList.add('is-updating');

    function tick(now) {
      const t = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - t, 3);

      const curLow = startLow + (targetLow - startLow) * eased;
      const curHigh = startHigh + (targetHigh - startHigh) * eased;
      const curBLow = startBLow + (targetBatchLow - startBLow) * eased;
      const curBHigh = startBHigh + (targetBatchHigh - startBHigh) * eased;

      unitRateOutput.innerHTML = `₹${curLow.toFixed(2)} – ₹${curHigh.toFixed(2)} <span style="font-size:0.9rem; font-weight:400; color:#B0B4BD;">/ unit</span>`;
      batchTotalOutput.textContent = `${formatINR(curBLow)} – ${formatINR(curBHigh)}`;

      if (t < 1) {
        priceAnimFrame = requestAnimationFrame(tick);
      } else {
        lastLow = targetLow;
        lastHigh = targetHigh;
        lastBatchLow = targetBatchLow;
        lastBatchHigh = targetBatchHigh;
        unitRateOutput.classList.remove('is-updating');
        priceAnimFrame = null;
      }
    }

    priceAnimFrame = requestAnimationFrame(tick);
  }

  function renderDielineSVG(L, W, H, category) {
    // Flat sheet calculation (approximate structural blank)
    const glueFlap = category === 'shipper' ? 35 : 16;
    const tuckFlap = category === 'shipper' ? Math.round(W * 0.5) : 22;
    const flatW = 2 * L + 2 * W + glueFlap;
    const flatH = H + 2 * (W + tuckFlap);

    flatSizeBadge.textContent = `Flat Blank: ${flatW} × ${flatH} mm`;

    // Fit flatW x flatH into SVG viewBox 400 x 220 with padding
    const padX = 28;
    const padY = 20;
    const availW = 400 - padX * 2;
    const availH = 220 - padY * 2;
    const scale = Math.min(availW / flatW, availH / flatH);

    const sL = L * scale;
    const sW = W * scale;
    const sH = H * scale;
    const sG = glueFlap * scale;
    const sT = tuckFlap * scale;

    const totalDrawW = sG + 2 * sL + 2 * sW;
    const totalDrawH = sH + 2 * (sW + sT);
    const ox = (400 - totalDrawW) / 2;
    const oy = (220 - totalDrawH) / 2;

    const bodyY = oy + sW + sT;
    const xG = ox;
    const x1 = ox + sG;
    const x2 = x1 + sL;
    const x3 = x2 + sW;
    const x4 = x3 + sL;
    const xEnd = x4 + sW;

    const cut = '#C79C5C';
    const crease = '#4EA8DE';

    dielineSvg.innerHTML = `
      <!-- Subtle bleed guide -->
      <rect x="${ox - 4}" y="${oy - 4}" width="${totalDrawW + 8}" height="${totalDrawH + 8}"
        fill="none" stroke="rgba(255,255,255,0.08)" stroke-dasharray="2 3" />

      <!-- Glue Flap -->
      <polygon points="${xG},${bodyY + 4} ${x1},${bodyY} ${x1},${bodyY + sH} ${xG},${bodyY + sH - 4}"
        fill="rgba(199,156,92,0.08)" stroke="${cut}" stroke-width="1.3" />

      <!-- Main Body Panels (L - W - L - W) -->
      <rect x="${x1}" y="${bodyY}" width="${sL}" height="${sH}" fill="rgba(255,255,255,0.03)" stroke="${cut}" stroke-width="1.3" />
      <rect x="${x2}" y="${bodyY}" width="${sW}" height="${sH}" fill="rgba(255,255,255,0.02)" stroke="${cut}" stroke-width="1.3" />
      <rect x="${x3}" y="${bodyY}" width="${sL}" height="${sH}" fill="rgba(255,255,255,0.03)" stroke="${cut}" stroke-width="1.3" />
      <rect x="${x4}" y="${bodyY}" width="${sW}" height="${sH}" fill="rgba(255,255,255,0.02)" stroke="${cut}" stroke-width="1.3" />

      <!-- Top Closure Flap + Tuck -->
      <rect x="${x1}" y="${bodyY - sW}" width="${sL}" height="${sW}" fill="rgba(199,156,92,0.06)" stroke="${cut}" stroke-width="1.3" />
      <rect x="${x1 + 2}" y="${oy}" width="${Math.max(4, sL - 4)}" height="${sT}" rx="3" fill="rgba(199,156,92,0.08)" stroke="${cut}" stroke-width="1.2" />

      <!-- Dust Flaps Top -->
      <rect x="${x2 + 2}" y="${bodyY - sW * 0.55}" width="${Math.max(4, sW - 4)}" height="${sW * 0.55}" fill="rgba(255,255,255,0.02)" stroke="${cut}" stroke-width="1.1" />
      <rect x="${x4 + 2}" y="${bodyY - sW * 0.55}" width="${Math.max(4, sW - 4)}" height="${sW * 0.55}" fill="rgba(255,255,255,0.02)" stroke="${cut}" stroke-width="1.1" />

      <!-- Bottom Closure Flap + Tuck -->
      <rect x="${x3}" y="${bodyY + sH}" width="${sL}" height="${sW}" fill="rgba(199,156,92,0.06)" stroke="${cut}" stroke-width="1.3" />
      <rect x="${x3 + 2}" y="${bodyY + sH + sW}" width="${Math.max(4, sL - 4)}" height="${sT}" rx="3" fill="rgba(199,156,92,0.08)" stroke="${cut}" stroke-width="1.2" />

      <!-- Dust Flaps Bottom -->
      <rect x="${x2 + 2}" y="${bodyY + sH}" width="${Math.max(4, sW - 4)}" height="${sW * 0.55}" fill="rgba(255,255,255,0.02)" stroke="${cut}" stroke-width="1.1" />
      <rect x="${x4 + 2}" y="${bodyY + sH}" width="${Math.max(4, sW - 4)}" height="${sW * 0.55}" fill="rgba(255,255,255,0.02)" stroke="${cut}" stroke-width="1.1" />

      <!-- Crease / Fold Lines -->
      <line x1="${x1}" y1="${bodyY}" x2="${x1}" y2="${bodyY + sH}" stroke="${crease}" stroke-width="1.2" stroke-dasharray="3 2" />
      <line x1="${x2}" y1="${bodyY}" x2="${x2}" y2="${bodyY + sH}" stroke="${crease}" stroke-width="1.2" stroke-dasharray="3 2" />
      <line x1="${x3}" y1="${bodyY}" x2="${x3}" y2="${bodyY + sH}" stroke="${crease}" stroke-width="1.2" stroke-dasharray="3 2" />
      <line x1="${x4}" y1="${bodyY}" x2="${x4}" y2="${bodyY + sH}" stroke="${crease}" stroke-width="1.2" stroke-dasharray="3 2" />
      <line x1="${x1}" y1="${bodyY}" x2="${xEnd}" y2="${bodyY}" stroke="${crease}" stroke-width="1.2" stroke-dasharray="3 2" />
      <line x1="${x1}" y1="${bodyY + sH}" x2="${xEnd}" y2="${bodyY + sH}" stroke="${crease}" stroke-width="1.2" stroke-dasharray="3 2" />
      <line x1="${x1}" y1="${bodyY - sW}" x2="${x1 + sL}" y2="${bodyY - sW}" stroke="${crease}" stroke-width="1.2" stroke-dasharray="3 2" />
      <line x1="${x3}" y1="${bodyY + sH + sW}" x2="${x3 + sL}" y2="${bodyY + sH + sW}" stroke="${crease}" stroke-width="1.2" stroke-dasharray="3 2" />

      <!-- Dimension Callout -->
      <text x="200" y="213" text-anchor="middle" fill="#B0B4BD" font-family="IBM Plex Mono, monospace" font-size="9.5">
        L ${L} mm × W ${W} mm × H ${H} mm
      </text>
    `;

    return { flatW, flatH };
  }

  function updateEstimator(isInteractive = false) {
    const category = estCategory.value;
    const stock = estStock.value;
    const L = clamp(dimL.value, 40, 800);
    const W = clamp(dimW.value, 30, 600);
    const H = clamp(dimH.value, 20, 500);
    const print = estPrint.value;
    const finish = estFinish.value;
    const qty = Number(estQty.value);

    qtyLabel.textContent = qty.toLocaleString('en-IN');
    updateQtySliderTrack();

    const { flatW, flatH } = renderDielineSVG(L, W, H, category);
    updateEstimator3DBox(L, W, H, stock);
    if (isInteractive) {
      pulseCadPreview();
    }

    const areaSqM = (flatW * flatH) / 1_000_000;

    // Board base cost per sq meter (INR) — exact formula preserved
    const stockRateMap = {
      '300fbb': 58,
      '350fbb': 70,
      'eflute': 84,
      '5ply': 96,
      'kappa': 295,
    };

    const printMultiplier = {
      '1c': 1.0,
      '4c': 1.18,
      '6c': 1.34,
    };

    const finishAddonPerSqM = {
      aqueous: 6,
      matte: 15,
      spotuv: 34,
    };

    // Volume efficiency curve (fixed press setup amortized over qty)
    const setupOverhead = category === 'rigid' ? 14500 : 7500;
    const perUnitSetup = setupOverhead / qty;

    const baseMaterial = areaSqM * (stockRateMap[stock] || 65);
    const finishCost = areaSqM * (finishAddonPerSqM[finish] || 10);
    const conversion = category === 'rigid' ? 18.5 : category === 'shipper' ? 5.2 : 2.8;

    const unitMid = (baseMaterial + finishCost) * (printMultiplier[print] || 1.15) + conversion + perUnitSetup;
    const unitLow = Math.max(2.5, unitMid * 0.92);
    const unitHigh = Math.max(3.0, unitMid * 1.08);

    animatePricingDisplay(unitLow, unitHigh, unitLow * qty, unitHigh * qty, isInteractive);

    const meta = categoryDefaults[category];
    toolingNoteOutput.textContent = meta.tooling;
    leadTimeOutput.textContent = meta.lead;
  }

  estCategory.addEventListener('change', () => {
    const preset = categoryDefaults[estCategory.value];
    if (preset) {
      estStock.value = preset.stock;
      dimL.value = preset.L;
      dimW.value = preset.W;
      dimH.value = preset.H;
    }
    updateEstimator(true);
  });

  [estStock, dimL, dimW, dimH, estPrint, estFinish, estQty].forEach((el) => {
    el.addEventListener('input', () => updateEstimator(true));
    el.addEventListener('change', () => updateEstimator(true));
  });

  // Product card -> Load in Estimator
  document.querySelectorAll('.select-spec-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const type = btn.dataset.type;
      if (categoryDefaults[type]) {
        estCategory.value = type;
        estCategory.dispatchEvent(new Event('change'));
      }
      scrollToSection('#estimator');
    });
  });

  // Send Spec to Contact Form
  const applySpecToFormBtn = document.getElementById('applySpecToFormBtn');
  const cSpec = document.getElementById('cSpec');

  if (applySpecToFormBtn && cSpec) {
    applySpecToFormBtn.addEventListener('click', () => {
      const catText = estCategory.options[estCategory.selectedIndex].text;
      const stockText = estStock.options[estStock.selectedIndex].text;
      const printText = estPrint.options[estPrint.selectedIndex].text;
      const finishText = estFinish.options[estFinish.selectedIndex].text;
      const qty = Number(estQty.value).toLocaleString('en-IN');

      cSpec.value =
        `Structure: ${catText}\n` +
        `Dimensions (L×W×H): ${dimL.value} × ${dimW.value} × ${dimH.value} mm\n` +
        `Board / Ply: ${stockText}\n` +
        `Print & Finish: ${printText} | ${finishText}\n` +
        `Quantity: ${qty} units\n` +
        `Indicative Estimate: ${unitRateOutput.textContent.trim()}`;

      scrollToSection('#contact');
      setTimeout(() => cSpec.focus({ preventScroll: true }), 420);
    });
  }

  // =========================================================================
  // 7. FAQ ACCORDION (SMOOTH CSS GRID TRANSITION + ICON MORPH)
  // =========================================================================
  document.querySelectorAll('.faq-trigger').forEach((trigger) => {
    trigger.addEventListener('click', () => {
      const item = trigger.closest('.faq-item');
      const isOpen = item.classList.toggle('open');
      trigger.setAttribute('aria-expanded', String(isOpen));
    });
  });

  // =========================================================================
  // 8. QUOTE FORM SUBMISSION (API PERSISTENCE) & LIVE STATUS TRACKER
  // =========================================================================
  const quoteForm = document.getElementById('quoteForm');
  const quoteModal = document.getElementById('quoteModal');
  const modalSummary = document.getElementById('modalSummary');
  const closeModalBtn = document.getElementById('closeModalBtn');
  const quoteSubmitBtn = document.getElementById('quoteSubmitBtn');
  const quoteFormStatus = document.getElementById('quoteFormStatus');
  const trackRefInput = document.getElementById('trackRefInput');

  function escapeHtml(str) {
    return String(str || '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }[c]));
  }

  if (quoteForm && quoteModal) {
    quoteForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (quoteFormStatus) quoteFormStatus.textContent = '';

      const name = document.getElementById('cName').value.trim();
      const company = document.getElementById('cCompany').value.trim();
      const phone = document.getElementById('cPhone').value.trim();
      const email = document.getElementById('cEmail').value.trim();
      const spec = document.getElementById('cSpec').value.trim() || 'General Packaging Inquiry';

      const payload = {
        name,
        company,
        phone,
        email,
        spec,
        category: estCategory ? estCategory.value : '',
        dimensions: dimL && dimW && dimH ? `${dimL.value} × ${dimW.value} × ${dimH.value} mm` : '',
        boardStock: estStock ? estStock.options[estStock.selectedIndex].text : '',
        printFinish: estPrint && estFinish
          ? `${estPrint.options[estPrint.selectedIndex].text} | ${estFinish.options[estFinish.selectedIndex].text}`
          : '',
        quantity: estQty ? Number(estQty.value) : 0,
        estimatedRate: unitRateOutput ? unitRateOutput.textContent.trim() : '',
      };

      const origBtnText = quoteSubmitBtn ? quoteSubmitBtn.textContent : '';
      if (quoteSubmitBtn) {
        quoteSubmitBtn.disabled = true;
        quoteSubmitBtn.textContent = 'Saving to Faridabad Estimation Desk...';
      }

      let refId = 'ZF-' + new Date().getFullYear() + '-' + Math.floor(1000 + Math.random() * 9000);
      let persisted = false;

      try {
        const res = await fetch('/api/quotes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (res.status === 400 && data.error) {
            if (quoteFormStatus) quoteFormStatus.textContent = data.error;
            if (quoteSubmitBtn) {
              quoteSubmitBtn.disabled = false;
              quoteSubmitBtn.textContent = origBtnText;
            }
            return;
          }
          throw new Error(data.error || 'Server unavailable');
        }
        if (data.quote && data.quote.ref_id) {
          refId = data.quote.ref_id;
          persisted = true;
        }
      } catch (_) {
        persisted = false;
      } finally {
        if (quoteSubmitBtn) {
          quoteSubmitBtn.disabled = false;
          quoteSubmitBtn.textContent = origBtnText;
        }
      }

      if (trackRefInput) trackRefInput.value = refId;

      modalSummary.innerHTML = `
        <div><strong>Reference ID:</strong> ${escapeHtml(refId)} ${persisted ? '<span style="color:#2d6a4f;">(Saved in Database ✓)</span>' : '(Offline Preview)'}</div>
        <div><strong>Contact:</strong> ${escapeHtml(name)} (${escapeHtml(company)})</div>
        <div><strong>Channel:</strong> ${escapeHtml(phone)} · ${escapeHtml(email)}</div>
        <div style="margin-top:0.35rem; white-space:pre-line;"><strong>Spec Summary:</strong>\n${escapeHtml(spec)}</div>
      `;

      quoteModal.classList.add('open');
      if (lenis) lenis.stop();
      quoteForm.reset();
    });

    closeModalBtn.addEventListener('click', () => {
      quoteModal.classList.remove('open');
      if (lenis) lenis.start();
    });

    quoteModal.addEventListener('click', (e) => {
      if (e.target === quoteModal) {
        quoteModal.classList.remove('open');
        if (lenis) lenis.start();
      }
    });
  }

  const quoteTrackForm = document.getElementById('quoteTrackForm');
  const trackResult = document.getElementById('trackResult');
  if (quoteTrackForm && trackResult && trackRefInput) {
    quoteTrackForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const ref = trackRefInput.value.trim().toUpperCase();
      if (!ref) return;
      trackResult.textContent = 'Checking Faridabad desk records...';
      try {
        const res = await fetch('/api/quotes/track?ref=' + encodeURIComponent(ref));
        const data = await res.json();
        if (!res.ok || !data.ok) {
          trackResult.textContent = data.error || 'Quote reference not found.';
          return;
        }
        const q = data.quote;
        trackResult.innerHTML = `
          <span class="tracker-badge">${escapeHtml(q.status)}</span>
          <strong>${escapeHtml(q.company)}</strong> ·
          ${escapeHtml(q.dimensions || 'Custom Spec')}
          (${q.quantity ? Number(q.quantity).toLocaleString('en-IN') + ' units' : 'Standard'})
        `;
      } catch (_) {
        trackResult.textContent = 'Tracking requires running the Python backend server.';
      }
    });
  }

  // Initial render (no animation pulse on first paint)
  updateEstimator(false);
});
