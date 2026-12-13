import React from 'react'
import { AlertTriangle, RefreshCw } from 'lucide-react'
import SpotlightCard from './SpotlightCard.jsx'
import SpecularButton from './SpecularButton.jsx'
import AnimatedContent from './AnimatedContent.jsx'

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false, error: null }
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error }
  }

  componentDidCatch(error, errorInfo) {
    console.error('ErrorBoundary caught error:', error, errorInfo)
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null })
    window.location.reload()
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            height: '100%',
            width: '100%',
            padding: '24px',
            textAlign: 'center',
          }}
        >
          <AnimatedContent trigger="mount" distance={30} duration={0.5}>
          <SpotlightCard
            className="glass-panel"
            style={{
              maxWidth: 480,
              padding: '32px 24px',
              borderRadius: '24px',
              border: '1px solid var(--glass-border-accent)',
            }}
          >
            <div
              style={{
                width: 48,
                height: 48,
                borderRadius: '50%',
                background: 'rgba(244, 63, 94, 0.15)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 16px',
              }}
            >
              <AlertTriangle size={24} style={{ color: 'var(--brand-rose)' }} />
            </div>
            <h2 style={{ fontSize: '1.2rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '8px' }}>
              View Temporarily Interrupted
            </h2>
            <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginBottom: this.state.error?.message ? '10px' : '20px' }}>
              CertiNexus AI encountered an interface rendering delay. Click below to instantly re-initialize this view.
            </p>
            {this.state.error?.message && (
              <pre
                style={{
                  fontSize: '0.72rem',
                  fontFamily: 'var(--font-code, monospace)',
                  color: 'var(--brand-rose, #f87171)',
                  background: 'rgba(0, 0, 0, 0.3)',
                  border: '1px solid rgba(248, 113, 113, 0.25)',
                  borderRadius: '10px',
                  padding: '8px 10px',
                  marginBottom: '16px',
                  whiteSpace: 'pre-wrap',
                  wordBreak: 'break-word',
                  textAlign: 'left',
                  maxHeight: '100px',
                  overflowY: 'auto',
                }}
              >
                {this.state.error.message}
              </pre>
            )}
            <SpecularButton
              variant="primary"
              size="sm"
              onClick={this.handleReset}
              style={{ margin: '0 auto', padding: '8px 20px', fontSize: '0.85rem' }}
            >
              <RefreshCw size={15} />
              <span>Restore View</span>
            </SpecularButton>
            </SpotlightCard>
          </AnimatedContent>
        </div>
      )
    }

    return this.props.children
  }
}
