import { NavLink, useLocation } from 'react-router-dom'
import {
  LayoutDashboard, Upload, Award, Sparkles, BarChart3, User, FileText
} from 'lucide-react'
import GlassSurface from '../common/GlassSurface.jsx'

const mobileItems = [
  { to: '/dashboard', icon: LayoutDashboard, label: 'Dash' },
  { to: '/upload', icon: Upload, label: 'Upload' },
  { to: '/portfolio', icon: User, label: 'Portfolio' },
  { to: '/skills', icon: Sparkles, label: 'Skills' },
  { to: '/analytics', icon: BarChart3, label: 'Stats' },
  { to: '/assistant', icon: Sparkles, label: 'Assistant' },
]

export default function MobileDock() {
  const location = useLocation()

  return (
    <nav
      className="mobile-glass-dock"
      style={{ padding: 0, background: 'transparent', border: 'none', boxShadow: 'none', backdropFilter: 'none', WebkitBackdropFilter: 'none' }}
      role="navigation"
      aria-label="Mobile Navigation"
    >
      <GlassSurface
        width="100%"
        height="auto"
        borderRadius={9999}
        borderWidth={0.07}
        brightness={50}
        opacity={0.93}
        blur={11}
        displace={0.45}
        backgroundOpacity={0.18}
        saturation={1.2}
        distortionScale={-160}
        redOffset={0}
        greenOffset={10}
        blueOffset={20}
        refraction
        renderer="auto"
        className="glass-surface--dock"
        style={{ padding: '6px 12px', width: '100%' }}
      >
      {mobileItems.map(({ to, icon: Icon, label }) => {
        const isActive = location.pathname === to || (to !== '/dashboard' && location.pathname.startsWith(to))
        return (
          <NavLink
            key={to}
            to={to}
            className={`mobile-dock-item ${isActive ? 'active' : ''}`}
          >
            <Icon size={19} />
            <span>{label}</span>
          </NavLink>
        )
      })}
      </GlassSurface>
    </nav>
  )
}
