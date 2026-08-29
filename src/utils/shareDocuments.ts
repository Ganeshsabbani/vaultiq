import Share from 'react-native-share';
import VectorDatabase, { DocumentEntry } from '../database/VectorDatabase';

/**
 * Opens the native share sheet for one or more vault documents and logs the
 * action. Uses react-native-share rather than RN's core Share API, since core
 * Share doesn't reliably expose local file:// URIs to other apps on Android
 * (FileUriExposedException) — this library handles that via its own FileProvider.
 */
export async function shareDocuments(docs: DocumentEntry[], contextLabel: string): Promise<boolean> {
  if (docs.length === 0) return false;

  try {
    if (docs.length === 1) {
      await Share.open({ url: docs[0].fileUri, failOnCancel: false });
    } else {
      await Share.open({ urls: docs.map(d => d.fileUri), failOnCancel: false });
    }
    await VectorDatabase.logAudit('documents_shared', `${docs.length} document(s) ${contextLabel}`);
    return true;
  } catch (error) {
    console.error('Share failed:', error);
    return false;
  }
}
