/* ============================================================
   Costa Power — Main JavaScript v13.4
   Mobile nav, header scroll, product filters + search,
   lazy backgrounds, scroll reveal, back-to-top,
   scroll progress, form validation, quote checkboxes,
   accessibility
   ============================================================ */

"use strict";

document.addEventListener("DOMContentLoaded", () => {
  initCookieConsent();
  initMobileMenu();
  initDesktopDropdowns();
  initProductImageGallery();
  initHeaderScroll();
  initProductFiltering();
  initLazyBackgrounds();
  initRevealOnScroll();
  initBackToTop();
  initScrollProgress();
  initQuoteCheckboxes();
  initFormValidation();
});

/* ============================================================
   1. COOKIE CONSENT
   ============================================================ */
function initCookieConsent() {
  const banner = document.getElementById("cookie-consent");
  const accept = document.getElementById("cookie-accept");
  const CONSENT_KEY = "axflo_cookie_consent";
  if (!banner || !accept) return;

  if (localStorage.getItem(CONSENT_KEY) !== "accepted") {
    banner.hidden = false;
  }

  accept.addEventListener("click", () => {
    localStorage.setItem(CONSENT_KEY, "accepted");
    banner.hidden = true;
  });
}

/* ============================================================
   2. MOBILE MENU
   ============================================================ */
function initMobileMenu() {
  const nav       = document.getElementById("main-nav");
  const toggle    = document.getElementById("nav-toggle");
  const header    = document.getElementById("site-header");
  if (!nav || !toggle) return;

  function openMenu() {
    nav.classList.add("nav-visible");
    toggle.classList.add("active");
    toggle.setAttribute("aria-expanded", "true");
    document.body.classList.add("noscroll");
    // Move focus into nav for keyboard users
    const firstLink = nav.querySelector("a, button");
    if (firstLink) firstLink.focus();
  }

  function closeMenu() {
    nav.classList.remove("nav-visible");
    toggle.classList.remove("active");
    toggle.setAttribute("aria-expanded", "false");
    document.body.classList.remove("noscroll");
  }

  toggle.addEventListener("click", () => {
    if (nav.classList.contains("nav-visible")) {
      closeMenu();
    } else {
      openMenu();
    }
  });

  // Close when a nav link is clicked
  nav.querySelectorAll("a").forEach(link => {
    link.addEventListener("click", closeMenu);
  });

  // Close on Escape key
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && nav.classList.contains("nav-visible")) {
      closeMenu();
      toggle.focus();
    }
  });

  // Close when clicking outside the nav on mobile
  document.addEventListener("click", e => {
    if (
      nav.classList.contains("nav-visible") &&
      !nav.contains(e.target) &&
      !toggle.contains(e.target)
    ) {
      closeMenu();
    }
  });
}

