import { motion, useReducedMotion } from 'motion/react'
import { useEffect, useState, type ReactNode } from 'react'
import './animations.css'

type EntranceAnimationProps = { children: ReactNode }

function EntranceAnimation({ children }: EntranceAnimationProps) {
  const reduceMotion = useReducedMotion()
  const [openingKey, setOpeningKey] = useState(0)

  useEffect(() => {
    let wasHidden = document.visibilityState === 'hidden'
    const replayOnReturn = () => {
      if (document.visibilityState === 'visible' && wasHidden) {
        setOpeningKey((key) => key + 1)
      }
      wasHidden = document.visibilityState === 'hidden'
    }

    document.addEventListener('visibilitychange', replayOnReturn)
    return () => document.removeEventListener('visibilitychange', replayOnReturn)
  }, [])

  return (
    <motion.div
      key={openingKey}
      className="app-entrance"
      initial={{ opacity: 0, y: reduceMotion ? 0 : 11, scale: reduceMotion ? 1 : .992 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: reduceMotion ? .18 : .58, ease: [.16, 1, .3, 1] }}
    >
      {children}
    </motion.div>
  )
}

export default EntranceAnimation
