import RNFS from 'react-native-fs';
import { sha256 } from 'js-sha256';

const SECURITY_FILE_PATH = `${RNFS.DocumentDirectoryPath}/security.json`;

// How long the app can sit backgrounded before it re-locks on return.
export const AUTO_LOCK_TIMEOUT_MS = 60 * 1000;

interface SecurityConfig {
  pinHash: string;
  salt: string;
}

class SecurityService {
  private cachedConfig: SecurityConfig | null | undefined = undefined;

  private async readConfig(): Promise<SecurityConfig | null> {
    if (this.cachedConfig !== undefined) {
      return this.cachedConfig;
    }

    try {
      const exists = await RNFS.exists(SECURITY_FILE_PATH);
      if (!exists) {
        this.cachedConfig = null;
        return null;
      }
      const content = await RNFS.readFile(SECURITY_FILE_PATH, 'utf8');
      this.cachedConfig = JSON.parse(content);
      return this.cachedConfig;
    } catch (error) {
      console.error('Failed to read security config:', error);
      this.cachedConfig = null;
      return null;
    }
  }

  private generateSalt(): string {
    let salt = '';
    for (let i = 0; i < 16; i++) {
      salt += Math.floor(Math.random() * 16).toString(16);
    }
    return salt;
  }

  private hashPin(pin: string, salt: string): string {
    return sha256(`${salt}:${pin}`);
  }

  async isPinSet(): Promise<boolean> {
    const config = await this.readConfig();
    return config !== null;
  }

  async setPin(pin: string): Promise<void> {
    const salt = this.generateSalt();
    const config: SecurityConfig = { pinHash: this.hashPin(pin, salt), salt };
    await RNFS.writeFile(SECURITY_FILE_PATH, JSON.stringify(config), 'utf8');
    this.cachedConfig = config;
  }

  async verifyPin(pin: string): Promise<boolean> {
    const config = await this.readConfig();
    if (!config) return false;
    return this.hashPin(pin, config.salt) === config.pinHash;
  }
}

export default new SecurityService();