function initDesktopDropdowns() {
  const nav = document.getElementById("main-nav");
  if (!nav) return;

  const desktopHover = window.matchMedia("(min-width: 1361px) and (hover: hover) and (pointer: fine)");
  const dropdowns = nav.querySelectorAll(".nav-dropdown");
  const closeDelay = 260;
  let closeTimer;

  function clearCloseTimer() {
    window.clearTimeout(closeTimer);
  }

  function closeOthers(current) {
    dropdowns.forEach(dropdown => {
      if (dropdown !== current) {
        dropdown.open = false;
        dropdown.classList.remove("mega-menu-align-left", "mega-menu-align-right");
      }
    });
  }

  function positionMenu(dropdown) {
    if (!desktopHover.matches || !dropdown.open) return;
    const menu = dropdown.querySelector(".mega-menu");
    if (!menu) return;

    dropdown.classList.remove("mega-menu-align-left", "mega-menu-align-right");
    const bounds = menu.getBoundingClientRect();
    if (bounds.left < 16) {
      dropdown.classList.add("mega-menu-align-left");
    } else if (bounds.right > window.innerWidth - 16) {
      dropdown.classList.add("mega-menu-align-right");
    }
  }

  function openDropdown(dropdown) {
    clearCloseTimer();
    closeOthers(dropdown);
    dropdown.open = true;
    window.requestAnimationFrame(() => positionMenu(dropdown));
  }

  function closeDropdown(dropdown) {
    dropdown.open = false;
    dropdown.classList.remove("mega-menu-align-left", "mega-menu-align-right");
  }

  function syncDropdownBehavior() {
    clearCloseTimer();
    dropdowns.forEach(dropdown => {
      closeDropdown(dropdown);
    });
  }

  syncDropdownBehavior();
  desktopHover.addEventListener("change", syncDropdownBehavior);

  dropdowns.forEach(dropdown => {
    dropdown.addEventListener("toggle", () => {
      if (dropdown.open) {
        closeOthers(dropdown);
        window.requestAnimationFrame(() => positionMenu(dropdown));
      } else {
        dropdown.classList.remove("mega-menu-align-left", "mega-menu-align-right");
      }
    });

    const summary = dropdown.querySelector("summary");
    summary.addEventListener("click", event => {
      if (desktopHover.matches) {
        event.preventDefault();
        openDropdown(dropdown);
      }
    });

    dropdown.addEventListener("pointerenter", event => {
      if (desktopHover.matches && event.pointerType === "mouse") {
        openDropdown(dropdown);
      }
    });

    dropdown.addEventListener("pointerleave", event => {
      if (desktopHover.matches && event.pointerType === "mouse") {
        clearCloseTimer();
        closeTimer = window.setTimeout(() => {
          if (!dropdown.contains(document.activeElement) && !dropdown.matches(":hover")) {
            closeDropdown(dropdown);
          }
        }, closeDelay);
      }
    });

    dropdown.addEventListener("focusin", () => {
      if (desktopHover.matches) {
        openDropdown(dropdown);
      }
    });

    dropdown.addEventListener("focusout", event => {
      if (desktopHover.matches && !dropdown.contains(event.relatedTarget)) {
        clearCloseTimer();
        closeTimer = window.setTimeout(() => {
          if (!dropdown.contains(document.activeElement) && !dropdown.matches(":hover")) {
            closeDropdown(dropdown);
          }
        }, closeDelay);
      }
    });

    dropdown.addEventListener("keydown", event => {
      if (event.key === "Escape" && dropdown.open) {
        event.preventDefault();
        closeDropdown(dropdown);
        summary.focus();
      }
    });
  });
}

function initProductImageGallery() {
  const mainImage = document.getElementById("product-main-image");
  const thumbnails = document.querySelectorAll(".product-image-gallery-thumb");
  if (!mainImage || !thumbnails.length) return;

  thumbnails.forEach(button => {
    button.addEventListener("click", () => {
      mainImage.src = button.dataset.galleryImage;
      mainImage.alt = button.dataset.galleryAlt;
      thumbnails.forEach(thumb => {
        thumb.setAttribute("aria-pressed", thumb === button ? "true" : "false");
      });
    });
  });
}

/* ============================================================
   3. HEADER SCROLL BEHAVIOUR
   ============================================================ */
function initHeaderScroll() {
  const header = document.querySelector(".site-header-transparent");
  if (!header) return;

  let ticking = false;

  function update() {
    const scrolled = window.scrollY > 48;
    header.classList.toggle("header-scrolled", scrolled);
    ticking = false;
  }

  window.addEventListener("scroll", () => {
    if (!ticking) {
      requestAnimationFrame(update);
      ticking = true;
    }
  }, { passive: true });

  update(); // run once on load
}

/* ============================================================
   4. PRODUCT FILTERING + LIVE SEARCH
   ============================================================ */
