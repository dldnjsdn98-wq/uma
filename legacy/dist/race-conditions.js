export const distanceType = distance => distance < 1600 ? 'short' : distance <= 1800 ? 'mile' : distance <= 2400 ? 'middle' : 'long';
export const distanceTypeId = distance => ['short','mile','middle','long'].indexOf(distanceType(distance)) + 1;
