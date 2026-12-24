/**
 * @file DietIcons.tsx
 * @description One icon for each diet, in the colour of the text beside it: a leaf for vegan,
 * a sprout for vegetarian, cutlery for a mixed menu. Different shapes, so that nobody depends
 * on the colour to tell them apart.
 */

import { Leaf, Sprout, Utensils } from "lucide-react";

interface IconProps {
  size?: number;
  className?: string;
}

export function VeganBadgeIcon({ size = 18, className = "" }: IconProps) {
  return <Leaf size={size} className={`diet-icon-vegan ${className}`} aria-hidden="true" />;
}

export function VegetarianBadgeIcon({ size = 18, className = "" }: IconProps) {
  return <Sprout size={size} className={`diet-icon-vegetarian ${className}`} aria-hidden="true" />;
}

export function VegFriendlyBadgeIcon({ size = 18, className = "" }: IconProps) {
  return <Utensils size={size} className={`diet-icon-veg-friendly ${className}`} aria-hidden="true" />;
}

export const VeganOptionsBadgeIcon = VegFriendlyBadgeIcon;
export const RestaurantBadgeIcon = VegFriendlyBadgeIcon;
