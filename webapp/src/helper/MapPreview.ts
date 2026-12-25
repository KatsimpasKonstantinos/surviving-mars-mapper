/** Small pictures of the map templates, keyed by template id (= file name without extension) */
const MAP_IMAGES: Record<string, string> = Object.fromEntries(
  Object.entries(
    import.meta.glob<string>('../assets/Maps/*.webp', { eager: true, import: 'default' }),
  ).map(([path, url]) => [path.slice(path.lastIndexOf('/') + 1, path.lastIndexOf('.')), url]),
);

/** Undefined for an unknown template */
export const getMapImageSrc = (template: string): string | undefined => MAP_IMAGES[template];
