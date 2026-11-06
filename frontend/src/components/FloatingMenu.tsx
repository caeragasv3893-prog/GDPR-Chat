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
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -7, scaleX: .94, scaleY: .88, borderRadius: 23, filter: 'blur(3px)' }}
            animate={{ opacity: 1, y: 0, scaleX: 1, scaleY: 1, borderRadius: 16, filter: 'blur(0px)' }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -4, scaleX: .97, scaleY: .96, borderRadius: 21, filter: 'blur(2px)' }}
            transition={reduceMotion ? { duration: .12 } : {
              type: 'spring',
              stiffness: 470,
              damping: 32,
              mass: .72,
              opacity: { duration: .13 },
              filter: { duration: .16 },
            }}
            style={{ transformOrigin: align === 'right' ? 'top right' : 'top left' }}
            onClick={closeAfterAction}
          >
            {children}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
