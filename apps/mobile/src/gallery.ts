import { Platform } from 'react-native';
import { File } from 'expo-file-system';
import {
  Asset,
  AssetField,
  MediaType,
  Query,
  presentPermissionsPicker,
  requestPermissionsAsync,
} from 'expo-media-library';
import type { GalleryItem, HashedItem } from './core/importer';
import type { HashCache } from './hashCache';

const PAGE = 500;

/** Gallery timestamps can come in seconds or milliseconds depending on the platform. */
export function toMillis(value: number | null | undefined): number | undefined {
  if (value === null || value === undefined || !Number.isFinite(value) || value <= 0) return undefined;
  return value < 1e11 ? value * 1000 : value;
}

export async function requestGalleryAccess(): Promise<{ granted: boolean; limited: boolean }> {
  const response = await requestPermissionsAsync(false, ['photo', 'video']);
  return { granted: response.granted, limited: response.accessPrivileges === 'limited' };
}

/** Lets the user change which photos the app may see. Does nothing unless access is limited. */
export async function chooseVisiblePhotos(): Promise<void> {
  await presentPermissionsPicker(['photo', 'video']);
}

export interface GalleryEntry extends GalleryItem {
  /** Changes when the photo is edited; part of the hash cache key. */
  modifiedAt?: number;
}

/** Every photo and video, newest first. Reads only cheap metadata. */
export async function listGallery(): Promise<GalleryEntry[]> {
  const entries: GalleryEntry[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const page = await new Query()
      .within(AssetField.MEDIA_TYPE, [MediaType.IMAGE, MediaType.VIDEO])
      .orderBy({ key: AssetField.CREATION_TIME, ascending: false })
      .limit(PAGE)
      .offset(offset)
      .exeForMetadata();
    for (const meta of page) {
      entries.push({
        id: meta.id,
        fileName: meta.filename ?? `${meta.mediaType === MediaType.VIDEO ? 'VID' : 'IMG'}_${meta.id.slice(-8)}`,
        createdAt: toMillis(meta.creationTime),
        modifiedAt: toMillis(meta.modificationTime),
      });
    }
    if (page.length < PAGE) return entries;
  }
}

/** Resolves a readable file for a gallery item. */
async function fileFor(item: GalleryItem): Promise<File> {
  const asset = new Asset(item.id);
  if (Platform.OS === 'ios' && (await asset.getIsInCloud())) {
    throw new Error('Only in iCloud. Open it in the Photos app to download it, then try again.');
  }
  const file = new File(await asset.getUri());
  if (!file.exists) throw new Error('The phone could not read this file.');
  return file;
}

/** SHA-256 of the original file, computed natively and cached between runs. */
export function makeHasher(cache: HashCache) {
  return async (item: GalleryEntry): Promise<HashedItem> => {
    const cached = cache.get(item.id, item.modifiedAt);
    if (cached) return cached;
    const file = await fileFor(item);
    const hashed = { sha256: await file.digest('SHA-256'), size: file.size };
    cache.set(item.id, item.modifiedAt, hashed);
    return hashed;
  };
}

export async function readableFile(item: GalleryItem): Promise<File> {
  return fileFor(item);
}

/** Deletes from the gallery. The system asks the user to confirm. */
export async function deleteFromGallery(ids: string[]): Promise<void> {
  await Asset.delete(ids.map((id) => new Asset(id)));
}