function initProductFiltering() {
  const filterContainer = document.querySelector(".filter-container");
  const productGrid     = document.getElementById("product-grid");
  const noResults       = document.getElementById("no-results-message");
  const countEl         = document.getElementById("product-count");
  const searchInput     = document.getElementById("product-search");
  const brandSelect     = document.getElementById("brand-filter");
  const resetBtn        = document.getElementById("catalog-reset-btn");
  const emptyResetBtn   = document.getElementById("catalog-empty-reset");

  if (!filterContainer || !productGrid) return;

  const filterBtns  = filterContainer.querySelectorAll(".filter-btn");
  const cards       = Array.from(productGrid.querySelectorAll(".product-card"));
  if (!cards.length) return;

  let activeFilter = "all";
  let activeBrand  = "all";
  let searchTerm   = "";

  // Activate filter from URL param on load (only when matching button exists)
  const urlParams = new URLSearchParams(window.location.search);
  const urlCategory = urlParams.get("category");
  if (urlCategory) {
    const candidate = urlCategory.toLowerCase();
    const matchingBtn = Array.from(filterBtns).find(b => b.getAttribute("data-filter") === candidate);
    if (matchingBtn) {
      activeFilter = candidate;
      filterBtns.forEach(btn => {
        const match = btn === matchingBtn;
        btn.classList.toggle("active", match);
        btn.setAttribute("aria-pressed", match ? "true" : "false");
      });
    }
  }
  const urlBrand = urlParams.get("brand");
  if (urlBrand && brandSelect) {
    const candidate = urlBrand.toLowerCase();
    if (Array.from(brandSelect.options).some(o => o.value === candidate)) {
      activeBrand = candidate;
      brandSelect.value = candidate;
    }
  }

  function applyFilters() {
    let visible = 0;

    cards.forEach((card) => {
      const cat   = (card.getAttribute("data-category") || "").toLowerCase();
      const brand = (card.getAttribute("data-brand") || "").toLowerCase();
      const name  = (card.getAttribute("data-name") || "").toLowerCase();
      const desc  = (card.getAttribute("data-desc") || "").toLowerCase();

      const categoryMatch = activeFilter === "all" || cat === activeFilter;
      const brandMatch    = activeBrand === "all" || brand === activeBrand;
      const searchMatch   = !searchTerm ||
        name.includes(searchTerm) ||
        desc.includes(searchTerm) ||
        brand.includes(searchTerm) ||
        cat.includes(searchTerm);

      const show = categoryMatch && brandMatch && searchMatch;
      card.style.display = show ? "" : "none";
      if (show) {
        visible++;
      }
    });

    if (noResults) {
      noResults.style.display = visible === 0 ? "block" : "none";
    }

    if (countEl) {
      const total = cards.length;
      countEl.textContent = visible === total
        ? `Showing all ${total} products`
        : `Showing ${visible} of ${total} products`;
    }

    const hasFilters = activeFilter !== "all" || activeBrand !== "all" || Boolean(searchTerm);
    if (resetBtn) resetBtn.hidden = !hasFilters;
  }

  function resetFilters() {
    activeFilter = "all";
    activeBrand = "all";
    searchTerm = "";
    if (searchInput) searchInput.value = "";
    if (brandSelect) brandSelect.value = "all";
    filterBtns.forEach(btn => {
      const match = btn.getAttribute("data-filter") === "all";
      btn.classList.toggle("active", match);
      btn.setAttribute("aria-pressed", match ? "true" : "false");
    });
    applyFilters();
  }

  // Filter button clicks
  filterBtns.forEach(btn => {
    btn.addEventListener("click", () => {
      activeFilter = btn.getAttribute("data-filter");
      filterBtns.forEach(b => {
        b.classList.toggle("active", b === btn);
        b.setAttribute("aria-pressed", b === btn ? "true" : "false");
      });
      applyFilters();
    });
  });

  // Brand select filter
  if (brandSelect) {
    brandSelect.addEventListener("change", () => {
      activeBrand = brandSelect.value.toLowerCase();
      applyFilters();
    });
  }

  // Reset buttons
  if (resetBtn) resetBtn.addEventListener("click", resetFilters);
  if (emptyResetBtn) emptyResetBtn.addEventListener("click", resetFilters);

  // Search input
  if (searchInput) {
    let debounceTimer;
    searchInput.addEventListener("input", () => {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        searchTerm = searchInput.value.trim().toLowerCase();
        applyFilters();
      }, 150);
    });

    // Clear search on Escape
    searchInput.addEventListener("keydown", e => {
      if (e.key === "Escape") {
        searchInput.value = "";
        searchTerm = "";
        applyFilters();
      }
    });
  }

  // Run on load (handles URL param)
  applyFilters();
}

/* ============================================================
   5. LAZY BACKGROUND IMAGES
   ============================================================ */
