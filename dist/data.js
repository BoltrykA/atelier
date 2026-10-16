// IDs are stable across languages and existing version-1 notebook backups.
export function localizedData(t) {
  const definitions = {
    composition: {
      image: 'assets/landscape.svg', skills: ['focus', 'depth', 'shapes', 'rhythm'],
      lessons: ['comp-masses', 'comp-focus', 'comp-depth', 'comp-project'],
    },
    values: {
      image: 'assets/values.svg', skills: ['values', 'volume', 'shadows', 'contrast'],
      lessons: ['val-three', 'val-shadow', 'val-portrait', 'val-project'],
    },
    character: {
      image: 'assets/gesture.svg', skills: ['gesture', 'silhouette', 'construction', 'expression'],
      lessons: ['char-line', 'char-silhouette', 'char-build', 'char-project'],
    },
  };
  const tracks = Object.fromEntries(Object.entries(definitions).map(([id, track]) => [id, {
    image: track.image,
    name: t(`track.${id}.name`), subtitle: t(`track.${id}.subtitle`),
    skills: track.skills.map(skill => t(`skill.${skill}`)),
    lessons: track.lessons.map(id => ({id, ...Object.fromEntries(
      ['title', 'description', 'criterion', 'tip'].map(field => [field, t(`lesson.${id}.${field}`)]),
    )})),
  }]));
  const artworks = [
    ['landscape', 'composition', 'landscape', 'track.composition.name', 'illustrator'],
    ['portrait', 'values', 'character', 'skill.values', 'illustrator'],
    ['values', 'values', 'values', 'skill.values', 'diagram'],
    ['gesture', 'character', 'gesture', 'skill.gesture', 'diagram'],
  ].map(([id, track, image, skill, artist]) => ({
    id, track, image: `assets/${image}.svg`, date: '2026',
    title: t(`art.${id}.title`), artist: t(`art.${artist}`),
    style: t(`art.${id}.style`), skill: t(skill),
    rights: t('art.rights'), observation: t(`art.${id}.observation`),
  }));
  return {tracks, artworks};
}

export const museumIds = [27992, 28560];

// Museum titles, artist names and dates are provider content, not interface copy.
export function localizeMuseumArtwork(artwork, t) {
  return {
    ...artwork,
    artist: artwork.artist || t('museum.artist'),
    style: t(artwork.museumId === 27992 ? 'museum.postimpressionism' : 'museum.painting'),
    skill: t('track.composition.name'), rights: t('museum.rights'),
    observation: t(artwork.museumId === 27992 ? 'museum.observeLandscape' : 'museum.observeRoom'),
  };
}
