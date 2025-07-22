import React from 'react';
import { Filter, ArrowUpDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SyncButton } from '@/components/SyncButton';

interface TomTailorPageHeaderProps {
  title: string;
  subtitle?: string;
  showSort?: boolean;
  showFilter?: boolean;
  onFilterClick?: () => void;
  rightContent?: React.ReactNode;
}

export const TomTailorPageHeader: React.FC<TomTailorPageHeaderProps> = ({
  title,
  subtitle,
  showSort = false,
  showFilter = false,
  onFilterClick,
  rightContent
}) => {
  return (
    <div className="tt-page-header">
      <div className="tt-page-container">
        <div className="flex flex-col space-y-4 sm:flex-row sm:items-center sm:justify-between sm:space-y-0">
          {/* Left - Title and Subtitle */}
          <div>
            <h1 className="text-2xl font-semibold tt-text-dark">{title}</h1>
            {subtitle && (
              <p className="tt-text-muted mt-1">{subtitle}</p>
            )}
          </div>

          {/* Right - Controls */}
          <div className="flex items-center space-x-3">
            {/* Sync Button */}
            <SyncButton />
            
            {/* Filter Button */}
            {showFilter && (
              <Button 
                variant="outline" 
                size="sm"
                onClick={onFilterClick}
                className="tt-button-secondary"
              >
                <Filter className="h-4 w-4 mr-2" />
                Filter
              </Button>
            )}

            {/* Sort Button */}
            {showSort && (
              <Button 
                variant="outline" 
                size="sm"
                className="tt-button-secondary"
              >
                <ArrowUpDown className="h-4 w-4 mr-2" />
                Sorteer
              </Button>
            )}

            {/* Custom Right Content */}
            {rightContent}
          </div>
        </div>
      </div>
    </div>
  );
};