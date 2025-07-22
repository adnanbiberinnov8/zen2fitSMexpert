import React from 'react';

interface TomTailorLogoProps {
  className?: string;
  width?: number;
  height?: number;
}

export const TomTailorLogo: React.FC<TomTailorLogoProps> = ({ 
  className = "", 
  width = 120, 
  height = 24 
}) => {
  return (
    <svg 
      width={width} 
      height={height} 
      viewBox="0 0 120 24" 
      className={className}
      fill="none"
    >
      {/* Eye symbol */}
      <g transform="translate(8, 4)">
        <ellipse cx="8" cy="8" rx="8" ry="8" fill="currentColor"/>
        <ellipse cx="8" cy="8" rx="6" ry="6" fill="white"/>
        <ellipse cx="8" cy="8" rx="3" ry="3" fill="currentColor"/>
      </g>
      
      {/* TOM TAILOR text */}
      <g transform="translate(28, 6)" fill="currentColor">
        {/* TOM */}
        <text x="0" y="8" fontSize="10" fontWeight="600" fontFamily="Arial, sans-serif">
          TOM
        </text>
        
        {/* TAILOR */}
        <text x="30" y="8" fontSize="10" fontWeight="600" fontFamily="Arial, sans-serif">
          TAILOR
        </text>
      </g>
    </svg>
  );
};