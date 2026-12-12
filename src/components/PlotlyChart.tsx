import { useEffect, useRef } from 'react';
import Plotly from 'plotly.js-dist-min';
import type { Config, Data, Layout } from 'plotly.js';

interface PlotlyChartProps {
  data: Data[];
  layout: Partial<Layout>;
  config?: Partial<Config>;
  className?: string;
  height?: number;
  theme: 'light' | 'dark';
}

export function PlotlyChart({
  data,
  layout,
  config,
  className = '',
  height = 320,
  theme,
}: PlotlyChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const isDark = theme === 'dark';
    const textColor = isDark ? '#E4E4E7' : '#171717';
    const mutedColor = isDark ? '#A1A1AA' : '#52525B';
    const gridColor = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(23,23,23,0.07)';
    const hoverBg = isDark ? '#23252E' : '#FFFFFF';
    const hoverBorder = isDark ? '#3F3F46' : '#E4E4E7';

    const mergedLayout: Partial<Layout> = {
      paper_bgcolor: 'rgba(0,0,0,0)',
      plot_bgcolor: 'rgba(0,0,0,0)',
      font: {
        family: "'Plus Jakarta Sans', system-ui, sans-serif",
        color: textColor,
        size: 12,
      },
      hoverlabel: {
        bgcolor: hoverBg,
        bordercolor: hoverBorder,
        font: {
          family: "'Plus Jakarta Sans', system-ui, sans-serif",
          color: textColor,
          size: 12,
        },
      },
      margin: { t: 24, r: 20, b: 48, l: 56 },
      height,
      ...layout,
      xaxis: {
        gridcolor: gridColor,
        zerolinecolor: gridColor,
        tickfont: { color: mutedColor, size: 11 },
        title: layout.xaxis?.title,
        ...layout.xaxis,
      },
      yaxis: {
        gridcolor: gridColor,
        zerolinecolor: gridColor,
        tickfont: { color: mutedColor, size: 11 },
        ...layout.yaxis,
      },
    };

    const mergedConfig: Partial<Config> = {
      responsive: true,
      displaylogo: false,
      modeBarButtonsToRemove: [
        'select2d',
        'lasso2d',
        'autoScale2d',
        'sendDataToCloud',
      ],
      ...config,
    };

    Plotly.react(el, data, mergedLayout, mergedConfig);

    const observer = new ResizeObserver(() => {
      if (el) {
        Plotly.Plots.resize(el);
      }
    });
    observer.observe(el);

    return () => {
      observer.disconnect();
    };
  }, [data, layout, config, height, theme]);

  useEffect(() => {
    const el = containerRef.current;
    return () => {
      if (el) {
        Plotly.purge(el);
      }
    };
  }, []);

  return (
    <div
      ref={containerRef}
      className={`w-full ${className}`}
      style={{ minHeight: `${height}px` }}
    />
  );
}
