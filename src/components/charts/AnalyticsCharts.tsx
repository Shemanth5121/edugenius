import React, { useState } from 'react';
import type { BloomsLevel } from '../../types/domain';

interface BloomsChartProps {
  data: { level: BloomsLevel; count: number }[];
  activeLevel?: BloomsLevel | 'All';
  onSelectLevel?: (level: BloomsLevel) => void;
}

const BLOOMS_COLORS: Record<BloomsLevel, string> = {
  Remember: '#1e3a8a',
  Understand: '#2563eb',
  Apply: '#0284c7',
  Analyze: '#4f46e5',
  Evaluate: '#6d28d9',
  Create: '#7c3aed',
};

export const BloomsDistributionChart: React.FC<BloomsChartProps> = ({
  data,
  activeLevel,
  onSelectLevel,
}) => {
  const maxVal = Math.max(1, ...data.map((d) => d.count));

  return (
    <div className="space-y-3">
      {data.map((item) => {
        const pct = Math.round((item.count / maxVal) * 100);
        const isSelected = activeLevel === item.level;
        return (
          <button
            key={item.level}
            type="button"
            onClick={() => onSelectLevel?.(item.level)}
            disabled={!onSelectLevel}
            className={`w-full text-left group rounded-lg px-2.5 py-1.5 transition-colors ${
              onSelectLevel ? 'hover:bg-slate-50 cursor-pointer' : 'cursor-default'
            } ${isSelected ? 'bg-blue-50/70 ring-1 ring-blue-200' : ''}`}
          >
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="font-medium text-slate-700">{item.level}</span>
              <span className="font-mono text-slate-600 tabular-nums">{item.count}</span>
            </div>
            <div className="w-full h-2.5 bg-slate-100 rounded-sm overflow-hidden">
              <div
                className="h-full rounded-sm transition-all duration-300"
                style={{
                  width: `${item.count > 0 ? Math.max(pct, 4) : 0}%`,
                  backgroundColor: BLOOMS_COLORS[item.level],
                }}
              />
            </div>
          </button>
        );
      })}
    </div>
  );
};

interface QuizTrendProps {
  data: { label: string; score: number; date: string; assessmentTitle: string }[];
}

export const QuizTrendChart: React.FC<QuizTrendProps> = ({ data }) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (data.length === 0) {
    return (
      <div className="h-52 flex items-center justify-center text-sm text-slate-400">
        Complete an assessment in the Student Workspace to plot score progression.
      </div>
    );
  }

  const width = 560;
  const height = 200;
  const padX = 36;
  const padY = 24;
  const plotW = width - padX * 2;
  const plotH = height - padY * 2;

  const points = data.map((d, i) => {
    const x = data.length === 1 ? padX + plotW / 2 : padX + (i / (data.length - 1)) * plotW;
    const y = padY + plotH - (d.score / 100) * plotH;
    return { ...d, x, y };
  });

  const linePath = points.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
  const areaPath =
    points.length > 1
      ? `${linePath} L ${points[points.length - 1].x} ${padY + plotH} L ${points[0].x} ${padY + plotH} Z`
      : '';

  const hovered = hoveredIdx !== null ? points[hoveredIdx] : null;

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-52 overflow-visible">
        <defs>
          <linearGradient id="quizAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#2563EB" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#2563EB" stopOpacity="0.0" />
          </linearGradient>
        </defs>

        {[0, 25, 50, 75, 100].map((tick) => {
          const y = padY + plotH - (tick / 100) * plotH;
          return (
            <g key={tick}>
              <line x1={padX} y1={y} x2={width - padX} y2={y} stroke="#E2E8F0" strokeDasharray="3 3" />
              <text
                x={padX - 8}
                y={y + 4}
                textAnchor="end"
                className="fill-slate-400 text-[10px] font-mono tabular-nums"
              >
                {tick}%
              </text>
            </g>
          );
        })}

        {areaPath && <path d={areaPath} fill="url(#quizAreaGrad)" />}
        {points.length > 1 && (
          <path d={linePath} fill="none" stroke="#2563EB" strokeWidth="2.5" strokeLinejoin="round" />
        )}

        {points.map((p, idx) => (
          <g key={`${p.label}-${idx}`}>
            <circle
              cx={p.x}
              cy={p.y}
              r={hoveredIdx === idx ? 6 : 4.5}
              fill="#FFFFFF"
              stroke="#2563EB"
              strokeWidth="2.5"
              className="cursor-pointer transition-all"
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
            />
            <text
              x={p.x}
              y={height - 4}
              textAnchor="middle"
              className="fill-slate-500 text-[10px] font-mono"
            >
              {p.label}
            </text>
          </g>
        ))}
      </svg>

      {hovered && (
        <div className="mt-2 px-3 py-2 rounded-lg bg-navy-900 text-white text-xs flex items-center justify-between gap-4">
          <span className="truncate font-medium">{hovered.assessmentTitle}</span>
          <span className="font-mono tabular-nums text-blue-300 shrink-0">{hovered.score}%</span>
        </div>
      )}
    </div>
  );
};

interface BlindComparisonChartProps {
  ai: { clarity: number; relevance: number; accuracy: number; difficulty: number };
  human: { clarity: number; relevance: number; accuracy: number; difficulty: number };
}

export const BlindComparisonChart: React.FC<BlindComparisonChartProps> = ({ ai, human }) => {
  const criteria = [
    { label: 'Clarity', aiVal: ai.clarity, humanVal: human.clarity },
    { label: 'Relevance', aiVal: ai.relevance, humanVal: human.relevance },
    { label: 'Accuracy', aiVal: ai.accuracy, humanVal: human.accuracy },
    { label: 'Difficulty Fit', aiVal: ai.difficulty, humanVal: human.difficulty },
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-6 text-xs text-slate-600">
        <span className="inline-flex items-center gap-2">
          <span className="w-3 h-3 rounded-xs bg-blue-600 inline-block" />
          AI-Generated Questions
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="w-3 h-3 rounded-xs bg-navy-900 inline-block" />
          Human-Written Questions
        </span>
      </div>

      <div className="space-y-4">
        {criteria.map((c) => (
          <div key={c.label} className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-800">{c.label}</span>
              <span className="font-mono tabular-nums text-slate-500">
                AI {c.aiVal.toFixed(2)} / 5.00 · Human {c.humanVal.toFixed(2)} / 5.00
              </span>
            </div>
            <div className="space-y-1">
              <div className="w-full h-2.5 bg-slate-100 rounded-sm overflow-hidden">
                <div
                  className="h-full bg-blue-600 rounded-sm transition-all duration-300"
                  style={{ width: `${(c.aiVal / 5) * 100}%` }}
                />
              </div>
              <div className="w-full h-2.5 bg-slate-100 rounded-sm overflow-hidden">
                <div
                  className="h-full bg-navy-900 rounded-sm transition-all duration-300"
                  style={{ width: `${(c.humanVal / 5) * 100}%` }}
                />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
