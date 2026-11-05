import { motion, useReducedMotion } from 'motion/react'
import type { ReactNode } from 'react'
import './animations.css'

type EntranceAnimationProps = { children: ReactNode }

function EntranceAnimation({ children }: EntranceAnimationProps) {
  const reduceMotion = useReducedMotion()

  return (
    <motion.div
      className="app-entrance"
      initial={{ opacity: 0, y: reduceMotion ? 0 : 7 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduceMotion ? 0 : 0.42, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  )
}

export default EntranceAnimation
