import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'

type FloatingMenuProps = {
  trigger: ReactNode
  children: ReactNode
  align?: 'left' | 'right'
  className?: string
}

export default function FloatingMenu({ trigger, children, align = 'left', className = '' }: FloatingMenuProps) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const reduceMotion = useReducedMotion()
  const origin = align === 'right' ? '100% 0%' : '0% 0%'
  const revealOrigin = align === 'right' ? '100% 0%' : '0% 0%'

  useEffect(() => {
    if (!open) return

    const handlePointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
        rootRef.current?.querySelector<HTMLButtonElement>('.floating-menu-trigger')?.focus()
      }
    }

    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  const closeAfterAction = (event: MouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement
    if (target.closest('button, [role="menuitem"]')) setOpen(false)
  }

  return (
    <div ref={rootRef} className={['floating-menu', 'floating-menu-' + align, open ? 'is-open' : '', className].filter(Boolean).join(' ')}>
      <button
        type="button"
        className="floating-menu-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        {trigger}
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            className="floating-menu-popover"
            initial={reduceMotion
              ? { opacity: 0 }
              : { opacity: 0, clipPath: 'circle(0% at ' + revealOrigin + ')', scale: 0.96, y: -2 }}
            animate={reduceMotion
              ? { opacity: 1 }
              : { opacity: 1, clipPath: 'circle(150% at ' + revealOrigin + ')', scale: 1, y: 0 }}
            exit={reduceMotion
              ? { opacity: 0 }
              : { opacity: 0, clipPath: 'circle(0% at ' + revealOrigin + ')', scale: 0.985, y: -1 }}
            transition={reduceMotion
              ? { duration: 0.12 }
              : {
                  clipPath: { type: 'spring', stiffness: 180, damping: 25, mass: 0.8 },
                  scale: { type: 'spring', stiffness: 420, damping: 30, mass: 0.72 },
                  y: { type: 'spring', stiffness: 420, damping: 32, mass: 0.72 },
                  opacity: { duration: 0.14, ease: 'easeOut' },
                }}
            style={{
              transformOrigin: origin,
              willChange: 'clip-path, transform, opacity',
            }}
            onClick={closeAfterAction}
          >
            {children}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
