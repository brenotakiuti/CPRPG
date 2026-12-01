/** Shared item rarity presentation. Custom labels remain unrestricted. */
export const rarityColor = (rarity: string | null | undefined): string => {
  switch ((rarity ?? '').trim().toLowerCase()) {
    case 'common': return '#aab4c2';
    case 'rare': return '#6caeff';
    case 'epic': return '#c08aff';
    case 'legendary': return '#f0c55c';
    default: return '#35c9c6'; // Custom rarity
  }
};
