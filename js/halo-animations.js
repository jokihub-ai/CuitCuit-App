/**
 * HaloChat / Cuit Cuit — Smooth JavaScript Animation Engine
 * Mengatur splash screen, loading screen, loading konfirmasi, efek ripple tombol,
 * animasi masuk pesan/feed/modal, dan efek halus di semua menu (Chat, Grup, Halaman, Call).
 */
;(function () {
  if (typeof window === 'undefined' || window.__HALO_ANIM_INIT__) return
  window.__HALO_ANIM_INIT__ = true

  const REDUCED_MOTION =
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches

  function ensureEl(id, className, html) {
    let el = document.getElementById(id)
    if (!el) {
      el = document.createElement('div')
      el.id = id
      el.className = className
      el.innerHTML = html
      document.body.appendChild(el)
    }
    return el
  }

  /* ==================== 1. SPLASH SCREEN ==================== */
  function runSplashScreen() {
    if (REDUCED_MOTION) return
    try {
      if (window.sessionStorage.getItem('halo-splash-shown') === '1') return
      window.sessionStorage.setItem('halo-splash-shown', '1')
    } catch {
      // Ignore storage errors
    }

    const splash = ensureEl(
      'halo-splash-screen',
      'halo-splash',
      '<div class="halo-splash-card">' +
        '<div class="halo-splash-orb"></div>' +
        '<div class="halo-splash-logo"><img src="/celoteh-logo.png" alt="Cuit Cuit" /></div>' +
        '<div class="halo-splash-title">Cuit Cuit</div>' +
        '<div class="halo-splash-sub">Pesan pribadi, terasa lebih dekat</div>' +
        '<div class="halo-splash-bar"><span></span></div>' +
        '</div>',
    )

    requestAnimationFrame(function () {
      splash.classList.add('is-visible')
    })

    const dismiss = function () {
      splash.classList.add('is-leaving')
      window.setTimeout(function () {
        splash.remove()
      }, 480)
    }

    window.setTimeout(dismiss, 1150)
  }

  /* ==================== 2. LOADING SCREEN ==================== */
  function showLoading(message) {
    const label = message || 'Memuat…'
    const overlay = ensureEl(
      'halo-loading-overlay',
      'halo-loading-overlay',
      '<div class="halo-loading-box">' +
        '<div class="halo-spinner"></div>' +
        '<span class="halo-loading-text"></span>' +
        '</div>',
    )
    const textEl = overlay.querySelector('.halo-loading-text')
    if (textEl) textEl.textContent = label
    requestAnimationFrame(function () {
      overlay.classList.add('is-open')
    })
  }

  function hideLoading() {
    const overlay = document.getElementById('halo-loading-overlay')
    if (!overlay) return
    overlay.classList.remove('is-open')
    window.setTimeout(function () {
      if (!overlay.classList.contains('is-open')) overlay.remove()
    }, 280)
  }

  /* ==================== 3. LOADING KONFIRMASI & TOAST ==================== */
  function showConfirm(options) {
    return new Promise(function (resolve) {
      const opts = options || {}
      const title = opts.title || 'Konfirmasi'
      const message = opts.message || 'Apakah Anda yakin ingin melanjutkan?'
      const confirmText = opts.confirmText || 'Ya, lanjutkan'
      const cancelText = opts.cancelText || 'Batal'
      const danger = Boolean(opts.danger)

      const existing = document.getElementById('halo-confirm-overlay')
      if (existing) existing.remove()

      const overlay = document.createElement('div')
      overlay.id = 'halo-confirm-overlay'
      overlay.className = 'halo-confirm-overlay'
      overlay.innerHTML =
        '<div class="halo-confirm-card" role="dialog" aria-modal="true">' +
        '<h3 class="halo-confirm-title"></h3>' +
        '<p class="halo-confirm-message"></p>' +
        '<div class="halo-confirm-actions">' +
        '<button type="button" class="halo-confirm-btn is-cancel"></button>' +
        '<button type="button" class="halo-confirm-btn is-ok' + (danger ? ' is-danger' : '') + '"></button>' +
        '</div>' +
        '</div>'

      overlay.querySelector('.halo-confirm-title').textContent = title
      overlay.querySelector('.halo-confirm-message').textContent = message
      const cancelBtn = overlay.querySelector('.is-cancel')
      const okBtn = overlay.querySelector('.is-ok')
      cancelBtn.textContent = cancelText
      okBtn.textContent = confirmText

      function close(result) {
        overlay.classList.remove('is-open')
        window.setTimeout(function () {
          overlay.remove()
          resolve(result)
        }, 220)
      }

      cancelBtn.addEventListener('click', function () { close(false) })
      okBtn.addEventListener('click', function () {
        okBtn.classList.add('is-busy')
        okBtn.innerHTML = '<span class="halo-btn-spinner"></span> Memproses…'
        window.setTimeout(function () { close(true) }, 160)
      })
      overlay.addEventListener('click', function (e) {
        if (e.target === overlay) close(false)
      })

      document.body.appendChild(overlay)
      requestAnimationFrame(function () {
        overlay.classList.add('is-open')
      })
    })
  }

  function showToast(message, type) {
    const kind = type || 'info'
    let stack = document.getElementById('halo-toast-stack')
    if (!stack) {
      stack = document.createElement('div')
      stack.id = 'halo-toast-stack'
      stack.className = 'halo-toast-stack'
      document.body.appendChild(stack)
    }

    const toast = document.createElement('div')
    toast.className = 'halo-toast is-' + kind
    toast.textContent = message
    stack.appendChild(toast)

    requestAnimationFrame(function () {
      toast.classList.add('is-open')
    })

    window.setTimeout(function () {
      toast.classList.remove('is-open')
      window.setTimeout(function () { toast.remove() }, 300)
    }, 3200)
  }

  /* ==================== 4. SMOOTH RIPPLE CLICK ==================== */
  function bindRippleEffect() {
    if (REDUCED_MOTION) return
    const selector = [
      'button',
      '.rail-button',
      '.mobile-nav-item',
      '.conversation-row',
      '.icon-button',
      '.composer-tool',
      '.send-button',
      '.hc-ref-btn',
      '.msg-icon-btn',
      '.hc-btn-small',
      '.welcome-cta',
    ].join(',')

    document.addEventListener(
      'pointerdown',
      function (event) {
        const target = event.target && event.target.closest ? event.target.closest(selector) : null
        if (!target || target.disabled) return
        const rect = target.getBoundingClientRect()
        if (rect.width === 0 || rect.height === 0) return

        const computed = window.getComputedStyle(target)
        if (computed.position === 'static') {
          target.style.position = 'relative'
        }
        target.classList.add('halo-ripple-host')

        const size = Math.max(rect.width, rect.height) * 1.15
        const ripple = document.createElement('span')
        ripple.className = 'halo-ripple'
        ripple.style.width = size + 'px'
        ripple.style.height = size + 'px'
        ripple.style.left = event.clientX - rect.left - size / 2 + 'px'
        ripple.style.top = event.clientY - rect.top - size / 2 + 'px'
        target.appendChild(ripple)

        window.setTimeout(function () {
          ripple.remove()
        }, 560)
      },
      { passive: true },
    )
  }

  /* ==================== 5. ANIMASI OTOMATIS PESAN, MODAL & CALL ==================== */
  function animateNode(el) {
    if (REDUCED_MOTION || !el || el.nodeType !== 1) return
    if (el.classList.contains('message-bubble') && !el.dataset.haloAnim) {
      el.dataset.haloAnim = '1'
      el.classList.add('halo-anim-pop-in')
    }
    if (
      (el.classList.contains('msg-action-popup') ||
        el.classList.contains('share-modal') ||
        el.classList.contains('hc-call-wp-sheet') ||
        el.classList.contains('attach-popover') ||
        el.classList.contains('hc-ref-card')) &&
      !el.dataset.haloAnim
    ) {
      el.dataset.haloAnim = '1'
      el.classList.add('halo-anim-modal-in')
    }
    if (
      (el.classList.contains('pinned-banner') || el.classList.contains('link-preview-card')) &&
      !el.dataset.haloAnim
    ) {
      el.dataset.haloAnim = '1'
      el.classList.add('halo-anim-slide-up')
    }
  }

  function observeDynamicUI() {
    if (REDUCED_MOTION || typeof MutationObserver === 'undefined') return
    const observer = new MutationObserver(function (mutations) {
      for (let i = 0; i < mutations.length; i++) {
        const added = mutations[i].addedNodes
        for (let j = 0; j < added.length; j++) {
          const node = added[j]
          if (node.nodeType !== 1) continue
          animateNode(node)
          if (node.querySelectorAll) {
            const nested = node.querySelectorAll(
              '.message-bubble, .msg-action-popup, .share-modal, .hc-call-wp-sheet, .attach-popover, .hc-ref-card, .pinned-banner, .link-preview-card',
            )
            for (let k = 0; k < nested.length; k++) animateNode(nested[k])
          }
        }
      }
    })
    observer.observe(document.body, { childList: true, subtree: true })
  }

  /* ==================== 6. PUBLIC API ==================== */
  window.HaloAnim = {
    showSplash: runSplashScreen,
    showLoading: showLoading,
    hideLoading: hideLoading,
    confirm: showConfirm,
    notify: showToast,
  }

  function init() {
    runSplashScreen()
    bindRippleEffect()
    observeDynamicUI()
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init)
  } else {
    init()
  }
})()
