import './reactbits.css'

export function ShinyText({ children, text, className = '', style }) {
  return (
    <span className={`rb-shiny-text ${className}`.trim()} style={style}>
      {children ?? text}
    </span>
  )
}

export function GradientText({ children, text, className = '', style }) {
  return (
    <span className={`rb-gradient-text ${className}`.trim()} style={style}>
      {children ?? text}
    </span>
  )
}
