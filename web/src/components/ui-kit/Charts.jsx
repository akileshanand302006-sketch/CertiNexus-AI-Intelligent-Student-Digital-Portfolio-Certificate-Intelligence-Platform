import React, { useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Pie,
  PieChart,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

const TOOLTIP_STYLE = {
  backgroundColor: 'var(--surface-1)',
  border: '1px solid var(--border-strong)',
  borderRadius: '10px',
  color: 'var(--text-1)',
  fontSize: '0.78rem',
  boxShadow: 'var(--shadow-card)',
};

export function DonutChart({
  data = [],
  centerLabel = 'RECORDS',
  onSliceClick,
  activeName,
  size = 190,
}) {
  const [hovered, setHovered] = useState(null);
  const total = data.reduce((sum, item) => sum + (item.value || 0), 0);
  const focused = data.find((d) => d.name === (hovered || activeName));

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'minmax(175px, 210px) minmax(0, 1fr)',
        gap: '18px',
        alignItems: 'center',
      }}
      className="ei-donut-layout"
    >
      <div
        role="img"
        aria-label={`Document category distribution totaling ${total} records`}
        style={{ position: 'relative', width: `${size}px`, height: `${size}px`, margin: '0 auto' }}
      >
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="value"
              nameKey="name"
              innerRadius="62%"
              outerRadius="88%"
              paddingAngle={3}
              stroke="none"
              onMouseEnter={(_, idx) => setHovered(data[idx]?.name)}
              onMouseLeave={() => setHovered(null)}
              onClick={(entry) => onSliceClick?.(entry)}
            >
              {data.map((entry) => {
                const isDimmed = (hovered || activeName) && entry.name !== (hovered || activeName);
                return (
                  <Cell
                    key={entry.name}
                    fill={entry.color || 'var(--primary)'}
                    opacity={isDimmed ? 0.35 : 1}
                    style={{ cursor: onSliceClick ? 'pointer' : 'default' }}
                  />
                );
              })}
            </Pie>
            <Tooltip contentStyle={TOOLTIP_STYLE} />
          </PieChart>
        </ResponsiveContainer>

        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'none',
            textAlign: 'center',
            padding: '16px',
          }}
        >
          <span
            className="tabular-nums"
            style={{
              fontFamily: "'Sora', sans-serif",
              fontSize: '1.65rem',
              fontWeight: 700,
              color: 'var(--text-1)',
              lineHeight: 1.05,
            }}
          >
            {focused ? focused.value : total}
          </span>
          <span
            style={{
              fontSize: '0.68rem',
              fontWeight: 600,
              letterSpacing: '0.07em',
              textTransform: 'uppercase',
              color: 'var(--text-3)',
              marginTop: '3px',
              maxWidth: '92px',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {focused ? focused.name : centerLabel}
          </span>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', minWidth: 0 }}>
        {data.map((item) => {
          const pct = total > 0 ? Math.max(1, Math.round((item.value / total) * 100)) : 0;
          const isHighlighted = (hovered || activeName) === item.name;
          const isDimmed = (hovered || activeName) && !isHighlighted;
          const Icon = item.icon;
          return (
            <button
              key={item.name}
              type="button"
              onMouseEnter={() => setHovered(item.name)}
              onMouseLeave={() => setHovered(null)}
              onClick={() => onSliceClick?.(item)}
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '6px',
                padding: '9px 12px',
                borderRadius: '10px',
                border: `1px solid ${isHighlighted ? 'var(--border-strong)' : 'var(--border)'}`,
                background: isHighlighted ? 'color-mix(in srgb, var(--primary) 10%, var(--surface-2))' : 'var(--surface-2)',
                opacity: isDimmed ? 0.65 : 1,
                cursor: onSliceClick ? 'pointer' : 'default',
                textAlign: 'left',
                transition: 'opacity 0.16s ease, border-color 0.16s ease, background 0.16s ease',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                  <span
                    style={{
                      width: '8px',
                      height: '8px',
                      borderRadius: '999px',
                      background: item.color || 'var(--primary)',
                      flexShrink: 0,
                    }}
                  />
                  {Icon && <Icon size={13} style={{ color: item.color || 'var(--primary-hi)', flexShrink: 0 }} />}
                  <span
                    style={{
                      fontSize: '0.82rem',
                      fontWeight: 600,
                      color: 'var(--text-1)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {item.name}
                  </span>
                </span>
                <span
                  className="tabular-nums"
                  style={{ fontSize: '0.78rem', color: 'var(--text-2)', fontWeight: 600, flexShrink: 0 }}
                >
                  {item.value} {item.value === 1 ? 'doc' : 'docs'} · {pct}%
                </span>
              </div>
              <div
                style={{
                  height: '5px',
                  width: '100%',
                  borderRadius: '999px',
                  background: 'color-mix(in srgb, var(--text-3) 18%, transparent)',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    height: '100%',
                    width: `${pct}%`,
                    borderRadius: '999px',
                    background: item.color || 'var(--primary)',
                    transition: 'width 0.35s var(--ease-out)',
                  }}
                />
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function HBarChart({ data = [], height = 300, valueKey = 'count', nameKey = 'name' }) {
  return (
    <div style={{ width: '100%', height: `${height}px` }} role="img" aria-label="Horizontal bar chart of top skill frequency">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 42, left: 8, bottom: 4 }}>
          <defs>
            <linearGradient id="eiBarGrad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="var(--primary)" stopOpacity={0.75} />
              <stop offset="100%" stopColor="var(--primary-hi)" stopOpacity={0.98} />
            </linearGradient>
          </defs>
          <CartesianGrid horizontal={false} stroke="var(--border)" strokeDasharray="3 3" />
          <XAxis
            type="number"
            allowDecimals={false}
            tick={{ fill: 'var(--text-3)', fontSize: 11 }}
            axisLine={{ stroke: 'var(--border)' }}
            tickLine={false}
          />
          <YAxis
            type="category"
            dataKey={nameKey}
            width={142}
            tick={{ fill: 'var(--text-1)', fontSize: 12, fontWeight: 500 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            contentStyle={TOOLTIP_STYLE}
            formatter={(val, _, item) => [`${val} detection${val === 1 ? '' : 's'}`, item?.payload?.sourcesSummary || 'Frequency']}
          />
          <Bar dataKey={valueKey} fill="url(#eiBarGrad)" radius={[0, 6, 6, 0]} barSize={16}>
            <LabelList dataKey={valueKey} position="right" fill="var(--text-2)" fontSize={11} fontWeight={600} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function CompetencyRadarChart({ data = [], height = 270 }) {
  return (
    <div style={{ width: '100%', height: `${height}px` }} role="img" aria-label="Skill category competency radar chart">
      <ResponsiveContainer width="100%" height="100%">
        <RadarChart data={data} outerRadius="72%">
          <PolarGrid stroke="var(--border)" />
          <PolarAngleAxis dataKey="axis" tick={{ fill: 'var(--text-2)', fontSize: 11, fontWeight: 500 }} />
          <PolarRadiusAxis tick={{ fill: 'var(--text-3)', fontSize: 10 }} axisLine={false} />
          <Radar
            name="Skills"
            dataKey="count"
            stroke="var(--primary-hi)"
            fill="var(--primary)"
            fillOpacity={0.28}
            strokeWidth={2}
          />
          <Tooltip contentStyle={TOOLTIP_STYLE} />
        </RadarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function EvidenceStackedChart({ data = [], height = 250 }) {
  return (
    <div style={{ width: '100%', height: `${height}px` }} role="img" aria-label="Verified vs resume-mentioned skills per category">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 10, right: 16, left: 0, bottom: 8 }}>
          <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
          <XAxis dataKey="axis" tick={{ fill: 'var(--text-2)', fontSize: 11 }} axisLine={{ stroke: 'var(--border)' }} tickLine={false} />
          <YAxis allowDecimals={false} tick={{ fill: 'var(--text-3)', fontSize: 11 }} axisLine={false} tickLine={false} />
          <Tooltip contentStyle={TOOLTIP_STYLE} />
          <Bar dataKey="verified" name="Verified (credentials)" stackId="a" fill="var(--primary-hi)" radius={[0, 0, 0, 0]} />
          <Bar dataKey="mentioned" name="Resume-only" stackId="a" fill="var(--warn)" radius={[6, 6, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function UploadAreaChart({ data = [], height = 220 }) {
  return (
    <div style={{ width: '100%', height: `${height}px` }} role="img" aria-label="Monthly upload activity timeline">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 14, left: 0, bottom: 4 }}>
          <defs>
            <linearGradient id="eiAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--primary-hi)" stopOpacity={0.45} />
              <stop offset="100%" stopColor="var(--primary-hi)" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
          <XAxis dataKey="month" tick={{ fill: 'var(--text-2)', fontSize: 11 }} axisLine={false} tickLine={false} />
          <YAxis allowDecimals={false} tick={{ fill: 'var(--text-3)', fontSize: 11 }} axisLine={false} tickLine={false} />
          <Tooltip contentStyle={TOOLTIP_STYLE} />
          <Area type="monotone" dataKey="count" name="Uploads" stroke="var(--primary-hi)" strokeWidth={2} fill="url(#eiAreaGrad)" />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function RadialGauge({ value = 0, size = 128, strokeWidth = 10, label = 'Score', subtitle }) {
  const clamped = Math.max(0, Math.min(100, Math.round(Number(value) || 0)));
  const r = (size - strokeWidth) / 2;
  const circ = 2 * Math.PI * r;
  const offset = circ - (clamped / 100) * circ;
  const color = clamped >= 75 ? 'var(--primary-hi)' : clamped >= 45 ? 'var(--warn)' : 'var(--info)';

  return (
    <div
      style={{
        position: 'relative',
        width: `${size}px`,
        height: `${size}px`,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
      }}
      role="img"
      aria-label={`${label}: ${clamped}%`}
    >
      <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }}>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="color-mix(in srgb, var(--text-3) 20%, transparent)"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeDasharray={circ}
          strokeDashoffset={offset}
          strokeLinecap="round"
          style={{ transition: 'stroke-dashoffset 0.55s var(--ease-out)' }}
        />
      </svg>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          textAlign: 'center',
        }}
      >
        <span
          className="tabular-nums"
          style={{
            fontFamily: "'Sora', sans-serif",
            fontSize: size >= 120 ? '1.55rem' : '1.15rem',
            fontWeight: 700,
            color: 'var(--text-1)',
            lineHeight: 1.05,
          }}
        >
          {clamped}%
        </span>
        {label && (
          <span style={{ fontSize: '0.68rem', color: 'var(--text-3)', fontWeight: 600, marginTop: '2px' }}>
            {label}
          </span>
        )}
        {subtitle && (
          <span style={{ fontSize: '0.64rem', color: 'var(--text-3)' }}>{subtitle}</span>
        )}
      </div>
    </div>
  );
}
