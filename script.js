/* ==========================================================================
   BURGER KING — SCRIPT
   Logo Cover → Hero → Layers Split → Gallery (existing)
   ========================================================================== */

/* ---------- BRAND CONFIG (edit these three values) ---------- */
const BRAND = {
  name: "Burger King",
  logoSrc: "images/logo-burger-king.png",
  accent: "#ff8a3d",
};

const TUNE = {
  coverPinScreens: 0.75,     // scroll distance in viewport heights for cover → hero
  coverScrub: 0.15,          // snappy scrub smoothness
  coverSnapDuration: 0.35,   // snap-to-start/end duration
  logoAnimateInMs: 1200,     // logo fade-in duration
  logoFloatMs: 4000,         // idle float duration (ms)
  logoFloatDistance: 6,      // idle float px (y ±)
  mayoPinScreens: 1.4,       // scroll distance in viewport heights for mayo fall
  layersPinScreens: 2.0,     // scroll distance in viewport heights for layers section
  firePinScreens: 1.4,       // scroll distance in viewport heights for fire/sear section
  layersScrub: 0.15,         // snappy scrub smoothness for frame sequence
  preloadFrameCount: 30,     // first N frames to preload immediately
  layersFolder: "frames/layers",
  fireFolder: "frames/fire",
  mobileFrameStep: 2,        // use every 2nd frame on mobile (>100 frames)
};

const REVEAL = {
  duration: 3.2,
  glowColor: "#d89b3c",
  playEverytime: true,
};

const REDUCED_MOTION = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const IS_MOBILE = window.matchMedia("(max-width: 768px)").matches;

/* ==========================================================================
   FRAME UTILITIES
   ========================================================================== */

/* Generate frame paths from the detected pattern fNNN.webp */
function generateFramePaths(folder, count, startAt = 1) {
  const paths = [];
  for (let i = startAt; i <= count; i++) {
    paths.push(`${folder}/f${String(i).padStart(3, "0")}.webp`);
  }
  return paths;
}

/* Preload images. Resolves when all are loaded or failed. */
function preloadImages(paths) {
  return new Promise((resolve) => {
    let loaded = 0;
    const total = paths.length;
    if (total === 0) { resolve(); return; }
    paths.forEach((src) => {
      const img = new Image();
      img.onload = () => { loaded++; if (loaded === total) resolve(); };
      img.onerror = () => {
        console.error(`[Burger King] Failed to load frame: ${src}`);
        loaded++; if (loaded === total) resolve();
      };
      img.src = src;
    });
  });
}

/* Lazy-load remaining frames in idle batches */
function lazyLoadImages(paths, startIndex, batchSize = 10) {
  return new Promise((resolve) => {
    let idx = startIndex;
    const total = paths.length;
    function nextBatch() {
      if (idx >= total) { resolve(); return; }
      const end = Math.min(idx + batchSize, total);
      for (let i = idx; i < end; i++) {
        const img = new Image();
        img.src = paths[i];
        img.onerror = () => console.error(`[Burger King] Failed to lazy-load frame: ${paths[i]}`);
      }
      idx = end;
      if (window.requestIdleCallback) {
        window.requestIdleCallback(nextBatch);
      } else {
        setTimeout(nextBatch, 50);
      }
    }
    nextBatch();
  });
}

/* ==========================================================================
   BOOT
   ========================================================================== */
gsap.registerPlugin(ScrollTrigger);

