import RNFS from 'react-native-fs';
import { Platform } from 'react-native';

const MODEL_FILENAME = 'Llama-3.2-1B-Instruct-Q4_K_M.gguf'; // Chat model
const EMBEDDING_FILENAME = 'all-MiniLM-L6-v2.Q4_K_M.gguf'; // Small embedding model

const MODEL_DIR = `${RNFS.DocumentDirectoryPath}/models`;

export const LOCAL_MODEL_PATH = `${MODEL_DIR}/${MODEL_FILENAME}`;
export const LOCAL_EMBEDDING_MODEL_PATH = `${MODEL_DIR}/${EMBEDDING_FILENAME}`;

// We now bundle these models in the app assets, so URLs are removed

class ModelManager {
  async initDirectory(): Promise<void> {
    const exists = await RNFS.exists(MODEL_DIR);
    if (!exists) {
      await RNFS.mkdir(MODEL_DIR);
    }
  }

  async isModelDownloaded(path: string): Promise<boolean> {
    const exists = await RNFS.exists(path);
    if (!exists) return false;
    const stat = await RNFS.stat(path);
    console.log(`Model check for ${path}: size is ${stat.size} bytes`);
    
    // If it's the chat model, it should be ~770MB. If < 600MB, it's corrupt.
    // If it's the embedding model, it should be ~20MB. If < 15MB, it's corrupt.
    const minSize = path === LOCAL_MODEL_PATH ? 600000000 : 15000000;
    
    if (stat.size < minSize) {
      console.log(`Model at ${path} is corrupt/too small (${stat.size} bytes). Deleting and forcing re-download.`);
      await RNFS.unlink(path);
      return false;
    }
    return true;
  }

  async extractModel(
    filename: string,
    destPath: string,
    onProgress?: (progress: number) => void
  ): Promise<void> {
    await this.initDirectory();
    
    if (await this.isModelDownloaded(destPath)) {
      console.log('Model already exists at:', destPath);
      if (onProgress) onProgress(100);
      return;
    }

    console.log(`Extracting model ${filename} to ${destPath}`);

    try {
      if (Platform.OS === 'android') {
        // On Android, we copy out of the compressed APK assets folder
        await RNFS.copyFileAssets(`models/${filename}`, destPath);
      } else {
        // On iOS, we copy from the Main Bundle
        const sourcePath = `${RNFS.MainBundlePath}/models/${filename}`;
        await RNFS.copyFile(sourcePath, destPath);
      }
      
      console.log(`Extraction completed successfully for`, destPath);
      if (onProgress) onProgress(100);
    } catch (error) {
      console.error('Extraction error:', error);
      throw error;
    }
  }

  /**
   * Extracts both the chat and embedding models from app assets.
   */
  async extractAllModels(onProgress?: (progress: number, modelName: string) => void): Promise<void> {
    await this.extractModel(MODEL_FILENAME, LOCAL_MODEL_PATH, (p) => onProgress && onProgress(p, 'Chat Model'));
    await this.extractModel(EMBEDDING_FILENAME, LOCAL_EMBEDDING_MODEL_PATH, (p) => onProgress && onProgress(p, 'Embedding Model'));
  }
}

export default new ModelManager();
