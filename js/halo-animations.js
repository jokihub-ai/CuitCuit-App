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

  /* ==================== 7. PARTICLE CANVAS (SEPERTI VIDEO CONTOH) ==================== */
  ;(function () {
    if (typeof window === 'undefined') return
    const REDUCED =
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (REDUCED) return

    function attachParticles(container, isDarkBg) {
      if (!container || container.dataset.haloParticles === '1') return
      container.dataset.haloParticles = '1'

      const computed = window.getComputedStyle(container)
      if (computed.position === 'static') container.style.position = 'relative'
      container.style.overflow = 'hidden'

      const canvas = document.createElement('canvas')
      canvas.className = 'halo-particle-canvas'
      canvas.setAttribute('aria-hidden', 'true')
      container.insertBefore(canvas, container.firstChild)

      const ctx = canvas.getContext('2d')
      if (!ctx) return

      let width = 0
      let height = 0
      let dpr = Math.min(window.devicePixelRatio || 1, 2)
      const pointer = { x: -9999, y: -9999 }
      const particles = []
      const count = 36

      function resize() {
        const rect = container.getBoundingClientRect()
        width = Math.max(1, rect.width)
        height = Math.max(1, rect.height)
        canvas.width = Math.floor(width * dpr)
        canvas.height = Math.floor(height * dpr)
        canvas.style.width = width + 'px'
        canvas.style.height = height + 'px'
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      }

      function spawn(randomY) {
        return {
          x: Math.random() * width,
          y: randomY ? Math.random() * height : height + 10,
          r: Math.random() * 2.4 + 0.9,
          vx: (Math.random() - 0.5) * 0.25,
          vy: -(Math.random() * 0.45 + 0.18),
          alpha: Math.random() * 0.55 + 0.2,
          twinkleSpeed: Math.random() * 0.03 + 0.012,
          phase: Math.random() * Math.PI * 2,
          isCross: Math.random() < 0.22,
        }
      }

      resize()
      for (let i = 0; i < count; i++) particles.push(spawn(true))

      const onPointer = function (e) {
        const rect = container.getBoundingClientRect()
        pointer.x = e.clientX - rect.left
        pointer.y = e.clientY - rect.top
      }
      container.addEventListener('pointermove', onPointer, { passive: true })
      container.addEventListener('pointerleave', function () {
        pointer.x = -9999
        pointer.y = -9999
      })
      window.addEventListener('resize', resize, { passive: true })

      function frame() {
        if (!canvas.isConnected) return
        ctx.clearRect(0, 0, width, height)

        for (let i = 0; i < particles.length; i++) {
          const p = particles[i]
          p.phase += p.twinkleSpeed
          p.x += p.vx
          p.y += p.vy

          // Gentle pointer repulsion
          const dx = p.x - pointer.x
          const dy = p.y - pointer.y
          const dist = Math.sqrt(dx * dx + dy * dy)
          if (dist < 85 && dist > 1) {
            const push = (1 - dist / 85) * 0.65
            p.x += (dx / dist) * push
            p.y += (dy / dist) * push
          }

          if (p.y < -12 || p.x < -12 || p.x > width + 12) {
            particles[i] = spawn(false)
            continue
          }

          const twinkle = 0.55 + 0.45 * Math.sin(p.phase)
          const opacity = p.alpha * twinkle
          ctx.fillStyle = isDarkBg
            ? 'rgba(255, 255, 255, ' + opacity.toFixed(3) + ')'
            : 'rgba(11, 132, 115, ' + (opacity * 0.72).toFixed(3) + ')'

          if (p.isCross) {
            const s = p.r * 2.1
            ctx.fillRect(p.x - s / 2, p.y - 0.6, s, 1.2)
            ctx.fillRect(p.x - 0.6, p.y - s / 2, 1.2, s)
          } else {
            ctx.beginPath()
            ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2)
            ctx.fill()
          }
        }
        window.requestAnimationFrame(frame)
      }

      window.requestAnimationFrame(frame)
    }

    /* ==================== 8. LIVE ORBIT LOGO & PARALLAX ==================== */
    function animateWelcomeOrbit(art) {
      if (!art || art.dataset.haloOrbit === '1') return
      art.dataset.haloOrbit = '1'

      const orbitOne = art.querySelector('.orbit-one')
      const orbitTwo = art.querySelector('.orbit-two')
      const icon = art.querySelector('.welcome-icon')
      const sparkOne = art.querySelector('.spark-one')
      const sparkTwo = art.querySelector('.spark-two')

      let t = 0
      let tiltX = 0
      let tiltY = 0
      let targetX = 0
      let targetY = 0

      art.addEventListener(
        'pointermove',
        function (e) {
          const r = art.getBoundingClientRect()
          targetX = ((e.clientX - r.left) / r.width - 0.5) * 14
          targetY = ((e.clientY - r.top) / r.height - 0.5) * 14
        },
        { passive: true },
      )
      art.addEventListener('pointerleave', function () {
        targetX = 0
        targetY = 0
      })

      function tick() {
        if (!art.isConnected) return
        t += 0.016
        tiltX += (targetX - tiltX) * 0.08
        tiltY += (targetY - tiltY) * 0.08

        if (orbitOne) {
          orbitOne.style.transform =
            'rotate(' + ((t * 28) % 360).toFixed(2) + 'deg) scale(' + (1 + Math.sin(t * 1.4) * 0.035).toFixed(3) + ')'
        }
        if (orbitTwo) {
          orbitTwo.style.transform =
            'rotate(' + (-(t * 21) % 360).toFixed(2) + 'deg) scale(' + (1 + Math.cos(t * 1.1) * 0.04).toFixed(3) + ')'
        }
        if (icon) {
          const floatY = Math.sin(t * 2.1) * 6
          const rock = Math.sin(t * 1.3) * 3.5
          icon.style.transform =
            'translate3d(' +
            tiltX.toFixed(2) +
            'px, ' +
            (floatY + tiltY).toFixed(2) +
            'px, 0) rotate(' +
            rock.toFixed(2) +
            'deg)'
        }
        if (sparkOne) {
          sparkOne.style.transform =
            'translate3d(' + (Math.cos(t * 1.8) * 10).toFixed(2) + 'px, ' + (Math.sin(t * 1.8) * 8).toFixed(2) + 'px, 0) scale(' + (0.85 + Math.sin(t * 3.2) * 0.3).toFixed(3) + ')'
        }
        if (sparkTwo) {
          sparkTwo.style.transform =
            'translate3d(' + (Math.sin(t * 1.5) * 10).toFixed(2) + 'px, ' + (Math.cos(t * 1.5) * 8).toFixed(2) + 'px, 0) scale(' + (0.85 + Math.cos(t * 2.8) * 0.3).toFixed(3) + ')'
        }

        window.requestAnimationFrame(tick)
      }

      window.requestAnimationFrame(tick)
    }

    /* ==================== 9. SCAN & ENHANCE ==================== */
    function scanAndEnhance() {
      document.querySelectorAll('.welcome-panel').forEach(function (el) {
        attachParticles(el, false)
      })
      document.querySelectorAll('.halo-splash').forEach(function (el) {
        attachParticles(el, false)
      })
      document.querySelectorAll('.auth-page, .auth-shell').forEach(function (el) {
        attachParticles(el, false)
      })
      document.querySelectorAll('.welcome-art').forEach(function (el) {
        animateWelcomeOrbit(el)
      })
      document.querySelectorAll('.rail-brand, .auth-brand, .mobile-menu-brand').forEach(function (el) {
        el.classList.add('halo-brand-alive')
      })
    }

    scanAndEnhance()
    if (typeof MutationObserver !== 'undefined') {
      const obs = new MutationObserver(function () {
        scanAndEnhance()
      })
      obs.observe(document.body, { childList: true, subtree: true })
    }
  })()
