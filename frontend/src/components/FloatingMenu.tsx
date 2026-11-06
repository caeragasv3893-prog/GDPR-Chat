import type { ReactNode } from 'react'

type FloatingMenuProps = {
  trigger: ReactNode
  children: ReactNode
  align?: 'left' | 'right'
  className?: string
}

export default function FloatingMenu({ trigger, children, align = 'left', className = '' }: FloatingMenuProps) {
  return (
    <details className={['floating-menu', 'floating-menu-' + align, className].filter(Boolean).join(' ')}>
      <summary>{trigger}</summary>
      <div className="floating-menu-popover">{children}</div>
    </details>
  )
}