function init() {
  initLogoCover();
  initHero();
  initMayoFall();
  initLayersSplit();
  /* STATS START */
  initStatsCounter();
  /* STATS END */
  initFireSear();
  initBigMarquee();

  // Horizontal Scroll Gallery
  if (document.getElementById("portfolio")) {
    const horizontalSections = gsap.utils.toArray(".horiz-gallery-wrapper");
    const galleryFill = document.getElementById("gallery-progress-fill");
    const galleryCounter = document.getElementById("gallery-counter");
    horizontalSections.forEach(function (sec) {
      const pinWrap = sec.querySelector(".horiz-gallery-strip");
      const totalCards = pinWrap.querySelectorAll(".project-wrap").length || 9;
      let pinWrapWidth;
      let horizontalScrollLength;
      function refresh() {
        pinWrapWidth = pinWrap.scrollWidth;
        horizontalScrollLength = Math.max(0, pinWrapWidth - window.innerWidth);
      }
      refresh();
      gsap.to(pinWrap, {
        scrollTrigger: {
          scrub: 0.15,
          trigger: sec,
          pin: sec,
          start: "center center",
          end: () => `+=${Math.max(horizontalScrollLength, 400)}`,
          invalidateOnRefresh: true,
          refreshPriority: -1,
          onUpdate: (self) => {
            if (galleryFill) {
              galleryFill.style.width = `${(self.progress * 100).toFixed(1)}%`;
            }
            if (galleryCounter) {
              const current = Math.min(totalCards, Math.floor(self.progress * totalCards) + 1);
              galleryCounter.textContent = `${current} / ${totalCards}`;
            }
          },
        },
        x: () => -horizontalScrollLength,
        ease: "none",
      });
      ScrollTrigger.addEventListener("refreshInit", refresh);
    });
  }

  initFinalPage();

  window.addEventListener("load", () => {
    ScrollTrigger.sort();
    ScrollTrigger.refresh();
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}

/* ==========================================================================
   CHAPTER 0 — LOGO COVER (CINEMA REVEAL) (START)
   ========================================================================== */

function initLogoCover() {
  const cover = document.getElementById("logo-cover");
  const logo = document.getElementById("cover-logo");
  const hint = document.getElementById("cover-scroll-hint");
  const coverBg = cover ? cover.querySelector(".cover-bg") : null;

  if (!cover || !logo || !hint) return;

  // Elements
  const lightLine = cover.querySelector(".cover-light-line");
  const lensFlare = cover.querySelector(".cover-lens-flare");
  const curtainTop = cover.querySelector(".cover-curtain-top");
  const curtainBottom = cover.querySelector(".cover-curtain-bottom");
  const logoMask = cover.querySelector(".cover-logo-mask");
  const shimmer = cover.querySelector(".cover-shimmer");
  const estEl = cover.querySelector(".cover-est");
  const taglineEl = cover.querySelector(".cover-tagline");

  // Ensure initial states are clean without locking native scroll
  gsap.set(lightLine, { scaleX: 0, opacity: 1 });
  gsap.set(logoMask, { clipPath: "inset(0 100% 0 0)" });
  gsap.set([curtainTop, curtainBottom], { scaleY: 1 });

  // Wait for logo image decode + fonts ready before starting
  const readyPromises = [];

  const img = new Image();
  img.src = logo.src;
  readyPromises.push(
    img.decode().catch((err) => {
      console.error(`[Burger King] Failed to decode logo: ${logo.src}`, err);
    })
  );
  readyPromises.push(document.fonts.ready);

  // Set up cover scroll transition immediately so native scroll is never blocked
  initCoverTransition();

  Promise.all(readyPromises).then(() => {
    // Master reveal timeline (~2.1s)
    const tl = gsap.timeline({
      onComplete: () => {
        gsap.set(
          [logo, lightLine, lensFlare, curtainTop, curtainBottom, shimmer],
          { clearProps: "will-change" }
        );

        if (!REDUCED_MOTION) {
          gsap.to(logo, {
            scale: 1.035,
            duration: 4.5,
            repeat: -1,
            yoyo: true,
            ease: "sine.inOut",
          });
          gsap.to(coverBg, {
            opacity: 0.75,
            duration: 3,
            repeat: -1,
            yoyo: true,
            ease: "sine.inOut",
          });
        }

        gsap.to(hint, {
          opacity: 1,
          duration: 0.45,
          ease: "power2.out",
        });

        ScrollTrigger.sort();
        ScrollTrigger.refresh();
      },
    });

    if (REDUCED_MOTION) {
      tl.set([lightLine, lensFlare, curtainTop, curtainBottom, shimmer], { opacity: 0 });
      tl.set(logoMask, { clipPath: "inset(0 0 0 0)" });
      tl.to(coverBg, { opacity: 0.85, duration: 0.35 });
      tl.to(logo, {
        opacity: 1,
        filter: "blur(0px)",
        scale: 1,
        duration: 0.45,
        ease: "power2.out",
      });
      tl.to([estEl, taglineEl], { opacity: 1, y: 0, duration: 0.4, stagger: 0.06 }, "-=0.2");
      tl.to(hint, { opacity: 1, duration: 0.4, ease: "power2.out" }, "-=0.2");
    } else {
      // 0.0–0.6s: Gold light line draws center outward + lens flare streak
      tl.to(lightLine, {
        scaleX: 1,
        duration: 0.5,
        ease: "power3.out",
      }, 0.1);

      tl.to(lensFlare, {
        opacity: 1,
        duration: 0.25,
        ease: "power2.out",
      }, 0.1);

      tl.to(lensFlare, {
        opacity: 0,
        duration: 0.25,
        ease: "power2.out",
      }, 0.45);

      // 0.6–1.3s: Curtains open vertically, light line fades away, logo reveals
      tl.to(lightLine, {
        opacity: 0,
        duration: 0.25,
        ease: "power2.out",
      }, 0.6);

      tl.to([curtainTop, curtainBottom], {
        scaleY: 0,
        duration: 0.65,
        ease: "power3.out",
      }, 0.6);

      tl.to(logo, {
        filter: "blur(0px)",
        scale: 1,
        opacity: 1,
        duration: 0.7,
        ease: "power3.out",
      }, 0.6);

      tl.to(coverBg, {
        opacity: 0.95,
        duration: 0.7,
        ease: "power3.out",
      }, 0.6);

      tl.to(logoMask, {
        clipPath: "inset(0 0 0 0)",
        duration: 0.65,
        ease: "power3.out",
      }, 0.75);

      tl.to(shimmer, {
        left: "120%",
        opacity: 1,
        duration: 0.55,
        ease: "power2.inOut",
      }, 1.3);

      tl.to(shimmer, {
        opacity: 0,
        duration: 0.2,
        ease: "power2.out",
      }, 1.7);

      tl.to(
        [estEl, taglineEl],
        {
          opacity: 1,
          y: 0,
          duration: 0.45,
          ease: "power2.out",
          stagger: 0.08,
        },
        1.35
      );
    }

    // Fast-forward reveal immediately if user scrolls, clicks, or presses a key
    const skipReveal = () => {
      if (tl.progress() < 1) {
        tl.progress(1);
      }
    };
    window.addEventListener("wheel", skipReveal, { once: true, passive: true });
    window.addEventListener("keydown", skipReveal, { once: true });
    window.addEventListener("mousedown", skipReveal, { once: true });
    window.addEventListener("touchstart", skipReveal, { once: true, passive: true });

    tl.play();
  });
}

function initCoverTransition() {
  const cover = document.getElementById("logo-cover");
  const revealWrap = cover ? cover.querySelector(".cover-reveal-wrap") : null;
  const coverHint = document.getElementById("cover-scroll-hint");
  const hero = document.getElementById("hero");
  const heroNav = document.getElementById("hero-nav");
  const heroInner = document.querySelector(".chapter-hero .hero-inner");
  const heroLines = document.querySelectorAll(".hero-line");
  const heroFeatures = document.querySelector(".hero-features");

  if (!cover) return;

  // Ensure hero content starts hidden before scrolling past cover
  gsap.set([heroNav, heroInner, heroFeatures], { autoAlpha: 0 });
  gsap.set(heroLines, { y: "100%", opacity: 0 });

  const tl = gsap.timeline({
    scrollTrigger: {
      trigger: cover,
      start: "top top",
      end: () => `+=${Math.round(window.innerHeight * TUNE.coverPinScreens)}`,
      pin: true,
      scrub: TUNE.coverScrub,
      anticipatePin: 1,
      refreshPriority: 3,
      onUpdate: (self) => {
        if (coverHint && self.progress > 0.02) {
          coverHint.style.opacity = String(Math.max(0, 1 - self.progress * 4));
        }
      },
    },
  });

  // Animate outer wrapper on scroll so it never conflicts with inner reveal tweens
  if (revealWrap) {
    tl.to(
      revealWrap,
      {
        scale: 1.32,
        opacity: 0,
        ease: "none",
      },
      0
    );
  }

  tl.to(heroNav, { autoAlpha: 1, ease: "none" }, 0.45);

  if (hero) {
    ScrollTrigger.create({
      trigger: hero,
      start: "top 75%",
      onEnter: () => {
        gsap.to([heroNav, heroInner], {
          autoAlpha: 1,
          duration: 0.5,
          ease: "power2.out",
          overwrite: "auto",
        });
        revealHeroHeadline(heroLines, heroFeatures);
      },
      onEnterBack: () => {
        gsap.to([heroNav, heroInner], {
          autoAlpha: 1,
          duration: 0.35,
          ease: "power2.out",
          overwrite: "auto",
        });
      },
    });
  }
}

function revealHeroHeadline(lines, features) {
  gsap.to(lines, {
    y: 0,
    opacity: 1,
    stagger: 0.12,
    duration: 0.75,
    ease: "power3.out",
    overwrite: "auto",
  });
  if (features) {
    gsap.to(features, {
      autoAlpha: 1,
      y: 0,
      duration: 0.65,
      delay: 0.25,
      ease: "power2.out",
      overwrite: "auto",
    });
  }
}

/* ==========================================================================
   CHAPTER 0 — LOGO COVER (CINEMA REVEAL) (END)
   ========================================================================== */
/* ==========================================================================
   CHAPTER 1 — HERO (START)
   ========================================================================== */
function initHero() {
  const burger = document.getElementById("hero-burger");
  const burgerWrap = document.querySelector(".hero-stage-wrap");
  const particlesWrap = document.querySelector(".hero-particles");
  const heroGlow = document.querySelector(".hero-glow");
  const scrollArrow = document.querySelector(".hero-scroll-arrow");
  const arrowLine = scrollArrow ? scrollArrow.querySelector(".arrow-line") : null;

  if (!burger) return;

  // Subtle breathing scale on the full-bleed hero burger backdrop
  if (!REDUCED_MOTION) {
    gsap.to(burger, {
      scale: 1.055,
      duration: 5,
      repeat: -1,
      yoyo: true,
      ease: "sine.inOut",
    });

    // Slow pulse on the hero glow
    if (heroGlow) {
      gsap.to(heroGlow, {
        scale: 1.15,
        opacity: 0.6,
        duration: 5,
        repeat: -1,
        yoyo: true,
        ease: "sine.inOut",
      });
    }

    // Smooth mouse parallax on the stage image
    if (burgerWrap && window.matchMedia("(min-width: 900px)").matches) {
      const moveX = gsap.quickTo(burger, "x", { duration: 0.9, ease: "power2.out" });
      const moveY = gsap.quickTo(burger, "y", { duration: 0.9, ease: "power2.out" });
      window.addEventListener("mousemove", (e) => {
        moveX((e.clientX / window.innerWidth - 0.5) * -20);
        moveY((e.clientY / window.innerHeight - 0.5) * -14);
      });
    }

    // Animated scroll arrow: bounce down and up
    gsap.to(arrowLine, {
      y: "6px",
      opacity: 0.7,
      duration: 1.2,
      repeat: -1,
      yoyo: true,
      ease: "sine.inOut",
    });
    gsap.to(scrollArrow, { opacity: 1, duration: 0.8, ease: "power2.out" });
  }

  // Floating sesame / lettuce particles
  if (!REDUCED_MOTION && particlesWrap) {
    const particleCount = 28;
    for (let i = 0; i < particleCount; i++) {
      const p = document.createElement("div");
      p.className = "particle";
      const size = Math.random() * 4 + 2;
      p.style.width = size + "px";
      p.style.height = size + "px";
      p.style.left = Math.random() * 100 + "%";
      p.style.top = Math.random() * 100 + "%";
      p.style.opacity = Math.random() * 0.6 + 0.2;
      particlesWrap.appendChild(p);

      gsap.to(p, {
        y: "-=120px",
        x: (Math.random() - 0.5) * 60,
        opacity: 0,
        duration: Math.random() * 6 + 4,
        repeat: -1,
        yoyo: true,
        ease: "sine.inOut",
        delay: Math.random() * 5,
      });
    }
  }
}

/* ==========================================================================
   CHAPTER 1 PART B — MAYO FALL
   ========================================================================== */
function initMayoFall() {
  const canvas = document.getElementById("mayo-canvas");
  const hero = document.querySelector(".chapter-hero");
  const heroCopy = document.querySelector(".hero-copy");
  const heroStageWrap = document.querySelector(".hero-stage-wrap");
  const heroFeatures = document.querySelector(".hero-features");

  if (!canvas || !hero) return;

  // Generate frame paths from fNNN.webp pattern (151 frames)
  const frames = generateFramePaths("frames/mayo", 151, 1);
  const pinScreens = IS_MOBILE ? 1.8 : TUNE.mayoPinScreens;

  gsap.set(canvas, { opacity: 0 });

  createSequence({
    canvas,
    frames,
    trigger: hero,
    start: "top top",
    end: () => `+=${Math.round(window.innerHeight * pinScreens)}`,
    scrub: TUNE.layersScrub,
    refreshPriority: 2,
    // Crop strictly to the right-side burger + mayo pour (left mask hides 4.8 Rating in early frames)
    crop: { x: 0.44, y: 0.105, w: 0.55, h: 0.895 },
    onProgress: (p) => {
      // 0–8%: hero resting cleanly, mayo canvas hidden
      if (p < 0.08) {
        gsap.set(canvas, { opacity: 0 });
        if (heroStageWrap) gsap.set(heroStageWrap, { opacity: 1 });
        gsap.set([heroCopy, heroFeatures].filter(Boolean), {
          y: 0,
          opacity: 1,
          filter: "none",
        });
      }
      // 8–25%: mayo canvas fades in over right side as static hero-burger fades out
      else if (p < 0.25) {
        const t = (p - 0.08) / 0.17;
        gsap.set(canvas, { opacity: t });
        if (heroStageWrap) gsap.set(heroStageWrap, { opacity: 1 - t * 0.5 });
        gsap.set([heroCopy, heroFeatures].filter(Boolean), { y: 0, opacity: 1, filter: "none" });
      }
      // 25–75%: mayo pours down, hero copy drifts subtly up and softens
      else if (p < 0.75) {
        const t = (p - 0.25) / 0.50;
        gsap.set(canvas, { opacity: 1 });
        if (heroStageWrap) gsap.set(heroStageWrap, { opacity: 0.5 * (1 - t) });
        if (heroCopy) {
          gsap.set(heroCopy, {
            y: -48 * t,
            opacity: 1 - 0.55 * t,
            filter: `blur(${1.5 * t}px)`,
          });
        }
        if (heroFeatures) {
          gsap.set(heroFeatures, { y: -36 * t, opacity: 1 - 0.65 * t });
        }
      }
      // 75–100%: mayo sequence finishes, hero fades out cleanly into layers
      else {
        const t = (p - 0.75) / 0.25;
        gsap.set(canvas, { opacity: 1 });
        if (heroStageWrap) gsap.set(heroStageWrap, { opacity: 0 });
        if (heroCopy) {
          gsap.set(heroCopy, {
            y: -48 - 20 * t,
            opacity: 0.45 * (1 - t),
            filter: `blur(${1.5 + 2.5 * t}px)`,
          });
        }
        if (heroFeatures) {
          gsap.set(heroFeatures, { y: -36 - 20 * t, opacity: 0.35 * (1 - t) });
        }
      }
    },
  });
}

/* ==========================================================================
   CHAPTER 1 — HERO (END)
   ========================================================================== */

/* ==========================================================================
   FRAME-SEQUENCE ENGINE (reusable)
   ========================================================================== */
function createSequence({
  canvas,
  frames,
  trigger,
  start,
  end,
  onProgress,
  scrub = TUNE.layersScrub,
  crop = { x: 0, y: 0, w: 1, h: 1 },
  refreshPriority = 0,
  blend = false,
  useMobileStep = true,
}) {
  const ctx = canvas.getContext("2d", { alpha: false });
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  const step = IS_MOBILE && useMobileStep ? TUNE.mobileFrameStep : 1;
  const sampledFrames = frames.filter((_, i) => i % step === 0);
  const total = sampledFrames.length;

  const images = new Array(total).fill(null);
  let currentFrameValue = -1;
  let renderId = null;
  let naturalWidth = 0;
  let naturalHeight = 0;

  function resolveImage(index) {
    if (images[index]) return images[index];
    for (let offset = 1; offset < total; offset++) {
      const lower = index - offset;
      const upper = index + offset;
      if (lower >= 0 && images[lower]) return images[lower];
      if (upper < total && images[upper]) return images[upper];
    }
    return null;
  }

  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    const targetW = rect.width || canvas.clientWidth || 800;
    const targetH = rect.height || canvas.clientHeight || 800;

    canvas.width = Math.round(targetW * dpr);
    canvas.height = Math.round(targetH * dpr);
    canvas.style.width = targetW + "px";
    canvas.style.height = targetH + "px";

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (naturalWidth > 0 && naturalHeight > 0) {
      drawFrame(currentFrameValue < 0 ? 0 : currentFrameValue);
    }
  }

  function drawFrame(frameValue) {
    if (frameValue < 0 || total === 0 || naturalWidth <= 0 || naturalHeight <= 0) return;

    const targetW = canvas.width / dpr;
    const targetH = canvas.height / dpr;
    const sx = naturalWidth * crop.x;
    const sy = naturalHeight * crop.y;
    const sw = naturalWidth * crop.w;
    const sh = naturalHeight * crop.h;

    const scale = Math.max(targetW / sw, targetH / sh);
    const drawW = sw * scale;
    const drawH = sh * scale;
    const dx = (targetW - drawW) / 2;
    const dy = (targetH - drawH) / 2;

    if (blend) {
      const low = Math.max(0, Math.min(total - 1, Math.floor(frameValue)));
      const high = Math.max(0, Math.min(total - 1, Math.ceil(frameValue)));
      const frac = frameValue - low;
      const imgLow = resolveImage(low);
      const imgHigh = resolveImage(high);

      if (imgLow) {
        ctx.globalAlpha = 1;
        ctx.drawImage(imgLow, sx, sy, sw, sh, dx, dy, drawW, drawH);
      }
      if (imgHigh && high !== low && frac > 0.01) {
        ctx.globalAlpha = frac;
        ctx.drawImage(imgHigh, sx, sy, sw, sh, dx, dy, drawW, drawH);
      }
      ctx.globalAlpha = 1;
    } else {
      const idx = Math.max(0, Math.min(total - 1, Math.round(frameValue)));
      const img = resolveImage(idx);
      if (img) {
        ctx.drawImage(img, sx, sy, sw, sh, dx, dy, drawW, drawH);
      }
    }
  }

  function render(frameValue) {
    if (Math.abs(frameValue - currentFrameValue) < 0.005) return;
    currentFrameValue = frameValue;
    if (renderId) return;
    renderId = requestAnimationFrame(() => {
      renderId = null;
      drawFrame(currentFrameValue);
    });
  }

  function loadImage(src, index) {
    return new Promise((resolve) => {
      const img = new Image();
      img.decoding = "async";
      img.onload = async () => {
        let readyAsset = img;
        try {
          if (typeof createImageBitmap === "function") {
            readyAsset = await createImageBitmap(img);
          } else if (typeof img.decode === "function") {
            await img.decode();
          }
        } catch {
          readyAsset = img;
        }
        images[index] = readyAsset;
        if (index === 0) {
          naturalWidth = readyAsset.width || img.naturalWidth || img.width;
          naturalHeight = readyAsset.height || img.naturalHeight || img.height;
          resizeCanvas();
        } else if (Math.round(currentFrameValue) === index) {
          drawFrame(currentFrameValue);
        }
        resolve();
      };
      img.onerror = () => {
        console.error(`[Burger King] Failed to load frame: ${src}`);
        resolve();
      };
      img.src = src;
    });
  }

  function loadRemainingInBatches(startIdx, batchSize = 16) {
    let idx = startIdx;
    function nextBatch() {
      if (idx >= total) return;
      const endIdx = Math.min(idx + batchSize, total);
      const batch = [];
      for (let i = idx; i < endIdx; i++) {
        batch.push(loadImage(sampledFrames[i], i));
      }
      idx = endIdx;
      Promise.all(batch).then(() => {
        setTimeout(nextBatch, 16);
      });
    }
    nextBatch();
  }

  // Preload frame 0 immediately, then first N frames, then pre-decode all remaining frames smoothly
  const preloadCount = Math.min(TUNE.preloadFrameCount, total);
  loadImage(sampledFrames[0], 0).then(() => {
    ScrollTrigger.refresh();
    const preloadPromises = [];
    for (let i = 1; i < preloadCount; i++) {
      preloadPromises.push(loadImage(sampledFrames[i], i));
    }
    Promise.all(preloadPromises).then(() => {
      if (preloadCount < total) {
        loadRemainingInBatches(preloadCount, 16);
      }
    });
  });

  window.addEventListener("resize", resizeCanvas);

  // GSAP-driven scroll animation with ScrollTrigger (pin + scrub)
  const tween = gsap.to({}, {
    duration: 1,
    ease: "none",
    paused: true,
    scrollTrigger: {
      trigger: trigger,
      start: start,
      end: end,
      pin: true,
      scrub: scrub,
      anticipatePin: 1,
      refreshPriority,
      onUpdate: (self) => {
        const p = self.progress;
        const frameValue = blend ? p * (total - 1) : Math.round(p * (total - 1));
        render(frameValue);
        if (onProgress) onProgress(p);
      },
    },
  });

  return {
    total,
    scrollTrigger: tween.scrollTrigger,
    setProgress: (p) => {
      const frameValue = blend ? p * (total - 1) : Math.round(p * (total - 1));
      render(frameValue);
      if (onProgress) onProgress(p);
    },
    resize: resizeCanvas,
  };
}

/* ==========================================================================
   CHAPTER 2 START — BURGER SPLIT
   ========================================================================== */
function initLayersSplit() {
  const canvas = document.getElementById("layers-canvas");
  if (!canvas) return;

  // Generate frame paths from fNNN.webp pattern (240 frames)
  const frames = generateFramePaths(TUNE.layersFolder, 240, 1);
  const pinScreens = IS_MOBILE ? 1.5 : TUNE.layersPinScreens;

  const section = document.getElementById("layers");
  const progressFillHoriz = document.querySelector(".layers-progress-fill-horiz");

  gsap.set(canvas, { scale: 1, opacity: 1 });

  createSequence({
    canvas,
    frames,
    trigger: section,
    start: "top top",
    end: () => `+=${Math.round(window.innerHeight * pinScreens)}`,
    scrub: TUNE.layersScrub,
    refreshPriority: 1,
    crop: { x: 0, y: 0, w: 1, h: 1 },
    onProgress: (p) => {
      if (progressFillHoriz) {
        progressFillHoriz.style.width = `${p * 100}%`;
      }
    },
  });

  if (progressFillHoriz) progressFillHoriz.style.width = "0%";
}

/* ==========================================================================
   CHAPTER 3 — FIRE / THE SEAR (40 FRAMES WITH CROSSFADE BLEND)
   ========================================================================== */
function initFireSear() {
  const canvas = document.getElementById("fire-canvas");
  const section = document.getElementById("sear");
  if (!canvas || !section) return;

  const frames = generateFramePaths(TUNE.fireFolder, 40, 1);
  const pinScreens = IS_MOBILE ? 1.2 : TUNE.firePinScreens;
  const progressFill = document.querySelector(".fire-progress-fill");

  createSequence({
    canvas,
    frames,
    trigger: section,
    start: "top top",
    end: () => `+=${Math.round(window.innerHeight * pinScreens)}`,
    scrub: TUNE.layersScrub,
    refreshPriority: 0,
    crop: { x: 0, y: 0, w: 1, h: 1 },
    blend: true,
    useMobileStep: false,
    onProgress: (p) => {
      if (progressFill) {
        progressFill.style.width = `${p * 100}%`;
      }
    },
  });

  if (progressFill) progressFill.style.width = "0%";
}

/* ==========================================================================
   CHAPTER 3B — BIG BENT MARQUEE (OPPOSING ROWS + SCROLL VELOCITY BOOST)
   ========================================================================== */
function initBigMarquee() {
  const section = document.getElementById("marquee");
  if (!section || REDUCED_MOTION) return;

  const row1 = section.querySelector(".marquee-row-1");
  const row2 = section.querySelector(".marquee-row-2");
  if (!row1 || !row2) return;

  const g1 = row1.querySelector(".marquee-group");
  const g2 = row2.querySelector(".marquee-group");
  if (!g1 || !g2) return;

  let w1 = g1.getBoundingClientRect().width || 1200;
  let w2 = g2.getBoundingClientRect().width || 1200;

  const updateWidths = () => {
    w1 = g1.getBoundingClientRect().width || 1200;
    w2 = g2.getBoundingClientRect().width || 1200;
  };
  window.addEventListener("resize", updateWidths, { passive: true });
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(updateWidths);
  }

  let x1 = 0;
  let x2 = -w2;
  let lastScrollY = window.scrollY;
  let scrollBoost = 0;
  let lastTime = performance.now();

  window.addEventListener(
    "scroll",
    () => {
      const curr = window.scrollY;
      const delta = Math.abs(curr - lastScrollY);
      lastScrollY = curr;
      scrollBoost = Math.min(scrollBoost + delta * 1.4, 520);
    },
    { passive: true }
  );

  function tick(now) {
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;

    // Decay scroll boost smoothly back to 0
    scrollBoost *= Math.exp(-5.5 * dt);
    const speed = 88 + scrollBoost;

    x1 -= speed * dt;
    if (x1 <= -w1) x1 += w1;

    x2 += speed * 0.9 * dt;
    if (x2 >= 0) x2 -= w2;

    row1.style.transform = `translate3d(${x1.toFixed(1)}px, 0, 0)`;
    row2.style.transform = `translate3d(${x2.toFixed(1)}px, 0, 0)`;

    requestAnimationFrame(tick);
  }

  requestAnimationFrame(tick);
}
/* ==========================================================================
   CHAPTER 2 END
   ========================================================================== */

