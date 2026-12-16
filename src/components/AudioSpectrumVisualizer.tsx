import React from 'react';

interface AudioSpectrumVisualizerProps {
  isPlaying: boolean;
  barCount?: number;
  height?: number;
  barColor?: string;
  className?: string;
}

export const AudioSpectrumVisualizer: React.FC<AudioSpectrumVisualizerProps> = ({
  isPlaying,
  barCount = 6,
  height = 20,
  barColor = '#FF5A00',
  className = '',
}) => {
  return (
    <div
      className={`flex items-end justify-center gap-0.5 px-1 overflow-hidden select-none ${className}`}
      style={{ height: `${height}px` }}
      aria-hidden="true"
    >
      {Array.from({ length: barCount }).map((_, i) => (
        <span
          key={i}
          className="w-1 rounded-full transition-all duration-150"
          style={{
            backgroundColor: barColor,
            height: isPlaying ? undefined : '4px',
            animation: isPlaying
              ? `audio-bar-bounce 0.75s ease-in-out infinite alternate ${i * 0.12}s`
              : 'none',
          }}
        />
      ))}
    </div>
  );
};
