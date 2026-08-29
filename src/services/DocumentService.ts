import { launchCamera, launchImageLibrary, ImagePickerResponse } from 'react-native-image-picker';

export class DocumentService {
  /**
   * Opens the device camera to take a photo of a document.
   */
  static async captureDocument(): Promise<string | null> {
    try {
      const response: ImagePickerResponse = await launchCamera({
        mediaType: 'photo',
        cameraType: 'back',
        quality: 1, // High quality for OCR
        saveToPhotos: false,
      });

      if (response.didCancel) {
        console.log('User cancelled camera capture');
        return null;
      }
      
      if (response.errorCode) {
        console.error('Camera Error: ', response.errorMessage);
        return null;
      }

      if (response.assets && response.assets.length > 0) {
        return response.assets[0].uri || null;
      }

      return null;
    } catch (error) {
      console.error('Error capturing document:', error);
      return null;
    }
  }

  /**
   * Opens the gallery to select an existing document image.
   */
  static async selectFromGallery(): Promise<string | null> {
    try {
      const response: ImagePickerResponse = await launchImageLibrary({
        mediaType: 'photo',
        quality: 1,
        selectionLimit: 1,
      });

      if (response.didCancel) {
        console.log('User cancelled image selection');
        return null;
      }

      if (response.assets && response.assets.length > 0) {
        return response.assets[0].uri || null;
      }

      return null;
    } catch (error) {
      console.error('Error selecting document:', error);
      return null;
    }
  }
}