/* STATS START */
const STATS = [
  { from: 0, value: 4.8,   decimals: 1, separator: ",", prefix: "", suffix: "★", duration: 2.5, mode: "roll", trigger: "view", label: "Google Rating" },
  { from: 0, value: 10000, decimals: 0, separator: ",", prefix: "", suffix: "+", duration: 2.5, mode: "roll", trigger: "view", label: "Happy Customers" },
  { from: 0, value: 80,    decimals: 0, separator: ",", prefix: "", suffix: "+", duration: 2.5, mode: "roll", trigger: "view", label: "Dishes on the Menu" },
  { from: 0, value: 26,    decimals: 0, separator: ",", prefix: "", suffix: "",  duration: 2.5, mode: "roll", trigger: "view", label: "Years in Business" },
];

function formatStatNumber(val, decimals, separator = ",") {
  const fixed = Number(val).toFixed(decimals);
  const [intPart, decPart] = fixed.split(".");
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, separator);
  return decPart !== undefined ? `${grouped}.${decPart}` : grouped;
}

function buildRollDigitsHtml(formattedStr, reducedMotion) {
  let digitOrder = 0;
  return Array.from(formattedStr)
    .map((ch) => {
      if (!/\d/.test(ch)) {
        return `<span class="roll-sep">${ch}</span>`;
      }
      const target = Number(ch);
      if (reducedMotion) {
        return `<span class="roll-window"><span class="roll-cell">${target}</span></span>`;
      }
      const turns = 1 + digitOrder;
      digitOrder++;
      const cells = [];
      for (let t = 0; t < turns; t++) {
        for (let d = 0; d <= 9; d++) {
          cells.push(`<span class="roll-cell">${d}</span>`);
        }
      }
      for (let d = 0; d <= target; d++) {
        cells.push(`<span class="roll-cell">${d}</span>`);
      }
      const totalItems = cells.length;
      const targetYPercent = -((totalItems - 1) / totalItems) * 100;
      return `<span class="roll-window"><span class="roll-strip" data-target-y="${targetYPercent}" data-digit-order="${digitOrder - 1}">${cells.join("")}</span></span>`;
    })
    .join("");
}

