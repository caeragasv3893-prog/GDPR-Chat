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
  const corner = align === 'right' ? '100% 0%' : '0% 0%'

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
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -3, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -2, scale: 0.99 }}
            transition={reduceMotion
              ? { duration: 0.12 }
              : {
                  opacity: { duration: 0.16, ease: 'easeOut' },
                  y: { type: 'spring', stiffness: 430, damping: 34, mass: 0.7 },
                  scale: { type: 'spring', stiffness: 390, damping: 32, mass: 0.72 },
                }}
            style={{ transformOrigin: corner }}
            onClick={closeAfterAction}
          >
            <motion.div
              className="floating-menu-reveal"
              initial={reduceMotion ? false : { clipPath: 'circle(0% at ' + corner + ')' }}
              animate={reduceMotion
                ? { clipPath: 'circle(150% at ' + corner + ')' }
                : { clipPath: 'circle(150% at ' + corner + ')' }}
              exit={reduceMotion ? { clipPath: 'circle(150% at ' + corner + ')' } : { clipPath: 'circle(0% at ' + corner + ')' }}
              transition={reduceMotion
                ? { duration: 0.12 }
                : { type: 'spring', stiffness: 155, damping: 24, mass: 0.82 }}
            >
              {children}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
