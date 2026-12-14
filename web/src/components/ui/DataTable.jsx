import GlassSurface from '../common/GlassSurface.jsx'

/**
 * Clean accessible DataTable primitive wrapped in GlassSurface with empty state fallback.
 */
export default function DataTable({ columns = [], rows = [], rowKey, onRowClick, emptyText = 'No matching entries' }) {
  if (!rows.length) {
    return (
      <div style={{ padding: '24px', textAlign: 'center', fontSize: '0.8rem', color: 'var(--text-tertiary)' }}>
        {emptyText}
      </div>
    )
  }

  return (
    <GlassSurface
      width="100%"
      height="auto"
      borderRadius={16}
      blur={10}
      opacity={0.93}
      displace={0.3}
      backgroundOpacity={0.1}
      saturation={1.15}
      refraction={false}
      className="glass-surface--panel"
      style={{ width: '100%' }}
    >
      <div style={{ width: '100%', overflowX: 'auto' }}>
        <table className="ui-table">
          <thead>
            <tr>
              {columns.map((col) => (
                <th key={col.key} style={{ textAlign: col.align || 'left', width: col.width }}>
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, idx) => (
              <tr
                key={rowKey ? rowKey(row, idx) : row.id || idx}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                style={{ cursor: onRowClick ? 'pointer' : 'default' }}
              >
                {columns.map((col) => (
                  <td key={col.key} style={{ textAlign: col.align || 'left' }}>
                    {col.render ? col.render(row, idx) : row[col.key]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </GlassSurface>
  )
}