function initStatsCounter() {
  const section = document.getElementById("stats");
  const grid = document.getElementById("stats-grid");
  if (!section || !grid) return;

  grid.innerHTML = STATS.map((stat, i) => {
    const sep = stat.separator ?? ",";
    const finalFormatted = formatStatNumber(stat.value, stat.decimals, sep);
    const rollHtml = buildRollDigitsHtml(finalFormatted, REDUCED_MOTION);
    const isStar = stat.suffix === "★";
    const suffixHtml = stat.suffix
      ? `<span class="stat-suffix${isStar ? " stat-suffix-star" : ""}">${stat.suffix}</span>`
      : "";
    const showDividerV = i < STATS.length - 1;
    const showDividerH = i < 2;

    return `
      <div class="stat-col" data-stat-index="${i}">
        <span class="sr-only">${stat.prefix}${finalFormatted}${stat.suffix} ${stat.label}</span>
        <div class="stat-number-row" aria-hidden="true">
          ${stat.prefix ? `<span class="stat-prefix">${stat.prefix}</span>` : ""}
          <span class="stat-number-wrap">
            <span class="stat-number-sizer">${finalFormatted}</span>
            <span class="stat-number-val">${rollHtml}</span>
          </span>
          ${suffixHtml}
        </div>
        <div class="stat-label" aria-hidden="true">${stat.label}</div>
        ${showDividerV ? '<span class="stat-divider" aria-hidden="true"></span>' : ""}
        ${showDividerH ? '<span class="stat-divider-h" aria-hidden="true"></span>' : ""}
      </div>
    `;
  }).join("");

  const cols = grid.querySelectorAll(".stat-col");
  const dividersV = grid.querySelectorAll(".stat-divider");
  const dividersH = grid.querySelectorAll(".stat-divider-h");

  if (REDUCED_MOTION) {
    gsap.set(cols, { opacity: 1, y: 0 });
    gsap.set(dividersV, { scaleY: 1 });
    gsap.set(dividersH, { scaleX: 1 });
    ScrollTrigger.sort();
    ScrollTrigger.refresh();
    return;
  }

  gsap.set(cols, { opacity: 0, y: 30 });
  gsap.set(dividersV, { scaleY: 0 });
  gsap.set(dividersH, { scaleX: 0 });
  gsap.set(grid.querySelectorAll(".roll-strip"), { yPercent: 0 });

  ScrollTrigger.create({
    trigger: section,
    start: "top 75%",
    once: true,
    onEnter: () => {
      gsap.to(dividersV, {
        scaleY: 1,
        duration: 0.8,
        stagger: 0.15,
        ease: "power2.out",
      });
      gsap.to(dividersH, {
        scaleX: 1,
        duration: 0.8,
        stagger: 0.15,
        ease: "power2.out",
      });

      cols.forEach((col, i) => {
        const stat = STATS[i];
        const strips = col.querySelectorAll(".roll-strip");
        const starEl = col.querySelector(".stat-suffix-star");
        const colDelay = i * 0.15;
        const duration = stat.duration || 2.5;

        gsap.to(col, {
          opacity: 1,
          y: 0,
          duration: 0.7,
          delay: colDelay,
          ease: "power2.out",
        });

        strips.forEach((strip, sIdx) => {
          const targetY = Number(strip.dataset.targetY || 0);
          const isLastStrip = sIdx === strips.length - 1;
          gsap.to(strip, {
            yPercent: targetY,
            duration,
            delay: colDelay + sIdx * 0.08,
            ease: "power3.out",
            onComplete: () => {
              gsap.set(strip, { yPercent: targetY });
              if (isLastStrip && starEl) {
                gsap.fromTo(
                  starEl,
                  { scale: 1 },
                  { scale: 1.25, duration: 0.18, yoyo: true, repeat: 1, ease: "power2.out" }
                );
              }
            },
          });
        });
      });
    },
  });

  ScrollTrigger.sort();
  ScrollTrigger.refresh();
}
/* STATS END */

/* ==========================================================================
   CHAPTER 6 — FINAL PAGE SCALE-IN
   ========================================================================== */
function initFinalPage() {
  const section = document.getElementById("visit");
  const bgImg = document.getElementById("final-bg-img");
  if (!section || !bgImg || REDUCED_MOTION) return;

  gsap.fromTo(
    bgImg,
    { scale: 1.14 },
    {
      scale: 1.0,
      ease: "none",
      scrollTrigger: {
        trigger: section,
        start: "top bottom",
        end: "bottom bottom",
        scrub: 0.25,
        refreshPriority: -2,
      },
    }
  );
}
