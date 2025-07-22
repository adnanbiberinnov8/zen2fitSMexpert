import React from 'react';
import { Heart, User, Phone, Mail, MapPin } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import type { User as UserType } from '@shared/schema';
import { getPhoneNumberInfo } from '@/utils/phoneUtils';

interface TomTailorUserCardProps {
  user: UserType;
  onClick: () => void;
}

export const TomTailorUserCard: React.FC<TomTailorUserCardProps> = ({ user, onClick }) => {
  // Calculate data completeness
  const hasProfile = !!(user.firstName || user.lastName);
  const hasPhone = !!(user.phone || (user as any)?.rawSFData?.sitefinityProfile?.phone);
  const hasLocation = !!(user as any)?.rawSFData?.sitefinityProfile?.country;
  
  const completenessScore = [hasProfile, hasPhone, hasLocation].filter(Boolean).length;
  const completenessPercentage = Math.round((completenessScore / 3) * 100);

  // Get phone display
  const phone = user.phone || (user as any)?.rawSFData?.sitefinityProfile?.phone;
  const phoneInfo = phone ? getPhoneNumberInfo(phone) : null;

  // Get name with fallback to email username
  const displayName = hasProfile 
    ? `${user.firstName || ''} ${user.lastName || ''}`.trim()
    : user.email?.split('@')[0] || user.username;

  // Get country
  const country = (user as any)?.rawSFData?.sitefinityProfile?.country;

  return (
    <div 
      className="tt-card relative group cursor-pointer overflow-hidden"
      onClick={onClick}
    >
      {/* Completeness Badge (like discount badge) */}
      {completenessPercentage < 100 && (
        <div className="tt-discount-badge">
          {completenessPercentage}%
        </div>
      )}

      {/* Favorite Heart Icon */}
      <button 
        className="tt-heart-icon"
        onClick={(e) => {
          e.stopPropagation();
          // Handle favorite logic here
        }}
      >
        <Heart className="h-4 w-4" />
      </button>

      {/* User Avatar/Image */}
      <div className="aspect-square bg-white flex items-center justify-center border-b">
        <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center">
          <User className="h-8 w-8 text-gray-400" />
        </div>
      </div>

      {/* User Info */}
      <div className="p-3 space-y-2">
        {/* Name */}
        <h3 className="font-medium text-sm tt-text-dark line-clamp-1">
          {displayName}
        </h3>

        {/* Email */}
        <div className="flex items-center space-x-1 tt-text-muted">
          <Mail className="h-3 w-3" />
          <span className="text-xs truncate">{user.email}</span>
        </div>

        {/* Phone */}
        {phone && (
          <div className="flex items-center space-x-1 tt-text-muted">
            <Phone className="h-3 w-3" />
            <span className="text-xs">{phoneInfo?.formatted || phone}</span>
          </div>
        )}

        {/* Country */}
        {country && (
          <div className="flex items-center space-x-1 tt-text-muted">
            <MapPin className="h-3 w-3" />
            <span className="text-xs">{country}</span>
          </div>
        )}

        {/* Data Quality Badges */}
        <div className="flex flex-wrap gap-1 pt-1">
          {hasProfile && (
            <Badge variant="secondary" className="text-xs px-1 py-0.5">
              Profile
            </Badge>
          )}
          {hasPhone && (
            <Badge variant="secondary" className="text-xs px-1 py-0.5">
              Phone
            </Badge>
          )}
          {hasLocation && (
            <Badge variant="secondary" className="text-xs px-1 py-0.5">
              Location
            </Badge>
          )}
        </div>

        {/* Member since (like price) */}
        <div className="pt-1">
          <span className="text-xs tt-text-muted">
            Member since {new Date(user.createdAt || Date.now()).getFullYear()}
          </span>
        </div>
      </div>
    </div>
  );
};