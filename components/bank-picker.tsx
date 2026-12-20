'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, Search, X } from 'lucide-react'
import { INDONESIA_BANKS } from '@/lib/banks'

type BankPickerProps = {
  value: string
  onChange: (value: string) => void
}

const CATEGORIES = ['Semua', 'Bank', 'Digital', 'Syariah', 'BPD', 'E-Wallet'] as const

export function BankPicker({ value, onChange }: BankPickerProps) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>('Semua')
  const wrapRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)

  const selected = useMemo(
    () => INDONESIA_BANKS.find((b) => b.value === value) ?? null,
    [value],
  )

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return INDONESIA_BANKS.filter((b) => {
      if (category !== 'Semua' && b.category !== category) return false
      if (!q) return true
      return (
        b.label.toLowerCase().includes(q) ||
        b.value.toLowerCase().includes(q) ||
        b.category.toLowerCase().includes(q)
      )
    })
  }, [category, query])

  useEffect(() => {
    if (!open) return
    const timer = window.setTimeout(() => {
      searchRef.current?.focus()
    }, 30)
    const onOutside = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onOutside)
    document.addEventListener('keydown', onKey)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('mousedown', onOutside)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div ref={wrapRef} className="hc-bank-picker">
      <button
        type="button"
        className="hc-bank-trigger"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="listbox"
      >
        <span className="hc-bank-trigger-text">
          {selected ? selected.label : value || 'Pilih bank / e-wallet'}
        </span>
        {selected && <span className="hc-pill">{selected.category}</span>}
        <ChevronDown size={16} style={{ flex: '0 0 auto', opacity: 0.7 }} />
      </button>

      {open && (
        <div className="hc-bank-dropdown" role="listbox" aria-label="Daftar bank dan e-wallet">
          <div className="hc-bank-search-wrap">
            <Search size={15} style={{ flex: '0 0 auto', opacity: 0.55 }} />
            <input
              ref={searchRef}
              type="search"
              className="hc-bank-search-input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari bank atau e-wallet (mis. Jago, BSI, DANA)…"
              aria-label="Cari bank atau e-wallet"
            />
            {query && (
              <button
                type="button"
                className="clear-search"
                onClick={() => setQuery('')}
                aria-label="Hapus pencarian"
              >
                <X size={14} />
              </button>
            )}
          </div>

          <div className="hc-bank-cats">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                className={`hc-bank-cat-btn ${category === cat ? 'is-active' : ''}`}
                onClick={() => setCategory(cat)}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="hc-bank-list">
            {filtered.length === 0 ? (
              <div className="hc-bank-empty">
                Bank atau e-wallet &ldquo;{query}&rdquo; tidak ditemukan.
              </div>
            ) : (
              filtered.map((bank) => {
                const isSelected = bank.value === value
                return (
                  <button
                    key={bank.value}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    className={`hc-bank-option ${isSelected ? 'is-selected' : ''}`}
                    onClick={() => {
                      onChange(bank.value)
                      setOpen(false)
                      setQuery('')
                    }}
                  >
                    <span className="hc-bank-option-label">{bank.label}</span>
                    <span className="hc-bank-option-meta">
                      <span className="hc-pill">{bank.category}</span>
                      {isSelected && <Check size={15} color="#0f766e" />}
                    </span>
                  </button>
                )
              })
            )}
          </div>
        </div>
      )}
    </div>
  )
}