function initLazyBackgrounds() {
  const elements = document.querySelectorAll("[data-bg]");
  if (!elements.length) return;

  // Detect WebP support
  const supportsWebP = (() => {
    try {
      const canvas = document.createElement("canvas");
      if (!canvas.getContext) return false;
      return canvas.toDataURL("image/webp").startsWith("data:image/webp");
    } catch (_) {
      return false;
    }
  })();

  function resolveUrl(el) {
    const webp     = el.getAttribute("data-bg");
    const fallback = el.getAttribute("data-bg-fallback");
    return supportsWebP ? (webp || fallback) : (fallback || webp);
  }

  function loadBg(el) {
    const url = resolveUrl(el);
    if (url) {
      el.style.backgroundImage = `url('${url}')`;
      el.removeAttribute("data-bg");
      el.removeAttribute("data-bg-fallback");
      el.removeAttribute("data-bg-eager");
    }
  }

  // Load eager elements immediately
  elements.forEach(el => {
    if (el.getAttribute("data-bg-eager") === "true") loadBg(el);
  });

  // Lazy-load the rest via IntersectionObserver
  if ("IntersectionObserver" in window) {
    const bgObserver = new IntersectionObserver((entries, obs) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          loadBg(entry.target);
          obs.unobserve(entry.target);
        }
      });
    }, { rootMargin: "300px 0px", threshold: 0 });

    document.querySelectorAll("[data-bg]").forEach(el => bgObserver.observe(el));
  } else {
    // Fallback: load all immediately
    document.querySelectorAll("[data-bg]").forEach(el => loadBg(el));
  }
}

/* ============================================================
   6. SCROLL REVEAL
   ============================================================ */
function initRevealOnScroll() {
  // Respect reduced-motion preference
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const selectors = [
    ".hero-copy", ".battery-hero-visual",
    ".product-card", ".feature-card", ".key-feature-card",
    ".battery-application-card", ".battery-guide-grid article", ".battery-faq-grid article",
    ".battery-use-grid a", ".section-head", ".category-chip",
    ".contact-item", ".footer-section",
  ];

  const elements = document.querySelectorAll(selectors.join(", "));
  if (!elements.length || !("IntersectionObserver" in window)) return;

  const observer = new IntersectionObserver((entries, obs) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add("visible");
        obs.unobserve(entry.target);
      }
    });
  }, { threshold: 0.07, rootMargin: "0px 0px -40px 0px" });

  elements.forEach(el => {
    el.classList.add("reveal");
    observer.observe(el);
  });
}

/* ============================================================
   7. BACK TO TOP
   ============================================================ */
function initBackToTop() {
  const btn = document.getElementById("back-to-top");
  if (!btn) return;

  let ticking = false;
  window.addEventListener("scroll", () => {
    if (!ticking) {
      requestAnimationFrame(() => {
        btn.classList.toggle("visible", window.scrollY > 500);
        ticking = false;
      });
      ticking = true;
    }
  }, { passive: true });

  btn.addEventListener("click", () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
    // Move focus to top of page for keyboard users
    const skipLink = document.getElementById("main-content") || document.body;
    skipLink.focus({ preventScroll: true });
  });
}

/* ============================================================
   8. SCROLL PROGRESS BAR
   ============================================================ */
function initScrollProgress() {
  const indicator = document.createElement("div");
  indicator.className = "scroll-indicator";
  indicator.innerHTML = '<div class="scroll-progress" role="progressbar" aria-hidden="true"></div>';
  document.body.prepend(indicator);

  const bar = indicator.querySelector(".scroll-progress");
  let ticking = false;

  window.addEventListener("scroll", () => {
    if (!ticking) {
      requestAnimationFrame(() => {
        const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
        const pct = maxScroll > 0 ? Math.min((window.scrollY / maxScroll) * 100, 100) : 0;
        bar.style.width = pct + "%";
        ticking = false;
      });
      ticking = true;
    }
  }, { passive: true });
}

/* ============================================================
   9. QUOTE FORM CHECKBOX VISUAL STATE
   ============================================================ */
