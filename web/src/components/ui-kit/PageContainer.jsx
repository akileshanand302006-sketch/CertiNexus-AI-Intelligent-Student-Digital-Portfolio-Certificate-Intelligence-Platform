import { cn } from '../../lib/cn.js'

/**
 * Shared responsive container aligning content margins cleanly with the floating navbar.
 */
export default function PageContainer({ children, className = '', style }) {
  return (
    <div className={cn('ei-page-container', className)} style={style}>
      {children}
    </div>
  )
}
