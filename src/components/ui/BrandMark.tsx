import React from 'react';

interface BrandMarkProps {
  size?: number;
  className?: string;
}

export const BrandMark: React.FC<BrandMarkProps> = ({ size = 32, className = '' }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 40 40"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="edugeniusGrad" x1="4" y1="4" x2="36" y2="36" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#2563EB" />
        <stop offset="100%" stopColor="#6D28D9" />
      </linearGradient>
    </defs>
    <rect width="40" height="40" rx="10" fill="url(#edugeniusGrad)" />
    {/* Interlocked open tome + geometric prism */}
    <path
      d="M10 13.5C10 12.1193 11.1193 11 12.5 11H18.5C19.3284 11 20 11.6716 20 12.5V28.5C20 27.6716 19.3284 27 18.5 27H12.5C11.1193 27 10 25.8807 10 24.5V13.5Z"
      stroke="white"
      strokeWidth="2"
      strokeLinejoin="round"
    />
    <path
      d="M30 13.5C30 12.1193 28.8807 11 27.5 11H21.5C20.6716 11 20 11.6716 20 12.5V28.5C20 27.6716 20.6716 27 21.5 27H27.5C28.8807 27 30 25.8807 30 24.5V13.5Z"
      stroke="white"
      strokeWidth="2"
      strokeLinejoin="round"
    />
    <circle cx="20" cy="8.5" r="2" fill="#93C5FD" />
  </svg>
);