function initQuoteCheckboxes() {
  document.querySelectorAll(".product-check-item").forEach(item => {
    const cb = item.querySelector('input[type="checkbox"]');
    if (!cb) return;

    // Sync initial state (e.g. from URL param)
    item.classList.toggle("checked", cb.checked);

    item.addEventListener("click", e => {
      if (e.target === cb) return; // native input handles its own click
      cb.checked = !cb.checked;
      item.classList.toggle("checked", cb.checked);
    });

    cb.addEventListener("change", () => {
      item.classList.toggle("checked", cb.checked);
    });
  });
}

/* ============================================================
   10. FORM VALIDATION (contact + quote forms)
   ============================================================ */
function initFormValidation() {
  // ---- Contact form ----
  const contactForm = document.getElementById("contact-form");
  if (contactForm) {
    setupFormValidation(contactForm, {
      name:    { required: true, label: "Name" },
      email:   { required: true, type: "email", label: "Email" },
      phone:   { required: false, type: "tel", label: "Phone" },
      message: { required: true, label: "Message" },
    });
  }

  // ---- Quote form ----
  const quoteForm = document.getElementById("quote-form");
  if (quoteForm) {
    setupFormValidation(quoteForm, {
      name:    { required: true, label: "Name" },
      company: { required: true, label: "Company" },
      email:   { required: true, type: "email", label: "Email" },
      phone:   { required: true, type: "tel", label: "Phone" },
      city:    { required: true, label: "City" },
      details: { required: true, label: "Enquiry details" },
    });

    // Additional: at least one product OR details filled
    quoteForm.addEventListener("submit", e => {
      const checked = quoteForm.querySelectorAll('input[name="products"]:checked');
      const details = quoteForm.querySelector("#details");
      if (checked.length === 0 && details && !details.value.trim()) {
        e.preventDefault();
        showFormError(
          details.closest(".form-group") || details,
          "Please select at least one product or describe your requirements."
        );
        details.focus();
        return false;
      }
      // Privacy consent
      const consent = quoteForm.querySelector("#privacy-consent");
      if (consent && !consent.checked) {
        e.preventDefault();
        consent.focus();
        return false;
      }
    });
  }
}

function setupFormValidation(form, rules) {
  const inputs = form.querySelectorAll("input, textarea, select");

  // Real-time blur validation
  inputs.forEach(input => {
    input.addEventListener("blur", () => validateInput(input, rules));
    input.addEventListener("input", () => {
      if (input.closest(".form-group")?.classList.contains("error")) {
        validateInput(input, rules);
      }
    });
  });

  // Full validation on submit
  form.addEventListener("submit", e => {
    let firstError = null;
    inputs.forEach(input => {
      const valid = validateInput(input, rules);
      if (!valid && !firstError) firstError = input;
    });
    if (firstError) {
      e.preventDefault();
      firstError.focus();
    } else {
      // Loading state
      const submitBtn = form.querySelector('[type="submit"]');
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = "Sending…";
      }
    }
  });
}

function validateInput(input, rules) {
  const name = input.name;
  const rule = rules[name];
  if (!rule) return true;

  const fg  = input.closest(".form-group");
  const val = input.value.trim();

  clearFieldError(fg);

  if (rule.required && !val) {
    showFormError(fg, `${rule.label} is required.`);
    return false;
  }

  if (rule.type === "email" && val) {
    const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRe.test(val)) {
      showFormError(fg, "Please enter a valid email address.");
      return false;
    }
  }

  if (rule.type === "tel" && val) {
    const telRe = /^[\+]?[\d\s\-\(\)]{7,}$/;
    if (!telRe.test(val)) {
      showFormError(fg, "Please enter a valid phone number.");
      return false;
    }
  }

  return true;
}

function showFormError(fg, message) {
  if (!fg) return;
  fg.classList.add("error");
  // Remove existing error msg if any
  fg.querySelectorAll(".error-message").forEach(el => el.remove());
  const err = document.createElement("p");
  err.className = "error-message";
  err.setAttribute("role", "alert");
  err.textContent = message;
  fg.appendChild(err);
}

function clearFieldError(fg) {
  if (!fg) return;
  fg.classList.remove("error");
  fg.querySelectorAll(".error-message").forEach(el => el.remove());
}
