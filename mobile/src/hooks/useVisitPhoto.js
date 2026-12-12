import { destinationPhotos } from '../data/destinationPhotos';
import usePlacePhoto from './usePlacePhoto';

export default function useVisitPhoto(place) {
  const linked = destinationPhotos(place);
  const fallback = usePlacePhoto(place, !linked.length);
  const photos = linked.length ? linked : fallback.photo ? [fallback.photo] : [];
  return { photos, placeholder: fallback.placeholder };
}
