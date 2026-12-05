/**
 * SafeCircle Utility Formatters
 */

export const formatDate = (timestamp) => {
  if (!timestamp) return 'Just now';
  const date = new Date(timestamp);
  const now = new Date();
  const diffInMinutes = Math.floor((now - date) / 60000);

  if (diffInMinutes < 1) return 'Just now';
  if (diffInMinutes < 60) return `${diffInMinutes}m ago`;
  const diffInHours = Math.floor(diffInMinutes / 60);
  if (diffInHours < 24) return `${diffInHours}h ago`;
  const diffInDays = Math.floor(diffInHours / 24);
  if (diffInDays < 7) return `${diffInDays}d ago`;

  return date.toLocaleDateString('en-IN', {
    month: 'short',
    day: 'numeric',
    year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined
  });
};

/**
 * Fuzz coordinates for privacy protection on non-emergency community views (~150m grid)
 */
export const fuzzCoordinates = (lat, lng, gridFactor = 0.0015) => {
  if (typeof lat !== 'number' || typeof lng !== 'number') return { lat, lng };
  return {
    latitude: Math.round(lat / gridFactor) * gridFactor,
    longitude: Math.round(lng / gridFactor) * gridFactor
  };
};

/**
 * Format phone number for Indian standard
 */
export const formatPhoneNumber = (phone) => {
  if (!phone) return '';
  const cleaned = ('' + phone).replace(/\D/g, '');
  if (cleaned.length === 10) {
    return `+91 ${cleaned.slice(0, 5)} ${cleaned.slice(5)}`;
  }
  return phone;
};

