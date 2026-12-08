export interface BlockReviewMarker {
  readonly start: number;
  readonly end: number;
  readonly token: string;
  readonly kind: 'start' | 'end' | 'value';
  readonly field?:
    | 'image'
    | 'alt'
    | 'counter'
    | 'title'
    | 'index'
    | 'href'
    | 'caption'
    | 'text'
    | 'sceneNote'
    | 'locationName'
    | 'exifLine'
    | 'width'
    | 'height';
  readonly index?: number;
}

export function parseBlockContentMarkers(html: string): BlockReviewMarker[] | null {
  const markers: BlockReviewMarker[] = [];
  let inItems = false;
  let repeats = 0;
  for (const match of html.matchAll(/\{\{[\s\S]*?\}\}/g)) {
    const token = match[0];
    const start = match.index;
    const base = { start, end: start + token.length, token };
    if (token === '{{#items}}') {
      if (inItems || repeats !== 0) return null;
      inItems = true;
      repeats += 1;
      markers.push({ ...base, kind: 'start' });
    } else if (token === '{{/items}}') {
      if (!inItems) return null;
      inItems = false;
      markers.push({ ...base, kind: 'end' });
    } else {
      const value =
        /^\{\{item\.(?:(\d+)\.)?(image|alt|counter|title|index|href|caption|text|sceneNote|locationName|exifLine|width|height)\}\}$/.exec(
          token,
        );
      if (value === null || (value[1] === undefined) !== inItems) return null;
      const field = value[2] as NonNullable<BlockReviewMarker['field']>;
      const index = value[1] === undefined ? undefined : Number(value[1]);
      if (
        index !== undefined &&
        (!Number.isSafeInteger(index) || !['image', 'alt'].includes(field))
      )
        return null;
      markers.push({ ...base, kind: 'value', field, ...(index === undefined ? {} : { index }) });
    }
  }
  if (inItems || markers.length === 0) return null;
  const remainder = html.replace(/\{\{[\s\S]*?\}\}/g, '');
  if (remainder.includes('{{') || remainder.includes('}}')) return null;
  if (repeats > 0 && markers.some((marker) => marker.index !== undefined)) return null;
  const images = markers.filter((marker) => marker.field === 'image');
  if (images.length === 0) return null;
  const indices = [...new Set(images.flatMap((marker) => marker.index ?? []))].sort(
    (left, right) => left - right,
  );
  if (repeats === 0 && !indices.every((index, position) => index === position)) return null;
  if (markers.some((marker) => marker.index !== undefined && !indices.includes(marker.index)))
    return null;
  return markers;
}
