import './reactbits.css'

export function StarBorder({ children, className = '', style, as: Comp = 'div', ...props }) {
  return (
    <Comp className={`rb-star-border ${className}`.trim()} style={style} {...props}>
      <span className="rb-star-border__glow" aria-hidden="true" />
      <span className="rb-star-border__inner">{children}</span>
    </Comp>
  )
}

export function ElectricBorder({ active = false, children, className = '', style }) {
  return (
    <div className={`rb-electric-border ${active ? 'is-active' : ''} ${className}`.trim()} style={style}>
      {children}
    </div>
  )
}

export function GlareHover({ children, className = '', style, onClick }) {
  return (
    <div className={`rb-glare-hover ${className}`.trim()} style={style} onClick={onClick}>
      <span className="rb-glare-hover__sweep" aria-hidden="true" />
      {children}
    </div>
  )
}

export function CircularText({ text = 'VERIFIED STUDENT • CERTINEXUS AI • ', size = 86, className = '', style }) {
  const id = `rb-circ-${String(text).length}`
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      className={`rb-circular-text ${className}`.trim()}
      style={style}
      aria-hidden="true"
    >
      <defs>
        <path id={id} d="M 50, 50 m -38, 0 a 38,38 0 1,1 76,0 a 38,38 0 1,1 -76,0" />
      </defs>
      <text fill="currentColor" fontSize="8.2" fontWeight="600" letterSpacing="1.85" style={{ fontFamily: 'var(--font-code, monospace)' }}>
        <textPath href={`#${id}`}>{text}</textPath>
      </text>
    </svg>
  )
}
